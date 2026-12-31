import * as T from 'three';
import {kittenCoat} from './cat-coat.js';
import {makeCatFace} from './cat-face.js';

const {sin,cos,PI,abs,max}=Math;
const {lerp,smoothstep}=T.MathUtils;
const white=0xffffff,pink=0xf4aba9;
const furColor=new T.Color();
function catmullRom(t,a,b,c,d){
  return b+t*.5*(c-a+t*(2*a-5*b+4*c-d+t*(-a+3*b-3*c+d)));
}

// Dimensions are in mm. Sections run along +X (body) or +Y (limbs).
// Bake the colour into each part, keeping a single draw call per joint.
function part(parent,material,draw){
  const xyz=[],rgb=[],indices=[];
  function rings(rows,n,color,vertical=false){
    const base=xyz.length/3;
    rows.forEach(([x,y,z,r,w,shade=color],j)=>{
      for(let i=0;i<n;i++){
        const a=2*PI*i/n,c=cos(a),s=sin(a);
        const px=vertical?x-r*c:x,py=vertical?y:y+r*c,pz=z+w*s;
        xyz.push(px*.001,py*.001,pz*.001);
        furColor.setHex(shade);
        rgb.push(furColor.r,furColor.g,furColor.b);
        if(j){
          const k=base+j*n+i,l=base+j*n+(i+1)%n;
          indices.push(k-n,l-n,k,l-n,l,k);
        }
      }
    });
  }
  function oval(x,y,z,rx,ry,rz,color,n=12){
    const rows=[];
    for(let j=0;j<=n/2;j++){
      const t=2*PI*j/n,r=j===n/2?0:sin(t);
      rows.push([x-rx*cos(t),y,z,r*ry,r*rz]);
    }
    rings(rows,n,color);
  }
  draw(rings,oval);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.setIndex(indices);g.computeVertexNormals();
  const mesh=new T.Mesh(g,material);
  parent.add(mesh);
  return mesh;
}

// A small number of moving rings are cheaper than a full skeleton. Move
// the cross-sections in place, sharing normals around each bend.
function skin(parent,coat,rows,n){
  const mesh=part(parent,coat.skin,rings=>rings(rows,n,white,true));
  const align=coat.tube(mesh,rows);
  const g=mesh.geometry,p=g.attributes.position;
  p.setUsage(T.DynamicDrawUsage);
  g.attributes.normal.setUsage(T.DynamicDrawUsage);
  return (position)=>{
    rows.forEach((row,j)=>{
      const [x,y,z,angle=0]=position(j);
      align(j,x,y,z,angle);
      const ca=cos(angle),sa=sin(angle);
      for(let i=0;i<n;i++){
        const a=i*2*PI/n,w=row[3]*cos(a);
        p.setXYZ(j*n+i,(x-w*ca)*.001,(y-w*sa)*.001,(z+row[4]*sin(a))*.001);
      }
    });
    p.needsUpdate=true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  };
}

function tail(body,coat){
  const rows=Array.from({length:29},(_,i)=>{
    const r=i===28?0:i===27?16:26+5*sin(i*.15);
    return [0,i,0,r,r];
  });
  const bend=skin(body,coat,rows,12);
  return (swing,air,run,down)=>{
    let x=-170,y=38;
    bend(i=>{
      const t=i/28;
      // Upright question mark at rest, level behind the cat in a leap.
      const high=1.21*Math.exp(-7*t)+.12+2.68*t**5;
      const angle=lerp(lerp(high,1.52+.25*sin(5*t),air+run*.18),
        1.64+.11*sin(6*t)+.67*t**4,down);
      x-=(12-2*down)*sin(angle);y+=(12-2*down)*cos(angle);
      return [x,y,(96-58*down)*swing*t*t-36*down*sin(PI*t),angle];
    });
  };
}

function leg(root,coat,s,front){
  const sections=front?[[23,23],[26,24],[26,25],[28,26],[33,30],[40,35],[48,42],[54,45],[42,35],[0,0]]
    :[[24,23],[26,24],[27,24],[31,28],[42,35],[60,46],[68,52],[65,53],[51,39],[0,0]];
  const rows=sections.map(([r,w],i)=>[0,i,0,r,w,white]);
  const bend=skin(root,coat,rows,14);
  const paw=part(root,coat.skin,(_,oval)=>{
    oval(6,21,0,35,20,29,white,18);
    oval(4,4,0,14,4,16,pink,12);
    for(const t of [-1,0,1]){
      const x=30-4*abs(t),z=t*15;
      oval(x,15,z,16,14,13,white,14);
      oval(x+1,4,z,7,4,6,pink,10);
    }
  });
  const hip=front?114:-120;
  return ({stride,run,air,crouch,speed,jumpPhase,down,side,kick},bob)=>{
    const phase=(stride/(2*PI)+(s===1 ? .5 : 0)+(front ? .18 : 0))%1;
    const swing=smoothstep(phase,.55,1);
    const reach=phase<.55?1-2*phase/.55:2*swing-1;
    const bound=air*(front?1:-1);
    const tuck=front?44+s*5-15*side:22-83*side;
    const dx=reach*115*run+bound*(100+56*(front?jumpPhase:1-jumpPhase))+down*tuck+side*s*kick*5;
    const dy=sin(PI*swing)*run*(37+Math.min(17,7*speed))+air*(65+17*sin(jumpPhase*PI))
      +down*74-side*((front?68:72)+s*kick*11);
    const x=hip+dx,z=s*(front?49:59);
    paw.position.set(x*.001,dy*.001,z*.001);
    paw.rotation.z=-.53*air-.27*sin(PI*swing)*run+side*((front ? .42 : .25)+kick*s*.13);
    const mid=(front?-24:32)*(1-air)+dx*.56+(front?-38:30)*crouch;
    const ankle=(front?0:-20)+dx*.87;
    const xs=[dx,lerp(dx,ankle,.42),ankle,ankle,mid*.6+ankle*.4,mid,mid*.72,mid*.22,0,0];
    const ys=[21,32,51,72,98,126,159,200,236,266];
    bend(i=>{
      const w=max(0,1-(ys[i]-21)/189);
      const a=max(i-1,0),b=Math.min(i+1,9);
      const angle=Math.atan2(xs[a]-xs[b],ys[b]-ys[a]);
      return [hip+xs[i],ys[i]+dy*w+bob*(1-w),z,angle*.83];
    });
  };
}

// Project the actual bent limbs into the cat's local vertical. During a
// roll, the lowest point moves from toes to thigh to spine and back again.
function lowestJoint(group){
  let lowest=Infinity;
  function project(obj,parent){
    obj.updateMatrix();
    const matrix=parent?new T.Matrix4().multiplyMatrices(parent,obj.matrix):obj.matrix;
    if(obj.isMesh&&!obj.geometry.isInstancedBufferGeometry){
      const p=obj.geometry.attributes.position.array,m=matrix.elements;
      for(let i=0;i<p.length;i+=3){
        lowest=Math.min(lowest,m[1]*p[i]+m[5]*p[i+1]+m[9]*p[i+2]+m[13]);
      }
    }
    for(const child of obj.children)project(child,matrix);
  }
  project(group);
  return lowest;
}

export function makeCat(){
  const root=new T.Group();
  root.name='StudioCat';
  const coat=kittenCoat(),fur=coat.skin;
  const gloss=new T.MeshStandardMaterial({vertexColors:true,roughness:.25});
  // Rotate about the spine, with the head on its own joint so the cheek
  // can rest on the boards while the belly rolls towards the hand.
  const spine=new T.Group(),rig=new T.Group(),neck=new T.Group();
  root.add(spine,neck);spine.add(rig);
  rig.position.y=-.197;
  const body=part(rig,fur,(rings,oval)=>{
    // Interpolate the shoulder blades, waist and hips along the spine.
    const back=[[-209,0,0,0],[-194,-3,62,62],[-159,-3,102,96],
      [-110,-5,113,108],[-42,-11,108,105],[37,-14,109,104],[106,-6,115,107],
      [152,2,103,94],[183,15,74,70],[202,17,0,0]];
    const rows=[];
    for(let j=0;j<back.length-1;j++){
      for(let i=0;i<5;i++){
        const [x,y,r,w]=back[j].map((v,k)=>catmullRom(i/5,
          back[max(0,j-1)][k],v,back[j+1][k],back[Math.min(j+2,back.length-1)][k]));
        rows.push([x,y,0,r,w]);
      }
    }
    rows.push([202,17,0,0,0]);
    rings(rows,28,white);
    oval(136,33,0,87,87,91,white,26);
  });
  const gaze=makeCatFace(neck,fur,gloss),curl=tail(body,coat);
  const legs=[-1,1].flatMap(s=>[leg(rig,coat,s,true),leg(rig,coat,s,false)]);
  coat.brush(body,false);
  coat.brush(neck.children[0],true);
  coat.detail(false);
  let planted=false,lastSwing;
  function pose({stride=0,run=0,air=0,crouch=0,jumpPhase=0,speed=0,
    look=0,lift=0,blink=0,flick=0,tilt=0,down=0,roll=0,content=0,kick=0}={}){
    run*=1-air;
    const bob=-52*crouch+run*(4*sin(stride*2)-3);
    const side=smoothstep(roll,.75,1.68);
    // Transfer weight from the paws to the flank and finally the back.
    spine.position.y=.197-.074*down;
    spine.rotation.x=roll;
    body.position.set(0,.197+bob*.001,0);
    body.rotation.z=-.055*run+.04*crouch;
    neck.position.set(.021*down+.054*side,.197+bob*.001-.077*down-.105*side,.011*side);
    gaze(look,lift+.045*run+.08*air,blink,tilt,content);
    // No vertex uploads while the camera or just the cat's head is moving.
    const still=!run&&!air&&!crouch&&!down;
    const swing=.39*run*sin(stride*.5)+flick;
    if(!still||!planted||lastSwing!==swing)curl(swing,air,run,down);
    lastSwing=swing;
    if(!still||!planted){
      const state={stride,run,air,crouch,speed,jumpPhase,down,side,kick};
      for(const step of legs)step(state,bob);
    }
    if(down){
      spine.position.y-=lowestJoint(spine);
      const cheek=lowestJoint(neck);
      neck.position.y-=Math.min(cheek,side*(cheek-.002));
      neck.position.y+=.045*sin(PI*smoothstep(roll,.58,2.38))**2;
    }
    planted=still;
  }
  pose();
  return {root,pose,body,coat};
}
