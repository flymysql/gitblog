// Cloudflare statistics client; public readers never use the legacy iframe.
import { CONFIG } from './config.js';
const CACHE_KEY='gitblog_cf_pv_v1';
const inflightHits=new Map();
const doneHits=new Set();
const ttl=300_000;
const cfg=()=>CONFIG.pageviews||{};
export function isCloudflarePvEnabled(){return cfg().enabled!==false&&!!cfg().apiUrl;}
export function normalizeClientPath(value){
  let p=String(value||location.pathname||'/').trim();
  if(/^https?:\/\//i.test(p)) {try {p=new URL(p).pathname;}catch{return '';}}
  p=p.split(/[?#]/)[0].replace(/\/{2,}/g,'/').replace(/\/$/,'')||'/';
  if(p==='/index.html')p='/';
  if(p==='/tools.html'||p==='/tools/index.html')p='/tools';
  if(/^\/tool-[a-z-]+\.html$/.test(p))p='/tools'+p;
  return p;
}
function nonnegative(value){return Number.isSafeInteger(value)&&value>=0?value:null;}
async function invoke(action,fields={},secret=''){
  if(!isCloudflarePvEnabled())throw new Error('统计未启用');
  // Loopback previews use read-only build snapshots, never production hit writes.
  if(['localhost','127.0.0.1','::1','[::1]'].includes(location.hostname))throw new Error('本地预览使用统计快照');
  const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),10000);
  try{
    const headers={'Content-Type':'application/json'};
    if(secret)headers.Authorization='Bearer '+secret;
    const res=await fetch(cfg().apiUrl,{method:'POST',headers,body:JSON.stringify({action,...fields}),credentials:'omit',cache:'no-store',signal:ctl.signal});
    if(!res.ok)throw new Error('统计请求失败 '+res.status);
    const result=await res.json();
    if(result?.ok!==true)throw new Error('统计返回异常');
    return result;
  }finally{clearTimeout(timer);}
}
function loadCache(){try{return JSON.parse(sessionStorage.getItem(CACHE_KEY)||'{}')||{};}catch{return {};}}
export function getCachedArticlePv(path){
  const row=loadCache()[normalizeClientPath(path)];
  return row&&Date.now()-row.ts<=ttl?nonnegative(row.pv):null;
}
function cachePage(path,pv){
  if(nonnegative(pv)==null)return;
  try {const old=loadCache();old[normalizeClientPath(path)]={ts:Date.now(),pv};sessionStorage.setItem(CACHE_KEY,JSON.stringify(old));}catch{}
}
export function preloadPvBeacon(){
  if(!isCloudflarePvEnabled()||typeof document==='undefined')return;
  try{
    const origin=new URL(cfg().apiUrl).origin;
    if(!document.head.querySelector('[data-cf-pv-preconnect]')){
      const el=document.createElement('link');el.rel='preconnect';el.href=origin;el.crossOrigin='anonymous';el.dataset.cfPvPreconnect='1';document.head.appendChild(el);
    }
  }catch{}
}
export async function waitForPvBeacon(){if(!isCloudflarePvEnabled())throw new Error('统计未启用');}
export async function getPageView(path){return invoke('get',{path:normalizeClientPath(path)});}
export async function getSiteViewStats(){return invoke('site');}
export async function hitPageView({path}={}){
  const p=normalizeClientPath(path);
  if(inflightHits.has(p))return inflightHits.get(p);
  if(doneHits.has(p))return getPageView(p);
  const task=invoke('hit',{path:p}).then(result=>{doneHits.add(p);cachePage(p,result.pv);return result;});
  inflightHits.set(p,task);
  try{return await task;}finally{inflightHits.delete(p);}
}
export function trackPageView(meta){hitPageView(meta).catch(()=>{});}
async function batched(values,action,resultField){
  const list=[...new Set(values.filter(Boolean))], out={};
  for(let i=0;i<list.length;i+=60){
    try{
      const res=await invoke(action,{paths:list.slice(i,i+60)});
      if(res[resultField]&&typeof res[resultField]==='object')for(const [k,v] of Object.entries(res[resultField]))if(nonnegative(v)!=null)out[k]=v;
    }catch{/* unknown remains absent */}
  }
  return out;
}
export function fetchListPageViews(entries=[]){return batched(entries.map(x=>normalizeClientPath(typeof x==='string'?x:x.path)),'batch','pages');}
export function batchGetCommentCounts(paths=[]){return batched(paths,'comment-counts','counts');}
export function getAdminTopPages(secret,limit=20){return invoke('admin-top',{limit},secret);}
export function getAdminDailyStats(secret,{days=14,date=''}={}){return invoke('admin-daily',{days,date},secret);}
export function formatCount(n){return nonnegative(n)==null?'—':String(n);}
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function buildPv(el){
  const raw=el.dataset.buildPv;
  return raw!==undefined&&raw!==''?nonnegative(Number(raw)):null;
}
function fillSite(el,pv,label){
  if(nonnegative(pv)==null)return;
  const n=escapeHtml(formatCount(pv)), l=escapeHtml(label);
  el.innerHTML=el.classList.contains('saobby-slot-stat')
    ?`<strong class="saobby-num gitblog-pv-num">${n}</strong><span class="saobby-label">${l}</span>`
    :`<span class="saobby-prefix">${l}</span><span class="gitblog-pv-num">${n}</span>`;
  el.hidden=false;
  el.title='累计访问次数';
}
function currentPath(){
  const key=document.querySelector('#article')?.dataset.urlKey;
  if(key&&/^(\d{8}(?:-\d+)?|welcome|about)$/.test(key))return '/post/'+key;
  return normalizeClientPath(location.pathname);
}
export async function renderSitePvSlot(el){
  if(!el||el.dataset.pvSiteDone==='1')return;
  const label=cfg().siteLabel||'次访问';
  const before=buildPv(el);if(before!=null)fillSite(el,before,label);
  el.dataset.pvSiteDone='1';
  try{
    const data=await hitPageView({path:currentPath()});
    fillSite(el,data.sitePv,label);
  }catch{
    try{const data=await getSiteViewStats();fillSite(el,data.sitePv,label);}catch{
      if(before==null){el.hidden=true;el.dataset.pvSiteDone='';}
    }
  }
}
export async function renderPagePvEl(el,{path,hit=true}={}){
  if(!el)return;
  const p=normalizeClientPath(path||currentPath());
  const before=buildPv(el), cached=getCachedArticlePv(p);
  if(cached!=null||before!=null)el.textContent=formatCount(cached??before);
  else {el.textContent='';const wrap=el.closest('.gitblog-pv-inline');if(wrap){wrap.hidden=true;wrap.previousElementSibling?.classList.contains('dot')&&(wrap.previousElementSibling.hidden=true);}}
  try{
    const data=hit?await hitPageView({path:p}):await getPageView(p);
    if(nonnegative(data.pv)!=null){el.textContent=formatCount(data.pv);cachePage(p,data.pv);const wrap=el.closest('.gitblog-pv-inline');if(wrap){wrap.hidden=false;wrap.previousElementSibling?.classList.contains('dot')&&(wrap.previousElementSibling.hidden=false);}}
    el.title='阅读';
  }catch{/* keep the last known count; unknown stays hidden */}
}
