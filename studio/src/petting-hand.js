import * as T from 'three';

const {PI,sin,cos,abs,sign}=Math;
const skin=0xf5d2bf,blush=0xeec1b2,gold=0xf1c578,navy=0x102d43,teal=0x205560;

// Millimetres, +Z towards the wrist. Share one mesh per surface finish.
function surface(root,roughness,metalness=0){
  const points=[],colors=[],indices=[],color=new T.Color();
  function band(rows,segments,vertex,closed=true,skip){
    const start=points.length/3;
    rows.forEach((row,j)=>{
      for(let i=0;i<segments;i++){
        const [x,y,z,tint]=vertex(row,i/(closed?segments:segments-1),j);
        points.push(x*.001,y*.001,z*.001);
        color.setHex(tint);
        colors.push(color.r,color.g,color.b);
        if(j&&(closed||i<segments-1)&&!skip?.(i,j)){
          const a=start+j*segments+i,b=start+j*segments+(i+1)%segments;
          indices.push(a-segments,b-segments,a,b-segments,b,a);
        }
      }
    });
  }
  function finish(stitch=false){
    // Weld shared edges before calculating the normals at each finger web.
    if(stitch){
      const unique=new Map(),map=[];
      for(let i=0;i<points.length;i+=3){
        const key=points.slice(i,i+3).map(c=>Math.round(c*1e6)).join();
        if(!unique.has(key))unique.set(key,i/3);
        map.push(unique.get(key));
      }
      let n=0;
      for(let i=0;i<indices.length;i+=3){
        const a=map[indices[i]],b=map[indices[i+1]],c=map[indices[i+2]];
        if(a===b||b===c||a===c)continue;
        indices[n++]=a;indices[n++]=b;indices[n++]=c;
      }
      indices.length=n;
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setIndex(indices);g.computeVertexNormals();
    const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness,metalness}));
    mesh.raycast=()=>{};
    mesh.receiveShadow=true;
    root.add(mesh);
    return g;
  }
  return {band,finish};
}

function fingers(hand,nails){
  const rim=[],roots=[];
  const {lerp}=T.MathUtils;
  // Each row follows the bent phalanges from fingertip to knuckle.
  const profile=[
    [-8,6,0,0,blush],[-7,6,3.4,3],[-5,6.5,5.5,5],[-2,7.3,6.7,6.8],
    [1,8,7.1,7.8],[5,9.7,7.4,8],[9,12,7.5,7.6],[13,14,7.5,7.3],
    [16,15.6,7.9,8,blush],[18,16.7,7.8,7.7],[22,19,7.5,7.6],
    [30,23,8,8],[35,25,8.7,8.7],[38,26,9,9.2,blush],[41,27,8.7,8.9],
    [47,29,8.5,8.5]
  ];
  function digit(x,z,angle,length,width,lift,thumb=false){
    const ca=cos(angle),sa=sin(angle);
    const rows=thumb?[...profile.slice(0,9),[21,18,8,8.4],[30,23,8.6,9]]:profile;
    function point([s,h,r,d],a,offset,tint){
      const u=(r*width+offset)*cos(a),v=(d*width+offset)*sin(a);
      return [x+ca*u+sa*s*length,h*width+lift+v,z-sa*u+ca*s*length,tint];
    }
    const count=thumb?24:20;
    const rings=rows.map(row=>Array.from({length:count},(_,i)=>{
      const a=i*2*PI/count;
      const shade=abs(cos(a))>.82&&row[0]>8?0xeec3b2:row[4]||skin;
      return point(row,a,0,shade);
    }));
    if(thumb){
      const prev=rings.at(-1);
      for(const t of [.29,.57,.82,1])rings.push(rim.map(([x,y,z],i)=>[
        lerp(prev[i][0],x,t)-1.5*sin(t*PI),lerp(prev[i][1],y,t),
        lerp(prev[i][2],z,t),skin
      ]));
    }else{
      // The three edge vertices of neighbouring roots are shared.
      const [left,right]=[[-30,-10],[-10,10],[10,28],[28,44]][roots.length];
      const base=Array.from({length:20},(_,i)=>{
        const a=i*PI/10,side=abs(cos(a))>.93;
        const px=lerp(left,right,(1+(side?sign(cos(a)):cos(a)))*.5);
        return [px,36+sin(a)*(side?13:10),72+.004*px*px,side?0xe4b4a5:skin];
      });
      roots.push(base);
      const prev=rings.at(-1);
      for(const t of [.46,.79,1])rings.push(base.map((v,i)=>[
        lerp(prev[i][0],v[0],t),lerp(prev[i][1],v[1],t),lerp(prev[i][2],v[2],t),
        t===1?v[3]:prev[i][3]
      ]));
    }
    hand.band(rings,count,(row,t)=>row[Math.round(t*count)]);
    // Keep the nail bed on the same surface as the distal joint.
    const widths=[.24,.76,.81,.78,.7,.35];
    nails.band(rows.slice(2,8),11,(row,t,j)=>point(row,
      PI/2+(thumb ? .96 : 0)+(2*t-1)*widths[j],.39+.27*sin(t*PI),
      j<2?0xffeed9:j===5?0xf9d4c4:0xeeb4ac),false);
  }
  digit(-22,6,.025,.94,1,.45);
  digit(-1,0,.009,1,1.04,0);
  digit(19,6,-.006,.99,.955,1.3);
  digit(39,23,-.057,.84,.845,2.5);

  // Trace a single loop around the four roots. The next rings round off
  // the webs, raise the knuckles and taper down to the wrist.
  const border=[];
  for(let k=3;k>=0;k--)border.push(...roots[k].slice(k===3?0:2,k===0?11:10));
  for(let k=0;k<4;k++)border.push(...roots[k].slice(k===0?11:12));
  const palm=[border];
  for(const [z,x,y,r,h] of [
    [81,7,37,37.2,11.5],[88,7,38,38,12.3],[97,7,39,38,13],
    [105,6,40,38,14],[116,5,41,38,15],[129,5,42,38,16],
    [139,6,44,36,16.8],[149,8,46,34,17.4],[163,11,49,31,18],[177,14,51,30,19]
  ])palm.push(border.map(([px,py,pz],i)=>{
    const a=i*2*PI/68,u=cos(a),v=sin(a);
    const edge=sign(v)*abs(v)**.55;
    const blend=z===81 ? .56 : z===88 ? .85 : 1;
    const arch=Math.max(0,v)*cos((px+1)*.33)*Math.exp(-(((z-84)/31)**2));
    return [lerp(px,x+r*u,blend),lerp(py,y+h*edge,blend)+arch,
      z+(pz-72)*(1-blend),z===177?0xe6bcad:skin];
  }));

  // The thumb shares the complete rim of an opening in the palm.
  for(let i=34;i>=30;i--)rim.push(palm[3][i]);
  for(let j=4;j<=7;j++)rim.push(palm[j][30]);
  for(let i=31;i<=38;i++)rim.push(palm[7][i]);
  for(let j=6;j>=3;j--)rim.push(palm[j][38]);
  for(let i=37;i>=35;i--)rim.push(palm[3][i]);
  digit(-64,63,.59,1,1.18,-.1,true);
  hand.band(palm,68,(row,t)=>row[Math.round(t*68)],true,(i,j)=>i>=30&&i<38&&j>3&&j<=7);
  return palm.at(-1);
}

function sleeve(cloth,thread,wrist){
  const ring=([z,r,h,color,fold=0],t)=>{
    const a=t*2*PI,d=z-177;
    const dr=fold*(sin(a*8+z*.021)+.48*cos(a*13-z*.04));
    const bend=d*(.2+.13*(1-Math.exp(-d/120)));
    return [14+bend+(r+dr)*cos(a),51+.117*d+(h+dr)*sin(a),z,color];
  };
  cloth.band([wrist,[178,34,23,0xfff1d7],[181,35,24,0xfff1d7],[182,38,27,navy]],
    68,(row,t,i)=>i?ring(row,t):[...row[Math.round(t*68)].slice(0,3),0xfff1d7]);
  // Weave both the gold edging and diamond pattern into the cuff surface
  // itself. Each strip shares boundaries instead of stacking coplanar meshes.
  const rows=[[182,38,27,navy],[183,38,27,gold],[185,38,27,gold],[186,38,27,navy]];
  for(const side of [-1,1])for(const offset of [-1.15,-.52,.52,1.15]){
    rows.push([196+offset,39,28,abs(offset)<1?gold:navy,side]);
  }
  rows.push([206,40,29,navy],[206.7,40,29,gold],[208.5,40,29,gold],[209,40,29,navy]);
  thread.band(rows,68,([z,r,h,color,side],t)=>{
    const d=side?side*(1.4+abs((t*17)%1-.5)*12):0;
    return ring([z+d,r,h,color],t);
  });
  cloth.band([
    [209,40,29,navy],[211,39,29,navy],[214,47,36,teal,1.1],
    [224,51,41,teal,2.5],[238,50,40,teal,3],[250,46,39,navy,1.5],
    [267,53,44,teal,3],[320,54,51,teal,2.4],[418,63,61,teal,3],
    [610,78,69,teal,4],[910,90,75,teal,3]
  ],68,ring);
}

export function makePettingHand(){
  const root=new T.Group(),hand=surface(root,.61),nails=surface(root,.36);
  const cloth=surface(root,.5,.1),thread=surface(root,.29,.4);
  sleeve(cloth,thread,fingers(hand,nails));
  hand.finish(true);
  for(const part of [nails,cloth,thread])part.finish();
  root.visible=false;
  const back=new T.Vector3();
  function pose(camera,contact,reach,stroke=0){
    root.visible=reach>0;
    if(!root.visible)return;
    back.setFromMatrixColumn(camera.matrixWorld,2);
    const yaw=Math.atan2(back.x,back.z)+.43+.115*stroke;
    const away=1-reach;
    root.rotation.set(.035*away-.025-.086*stroke,yaw,-.038+.063*stroke,'YXZ');
    root.position.copy(contact);
    const pull=away*camera.position.distanceTo(contact)*1.08;
    root.position.x+=sin(yaw)*pull;
    root.position.z+=cos(yaw)*pull;
    root.position.y+=.08*away+.038*sin(reach*PI);
  }
  return {root,pose};
}
