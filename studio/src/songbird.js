import * as T from 'three';

// Cross sections are in centimetres, with the bill towards +X. Each moving
// part is a single indexed mesh, including the markings and individual quills.
const pigments=new Map();
function ink(hex){
  if(!pigments.has(hex))pigments.set(hex,new T.Color(hex));
  return pigments.get(hex);
}
const blend=(a,b,t)=>ink(a).clone().lerp(ink(b),T.MathUtils.clamp(t,0,1));
const {sin,cos,PI}=Math;

function part(material,draw){
  const pos=[],rgb=[],faces=[];
  function rings(rows,n,point){
    let start=pos.length/3;
    for(let i=0;i<rows.length;i++){
      for(let j=0;j<n;j++){
        const a=2*PI*j/n;
        const [x,y,z,c]=point(rows[i],sin(a),cos(a),i);
        pos.push(x,y,z);
        const color=c.isColor?c:ink(c);
        rgb.push(color.r,color.g,color.b);
        if(!i)continue;
        const u=start+j,v=start+(j+1)%n;
        faces.push(u-n,u,v, u-n,v,v-n);
      }
      start+=n;
    }
  }
  // The spine of each section follows the centre of the back or throat.
  function form(rows,n,shade,vertical=false){
    rings(rows,n,([p,c,r,d,offset=0],s,k,i)=>{
      const x=vertical?c-r*s:p,y=vertical?p:c+r*s;
      return [x,y,offset+k*d,shade(x,y,k*d,s,i)];
    });
  }
  function bead(x,y,z,w,h,d,color,yaw=0){
    const cosY=cos(yaw),sinY=sin(yaw);
    rings([-.5,-.36,-.18,0,.18,.36,.5],12,(a,s,k)=>{
      const u=w*sin(PI*a),v=d*k*cos(PI*a);
      return [x+u*cosY+v*sinY,y+h*s*cos(PI*a),z+v*cosY-u*sinY,color];
    });
  }
  // A tapered curved vane. Wing feathers lie along the flanks, tail
  // feathers lie flat. The pale outer edge separates overlapping primaries.
  function feather(from,to,width,c,tail=false,cover=false){
    const a=new T.Vector3(...from),axis=new T.Vector3(...to).sub(a);
    const normal=tail?new T.Vector3(0,1,0):new T.Vector3(0,0,1);
    const cross=normal.clone().cross(axis).normalize();
    normal.crossVectors(axis,cross).normalize();
    rings([[0,.3],[.35,.99],[.68,1],[.91,.66],[1,.015]],7,([t,r],s,k)=>{
      const p=a.clone().addScaledVector(axis,t)
        .addScaledVector(cross,width*s*r)
        .addScaledVector(normal,width*(.14*k*r+.26*sin(PI*t)));
      if(cover)p.z+=8-.02*(p.x-1.2)**2-.057*(p.y-15)**2;
      const col=ink(c).clone().multiplyScalar(.66+.39*t+.22*k);
      if(s>.94||t>.98)col.lerp(ink(0xaac8d8),.17);
      return [p.x,p.y,p.z,col];
    });
  }
  function leg(path){
    // Taper the tarsus, toes and hooked claw tips along the same path.
    rings(path,7,([x,y,z,r,c],s,k,i)=>{
      const p=path[Math.max(i-1,0)],q=path[Math.min(i+1,path.length-1)];
      const angle=Math.atan2(q[1]-p[1],q[0]-p[0]);
      return [x-r*s*sin(angle),y+r*s*cos(angle),z+k*r,c];
    });
  }
  draw({form,bead,feather,leg});
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return new T.Mesh(geometry,material);
}

function torso({form,feather}){
  form([
    [-14,11,.04,.04],[-12,11.2,1.45,2.7],[-10,11.6,2.95,4.4],
    [-7,12.55,4.85,5.4],[-4,13.2,6.6,6.45],[0,13.8,7.9,7.1],
    [4,14.55,8.2,7.2],[6.7,14.9,7.55,6.7],[9,15.25,6.15,5.7],
    [11,15.55,4.2,4.05],[12,15.6,2.2,2.1],[12.32,15.65,.03,.03]
  ],28,(x,y,z,s)=>{
    const blue=blend(0x385773,0x659dbb,s);
    const breast=blend(0xbc4b21,0xff9b4a,(y-8)/8);
    const belly=blend(0xe5dac1,0xfff7e1,(x+6)/9);
    belly.lerp(breast,T.MathUtils.smoothstep(.66*x+y,9,13));
    return belly.lerp(blue,T.MathUtils.smoothstep(y-.78*x,10,15));
  });
  for(let i=-3;i<=3;i++){
    const d=Math.abs(i);
    feather([-8,11.65-.16*d,i*.56],[-24+.58*d,7.1-.19*d,i*1.07],
      1.06,[0x365f82,0x2d4a66,0x244057,0x213449][d],true);
  }
}

function crown({form,bead}){
  form([
    [15.3,5.5,.4,.4],[17,6.1,5.15,4.85],[18.6,6.5,6.15,5.62],
    [20.6,6.8,6.35,5.87],[22.3,6.9,6.55,5.91],[23.7,6.9,6.25,5.52],
    [25,6.8,5.55,4.94],[26.4,6.63,4.32,3.97],[27.35,6.6,2.7,2.6],
    [27.82,6.6,1.3,1.27],[27.96,6.6,.04,.04]
  ],32,(x,y,z)=>{
    const throat=blend(0xe46227,0xffac60,(x-8)*.22);
    const cap=blend(0x35566f,0x5c9ac5,(y-22)/5);
    const mask=Math.abs(y-22.45+.095*(x-9));
    cap.lerp(ink(0x152637),T.MathUtils.smoothstep(x,4,9)*(1-T.MathUtils.smoothstep(mask,.4,2.2)));
    return throat.lerp(cap,T.MathUtils.smoothstep(y-.68*x,11.2,14.6));
  },true);
  form([
    [11.5,22,1.05,1.57],[13.5,22.1,1.02,1.47],[15.2,22,.72,1.02],
    [17,21.78,.37,.48],[17.85,21.45,.05,.04]
  ],12,(x,y,z,s)=>s<0?0x201d20:0x414144);
  for(const side of [-1,1])bead(13.95,22.47,side*1.11,.38,.16,.14,0x17171a);
}

function wing({form,feather}){
  // Long primaries below two rows of shorter, brighter coverts.
  for(let i=0;i<7;i++){
    feather([-.3,12.8+i*.66,6.55],[-16.45+i*.72,9.6+i*.78,3.5+i*.29],
      1.12,[0x1f3349,0x273f5c,0x2d4969,0x365571,0x426988,0x49779a,0x406a88][i]);
  }
  form([
    [-11,12.3,.05,.05,4.9],[-8,13.8,1.86,.63,5.45],[-5,14.5,2.92,1.16,6.04],
    [-1,14.9,3.83,1.57,6.36],[1.8,15.3,3.6,1.49,6.53],[4,15.6,2.2,1.1,6.19],[4.9,15.8,.04,.04,5.86]
  ],14,(x,y)=>blend(0x274b72,0x619ec4,(y-11)/8));
  for(let i=0;i<6;i++){
    feather([.7,13.65+i*.69,-.24],[-8.65+i*.77,11.72+i,.025*i],.74,0x447195,false,true);
    feather([3.6,14+i*.56,-.29],[-4.94+i*.65,12.15+i*1.01,.25+.02*i],.83,0x578eb1,false,true);
  }
}

export function makeSongbird(){
  const root=new T.Group(),unit=new T.Group();
  unit.scale.setScalar(.01);
  root.add(unit);
  const plumage=new T.MeshStandardMaterial({vertexColors:true,roughness:.76});
  const gloss=new T.MeshStandardMaterial({vertexColors:true,roughness:.29});
  // Absolute rest coordinates make it possible to place the bill hinge,
  // neck and wing roots independently of the perched silhouette.
  function joint(parent,x,y,z,mesh){
    const pivot=new T.Group();
    pivot.position.set(x,y,z);
    mesh.position.set(-x,-y,-z);
    pivot.add(mesh);
    parent.add(pivot);
    return pivot;
  }
  const body=part(plumage,torso);
  const chest=joint(unit,0,8,0,body);
  const head=part(plumage,crown);
  const neck=joint(body,5.4,19,0,head);
  const jaw=joint(head,12,21.45,0,part(plumage,({form})=>{
    form([[11.7,21.35,.5,1.5],[13.6,21.27,.62,1.35],[15.9,21.31,.39,.75],[17.6,21.39,.03,.03]],
      10,(x,y,z,s)=>s>.15?0xf4a74c:0x342e2d);
  }));
  const eyes=joint(head,0,23.1,0,part(gloss,({bead})=>{
    for(const side of [-1,1]){
      bead(9.55,23.1,5.11*side,1.16,1.1,.33,0xcbbca6,.41*side);
      bead(9.61,23.1,5.24*side,1.03,.99,.45,0x100f12,.41*side);
      bead(9.99,23.42,5.48*side,.21,.21,.16,0xfffcf6);
    }
  }));
  const feet=joint(unit,0,8,0,part(plumage,({bead,leg})=>{
    const dark=0x4f3930,light=0x91623e;
    for(const side of [-1,1]){
      // The hocks stand wider than the claws gripping the narrow twig.
      const z=.85*side,x0=.08*side;
      leg([[.34+x0,8.7,side*2.6,.71,dark],[x0-1,4.3,z*1.84,.37,light],
        [x0-1.05,3.9,z*1.75,.46,dark],[x0,.44,z,.31,light]]);
      bead(x0,.41,z,.62,.41,.54,light);
      for(const toe of [-1,0,1,2]){
        const x=toe===2?-2.48:toe===0?3.72:2.72,d=toe===2?0:toe*1.05;
        leg([[x0,.4,z,.25,dark],[x0+.56*x,.27,z+.54*d,.26,light],
          [x0+.83*x,.39,z+d,.2,dark],[x0+x,.04,z+d,.035,0x2d2624]]);
      }
    }
  }));
  const folded=part(plumage,wing);
  const wings=[1,-1].map(side=>{
    const mirror=new T.Group();
    mirror.scale.z=side;
    body.add(mirror);
    const shoulder=new T.Group(),spread=new T.Group();
    shoulder.position.set(1,16,5.5);
    mirror.add(shoulder);
    shoulder.add(spread);
    const wing=side===1?folded:folded.clone();
    wing.position.copy(shoulder.position).negate();
    spread.add(wing);
    return {shoulder,spread};
  });
  function pose({chirp=0,air=0,flap=0,look=0,blink=0,tilt=0}={}){
    chest.rotation.z=.074*chirp-.38*air;
    neck.rotation.set(tilt,look,.16*chirp+.19*air,'YZX');
    jaw.rotation.z=-.43*chirp;
    eyes.scale.y=1-.96*blink;
    feet.rotation.z=-1.14*air;
    for(const {shoulder,spread} of wings){
      shoulder.rotation.set(-.82*air*sin(flap),0,0);
      spread.rotation.set(air*1.52,air*1.49,0,'YXZ');
    }
  }
  pose();
  return {root,pose};
}
