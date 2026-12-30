import { readFileSync, writeFileSync } from 'node:fs';
import { pvPathForPost, commentPathForPost } from './stats-build-lib.mjs';

const baselineUrl = new URL('../data/stats-baseline.json', import.meta.url);
const snapshotUrl = new URL('../data/stats-public.json', import.meta.url);
const endpoint = 'https://comments.gitpull.cn/stats';
const count = n => Number.isSafeInteger(n) && n >= 0;
const empty = () => ({sitePv:null,pagePvMap:{},commentCountMap:{},commentsByPath:{},generatedAt:''});
function readJson(url) { try { return JSON.parse(readFileSync(url,'utf8')); } catch { return null; } }
function filterMap(map, keys) {
  return Object.fromEntries(keys.filter(k=>count(map?.[k])).map(k=>[k,map[k]]));
}
async function readBatch(action, paths, request) {
  const result = {};
  for (let i=0;i<paths.length;i+=60) {
    const batch=paths.slice(i,i+60);
    const res=await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,paths:batch}),signal:AbortSignal.timeout(8000)});
    if (!res.ok) throw new Error('HTTP '+res.status);
    const data=await res.json();
    if(data?.ok!==true) throw new Error('invalid response');
    const field=action==='batch'?'pages':'counts';
    if(!data[field]||typeof data[field]!=='object') throw new Error('missing counts');
    if(action==='comment-counts' && batch.some(k=>!count(data[field][k]))) throw new Error('incomplete comment counts');
    Object.assign(result,filterMap(data[field],batch));
  }
  return result;
}

// Only aggregate, public, read-only counts. No hit, credentials, or comments are sent or stored.
export async function loadBuildStats({posts=[], request=fetch, preferLive=true}={}) {
  const baseline=readJson(baselineUrl), prior=readJson(snapshotUrl);
  const paths=[...new Set(posts.map(pvPathForPost).filter(Boolean))];
  const terms=[...new Set(posts.map(commentPathForPost).filter(Boolean))];
  const index=empty();
  if(count(baseline?.site?.pv)) index.sitePv=baseline.site.pv;
  if(Array.isArray(baseline?.pages)) index.pagePvMap=filterMap(Object.fromEntries(baseline.pages.map(p=>[p.path,p.pv])),paths);
  index.generatedAt=baseline?.baselineAt||'';
  if(count(prior?.sitePv)) index.sitePv=Math.max(index.sitePv??0,prior.sitePv);
  Object.assign(index.pagePvMap,filterMap(prior?.pagePvMap,paths));
  Object.assign(index.commentCountMap,filterMap(prior?.commentCountMap,terms));
  if(prior?.generatedAt) index.generatedAt=prior.generatedAt;
  if(preferLive&&paths.length) {
    try {
      const [pages, comments, site] = await Promise.all([
        readBatch('batch',paths,request),
        readBatch('comment-counts',terms,request),
        request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'site'}),signal:AbortSignal.timeout(8000)}).then(async r=>{if(!r.ok)throw new Error('site HTTP '+r.status);const d=await r.json();if(d?.ok!==true||!count(d.sitePv))throw new Error('invalid site count');return d.sitePv;}),
      ]);
      Object.assign(index.pagePvMap,pages);
      Object.assign(index.commentCountMap,comments);
      index.sitePv=site;
      index.generatedAt=new Date().toISOString();
      writeFileSync(snapshotUrl,JSON.stringify({sitePv:index.sitePv,pagePvMap:index.pagePvMap,commentCountMap:index.commentCountMap,generatedAt:index.generatedAt},null,2)+'\n');
      console.log('[build-stats] public read-only snapshot:',Object.keys(pages).length,'page counts,',Object.keys(comments).length,'comment counts');
      return {source:'live',index};
    } catch(e) {console.log('[build-stats] live unavailable, using last known counts:',e.message);}
  }
  return {source:prior?'snapshot':'baseline',index};
}
