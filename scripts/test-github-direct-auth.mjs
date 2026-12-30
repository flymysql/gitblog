import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
class Storage {
  m=new Map();
  setItem(k,v){this.m.set(k,String(v));}
  getItem(k){return this.m.get(k)??null;}
  removeItem(k){this.m.delete(k);}
}
globalThis.sessionStorage=new Storage();
globalThis.localStorage=new Storage();
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const api=await import('../assets/js/api.js');
const auth=await import('../assets/js/auth.js');
const mock='github_pat_'+ 'x'.repeat(50);
const calls=[];
let fail='', currentLogin='flymysql', blob='';
const sha='a'.repeat(40);
globalThis.fetch=async (url,opts)=>{
  const u=new URL(url), path=u.pathname, method=opts.method||'GET';
  assert.equal(u.origin,'https://api.github.com');
  assert.equal(opts.headers.Authorization,'Bearer '+mock);
  assert.equal(opts.redirect,'error');
  calls.push({path,method,body:opts.body?JSON.parse(opts.body):null,query:u.searchParams});
  let data={};
  if(path==='/user') data={login:currentLogin};
  else if(path.endsWith('/git/refs') && method==='POST')data={ref:calls.at(-1).body.ref};
  else if(path.includes('/git/refs/heads/')&&method==='DELETE') {
    if(fail==='cleanup')return new Response(JSON.stringify({message:'cleanup'}),{status:403,headers:{'content-type':'application/json'}});
    return new Response(null,{status:204});
  }
  else if(path.includes('/contents/')&&method==='PUT') {
    if(fail==='write')return new Response(JSON.stringify({message:'write denied'}),{status:403,headers:{'content-type':'application/json'}});
    blob=calls.at(-1).body.content;data={content:{sha}};
  }
  else if(path.includes('/contents/'))data={sha,path,content:fail==='read'?'corrupt':blob};
  else if(path.includes('/branches/'))data={commit:{sha}};
  else data={permissions:{push:true}};
  return new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});
};
test('old proxy credential ignored, classic PAT refused',async()=>{
  localStorage.setItem('gh_oauth_token','legacy-session');
  assert.equal(api.getToken(),null);
  await assert.rejects(auth.loginWithToken('ghp_'+ 'x'.repeat(50)));
  assert.equal(calls.length,0);
});
test('wrong account never stored',async()=>{
  currentLogin='other';
  await assert.rejects(auth.loginWithToken(mock),/白名单/);
  assert.equal(api.getToken(),null);
  currentLogin='flymysql';
});
test('new login validates target repo/branch then stores only session',async()=>{
  await auth.loginWithToken(mock);
  assert.equal(api.getToken(),mock);
  assert.equal(auth.isAuthorized(),true);
  assert.equal([...localStorage.m.values()].includes(mock),false);
  assert.equal(calls.at(-1).path,'/repos/flymysql/gitblog/branches/main');
});
test('reject arbitrary host',async()=>{
  const n=calls.length;
  for(const path of ['https://example.org/foo','//example.org/foo'])await assert.rejects(api.ghFetchDirect(path));
  assert.equal(calls.length,n);
});
test('disposable branch test verifies readback and cleans',async()=>{
  let n=calls.length;
  const result=await api.verifyRepositoryWrite();
  assert.deepEqual(result,{verified:true,cleaned:true});
  let c=calls.slice(n);
  assert.match(c[1].body.ref,/^refs\/heads\/gitblog-auth-check-/);
  assert.match(c[2].body.branch,/^gitblog-auth-check-/);
  assert.equal(c[3].query.get('ref'),c[2].body.branch);
  assert.equal(c[4].method,'DELETE');
  assert.ok(!c.some(x=>x.method==='PUT'&&x.body.branch==='main'));
});
test('write failure cleans temp ref, reports failure',async()=>{
  fail='write';
  await assert.rejects(api.verifyRepositoryWrite(),/write denied/);
  assert.equal(calls.at(-1).method,'DELETE');
  fail='';
});
test('cleanup failure not claimed successful',async()=>{
  fail='cleanup';
  await assert.rejects(api.verifyRepositoryWrite(),/未能清理/);
  fail='';
});
test('logout clears session and legacy keys',()=>{
  api.clearAuth();
  assert.equal(api.getToken(),null);assert.equal(api.getUser(),null);assert.equal(localStorage.getItem('gh_oauth_token'),null);
});
