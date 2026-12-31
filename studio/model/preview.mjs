// One small atlas for the first frame. The full maps stay in assets/ for close-ups.
import sharp from 'sharp';
import {fileURLToPath} from 'node:url';
import {regions} from '../src/preview-layout.js';
const file=name=>fileURLToPath(new URL('../assets/'+name+'.webp',import.meta.url));
const layers=await Promise.all(Object.entries(regions).map(async ([name,[left,top,width,height]])=>({
  left,top,input:await sharp(file(name)).resize(width,height).png().toBuffer()
})));
await sharp({create:{width:1024,height:1920,channels:3,background:'#000'}})
  .composite(layers).webp({quality:73,effort:6}).toFile(file('preview'));
