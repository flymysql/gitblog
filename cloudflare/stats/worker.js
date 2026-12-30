const ORIGINS = new Set(['https://gitpull.cn','https://www.gitpull.cn']);
const TOOL_PATHS = new Set(['tool-age','tool-air-conditioner','tool-codec','tool-farm-seed','tool-fortune','tool-image','tool-json','tool-kit','tool-major','tool-network','tool-qrcode','tool-regex','tool-timestamp']);
const OTHER_PATHS = new Set(['/','/archives.html','/series.html','/tags.html','/notes.html','/tools','/404.html']);
const DAY = 86_400_000;
const HIT_WINDOW = 30_000;
const MAX_BATCH=60;
const encoder=new TextEncoder();
function normalizePath(value) {
  if (typeof value !== 'string' || value.length > 160 || !value.startsWith('/') || /[?#%\\]/.test(value)) return null;
  let path=value.replace(/\/{2,}/g,'/').replace(/\/$/,'') || '/';
  if (path === '/index.html') path='/';
  if (path === '/tools/index.html'||path==='/tools.html') path='/tools';
  if (OTHER_PATHS.has(path)) return path;
  const tool=path.match(/^\/(?:tools\/)?(tool-[a-z-]+)\.html$/);
  if (tool && TOOL_PATHS.has(tool[1])) return '/tools/'+tool[1]+'.html';
  if (/^\/post\/(?:welcome|about)$/.test(path)) return path;
  const m=path.match(/^\/post\/(\d{4})(\d{2})(\d{2})(?:-([2-9]|[1-9]\d))?$/);
  if (!m) return null;
  const dt=new Date(m[1]+'-'+m[2]+'-'+m[3]+'T00:00:00Z');
  if (!Number.isFinite(+dt)||dt.toISOString().slice(0,10)!==m[1]+'-'+m[2]+'-'+m[3] || +dt>Date.now()+DAY || Number(m[1])<1990) return null;
  return path;
}
function validTerm(t) {
  if (t==='gitblog-notes-feed') return true;
  if(typeof t!=='string'||t.length>100) return false;
  if (normalizePath('/post/'+t)) return true;
  return /^tool-[a-z-]+$/.test(t) && TOOL_PATHS.has(t);
}
function dateAt(ts) {return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ts));}
function reply(request,status,data) {
  const headers={'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
  const origin=request.headers.get('Origin');
  if (ORIGINS.has(origin)) Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization'});
  return new Response(status===204?null:JSON.stringify(data),{status,headers});
}
async function digest(key,value) {
  const k=await crypto.subtle.importKey('raw',encoder.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC',k,encoder.encode(value)))].map(n=>n.toString(16).padStart(2,'0')).join('');
}
async function equalSecret(auth,expected) {
  if(!expected||!auth?.startsWith('Bearer '))return false;
  const a=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(auth.slice(7))));
  const b=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(expected)));
  let diff=0; for(let i=0;i<a.length;i++)diff|=a[i]^b[i]; return diff===0;
}
async function site(db) {
  const row=await db.prepare('SELECT site.pv,site.uv,metadata.baseline_at,metadata.tracking_since FROM site JOIN metadata ON metadata.id=site.id WHERE site.id=1').first();
  if(!row) throw new Error('stats not initialized');
  return {sitePv:row.pv,siteUv:row.uv,baselineAt:row.baseline_at,trackingSince:row.tracking_since,historyIncomplete:true};
}
async function page(db,path) {
  const s=await site(db);
  const row=await db.prepare('SELECT pv,historical FROM pages WHERE path=?').bind(path).first();
  return {...s,path,pv:row?.pv??null,historical:row?.historical===1};
}
async function hit(request,env,path) {
  // Pages->Worker service binding must preserve the Cloudflare-provided client IP.
  // Never trust JSON or X-Forwarded-For identity fields.
  const ip=request.headers.get('X-Gitblog-Visitor');
  if(!ip||!env.STATS_HMAC_KEY)throw new Error('visitor identity unavailable');
  const actor=await digest(env.STATS_HMAC_KEY,'pv:'+ip);
  const now=Date.now(), day=dateAt(now);
  const result=await env.DB.prepare(`INSERT INTO hit_marks(actor,path,hit_at,day)
    SELECT ?,?,?,? WHERE COALESCE((SELECT hits FROM actor_daily WHERE day=? AND actor=?),0)<300
    ON CONFLICT(actor,path) DO UPDATE SET hit_at=excluded.hit_at,day=excluded.day
    WHERE excluded.hit_at-hit_marks.hit_at>=? RETURNING hit_at`).bind(actor,path,now,day,day,actor,HIT_WINDOW).first();
  return {...await page(env.DB,path),counted:result!==null};
}
async function batch(env,paths) {
  const p=[...new Set(paths.map(normalizePath))];
  if(!p.length||p.length>MAX_BATCH||p.some(x=>!x))throw new ClientError('invalid paths');
  const result=await env.DB.prepare(`SELECT path,pv FROM pages WHERE path IN (${p.map(()=>'?').join(',')})`).bind(...p).all();
  const pages=Object.fromEntries(result.results.map(row=>[row.path,row.pv]));
  return {pages,...await site(env.DB)};
}
async function commentCounts(env,terms) {
  const t=[...new Set(terms)];
  if(!t.length||t.length>MAX_BATCH||t.some(x=>!validTerm(x)))throw new ClientError('invalid comment terms');
  const res=await env.TWIKOO.fetch('https://comments.gitpull.cn/',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://gitpull.cn'},body:JSON.stringify({event:'GET_COMMENTS_COUNT',urls:t,includeReply:true})});
  if(!res.ok)throw new Error('comment count unavailable');
  const result=await res.json();
  if(!Array.isArray(result.data)||result.data.length!==t.length)throw new Error('comment count unavailable');
  const counts=Object.fromEntries(result.data.filter(x=>t.includes(x.url)&&Number.isSafeInteger(x.count)&&x.count>=0).map(x=>[x.url,x.count]));
  if(Object.keys(counts).length!==t.length) throw new Error('comment count unavailable');
  return {counts};
}
function limit(value,min,max,def){return Math.min(max,Math.max(min,Number.isFinite(Number(value))?Math.floor(Number(value)):def));}
async function adminTop(db,n){
  const s=await site(db);
  const rows=await db.prepare('SELECT path,slug,title,pv,last_at AS lastAt,historical FROM pages ORDER BY pv DESC,path LIMIT ?').bind(limit(n,1,100,20)).all();
  return {site:{pv:s.sitePv,uv:s.siteUv},baselineAt:s.baselineAt,trackingSince:s.trackingSince,historyIncomplete:true,top:rows.results};
}
async function adminDaily(db,days,focusDate){
  const s=await site(db);
  const today=dateAt(Date.now());
  const range=Array.from({length:limit(days,1,90,14)},(_,i)=>dateAt(Date.now()-i*DAY));
  const focus=range.includes(focusDate)?focusDate:today;
  const data=await db.prepare('SELECT day AS date,pv,uv FROM daily WHERE day BETWEEN ? AND ? ORDER BY day DESC').bind(range.at(-1),today).all();
  const known=new Map(data.results.map(x=>[x.date,x]));
  const daily=range.map(date=>{
    // Dates before the first recorded hit are unknown, never invented as zero.
    const row=known.get(date);
    // No traffic or service outage are not distinguishable without uptime evidence.
    return {date,pv:row?.pv??null,uv:row?.uv??null,ips:row?.uv??null};
  });
  const pages=await db.prepare('SELECT d.path,p.slug,p.title,d.pv FROM daily_pages d LEFT JOIN pages p ON p.path=d.path WHERE d.day=? ORDER BY d.pv DESC,d.path LIMIT 100').bind(focus).all();
  return {daily,pages:pages.results,focusDate:focus,timezone:'Asia/Shanghai',trackingSince:s.trackingSince};
}
class ClientError extends Error{}
export default {
  async fetch(request,env) {
    const origin=request.headers.get('Origin');
    if(origin&&!ORIGINS.has(origin))return reply(request,403,{ok:false,error:'origin denied'});
    if(request.method==='OPTIONS')return reply(request,204,null);
    if(request.method!=='POST')return reply(request,405,{ok:false,error:'method denied'});
    try{
      const len=Number(request.headers.get('Content-Length')||0);
      if(len>16384)return reply(request,413,{ok:false,error:'request too large'});
      const raw=await request.text();
      if(raw.length>16384)return reply(request,413,{ok:false,error:'request too large'});
      const data=JSON.parse(raw);
      if(!data||typeof data!=='object'||Array.isArray(data))throw new ClientError('invalid request');
      const DB=env.DB;
      let result;
      switch(data.action){
        case 'site': result=await site(DB);break;
        case 'get': {const p=normalizePath(data.path);if(!p)throw new ClientError('invalid path');result=await page(DB,p);break;}
        case 'hit': {const p=normalizePath(data.path);if(!p||!ORIGINS.has(origin))throw new ClientError('invalid hit');result=await hit(request,env,p);break;}
        case 'batch': if(!Array.isArray(data.paths))throw new ClientError('invalid paths'); result=await batch(env,data.paths);break;
        case 'comment-counts': if(!Array.isArray(data.paths))throw new ClientError('invalid terms');result=await commentCounts(env,data.paths);break;
        case 'admin-top':
        case 'admin-daily':
          if(!await equalSecret(request.headers.get('Authorization'),env.STATS_ADMIN_KEY))return reply(request,403,{ok:false,error:'无权限'});
          result=data.action==='admin-top'?await adminTop(DB,data.limit):await adminDaily(DB,data.days,data.date);
          break;
        default: throw new ClientError('unsupported action');
      }
      return reply(request,200,{ok:true,...result});
    }catch(err){
      if(err instanceof ClientError||err instanceof SyntaxError)return reply(request,400,{ok:false,error:err.message});
      return reply(request,503,{ok:false,error:'统计暂不可用'});
    }
  },
  async scheduled(_controller,env,ctx) {
    // Keep cumulative pseudonymous visitors, but expire old rate and daily dedup marks.
    ctx.waitUntil(env.DB.batch([
      env.DB.prepare('DELETE FROM hit_marks WHERE hit_at<?').bind(Date.now()-DAY*2),
      env.DB.prepare('DELETE FROM daily_visitors WHERE day<?').bind(dateAt(Date.now()-DAY*90)),
      env.DB.prepare('DELETE FROM actor_daily WHERE day<?').bind(dateAt(Date.now()-DAY*2))
    ]));
  }
};
