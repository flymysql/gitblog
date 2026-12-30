import test from 'node:test';
import assert from 'node:assert/strict';
import {handleCommentAdmin} from './comment-admin.mjs';
import bridge from './_worker.js';
const origin='https://gitpull.cn', endpoint='https://comments.gitpull.cn';
const fakePat='github_pat_'+ 'fixture'.repeat(8), adminSecret='test-twikoo-admin-only', id='a'.repeat(32), root='b'.repeat(32);
let githubCalls=[],twikooCalls=[];
const env={COMMENT_ADMIN_SIGNING_KEY:'test-signing-key-not-real-'.repeat(3),COMMENT_ADMIN_TWIKOO_TOKEN:adminSecret,
  TWIKOO:{fetch:async req=>{
    const d=await req.json();twikooCalls.push(d);
    assert.equal(d.accessToken,adminSecret);
    assert.equal(req.headers.get('Authorization'),null);
    if(d.event==='COMMENT_GET_FOR_ADMIN')return Response.json({code:0,count:1,data:[{_id:id,rid:root,url:'20261229',nick:'fixture',comment:'<b>test</b>',markdown:'test',created:123,isSpam:false,mail:'private@example.invalid',uid:adminSecret,ip:'private'}]});
    if(d.event==='COMMENT_SUBMIT')return Response.json({code:0,id:'c'.repeat(32)});
    return Response.json({code:0,updated:1});
  }},STATS:{fetch:async()=>new Response('stats')}};
let user={id:37113068,login:'flymysql'},repo={id:1235125793,full_name:'flymysql/gitblog',permissions:{push:true}};
const github=async (url,opt)=>{
  githubCalls.push(url);
  assert.equal(opt.headers.Authorization,'Bearer '+fakePat);assert.equal(opt.redirect,'error');
  if(url.endsWith('/user'))return Response.json(user);
  if(url.endsWith('/gitblog'))return Response.json(repo);
  if(url.endsWith('/branches/main'))return Response.json({name:'main'});
  throw Error('unexpected target');
};
function request(path,token,body={},opts={}){
  return new Request((opts.host||endpoint)+path,{method:opts.method||'POST',headers:{Origin:opts.origin||origin,'Content-Type':'application/json',Authorization:'Bearer '+token},...(opts.method==='OPTIONS'?{}:{body:JSON.stringify(body)})});
}
const call=(path,token,body={},opts={})=>handleCommentAdmin(request(path,token,body,opts),env,{fetcher:github,now:opts.now||1000000});
async function getSession(now=1000000){const r=await call('/admin/session',fakePat,{},{now});assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store, private');return (await r.json()).session;}
test('CORS denies wrong source or host and allows exact origin preflight',async()=>{
  assert.equal((await call('/admin/session',fakePat,{},{origin:'https://evil.invalid'})).status,403);
  assert.equal((await call('/admin/session',fakePat,{},{host:'https://example.pages.dev'})).status,403);
  const r=await call('/admin/session','',{}, {method:'OPTIONS'});assert.equal(r.status,204);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
});
test('owner identity and repo pin are checked by fixed Github endpoints',async()=>{
  githubCalls=[];const session=await getSession();assert.equal(githubCalls.length,3);assert.ok(!session.includes(fakePat)&&!session.includes(adminSecret));
  user={id:5,login:'flymysql'};assert.equal((await call('/admin/session',fakePat)).status,403);user={id:37113068,login:'flymysql'};
  repo.permissions.push=false;assert.equal((await call('/admin/session',fakePat)).status,403);repo.permissions.push=true;
  assert.equal((await call('/admin/session','ghp_wrong')).status,401);
});
test('anonymous, direct PAT, forged and expired action tokens denied',async()=>{
  const s=await getSession();const before=twikooCalls.length;
  for(const t of ['',fakePat,s.slice(0,-4)+'abcd'])assert.equal((await call('/admin/comments',t,{action:'list'})).status,401);
  assert.equal((await call('/admin/comments',s,{action:'list'},{now:1300000})).status,401);
  assert.equal(twikooCalls.length,before);
});
test('list exposes only minimal safe fields and refuses client injected inputs',async()=>{
  const s=await getSession();const r=await call('/admin/comments',s,{action:'list',page:1,type:'HIDDEN',accessToken:'attack',event:'SET_CONFIG'});
  const text=await r.text();assert.equal(r.status,200);
  assert.ok(!text.includes(adminSecret)&&!text.includes('private@example.invalid')&&!text.includes('"uid"')&&!text.includes(fakePat));
  const list=JSON.parse(text);assert.equal(list.count,1);assert.equal(list.rows[0].href,origin+'/post/20261229/');
  assert.equal(twikooCalls.at(-1).event,'COMMENT_GET_FOR_ADMIN');assert.equal(twikooCalls.at(-1).per,20);
});
test('moderation and deletion validate arguments; no arbitrary Twikoo event',async()=>{
  const s=await getSession();assert.equal((await call('/admin/comments',s,{action:'moderate',id,value:true,set:{mail:'evil'}})).status,200);
  assert.deepEqual(twikooCalls.at(-1).set,{isSpam:false});
  assert.equal((await call('/admin/comments',s,{action:'moderate',id:'invalid',value:true})).status,400);
  assert.equal((await call('/admin/comments',s,{action:'delete',id})).status,400);
  assert.equal((await call('/admin/comments',s,{action:'delete',id,confirm:true})).status,200);
  assert.equal((await call('/admin/comments',s,{action:'SET_CONFIG'})).status,400);
});
test('reply target is signed, exact context and session binding, text escaped',async()=>{
  const s=await getSession();const list=await (await call('/admin/comments',s,{action:'list'})).json();
  const context=list.rows[0].replyContext;
  assert.equal((await call('/admin/comments',s,{action:'reply',context:context+'a',text:'hey'})).status,400);
  const newSession=await getSession();assert.equal((await call('/admin/comments',newSession,{action:'reply',context,text:'hey'})).status,400);
  const r=await call('/admin/comments',s,{action:'reply',context,text:'<script>test</script>\nhello',href:'https://evil.invalid'});assert.equal(r.status,200);
  assert.equal(twikooCalls.at(-1).event,'COMMENT_SUBMIT');assert.equal(twikooCalls.at(-1).url,'20261229');assert.equal(twikooCalls.at(-1).href,origin+'/post/20261229/');
  assert.equal(twikooCalls.at(-1).comment,'<p>&lt;script&gt;test&lt;/script&gt;<br>hello</p>');
  assert.equal(twikooCalls.at(-1).mail,'');assert.equal(twikooCalls.at(-1).pid,id);assert.equal(twikooCalls.at(-1).rid,root);
});
test('missing secrets fails closed; bridge stats remains independent',async()=>{
  const r=await handleCommentAdmin(request('/admin/session',fakePat),{}, {fetcher:github});assert.equal(r.status,503);
  assert.equal(await (await bridge.fetch(new Request(endpoint+'/stats'),env)).text(),'stats');
});
