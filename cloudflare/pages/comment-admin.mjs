// Service-side comment administration. The GitHub PAT is accepted only for
// session exchange, forwarded only to api.github.com, and never persisted.
const ORIGIN = 'https://gitpull.cn';
const HOST = 'comments.gitpull.cn';
const OWNER_ID = 37113068;
const REPO_ID = 1235125793;
const TTL = 300_000;
const enc = new TextEncoder();
const dec = new TextDecoder();
const isId = x => typeof x === 'string' && /^[a-f0-9]{32}$/i.test(x);
const isPat = x => typeof x === 'string' && /^github_pat_[A-Za-z0-9_]{30,240}$/.test(x);
const base64url = x => btoa(String.fromCharCode(...x)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const unbase64url = x => Uint8Array.from(atob(x.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-x.length%4)%4)), c=>c.charCodeAt(0));
const escape = x => String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
function response(request,status,body){
  const headers={'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store, private','Vary':'Origin','X-Content-Type-Options':'nosniff'};
  if(request.headers.get('Origin')===ORIGIN) Object.assign(headers,{'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'300'});
  return new Response(status===204?null:JSON.stringify(body),{status,headers});
}
function bearer(request){const a=request.headers.get('Authorization')||'';return a.startsWith('Bearer ')?a.slice(7):''}
async function key(env){return crypto.subtle.importKey('raw',enc.encode(env.COMMENT_ADMIN_SIGNING_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])}
async function sign(env,data){
  const p=base64url(enc.encode(JSON.stringify(data)));
  return p+'.'+base64url(new Uint8Array(await crypto.subtle.sign('HMAC',await key(env),enc.encode(p))));
}
async function verify(env,token,scope,now){
  if(!token||token.length>2048||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return null;
  try {
    const [p,s]=token.split('.');
    if(!await crypto.subtle.verify('HMAC',await key(env),unbase64url(s),enc.encode(p)))return null;
    const data=JSON.parse(dec.decode(unbase64url(p)));
    if(data.scope!==scope||data.sub!==OWNER_ID||data.aud!==HOST||!Number.isSafeInteger(data.exp)||data.exp<=now||data.exp>now+TTL)return null;
    return data;
  }catch{return null}
}
function commentLink(term){
  if(term==='gitblog-notes-feed')return ORIGIN+'/notes.html';
  if(/^(?:welcome|about|\d{8}(?:-[2-9]|-[1-9]\d)?)$/.test(term))return ORIGIN+'/post/'+term+'/';
  if(/^tool-(?:age|air-conditioner|codec|farm-seed|fortune|image|json|major|network|qrcode|regex|timestamp)$/.test(term))return ORIGIN+'/tools/'+term+'.html';
  return '';
}
async function checkGitHub(pat,fetcher){
  const headers={Authorization:'Bearer '+pat,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'gitblog-comment-admin'};
  async function get(path){
    const res=await fetcher('https://api.github.com'+path,{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
    if(res.status===401||res.status===403||res.status===404)throw new HttpError(403,'GitHub 身份或仓库权限验证失败');
    if(!res.ok)throw new HttpError(503,'GitHub 暂时不可用');
    return res.json();
  }
  const u=await get('/user');
  if(u.id!==OWNER_ID||u.login?.toLowerCase()!=='flymysql')throw new HttpError(403,'当前账号无评论管理权限');
  const repo=await get('/repos/flymysql/gitblog');
  if(repo.id!==REPO_ID||repo.full_name?.toLowerCase()!=='flymysql/gitblog'||repo.permissions?.push!==true)throw new HttpError(403,'当前凭证没有目标仓库写权限');
  // Branch metadata requires repository Contents access; public metadata alone isn't enough.
  const branch=await get('/repos/flymysql/gitblog/branches/main');
  if(branch?.name!=='main')throw new HttpError(403,'无法验证目标仓库');
}
async function twikoo(env,event,fields){
  // Fresh internal request: do not forward the caller's PAT, Authorization, cookies,
  // or arbitrary fields. The legacy Twikoo admin credential never reaches clients.
  const req=new Request('https://comments.gitpull.cn/',{method:'POST',headers:{'Content-Type':'application/json',Origin:ORIGIN},body:JSON.stringify({event,...fields,accessToken:env.COMMENT_ADMIN_TWIKOO_TOKEN})});
  const res=await env.TWIKOO.fetch(req);
  if(!res.ok)throw new HttpError(503,'评论服务暂时不可用');
  const data=await res.json();
  if(data?.code!==0)throw new HttpError(503,'评论服务操作未确认');
  return data;
}
async function readBody(request){
  if(!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))throw new HttpError(415,'请求格式无效');
  const len=Number(request.headers.get('Content-Length')||0);
  if(len>8192)throw new HttpError(413,'请求过大');
  const text=await request.text();if(text.length>8192)throw new HttpError(413,'请求过大');
  let data;try{data=JSON.parse(text)}catch{throw new HttpError(400,'请求格式无效')}
  if(!data||typeof data!=='object'||Array.isArray(data))throw new HttpError(400,'请求格式无效');
  return data;
}
export async function handleCommentAdmin(request,env,{fetcher=fetch,now=Date.now()}={}){
  const url=new URL(request.url);
  if(url.hostname!==HOST||request.headers.get('Origin')!==ORIGIN)return response(request,403,{ok:false,error:'来源未授权'});
  if(request.method==='OPTIONS')return response(request,204,null);
  if(request.method!=='POST')return response(request,405,{ok:false,error:'请求方法无效'});
  if(typeof env.COMMENT_ADMIN_SIGNING_KEY!=='string'||env.COMMENT_ADMIN_SIGNING_KEY.length<40||!env.COMMENT_ADMIN_TWIKOO_TOKEN||!env.TWIKOO)return response(request,503,{ok:false,error:'评论管理尚未启用'});
  try {
    const auth=bearer(request);
    if(url.pathname==='/admin/session'){
      if(!isPat(auth))throw new HttpError(401,'请使用已登录的 GitHub 细粒度凭证');
      // No request body, query parameter or user-supplied identity is trusted.
      await checkGitHub(auth,fetcher);
      const token=await sign(env,{scope:'comments',sub:OWNER_ID,aud:HOST,exp:now+TTL,nonce:crypto.randomUUID()});
      return response(request,200,{ok:true,session:token,expiresIn:TTL/1000});
    }
    if(url.pathname!=='/admin/comments')throw new HttpError(404,'地址无效');
    const session=await verify(env,auth,'comments',now);
    if(!session)throw new HttpError(401,'评论管理会话已过期，请重新连接');
    const data=await readBody(request);
    if(data.action==='list'){
      const type=['','VISIBLE','HIDDEN'].includes(data.type)?data.type:'HIDDEN';
      const page=Number.isSafeInteger(data.page)&&data.page>=1&&data.page<=1000?data.page:1;
      const keyword=typeof data.keyword==='string'?data.keyword.trim().slice(0,100):'';
      const result=await twikoo(env,'COMMENT_GET_FOR_ADMIN',{per:20,page,type,keyword});
      const rows=await Promise.all((Array.isArray(result.data)?result.data:[]).slice(0,20).filter(c=>isId(c._id)).map(async c=>{
        const term=String(c.url||'').slice(0,160), href=commentLink(term), visible=c.isSpam!==true&&c.isSpam!==1;
        const rid=isId(c.rid)?c.rid:c._id;
        const text=typeof c.markdown==='string'&&c.markdown?c.markdown:String(c.comment||'').replace(/<[^>]*>/g,' ');
        return {id:c._id,term,href,nick:String(c.nick||'匿名').slice(0,100),text:text.slice(0,10000),
          created:Number(c.created)||0,visible,top:!!c.top,master:!!c.master,
          replyContext:visible&&href?await sign(env,{scope:'reply',sub:OWNER_ID,aud:HOST,exp:session.exp,id:c._id,rid,term,nonce:session.nonce}):null};
      }));
      // Never return Twikoo raw rows (uid can be the administrator credential).
      return response(request,200,{ok:true,count:Number.isSafeInteger(result.count)?result.count:0,rows});
    }
    if(data.action==='moderate'||data.action==='pin'){
      if(!isId(data.id)||typeof data.value!=='boolean')throw new HttpError(400,'评论参数无效');
      const set=data.action==='moderate'?{isSpam:!data.value}:{top:data.value};
      await twikoo(env,'COMMENT_SET_FOR_ADMIN',{id:data.id,set});
      return response(request,200,{ok:true});
    }
    if(data.action==='delete'){
      if(!isId(data.id)||data.confirm!==true)throw new HttpError(400,'需要确认删除');
      await twikoo(env,'COMMENT_DELETE_FOR_ADMIN',{id:data.id});
      return response(request,200,{ok:true});
    }
    if(data.action==='reply'){
      const context=await verify(env,data.context,'reply',now);
      if(!context||context.nonce!==session.nonce||!isId(context.id)||!isId(context.rid)||!commentLink(context.term))throw new HttpError(400,'回复对象已失效，请刷新评论');
      const text=typeof data.text==='string'?data.text.trim():'';
      if(!text||text.length>1000)throw new HttpError(400,'请输入 1–1000 字回复');
      const result=await twikoo(env,'COMMENT_SUBMIT',{nick:'Jimmy',mail:'',gitblogReplyOptIn:false,link:'',ua:'GitBlog Admin',url:context.term,href:commentLink(context.term),title:'小红鸡',comment:'<p>'+escape(text).replace(/\n/g,'<br>')+'</p>',markdown:text,pid:context.id,rid:context.rid});
      if(!isId(result.id))throw new HttpError(503,'回复结果未确认，请先刷新评论，不要重复发送');
      return response(request,200,{ok:true,id:result.id});
    }
    throw new HttpError(400,'不支持的操作');
  }catch(e){
    // Never log request data, errors from fetch, credentials, or private comment content.
    if(e instanceof HttpError)return response(request,e.status,{ok:false,error:e.message});
    return response(request,503,{ok:false,error:'服务暂时不可用，请稍后重试'});
  }
}
