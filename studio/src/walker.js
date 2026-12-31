// Horizontal footprints in the Blender model's metre-based Three.js coordinates.
// Each footprint includes the minimum viewing distance to its surface.
// Rectangle limits are [west, east, north, south]. Room limits include the sill.
const room = [-4.70, 4.52, -3.17, 5.54];
const wallGap = .38;
const furniture = [
  [-4.74, -4.16, -.19, 4.43, 1.03], // library, including the door pulls
  [-4.66, -3.34, -3.4, -2.71, .65], // display case
  [-3.16, -2.24, -3.4, -1.81, .65], // server and patch leads
  [-2.22, -.34, -3.4, -2.60, .46],  // low cabinet
  [-2.18, -.61, .56, 1.32, .46],    // guest book console
  [-.575, 2.575, -1.78, -.725, .43],// desk
  [1.77, 2.19, -.73, -.01, .43]     // close the narrow gap under the chair
];
const round = [
  [1.98, .08, .425+.45],  // chair
  [3.79, -2.17, .24+.43]  // planter, leaving an aisle to the window
];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));

// Plan against the same footprints as manual movement. The extra margin is
// for rounding bends and keeping a little space between shoulders and wood.
function fits(x,z,padding=0) {
  const r=wallGap+padding;
  if (x<room[0]+r || x>room[1]-r || z<room[2]+r || z>room[3]-r) return false;
  for (const [a,b,c,d,gap] of furniture) {
    if ((x-clamp(x,a,b))**2+(z-clamp(z,c,d))**2<(gap+padding)**2) return false;
  }
  for (const [u,v,size] of round) {
    if ((x-u)**2+(z-v)**2<(size+padding)**2) return false;
  }
  return true;
}

const lengthXZ = (a,b) => Math.hypot(b.x-a.x,b.z-a.z);
const between = (a,b,t) => ({x:a.x+(b.x-a.x)*t, z:a.z+(b.z-a.z)*t});
function clearLine(a,b,padding=.004) {
  const n=Math.ceil(lengthXZ(a,b)/.045);
  for (let i=1;i<n;i++) {
    if (!fits(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n,padding)) return false;
  }
  return true;
}

// A short dash needs the same clearance as a person. A line of sight
// can pass closer to the furniture than a walking path.
export function clearFloorRun(from,to) {
  return fits(to.x,to.z,.015) && clearLine(from,to);
}
export const visibleFloor=(from,to)=>clearLine(from,to,-.35);

// Sample the room once. The margin covers diagonal moves at convex corners;
// the cell spacing keeps the aisle between the planter and the desk open.
let grid;
function makeGrid() {
  const cell=.072, width=Math.ceil((room[1]-room[0])/cell);
  const cells=new Array(width*Math.ceil((room[3]-room[2])/cell));
  for (let i=0;i<cells.length;i++) {
    const row=Math.floor(i/width), x=room[0]+i%width*cell;
    const z=room[2]+row*cell;
    if (fits(x,z,.017)) cells[i]={x,z};
  }
  return {cells,offsets:[1,-1,width,-width,width+1,width-1,1-width,-1-width]};
}

function plan(eye,point) {
  if (!Number.isFinite(point?.x) || !Number.isFinite(point?.z)) return [];
  const target={x:point.x,z:point.z};
  if (target.x<room[0]-.3 || target.x>room[1]+.3 ||
      target.z<room[2]-.3 || target.z>room[3]+.3) return [];
  const exact=fits(target.x,target.z,.005);
  if (exact && clearLine(eye,target)) return [target];
  const {cells,offsets}=grid??=makeGrid();
  const parent=new Int32Array(cells.length).fill(-1);
  const queue=[];
  // Seed all nearby visible cells, including when starting against a wall.
  for (let i=0;i<cells.length;i++) {
    const p=cells[i];
    if (p && Math.abs(p.x-eye.x)<.25 && Math.abs(p.z-eye.z)<.25 && clearLine(eye,p)) {
      queue.push(i);
      parent[i]=i;
    }
  }
  // Select from the reachable component, so clicking a plinth or a tight
  // corner ends beside it and never puts the player inside the furniture.
  let best=-1, gap=Infinity;
  for (let head=0; head<queue.length; head++) {
    const i=queue[head], p=cells[i];
    const d=(target.x-p.x)**2+(target.z-p.z)**2;
    if (d<gap) { gap=d; best=i; }
    for (const delta of offsets) {
      const j=i+delta;
      if (!cells[j] || parent[j]!==-1) continue;
      parent[j]=i;
      queue.push(j);
    }
  }
  if (best<0) return [];
  const back=[];
  if (exact && clearLine(cells[best],target)) back.push(target);
  for (let i=best;;i=parent[i]) {
    back.push(cells[i]);
    if (parent[i]===i) break;
  }
  // Pull the grid path taut, then replace corners with short quadratic arcs.
  const path=[eye];
  for (let i=back.length-1; i>=0;) {
    let j=0;
    while (j<i && !clearLine(path.at(-1),back[j])) j++;
    path.push(back[j]);
    i=j-1;
  }
  const curve=[];
  for (let i=1; i<path.length-1; i++) {
    const a=path[i-1], b=path[i], c=path[i+1];
    const ab=lengthXZ(a,b), bc=lengthXZ(b,c);
    let trim=Math.min(.235,.42*ab,.42*bc);
    while (trim>.012) {
      const start=between(b,a,trim/ab), end=between(b,c,trim/bc);
      if (clearLine(start,end)) {
        for (let j=0;j<=6;j++) {
          const t=j/6;
          curve.push(between(between(start,b,t),between(b,end,t),t));
        }
        break;
      }
      trim*=.5;
    }
    if (trim<=.012) curve.push(b);
  }
  curve.push(path.at(-1));
  return curve;
}

// Project a walking disc onto the nearest free point. Sliding around a corner
// is radial instead of blocking both axes. Substeps keep narrow legs solid.
function resolve(body) {
  // At the planter/window junction the normals are nearly opposite. Allow
  // extra passes there; an unobstructed step still needs just one pass.
  for (let pass = 0; pass < 80; pass++) {
    const previousX=body.x, previousZ=body.z;
    body.x = clamp(body.x, room[0]+wallGap, room[1]-wallGap);
    body.z = clamp(body.z, room[2]+wallGap, room[3]-wallGap);
    for (const [x0,x1,z0,z1,radius] of furniture) {
      const x = clamp(body.x,x0,x1), z = clamp(body.z,z0,z1);
      const dx = body.x-x, dz = body.z-z;
      const d2 = dx*dx + dz*dz;
      if (d2 >= radius*radius) continue;
      if (d2 > 0) {
        const scale = radius / Math.sqrt(d2);
        body.x = x + dx*scale;
        body.z = z + dz*scale;
      } else {
        // An externally restored camera can start inside a footprint.
        const side = Math.min(x-x0,x1-x,z-z0,z1-z);
        if (side === x-x0) body.x = x0-radius;
        else if (side === x1-x) body.x = x1+radius;
        else if (side === z-z0) body.z = z0-radius;
        else body.z = z1+radius;
      }
    }
    for (const [x,z,r] of round) {
      const dx = body.x-x, dz = body.z-z;
      const dist = Math.hypot(dx,dz);
      if (dist < r) {
        body.x = x + (dist ? dx/dist : 0)*r;
        body.z = z + (dist ? dz/dist : 1)*r;
      }
    }
    if (Math.abs(previousX-body.x)+Math.abs(previousZ-body.z)<1e-8) break;
  }
}

// A reader can interrupt a close-up before the camera returns to its walking
// position. Compute the same safe starting point for routing and locomotion.
function recover(body) {
  if (fits(body.x,body.z,-1e-6)) return;
  resolve(body);
  if (fits(body.x,body.z,-1e-6)) return;
  // Overlapping buffers have no free space between them.
  let closest=null, distance=Infinity;
  for (const cell of (grid??=makeGrid()).cells) {
    if (!cell) continue;
    const d=(cell.x-body.x)**2+(cell.z-body.z)**2;
    if (d<distance) { distance=d; closest=cell; }
  }
  body.x=closest.x;
  body.z=closest.z;
}

// [action, x, y, z, horizontal reach]. Two monitors share one action.
const anchors = [
  ['rack',-2.70,1.36,-1.92,2.12],
  ['about',-1.30,1.99,-3.26,2.29],
  ['notes',-1.24,.82,.97,1.88],
  ['light',.08,1.50,-1.31,1.87],
  ['letters',-.126,.82,-.98,1.70],
  ['desk',1.02,1.32,-1.45,2.36],
  ['desk',1.83,1.34,-1.45,2.10],
  ['tools',2.25,.96,-.98,1.93]
];

function nearest(eye,aim) {
  const dx=aim.x-eye.x, dy=aim.y-eye.y, dz=aim.z-eye.z;
  const flat=Math.hypot(dx,dz), length=Math.hypot(flat,dy);
  if (!length || flat < length*.25) return '';
  let best=Infinity, key='';
  function consider(name,x,y,z,reach) {
    const u=x-eye.x, v=y-eye.y, w=z-eye.z;
    const distance=Math.hypot(u,w);
    if (distance>reach) return;
    const planar=dx*u+dz*w;
    const facing=planar/Math.max(.00001,flat*distance);
    const alignment=(planar+dy*v)/Math.max(.00001,length*Math.hypot(distance,v));
    if ((flat>.15*length && facing<.44) || alignment<.34) return;
    // Prioritize where the player looks, even for the letter below the lamp.
    const score=1-alignment + .18*(distance/reach)**2;
    if (score<best) { key=name; best=score; }
  }
  for (const a of anchors) consider(...a);
  // A wall of books and both banks of windows are continuous targets.
  // Intersect the gaze with the surface, clamping to its physical edges.
  // Walking parallel to the wall should not bring up the shelf controls.
  if (dx<-.45*flat) {
    const t=(-4.19-eye.x)/dx;
    consider('books',-4.19,clamp(eye.y+t*dy,.56,2.75),clamp(eye.z+t*dz,-.16,4.40),2.28);
  }
  if (dz>.45*flat) {
    const t=(5.47-eye.z)/dz;
    consider('wall',clamp(eye.x+t*dx,-3.76,3.76),clamp(eye.y+t*dy,.44,3.12),5.47,2.1);
  }
  if (dz<0) {
    const t=(-3.34-eye.z)/dz;
    consider('window',clamp(eye.x+t*dx,-.24,4.67),clamp(eye.y+t*dy,1,3.21),-3.34,2.05);
  }
  if (dx>0) {
    const t=(4.69-eye.x)/dx;
    consider('window',4.69,clamp(eye.y+t*dy,1,3.21),clamp(eye.z+t*dz,-3.30,3.00),2.05);
  }
  return key;
}

// Select a destination only. The caller owns the current route and the view.
function retreatPoint(eye,aim,{shelf=false,portrait=false}={}) {
  const start={x:eye.x,z:eye.z};
  if (!Number.isFinite(start.x) || !Number.isFinite(start.z)) return null;
  recover(start);
  if (shelf || nearest(eye,aim)==='books') {
    // Beyond the shelf's interaction radius. Leave enough room to turn on
    // either end of the console instead of stopping in the gap next to it.
    if (start.x>=-1.89) return null;
    let z=clamp(start.z,-.08,4.32);
    if (z>-.04 && z<2.08) z=z<.94 ? -.25 : 2.12;
    // In portrait the two rows of navigation cover the near floor.
    const goal={x:portrait?-.95:-1.48,z};
    return fits(goal.x,z,.12) && plan(start,goal).length ? goal : null;
  }

  // The narrow strip behind the desk has no room for a backward step.
  // Walk around its east end, through the gap beside the planter.
  if(start.x>-.95 && start.z< -2.2)return {x:3.38,z:.25};

  const dx=eye.x-aim.x, dz=eye.z-aim.z;
  const distance=Math.hypot(dx,dz);
  const center={x:.65,z:2.35};
  const towardCenter=Math.atan2(center.z-start.z,center.x-start.x);
  const heading=distance>1e-6 ? Math.atan2(dz,dx) : towardCenter;
  const inWestAisle=(x,z)=>x< -2.36 && z>-.1 && z<1.98;
  const cramped=!fits(start.x,start.z,.21) || inWestAisle(start.x,start.z);
  let best=null, high=-Infinity;
  // The ordinary retreat is a straight step. Only consider a sideways escape
  // when blocked, and never reverse toward the subject from open floor.
  for (const length of [1.45,1.12,.82,.54]) {
    for (let i=0;i<24;i++) {
      const turn=i*Math.PI/12, advance=length*Math.cos(turn);
      if (!cramped && advance<.27) continue;
      const angle=heading+turn;
      const x=start.x+length*Math.cos(angle), z=start.z+length*Math.sin(angle);
      // Keep the exit clear of the console and the pocket behind the shelf.
      if (inWestAisle(x,z) || x< -3.13) continue;
      if (!fits(x,z,.21) || !clearLine(start,{x,z})) continue;
      if (i===0 && length===1.45) return {x,z};
      const openness=fits(x,z,.52) ? .38 : fits(x,z,.32) ? .2 : 0;
      const score=advance+.38*length+openness-(cramped ? .7 : .31)*Math.hypot(x-center.x,z-center.z);
      if (score>high) { best={x,z}; high=score; }
    }
  }
  if (best) return best;
  // From a dead end there may be no straight step into the room. Allow a
  // short bend out of the cabinet recess or around the side of the planter.
  const exits=[{x:-2.94,z:-.88},{x:-1.52,z:-.38},{x:2.88,z:-2.5},{x:3.28,z:-.58}];
  for (const exit of exits) {
    const d=lengthXZ(start,exit);
    if (d<.5 || d>1.9 || lengthXZ(exit,center)>=lengthXZ(start,center)-.1) continue;
    const path=plan(start,exit);
    if (!path.length || lengthXZ(path.at(-1),exit)>.01) continue;
    const travel=path.reduce((sum,p,i)=>sum+lengthXZ(i ? path[i-1] : start,p),0);
    if (travel<2.4) return exit;
  }
  return null;
}

export function createWalker() {
  let vx=0, vz=0, phase=0, bob=0;
  let lastEye, lastAim, lastY;
  let path=[], remaining=0, pace=0;
  const destination=()=>path.at(-1)??null;
  function cancel() {
    path=[];
    remaining=pace=0;
  }
  function slide(eye,aim,deltaZ) {
    cancel();
    vx=vz=0;
    if (!Number.isFinite(deltaZ)) return;
    // Dragging along the shelf is constrained to one axis. Stop on contact
    // rather than pushing the eye sideways around the guest book console.
    const end=clamp(eye.z+deltaZ,room[2]+wallGap,room[3]-wallGap);
    const steps=Math.ceil(Math.abs(end-eye.z)/.024);
    const start=eye.z;
    for (let i=1;i<=steps;i++) {
      let next=start+(end-start)*i/steps;
      if (fits(eye.x,next,-1e-8)) {
        eye.z=next;
        continue;
      }
      for (let j=0;j<10;j++) {
        const mid=(eye.z+next)/2;
        if (fits(eye.x,mid,-1e-8)) eye.z=mid;
        else next=mid;
      }
      break;
    }
    aim.z+=eye.z-start;
    return eye.z-start;
  }
  function go(eye,point) {
    cancel();
    vx=vz=0;
    const start={x:eye.x,z:eye.z};
    recover(start);
    path=plan(start,point);
    for (let i=0;i<path.length;i++) remaining+=lengthXZ(i ? path[i-1] : start,path[i]);
    return destination();
  }
  function follow(eye,h) {
    // Brake based on remaining arc length, not distance across a corner.
    pace=Math.min(2.25,pace+10*h,Math.sqrt(18*remaining));
    let travel=Math.min(remaining,pace*h);
    remaining-=travel;
    if (remaining<.0001) {
      const end=destination();
      eye.x=end.x;
      eye.z=end.z;
      cancel();
    } else while (travel>0 && path.length) {
      const p=path[0], d=lengthXZ(eye,p);
      if (travel<d) {
        eye.x+=(p.x-eye.x)*travel/d;
        eye.z+=(p.z-eye.z)*travel/d;
        break;
      }
      eye.x=p.x;
      eye.z=p.z;
      travel-=d;
      path.shift();
    }
    resolve(eye);
  }
  function reset() {
    cancel();
    if (bob && lastEye?.y===lastY) {
      lastEye.y-=bob;
      lastAim.y-=bob;
    }
    lastEye=lastAim=null;
    vx=vz=phase=bob=0;
  }
  function step(eye,aim,strafe,forward,dt,reduced) {
    if (path.length && (strafe || forward)) cancel();
    if (lastEye!==eye || lastY!==eye.y) bob=0;
    const dirX=aim.x-eye.x, dirZ=aim.z-eye.z;
    const scale=2.25/(Math.max(.0001,Math.hypot(dirX,dirZ))*Math.max(1,Math.hypot(strafe,forward)));
    const targetX=(forward*dirX-strafe*dirZ)*scale;
    const targetZ=(forward*dirZ+strafe*dirX)*scale;
    const walking=!!(targetX || targetZ);
    const startX=eye.x, startZ=eye.z;
    recover(eye);
    const duration=clamp(dt,0,.25);
    const steps=Math.max(1,Math.ceil(duration*90)), h=duration/steps;
    const rate=walking ? 15 : 25;
    const blend=1-Math.exp(-rate*h);
    for (let i=0;i<steps;i++) {
      if (path.length) {
        follow(eye,h);
        continue;
      }
      // Exact integral of exponentially damped velocity across the substep.
      eye.x+=targetX*h+(vx-targetX)*blend/rate;
      eye.z+=targetZ*h+(vz-targetZ)*blend/rate;
      vx+=(targetX-vx)*blend;
      vz+=(targetZ-vz)*blend;
      resolve(eye);
    }
    const x=eye.x-startX,z=eye.z-startZ;
    aim.x+=x;
    aim.z+=z;
    const distance=Math.hypot(x,z);
    const moving=path.length>0 || walking || Math.hypot(vx,vz)>.015;
    if (!moving) vx=vz=0;
    phase+=distance*(2*Math.PI/.88);
    const sway=reduced || !moving ? 0 : .012*Math.sin(phase)*Math.min(1,distance/Math.max(.001,duration*1.8));
    eye.y+=sway-bob;
    aim.y+=sway-bob;
    bob=sway;
    lastEye=eye;
    lastAim=aim;
    lastY=eye.y;
    return moving;
  }
  return {step,reset,nearest,go,cancel,destination,slide,retreatPoint};
}
