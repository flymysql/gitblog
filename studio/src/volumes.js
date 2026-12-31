import * as T from 'three';
import {drawBinding} from './bindings.js';

// Read the three bays left to right from inside the room. Coordinates in this
// group are in metres, with +Z pointing from the spines towards the reader.
export const capacity=90;
export const bays=[-1.52,0,1.52];
const cell=524;
const size=352;
const rows=[1.88,1.44,1];
const layout=[
  ['face','pile','upright','pile'],['pile','face','pile','face'],['pile','upright','pile','face'],
  ['pile','face','pile','face'],['upright','pile','face','pile'],['face','pile','face','pile'],
  ['upright','pile','face','pile'],['face','pile','pile','upright'],['pile','face','upright','pile']
];

function jacket(ctx,post,index,n){
  const x=(index%n)*cell, y=Math.floor(index/n)*cell;
  ctx.save();ctx.translate(x+5,y+5);
  drawBinding(ctx,post,index,'cover');
  ctx.translate(505,0);ctx.rotate(Math.PI/2);
  drawBinding(ctx,post,index,'spine');
  ctx.restore();
  ctx.fillStyle='#c6ac7e';ctx.fillRect(x+389,y+6,9,510);
  for(let j=0;j<255;j++){
    ctx.fillStyle=['#fff0d1','#fbebcf','#e6d4ae','#fff1d5','#cdbf9d'][j*73%5];
    ctx.fillRect(x+390,y+7+2*j,7,1.65);
  }
}

// One indexed draw per volume. The curved cloth joint wraps around the
// sewn block. The separate boards overhang the edges of the pages.
function volume(index,n,levels,w,h,d){
  const verts=[],uv=[],tri=[],rgb=[];
  const px=(index%n)*cell+5,py=Math.floor(index/n)*cell+5;
  const rect=(a,b,c,e)=>[[a,e],[c,e],[c,b],[a,b]];
  const binding=rect(12,28,17,34);
  const paper=rect(387,6,390,506);
  function face(A,B,C,D,tex=binding,color=1){
    const k=verts.length/3;
    verts.push(...A,...B,...C,...D);
    tri.push(k,k+1,k+2,k,k+2,k+3);
    for(const [x,y] of tex){
      uv.push((x+px)/(n*cell),1-(y+py)/(levels*cell));
      rgb.push(color,color,color);
    }
  }
  function box(l,r,b,t,z0,z1,front,edge,ink){
    face([l,b,z1],[r,b,z1],[r,t,z1],[l,t,z1],front,ink);
    face([r,b,z0],[l,b,z0],[l,t,z0],[r,t,z0],binding,ink);
    face([r,b,z1],[r,b,z0],[r,t,z0],[r,t,z1],edge,ink);
    face([l,t,z1],[r,t,z1],[r,t,z0],[l,t,z0],edge,ink);
    face([l,b,z0],[r,b,z0],[r,b,z1],[l,b,z1],edge,ink);
  }
  const a=w/2,b=h/2,c=d/2;
  box(-a+.001,a-.004,-b+.004,b-.004,-c+.004,c-.004,paper,paper,.85);
  box(-a,a,-b,b,c-.004,c,rect(1,1,383,511),binding,1);
  box(-a,a,-b,b,-c,-c+.004,binding,binding,.72);
  const seam=(i,v)=>[-a-.0045*Math.sin(i*Math.PI/8),v*b,(i/4-1)*c];
  for(let i=0;i<8;i++){
    const u=394+i*13.75;
    face(seam(i,1),seam(i,-1),seam(i+1,-1),seam(i+1,1),[[u,1],[u,511],[u+13.75,511],[u+13.75,1]]);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.setIndex(tri);g.computeVertexNormals();g.computeBoundingSphere();return g;
}

export function shelve(posts){
  const root=new T.Group();
  root.position.set(-4.2,0,2.12);
  root.rotation.y=Math.PI/2;
  const n=Math.ceil(Math.sqrt(Math.max(1,posts.length))),levels=Math.ceil(Math.max(1,posts.length)/n);
  const canvas=document.createElement('canvas');
  canvas.width=n*size;canvas.height=levels*size;
  const ctx=canvas.getContext('2d');
  ctx.scale(size/cell,size/cell);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  const books=[];
  for(const [i,p] of posts.entries())jacket(ctx,p,i,n);
  let index=0;
  for(let slot=0;slot<9;slot++){
    const bay=slot%3,row=Math.floor(slot/3);
    const count=Math.ceil((posts.length-index)/(9-slot));
    if(!count)break;
    const pattern=layout[slot];
    const upright=pattern.includes('upright')?Math.min(4,Math.max(1,count-5)):0;
    let rest=Math.max(0,count- (upright?upright+1:2));
    const widths=pattern.map(type=>type==='face'?.273:type==='pile'?.374:upright*.078);
    const gap=(1.46-widths.reduce((a,b)=>a+b,0))/5;
    let cursor=bays[bay]-.73+gap;
    for(let col=0;col<4&&index<posts.length;col++){
      const type=pattern[col],width=widths[col];
      const pile=type==='pile',standing=type==='upright';
      const amount=pile?Math.ceil(rest/pattern.slice(col).filter(k=>k==='pile').length):standing?upright:1;
      if(pile)rest-=amount;
      let x=cursor,y=rows[row];
      cursor+=width+gap;
      for(let j=0;j<amount&&index<posts.length;j++,index++){
        const post=posts[index],rand=k=>(index*71+k*43)%17/17;
        const w=.243+rand(5)*.026,h=.334+rand(2)*.036,d=.065+rand(1)*.011;
        const material=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.64,metalness:.035});
        const mesh=new T.Mesh(volume(index,n,levels,w,h,d),material);
        if(pile||standing){
          mesh.rotation.set(0,Math.PI/2,pile?Math.PI/2:0,'ZXY');
          mesh.position.set(standing?x+d/2:x+width/2+.013*(rand(3)-.5),y+(pile?d:h)/2,-w/2-.023-.045*rand(6));
          if(pile){
            mesh.rotateOnWorldAxis(new T.Vector3(0,1,0),(rand(4)-.5)*.09);
            y+=d+.0005;
          }else x+=d+.0035;
        }else{
          mesh.position.set(x+width/2,y+h/2+.002,-.111);
          mesh.rotation.set(-.088,(rand(2)-.5)*.13,0);
        }
        mesh.name=post.urlKey;
        mesh.userData.spot='library';
        mesh.receiveShadow=true;
        root.add(mesh);
        books.push({mesh,index,post,bay,row,stack:pile?slot*4+col:null,thickness:d+.0005,
          home:mesh.position.clone(),rot:mesh.quaternion.clone(),amount:0,match:true});
      }
    }
  }
  root.updateMatrixWorld(true);
  return {root,books,map};
}
