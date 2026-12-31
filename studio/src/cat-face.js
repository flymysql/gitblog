import * as T from 'three';

const {abs,cos,sin,PI,sqrt,max,exp}=Math;
const {lerp,clamp}=T.MathUtils;
const white=0xffffff,ink=0x392532;
const sides=[-1,1];

// Sections are measured in mm around the head pivot. Keep the coat, nose
// and eyes in three batches, even for the small hairs and catchlights.
function surface(parent,material,draw){
  const vertices=[],colors=[],indices=[],tint=new T.Color();
  function rings(count,n,point){
    const base=vertices.length/3;
    for(let j=0;j<count;j++){
      for(let i=0;i<n;i++){
        const [x,y,z,color]=point(j,i*2*PI/n);
        vertices.push(.001*x,.001*y,.001*z);
        tint.set(color);
        colors.push(tint.r,tint.g,tint.b);
        if(j){
          const k=base+j*n+i,l=base+j*n+(i+1)%n;
          indices.push(k-n,k,l-n,l-n,k,l);
        }
      }
    }
  }
  function strand(path,color,n=6){
    const tangent=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3();
    rings(path.length,n,(j,a)=>{
      const [x,y,z,r]=path[j];
      if(!a){
        const p=path[j-1]||path[j],q=path[j+1]||path[j];
        tangent.set(q[0]-p[0],q[1]-p[1],q[2]-p[2]).normalize();
        u.set(1,0,0).cross(tangent).normalize();
        v.crossVectors(u,tangent);
      }
      const l=r*cos(a),m=r*sin(a);
      return [x+u.x*l+v.x*m,y+u.y*l+v.y*m,z+u.z*l+v.z*m,color];
    });
  }
  draw(rings,strand);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  if(!material.isMeshBasicMaterial)geometry.computeVertexNormals();
  const mesh=new T.Mesh(geometry,material);
  parent.add(mesh);
  return mesh;
}

const bump=(u,v)=>exp(-u*u-v*v);
const cheekWidth=y=>116+14*bump((y+28)/41,0);
const depth=(y,z)=>sqrt(max(0,1-((y-11)/100)**2-(z/cheekWidth(y))**2));
// A continuous surface from brow to chin. Reuse the profile below to seat
// the eyes in shallow sockets and follow the lobes of the muzzle exactly.
function faceX(y,z){
  const w=abs(z),d=depth(y,z);
  return 8+96*d+Math.min(1,d*2)*(
    -7*bump((y+4)/24,(w-49)/29)
    +11*bump((y+23)/24,z/16)
    +23*bump((y+40)/19,(w-19)/24)
    +29*bump((y+65)/17,z/44)
    +8*bump((y+33)/28,(w-68)/36));
}

function coat(rings,strand){
  const tint=new T.Color(),blush=new T.Color(0xffbcb0),shadow=new T.Color(0xc5b8b6);
  rings(43,72,(i,a)=>{
    const phi=PI*(i/42-.5),y=11+100*sin(phi),z=cheekWidth(y)*cos(phi)*sin(a);
    if(cos(a)<0)return [8+99*cos(phi)*cos(a),y,z,white];
    const w=abs(z);
    tint.set(white).lerp(shadow,.68*bump((y+3)/22,(w-48)/28))
      .lerp(blush,.77*bump((y+32)/15,(w-72)/24));
    return [faceX(y,z),y,z,tint];
  });
  // A shallow concave pinna inside a rolled white rim.
  const rim=[[28,53,42,44],[47,62,39,43],[63,70,35,42],[79,79,29,38],
    [96,87,23,33],[117,96,18,26],[133,101,14,19],[146,105,10,13],
    [153,106,7,8],[156,106,4,5],[157,106,0,0]];
  const pink=new T.Color(0xffb6b3),rose=new T.Color(0xd78183);
  for(const s of sides){
    rings(rim.length,28,(j,a)=>{
      const [y,c,r,w]=rim[j],f=cos(a),z=sin(a);
      const bowl=clamp((f-.55)*2.9,0,1)*clamp((153-y)/18,0,1);
      const x=-6-.15*(y-58)+r*f-s*z*w*.32-17*bowl;
      tint.set(white).lerp(pink,bowl).lerp(rose,bowl*clamp((122-y)/66,0,.82));
      return [x,y,c*s+w*z,tint];
    });
    for(let i=0;i<7;i++){
      const y=67+6*i,z=s*(45+3.6*i),x=30-2.8*i;
      strand([[x-6,y-4,z,0],[x,y,z,3],[x-3,y+5,z+s*6,1.5],
        [x-10,y+13+(i%3)*3,z+s*(13+i%2*5),0]],0xfff8f5);
    }
  }
}

function details(rings,strand){
  const nose=[[121,-35,0,0,0xb44c62],[121,-33,3,4,0xc65b69],
    [120,-28,5,10,0xee8493],[119,-23,6,13,0xff9ba6],
    [118,-20,4,11,0xffb3ba],[116,-19,0,0,0xffc4c2]];
  rings(nose.length,20,(i,a)=>{
    const [x,y,r,w,c]=nose[i];
    return [x+r*cos(a),y,w*sin(a),c];
  });
  strand([[122,-31,0,.9],[faceX(-38,0)+1,-38,0,1.35],[faceX(-44,0)+1,-44,0,1.5]],ink);
  for(const s of sides){
    strand([[122,-25,10*s,.3],[123.6,-25,8*s,1.45],[124,-27,6*s,.95],[124,-28,5*s,0]],0x913d51);
    strand(Array.from({length:13},(_,i)=>{
      const t=i/12,y=-43-6*sin(PI*t)-t*2,z=26*t*s;
      return [faceX(y,z)+1.1,y,z,1.42*(1-t**4)];
    }),ink);
    for(let i=0;i<4;i++){
      const y=-34-5*i,z=s*(28+i%2*5),x=faceX(y,z);
      strand([[x,y-1,z,.4],[x+.4,y,z,1.35],[x,y+1,z,.4]],0xc5aba3);
      const whisker=[];
      for(let j=0;j<=8;j++){
        const t=j/8;
        whisker.push([x+1+26*t-73*t*t,y+(19-9*i)*t-21*t*t,z+s*(126-i*4)*t,.65*(1-t*t)]);
      }
      strand(whisker,0xfff8e8,5);
    }
  }
}

// Dark limbal ring, a blue iris with radial fibres, and window reflections.
// As the kitten blinks, close the two lids onto the same curved smile.
function eyes(skull){
  const closed=[],delay=[],tint=new T.Color(),rim=new T.Color(0x27638c),sky=new T.Color(0x86dff7);
  const eyes=surface(skull,new T.MeshBasicMaterial({vertexColors:true}),rings=>{
    for(const s of sides){
      function point(u,v,color,offset=0,liner=0){
        const middle=-3+3*u*s,ry=22*(1-.12*u*u);
        const y=middle+ry*v,z=48*s+24*u;
        const x=faceX(y,z)+1.6+max(0,1-u*u-v*v)*10+offset;
        const lid=-1-8*u*u+2*u*s+liner;
        const edge=middle+Math.sign(y-lid)*ry*sqrt(max(0,1-u*u));
        delay.push(liner?0:clamp(1-abs((y-lid)/(edge-lid||1)),0,.85));
        closed.push((faceX(lid,z)+1.7-offset*.45)*.001,lid*.001);
        return [x,y,z,color];
      }
      const bands=[0,.47,.68,.735,.76,.88,.955,.97,1,1.08];
      rings(bands.length,44,(i,a)=>{
        const r=bands[i],u=sin(a),v=cos(a);
        if(i<=3)tint.set(0x0b121e).lerp(rim,.31*max(0,v*r));
        else if(i>=7)tint.set(i===7?0x174362:0x221d2a);
        else tint.copy(rim).lerp(sky,.52-.45*v).multiplyScalar((i===4 ? .68 : 1)*(.89+.11*sin(17*a)));
        const lash=i===9 ? .065*v : 0;
        return point((r+lash)*u-.06*s*(1-r),(r+lash)*v+.09*(1-r),tint,0,i===9?2.3*v:0);
      });
      for(const [u,v,r] of [[.245,.38,.22],[-.27,-.21,.095]]){
        rings(2,16,(i,a)=>point(u+i*r*sin(a),v+i*r*cos(a),0xffffff,.9));
      }
    }
  });
  const p=eyes.geometry.attributes.position,open=p.array.slice();
  // Both lid poses fit the open box. This sphere also covers the slight
  // outward sweep at the corners without recalculating bounds per frame.
  eyes.geometry.computeBoundingBox();
  eyes.geometry.boundingSphere=eyes.geometry.boundingBox.getBoundingSphere(new T.Sphere());
  p.setUsage(T.DynamicDrawUsage);
  let previous=0;
  return value=>{
    if(previous===value)return;
    previous=value;
    // Cover the iris from the outside in, leaving the pupil round until
    // the lid reaches it. The catchlights go under the lid first.
    for(let i=0;i<p.count;i++){
      const t=max(0,(value-delay[i])/(1-delay[i]));
      p.setX(i,lerp(open[i*3],closed[i*2],value));
      p.setY(i,lerp(open[i*3+1],closed[i*2+1],t));
    }
    p.needsUpdate=true;
  };
}

export function makeCatFace(body,fur,gloss){
  const skull=surface(body,fur,coat);
  skull.position.set(.187,.093,0);
  surface(skull,gloss,details);
  const blinkEyes=eyes(skull);
  return (turn,lift,blink,tilt,content=0)=>{
    skull.rotation.set(tilt,turn,lift,'YZX');
    blinkEyes(clamp(max(blink,content),0,1));
  };
}
