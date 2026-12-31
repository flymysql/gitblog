// Generate the interactive first pass from the packed full room, without Blender.
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {decodeGeometry,encodeGeometry} from '../src/geometry-codec.js';

const asset=file=>new URL('../assets/'+file,import.meta.url);
const raw=gunzipSync(readFileSync(asset('geometry.bin')));
const source=decodeGeometry(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
const header=new DataView(source);
const jsonLength=header.getUint32(12,true);
const glb=JSON.parse(new TextDecoder().decode(new Uint8Array(source,20,jsonLength)));
const parts=[],accessors=[],bufferViews=[];
let length=0;
function read(id){
  const a=glb.accessors[id],v=glb.bufferViews[a.bufferView];
  if(a.byteOffset||v.byteStride||![5123,5126].includes(a.componentType))throw Error('Unsupported vertex stream');
  const type=a.componentType===5123?Uint16Array:Float32Array;
  return new type(source,28+jsonLength+(v.byteOffset||0),v.byteLength/type.BYTES_PER_ELEMENT);
}
function write(id,values,bounds=false){
  const a={...glb.accessors[id]},width={SCALAR:1,VEC2:2,VEC3:3}[a.type];
  const array=new (a.componentType===5123?Uint16Array:Float32Array)(values);
  a.count=array.length/width;
  if(bounds){
    a.min=[Infinity,Infinity,Infinity];a.max=[-Infinity,-Infinity,-Infinity];
    array.forEach((x,i)=>{a.min[i%3]=Math.min(a.min[i%3],x);a.max[i%3]=Math.max(a.max[i%3],x)});
  }
  const view={...glb.bufferViews[a.bufferView],byteOffset:length,byteLength:array.byteLength};
  a.bufferView=bufferViews.push(view)-1;
  const pad=(4-array.byteLength%4)%4;
  parts.push(Buffer.from(array.buffer),Buffer.alloc(pad));
  length+=array.byteLength+pad;
  return accessors.push(a)-1;
}

// Blender appends the pieces in each material. Reconnect the coincident
// vertices that were split at hard edges and UV seams before finding ranges.
function pieces(pos,indices){
  const ranges=Int32Array.from({length:pos.length/3},(_,i)=>i),first=new Map();
  for(let i=0;i<ranges.length;i++){
    const key=pos.subarray(i*3,i*3+3).join();
    if(first.has(key))ranges[first.get(key)]=i;
    else first.set(key,i);
  }
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2],min=Math.min(a,b,c);
    ranges[min]=Math.max(ranges[min],a,b,c);
  }
  const groups=[],lookup=[];
  for(let start=0;start<ranges.length;){
    let end=start;
    for(let i=start;i<=end;i++)end=Math.max(end,ranges[i]);
    const item={start,count:end+1-start,faces:[]};
    groups.push(item);
    for(let i=start;i<=end;i++)lookup[i]=item;
    start=end+1;
  }
  for(let i=0;i<indices.length;i+=3)lookup[indices[i]].faces.push(indices[i],indices[i+1],indices[i+2]);
  return groups;
}

// The bevel operator leaves the six planar quads last. Extend them to
// their mutual intersections, keeping each face's normals and baked UVs.
function unbevel(item,pos,norm){
  const {count,faces}=item;
  if(!((count===216&&faces.length===324)||(count===384&&faces.length===564)))return;
  const flat=faces.slice(-36);
  const axis=[0,6,12].map(i=>new Vector3().fromArray(norm,3*flat[i]));
  const planes=axis.map(n=>[Math.min,Math.max].map(extreme=>extreme(...flat.map(i=>
    n.dot(new Vector3().fromArray(pos,3*i))))));
  if(axis.some((n,k)=>axis.some((m,t)=>k!==t&&Math.abs(n.dot(m))>.001)))return;
  const p=new Vector3(),corner=new Vector3();
  for(const index of new Set(flat)){
    p.fromArray(pos,index*3);
    corner.set(0,0,0);
    axis.forEach((n,k)=>{
      const [a,b]=planes[k],d=p.dot(n);
      corner.addScaledVector(n,Math.abs(d-a)<Math.abs(d-b)?a:b);
    });
    corner.toArray(pos,index*3);
  }
  item.faces=flat;
}

// Mesh strips may face either way. Follow the exported face normals.
function orient(item,pos,norm){
  const {faces}=item;
  const point=i=>new Vector3().fromArray(pos,i*3);
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=faces.slice(i,i+3),origin=point(a);
    const face=point(b).sub(origin).cross(point(c).sub(origin));
    if(face.dot(new Vector3().fromArray(norm,a*3))<0){
      faces[i+1]=c;faces[i+2]=b;
    }
  }
}

const skip={
  rack_detail:['rack vents','brass','steel','graphite','aluminum','#deb14c','#4285c6','#52a7ad','#db7643','#4d97d4','#d59f47'],
  green_detail:['leaf_vein','#594838','compost'],
  chair_detail:['seat_welt','steel','black'],
  light_detail:['aluminum','brass'],
  books_detail:['brass','shelf celadon','ceramic','paper'],
  desk_detail:['steel']
};
const wood=['wood','walnut','floor','oak'];
const overlays=['spineAtlas','keyAtlas','rackBadge','mailplate','calendar','monitor','terminal','pinboard','photo0','photo1','photo2','shelfPhoto'];
function simplify(mesh,p){
  const name=glb.materials[p.material].name;
  if(skip[mesh]?.includes(name))return false;
  if(mesh==='library_detail'&&!['wood','glow','oak','light','brass'].includes(name))return false;
  const attr=p.attributes,pos=read(attr.POSITION).slice(),norm=read(attr.NORMAL);
  const ids=[],indices=[],mapping=new Map();
  const full=mesh.startsWith('letters_')||pos.length===12||overlays.includes(name);
  if(full){
    for(const [key,id] of Object.entries(attr))attr[key]=write(id,read(id));
    p.indices=write(p.indices,read(p.indices));
    return true;
  }
  let strip=0;
  for(const item of pieces(pos,read(p.indices))){
    unbevel(item,pos,norm);
    if(name==='ficus_bark'&&item.count===20)continue;
    if(name.startsWith('blade_')&&item.count===21){
      const {start:s}=item;
      // A two-sided diamond in place of each finely cupped leaf.
      item.faces=[s+1,s+11,s+19,s+1,s+19,s+9];
      orient(item,pos,norm);
    }
    if((name==='task_mesh'||name==='task_weft')&&item.count===22){
      if(strip++>=88)continue;
      const s=item.start;
      item.faces=[s,s+5,s+16,s,s+16,s+11,s+5,s+10,s+21,s+5,s+21,s+16];
      orient(item,pos,norm);
    }
    if(mesh==='desk_detail'&&name==='black'&&item.count!==24&&item.faces.length>36)continue;
    for(const i of item.faces){
      if(!mapping.has(i))mapping.set(i,ids.push(i)-1);
      indices.push(mapping.get(i));
    }
  }
  if(!indices.length)return false;
  for(const [key,id] of Object.entries(attr)){
    if(key==='TEXCOORD_0'&&!wood.includes(name)&&!attr.TEXCOORD_1){
      delete attr[key];continue;
    }
    const stream=key==='POSITION'?pos:read(id),stride=key.startsWith('TEXCOORD')?2:3;
    const values=[];
    const grid=key==='POSITION'?4096:key==='NORMAL'?32:32768;
    for(const i of ids)for(let k=0;k<stride;k++){
      const value=stream[i*stride+k];
      values.push(Math.round(value*grid)/grid);
    }
    attr[key]=write(id,values,key==='POSITION');
  }
  p.indices=write(p.indices,indices);
  return true;
}
for(const m of glb.meshes){
  m.primitives=m.primitives.filter(p=>simplify(m.name,p));
  if(!m.primitives.length)throw Error('Missing room part: '+m.name);
}
glb.bufferViews=bufferViews;glb.accessors=accessors;glb.buffers[0].byteLength=length;
const json=Buffer.from(JSON.stringify(glb));
const padded=Math.ceil(json.length/4)*4;
const head=Buffer.from(source,0,20);
head.writeUInt32LE(28+padded+length,8);head.writeUInt32LE(padded,12);
const bin=Buffer.alloc(8);bin.writeUInt32LE(length);bin.write('BIN',4);
const file=Buffer.concat([head,json,Buffer.alloc(padded-json.length,32),bin,...parts]);
const packed=gzipSync(encodeGeometry(file.buffer.slice(file.byteOffset,file.byteOffset+file.length)),{level:9});
writeFileSync(asset('entry.bin'),packed);
console.log('Entry:',packed.length,'bytes');
