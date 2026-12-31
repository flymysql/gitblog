import * as T from 'three';

const {sin,cos,PI}=Math;
const {smoothstep}=T.MathUtils;

// The crown is the narrow patch between the ear rims. Weight the surface
// sampler as well as the length so the down stays dense at room distance.
const crown=(y,z)=>smoothstep(y,.009,.094)*(1-smoothstep(Math.abs(z),.047,.095));

// Tapered strands grow out of the mesh itself. Each instance supplies a
// follicle, direction and length. Only the small joint arrays change as the
// cat moves. Ribbons face the viewer, keeping fine tips visible in profile.
const strandHeader=`
  attribute vec2 ribbon;
  attribute vec3 follicle;
  attribute vec3 outward;
  attribute vec4 comb;
  uniform vec4 rings[29];
`;
const fixedNormal=`
  vec3 root=follicle;
  vec3 objectNormal=outward;
  vec3 flow=comb.xyz;
`;
const movingNormal=`
  int j=int(follicle.y);
  vec4 bone=mix(rings[j],rings[j+1],fract(follicle.y));
  float c=cos(bone.w),s=sin(bone.w);
  mat3 frame=mat3(c,s,0., -s,c,0., 0.,0.,1.);
  vec3 root=bone.xyz+frame*vec3(follicle.x,0.,follicle.z);
  vec3 objectNormal=frame*outward;
  vec3 flow=frame*comb.xyz;
`;
const strandPosition=`
  float t=ribbon.y;
  vec3 view=normalize((cameraPosition-(modelMatrix*vec4(root,1.)).xyz)*mat3(modelMatrix));
  vec3 tangent=normalize(objectNormal*.85+flow);
  vec3 side=normalize(cross(tangent,view)+vec3(.00001));
  float len=abs(comb.w);
  float press=1.-.96*handShade((modelMatrix*vec4(root,1.)).xyz);
  float width=min(.00126,len*.073)*(.82+.28*abs(flow.y));
  vec3 transformed=root-objectNormal*.001
    +press*len*t*normalize(objectNormal*(1.14-.59*t)+flow)
    +side*ribbon.x*width;
  // Keep the underside tucked against the floor when the cat rolls over.
  vec3 world=(modelMatrix*vec4(transformed,1.)).xyz;
  transformed+=max(.0007-world.y,0.)*(vec3(0.,1.,0.)*mat3(modelMatrix));
  brightness=(.79+.33*t)*(.91+.15*fract(len*7133.));
`;
const common=`
  uniform vec3 finger;
  uniform vec3 palm;
  varying float brightness;
  varying float contactShade;
  float handShade(vec3 world){
    vec3 a=world-finger,b=palm-finger;
    float t=clamp(dot(a,b)/max(.00001,dot(b,b)),0.,1.);
    return 1.-smoothstep(.016,.088,length(a-t*b));
  }
`;

export function kittenCoat(){
  const finger=new T.Vector3(0,-2,0),palm=finger.clone(),layers=[];
  let seed=1789;
  const random=()=>((seed=1664525*seed+1013904223>>>0)/4294967296);
  const jitter=()=>random()-.5;
  function material(joints,base=false){
    const m=new T.MeshStandardMaterial({roughness:.94,vertexColors:base});
    m.customProgramCacheKey=()=>base?'cat-base':joints?'cat-tuft':'cat-strand';
    m.onBeforeCompile=shader=>{
      shader.uniforms.finger={value:finger};
      shader.uniforms.palm={value:palm};
      if(joints)shader.uniforms.rings={value:Array.from({length:29},(_,i)=>joints[i]||joints.at(-1))};
      let vs=shader.vertexShader;
      if(!base)vs=vs.replace('#include <beginnormal_vertex>',joints?movingNormal:fixedNormal);
      shader.vertexShader=common+(base?'':strandHeader)+vs.replace('#include <begin_vertex>',
        (base?'#include <begin_vertex>\n brightness=.775;':strandPosition)+`
          vec3 coatPoint=(modelMatrix*vec4(transformed,1.)).xyz;
          contactShade=handShade(coatPoint);
          brightness*=.78+.22*smoothstep(0.,.077,coatPoint.y);
        `);
      shader.fragmentShader='varying float brightness; varying float contactShade;\n'+
        shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          diffuseColor.rgb*=brightness*(1.-vec3(.32,.39,.43)*contactShade);
        `);
    };
    return m;
  }
  const skin=material(null,true),strands=material(null);
  function layer(mesh,n,joints,sample,face=false){
    const g=new T.InstancedBufferGeometry();
    const roots=new Float32Array(n*3),normals=new Float32Array(n*3),combs=new Float32Array(n*4);
    const root=new T.Vector3(),normal=new T.Vector3(),flow=new T.Vector3();
    let count=0;
    for(let i=0;i<n;i++){
      const length=sample(root,normal,flow);
      if(!length)continue;
      root.toArray(roots,3*count);
      normal.normalize().toArray(normals,3*count);
      flow.toArray(combs,4*count);
      combs[4*count+3]=length*(.68+.59*random());
      count++;
    }
    g.setAttribute('follicle',new T.InstancedBufferAttribute(roots,3));
    g.setAttribute('outward',new T.InstancedBufferAttribute(normals,3));
    g.setAttribute('comb',new T.InstancedBufferAttribute(combs,4));
    g.setAttribute('ribbon',new T.Float32BufferAttribute([-1,0,1,0,-.53,.55,.53,.55,0,1],2));
    const center=joints&&joints.length<29 ? .18 : 0;
    g.setAttribute('position',new T.Float32BufferAttribute(Array(5).fill([0,center,0]).flat(),3));
    g.setIndex([0,1,2,2,1,3,2,3,4]);
    const hairs=new T.Mesh(g,joints?material(joints):strands);
    hairs.frustumCulled=false;
    hairs.receiveShadow=true;
    hairs.raycast=()=>{};
    g.instanceCount=count;
    layers.push({g,count,face});
    mesh.add(hairs);
  }
  function brush(mesh,face){
    const g=mesh.geometry;
    const ids=g.index.array,{position,normal,color}=g.attributes;
    const sum=[],a=new T.Vector3(),b=a.clone(),c=a.clone(),tri=new T.Triangle(a,b,c);
    let area=0;
    for(let i=0;i<ids.length;i+=3){
      tri.setFromAttributeAndIndices(position,ids[i],ids[i+1],ids[i+2]);
      const tuft=face?crown((a.y+b.y+c.y)/3,(a.z+b.z+c.z)/3):0;
      area+=tri.getArea()*(1+3.5*tuft);
      sum.push(area);
    }
    function interpolate(attribute,k,u,v,result){
      a.fromBufferAttribute(attribute,ids[k]);
      b.fromBufferAttribute(attribute,ids[k+1]);
      c.fromBufferAttribute(attribute,ids[k+2]);
      result.copy(a).multiplyScalar(1-u-v).addScaledVector(b,u).addScaledVector(c,v);
    }
    layer(mesh,31500,null,(p,n,f)=>{
      const r=area*random();
      let lo=0,hi=sum.length-1;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if(sum[mid]<r)lo=mid+1;else hi=mid;
      }
      const k=lo*3,u=Math.sqrt(random()),v=u*random();
      interpolate(position,k,u-v,v,p);
      interpolate(normal,k,u-v,v,n);
      const {x,y,z}=p;
      if(face){
        // Exclude the inner ears, eyes, nose, and whisker pads. Comb the
        // cheeks outwards and the short fur on the brow towards the ears.
        const w=Math.abs(z);
        if(color.getY(ids[k])<.84&&x<.04)return 0;
        const cheek=smoothstep(w,.05,.107);
        const brow=smoothstep(y,-.006,.061);
        const socket=Math.hypot(w-.048,y+.003);
        const open=x<.025?1:Math.max(cheek,brow)*smoothstep(socket,.026,.044);
        if(!open)return 0;
        const tuft=crown(y,z);
        // Neighbouring locks sweep back together, with a few longer tips
        // along the centre line. Keep wisps out of the pink ear bowls.
        const wave=sin(193*z+4*sin(37*x))+sin(147*x-90*z);
        f.set(-.69+jitter()*.62-.27*tuft,y>.006 ? .69+.18*tuft*wave : -.83,
          9*z+jitter()*.77+tuft*(.18*wave-5*z));
        const short=(.011+.013*cheek)*(1-.63*smoothstep(y,.085,.113));
        return T.MathUtils.lerp(short,.025+.003*wave,tuft)*open;
      }
      const ruff=smoothstep(x,.053,.16);
      f.set(-.94+ruff*.85+jitter()*.65,-.24-.94*ruff+jitter()*.73,z*3+jitter()*.65);
      return .022+.009*ruff+.003*sin(112*x+51*z);
    },face);
  }
  function tube(mesh,rows){
    const tail=rows.length===29;
    const joints=rows.map(()=>new T.Vector4());
    layer(mesh,tail?8900:3200,joints,(p,n,f)=>{
      const t=random()*(rows.length-1),j=Math.floor(t),a=random()*PI*2;
      const size=k=>T.MathUtils.lerp(rows[j][k],rows[j+1][k],t-j)*.001;
      p.set(-cos(a)*size(3),t,sin(a)*size(4));
      n.set(-cos(a),0,sin(a));
      f.set(jitter()*.8,tail ? .93 : -.8,jitter()*.8);
      return tail ? .032-.015*smoothstep(t,23,28) : .014;
    });
    return (j,x,y,z,angle)=>joints[j].set(x*.001,y*.001,z*.001,angle);
  }
  return {skin,brush,tube,
    touch(arm){
      if(!arm){finger.set(0,-2,0);palm.copy(finger);return}
      finger.set(0,.006,.012).applyMatrix4(arm.matrixWorld);
      palm.set(0,.026,.125).applyMatrix4(arm.matrixWorld);
    },
    detail(close,distance=Infinity){
      const head=.23+.59*(1-smoothstep(distance,1.1,2.6));
      for(const {g,count,face} of layers)g.instanceCount=close?count:Math.ceil(count*(face?head:.23));
    }};
}
