// Optional. Bake the browser artwork into the editable .blend as portable PNGs.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdir, writeFile} from 'node:fs/promises';
import {printTexture} from '../src/prints.js';
import {keyAtlas} from '../src/keycaps.js';
import {shelve,capacity} from '../src/volumes.js';
import {readFile} from 'node:fs/promises';
const {createCanvas}=createRequire(import.meta.url)('@napi-rs/canvas');
const out=resolve(process.argv[2],'prints');
await mkdir(out,{recursive:true});
globalThis.document={createElement:()=>createCanvas(1,1)};
for(const name of ['monitor','terminal','pinboard','calendar','rackBadge','mailplate','spineAtlas','keyAtlas']){
  const canvas=name==='keyAtlas'?keyAtlas():printTexture(name);
  await writeFile(resolve(out,name+'.png'),canvas.toBuffer('image/png'));
}
const data=JSON.parse(await readFile(new URL('../../data/posts.json',import.meta.url),'utf8'));
const posts=data.posts.filter(p=>p.urlKey&&p.title&&!p.draft&&!p.page&&!['about','welcome'].includes(p.urlKey)).sort((a,b)=>b.date.localeCompare(a.date));
const {books,map}=shelve(posts.slice(0,capacity));
await writeFile(resolve(out,'volumes.png'),map.image.toBuffer('image/png'));
const geometry=books.map(({mesh,post})=>{
  const g=mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  return {name:post.title,key:post.urlKey,coords:Array.from(g.attributes.position.array),uv:Array.from(g.attributes.uv.array),tri:Array.from(g.index.array)};
});
console.log('Shelved:',geometry.length);
await writeFile(resolve(out,'volumes.json'),JSON.stringify(geometry));
