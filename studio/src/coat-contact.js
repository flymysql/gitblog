import {Matrix4,Vector3} from 'three';

// Local height fields in the hand's frame. Compare the underside of every
// finger, thumb, wrist and cuff with the highest point of the moving cat.
// A single centre ray misses the pads when a paw curls under the thumb.
const pitch=.002,width=144,height=211;
function raster(mesh,transform,field,top){
  const {attributes:{position},index}=mesh.geometry;
  const m=transform.elements;
  const n=position.count;
  const points=position.array;
  if(vertices.length<n*3)vertices=new Float32Array(n*3);
  for(let i=0;i<n*3;i+=3){
    const x=points[i],y=points[i+1],z=points[i+2];
    vertices[i]=(m[0]*x+m[4]*y+m[8]*z+m[12])/pitch+width/2;
    vertices[i+1]=m[1]*x+m[5]*y+m[9]*z+m[13];
    vertices[i+2]=(m[2]*x+m[6]*y+m[10]*z+m[14])/pitch+8;
  }
  const ix=index.array;
  for(let i=0;i<ix.length;i+=3){
    const a=3*ix[i],b=3*ix[i+1],c=3*ix[i+2];
    const x=vertices[a],z=vertices[a+2],y=vertices[a+1];
    const bx=vertices[b],bz=vertices[b+2],cx=vertices[c],cz=vertices[c+2];
    const x0=Math.max(0,Math.ceil(Math.min(x,bx,cx))),x1=Math.min(width-1,Math.max(x,bx,cx));
    if(x0>x1)continue;
    const z0=Math.max(0,Math.ceil(Math.min(z,bz,cz))),z1=Math.min(height-1,Math.max(z,bz,cz));
    if(z0>z1)continue;
    const dx=bx-x,dz=bz-z,ex=cx-x,ez=cz-z,area=dx*ez-dz*ex;
    if(!area)continue;
    const dy=vertices[b+1]-y,ey=vertices[c+1]-y;
    for(let j=z0;j<=z1;j++)for(let k=x0;k<=x1;k++){
      const u=((k-x)*ez-(j-z)*ex)/area,v=(dx*(j-z)-dz*(k-x))/area;
      if(u<0||v<0||u+v>1)continue;
      const value=y+dy*u+ey*v,p=j*width+k;
      if(top?value>field[p]:value<field[p])field[p]=value;
    }
  }
}
let vertices=new Float32Array(0);

export function handContact(arm,cat){
  const bottom=new Float32Array(width*height).fill(Infinity);
  const surface=new Float32Array(bottom.length);
  const inverse=new Matrix4(),local=new Matrix4(),normal=new Vector3();
  // Finger bends are modelled in the resting mesh. Only the hand's world
  // transform changes during a stroke, so its lower envelope is reusable.
  arm.traverse(mesh=>{
    if(!mesh.isMesh)return;
    mesh.updateMatrix();
    raster(mesh,mesh.matrix,bottom,false);
  });
  const parts=[];
  cat.traverse(mesh=>{if(mesh.isMesh&&!mesh.geometry.isInstancedBufferGeometry)parts.push(mesh)});
  return ()=>{
    arm.updateMatrixWorld();
    inverse.copy(arm.matrixWorld).invert();
    surface.fill(-Infinity);
    for(const mesh of parts){
      raster(mesh,local.multiplyMatrices(inverse,mesh.matrixWorld),surface,true);
    }
    let depth=-Infinity;
    for(let i=0;i<surface.length;i++)depth=Math.max(depth,surface[i]-bottom[i]);
    if(depth>-.001){
      normal.setFromMatrixColumn(arm.matrixWorld,1);
      arm.position.addScaledVector(normal,depth+.001);
    }
    return depth;
  };
}
