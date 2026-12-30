import { readFileSync } from 'node:fs';
const dataUrl=new URL('../data/stats-baseline.json',import.meta.url);
export async function loadBuildStats(){
  try{
    const payload=JSON.parse(readFileSync(dataUrl,'utf8'));
    if(!Number.isSafeInteger(payload?.site?.pv)||payload.site.pv<0||!Array.isArray(payload.pages))throw new Error('invalid baseline');
    const pagePvMap=Object.fromEntries(payload.pages.filter(p=>Number.isSafeInteger(p.pv)&&p.pv>=0).map(p=>[p.path,p.pv]));
    const index={sitePv:payload.site.pv,pagePvMap,commentCountMap:{},commentsByPath:{},generatedAt:payload.baselineAt};
    console.log('[build-stats] historical aggregate baseline',payload.baselineAt,'PV',index.sitePv);
    return {source:'file',payload,index};
  }catch{
    return {source:'none',payload:null,index:{sitePv:null,pagePvMap:{},commentCountMap:{},commentsByPath:{},generatedAt:''}};
  }
}
