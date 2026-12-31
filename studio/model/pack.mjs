import {gzipSync} from 'node:zlib';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import sharp from 'sharp';
const root=process.argv[2];
if(!root)throw new Error('Supply the directory containing the Blender export.');
const assets=new URL('../assets/',import.meta.url);
for(const [input,output] of [['studio','geometry'],['person','person']]){
  await writeFile(new URL(output+'.bin',assets),gzipSync(await readFile(resolve(root,input+'.glb')),{level:9}));
}
const {fileURLToPath}=await import('node:url');
await sharp(resolve(root,'irradiance.png')).resize(2048).blur(.53).webp({quality:91,effort:5}).toFile(fileURLToPath(new URL('bounce.webp',assets)));
