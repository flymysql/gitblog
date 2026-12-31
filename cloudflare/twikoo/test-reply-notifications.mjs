import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { notifySubmission, sendEligibleReply, wrap } from './reply-logic.mjs';
let unexpectedFetches=0;
globalThis.fetch=()=>{unexpectedFetches++;throw new Error('Network disabled in notification tests')};
const sqlite=new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE comment (
 _id TEXT PRIMARY KEY,url TEXT,pid TEXT,rid TEXT,mail TEXT,isSpam INT,extra TEXT,master INT,created INTEGER
)`);
const db={prepare(sql){let args=[];return {bind(...a){args=a;return this},async run(){const r=sqlite.prepare(sql).run(...args);return{meta:{changes:r.changes}}},async first(){return sqlite.prepare(sql).get(...args)||null}}}};
const id=n=>n.toString(16).padStart(32,'0'),root=id(1);
const row=(n,{url='20261229',pid='',rid='',mail='',spam=0,optIn=false,master=0}={})=>
  sqlite.prepare('INSERT INTO comment VALUES(?,?,?,?,?,?,?,?,?)').run(
    id(n),url,pid,rid,mail,spam,JSON.stringify({gitblogReplyOptIn:optIn}),master,Date.UTC(2026,11,30,17,23));
row(1,{mail:'visitor@example.invalid',optIn:true});
const requests=[];
const mock=async (url,opts)=>{requests.push({url,...opts,body:JSON.parse(opts.body)});return new Response(JSON.stringify({id:'fake-provider-id'}),{status:200})};
const send=n=>sendEligibleReply(db,'test-fake-key',id(n),mock);
row(2,{pid:root,rid:root,spam:1});
assert.equal((await send(2)).status,'ineligible');
assert.equal(requests.length,0);
sqlite.prepare('UPDATE comment SET isSpam=0 WHERE _id=?').run(id(2));
assert.equal((await send(2)).status,'sent');assert.equal(requests.length,1);
assert.equal(requests[0].body.to[0],'visitor@example.invalid');
assert.match(requests[0].body.text,/https:\/\/gitpull.cn\/post\/20261229\//);
assert.equal((await send(2)).status,'duplicate');assert.equal(requests.length,1);
row(3,{url:'20260814',pid:root,rid:root});assert.equal((await send(3)).status,'ineligible');
row(4,{mail:'nomail@example.invalid',optIn:false});row(5,{pid:id(4),rid:id(4)});assert.equal((await send(5)).status,'ineligible');
row(6,{pid:root,rid:root,mail:'VISITOR@EXAMPLE.INVALID'});assert.equal((await send(6)).status,'ineligible');
row(7,{pid:root,rid:root});
assert.deepEqual((await Promise.all([send(7),send(7)])).map(x=>x.status).sort(),['duplicate','sent']);assert.equal(requests.length,2);
row(8,{pid:root,rid:root});assert.equal((await sendEligibleReply(db,'test-fake-key',id(8),async()=>new Response('error',{status:403}))).status,'failed');assert.equal((await send(8)).status,'duplicate');
row(9,{pid:root,rid:root});row(10,{pid:root,rid:root});row(11,{pid:root,rid:root});assert.equal((await send(9)).status,'sent');assert.equal((await send(10)).status,'sent');assert.equal((await send(11)).status,'duplicate');
assert.equal(sqlite.prepare('SELECT count(*) AS n FROM gitblog_reply_notifications').get().n,5);
const fake={async fetch(req){const body=await req.json();return new Response(JSON.stringify(body.event==='COMMENT_SUBMIT'?{code:1,mail:body.mail}:{code:0,data:[{nick:'visitor',mail:'visitor@example.invalid',mailMd5:'privatehash',avatar:'https://qq.example.invalid/',ip:'private',replies:[{mail:'nested@example.invalid',comment:'hello'}]}]}),{headers:{'Content-Type':'application/json'}})}};
const handler=wrap(fake);
const request=body=>new Request('https://comments.gitpull.cn',{method:'POST',body:JSON.stringify(body)});
assert.equal((await (await handler.fetch(request({event:'COMMENT_SUBMIT',mail:'visitor@example.invalid'}),{},{})).json()).mail,'');
const result=await (await handler.fetch(request({event:'COMMENT_GET'}),{},{})).json();
assert.deepEqual(result.data,[{nick:'visitor',replies:[{comment:'hello'}]}]);
console.log('PASS pending gating, approval, isolation, opt-in, no self, concurrent dedup, failure handling, cap, privacy scrub and absent consent');

const owner='review@example.invalid';
const env={DB:db,RESEND_API_KEY:'test-fake-key',MODERATION_EMAIL:owner};
const notify=(n,overrides={})=>notifySubmission({...env,...overrides},id(n),mock);
// Simulate Twikoo's response independently of the visitor's untrusted fields.
async function dispatch(body,upstream) {
  const tasks=[];
  const worker=wrap({fetch:async()=>Response.json(upstream)},mock);
  const response=await worker.fetch(request(body),env,{waitUntil:task=>tasks.push(task)});
  assert.deepEqual(await response.json(),upstream);
  return Promise.all(tasks);
}
const submit=(n,code=0)=>dispatch({
  event:'COMMENT_SUBMIT',url:'https://private.invalid',nick:'private-nick',
  markdown:'private-drawing',mail:'private@example.invalid',gitblogReplyOptIn:true
},{code,id:id(n)});
const moderate=(n,isSpam)=>dispatch({event:'COMMENT_SET_FOR_ADMIN',id:id(n),set:{isSpam}},{code:0});
requests.length=0;
for(const [n,url,label] of [
  [12,'20261229','文章评论'],[13,'gitblog-notes-feed','访客留言'],
  [14,'/studio/wall','手写便签'],[15,'tool-codec','工具页评论'],[16,'https://private.invalid','文章评论']
]) {
  row(n,{url,spam:1,mail:'private@example.invalid'});
  assert.deepEqual(await submit(n),[{status:'sent'}]);
  const delivery=requests.at(-1);
  assert.equal(delivery.url,'https://api.resend.com/emails');
  assert.equal(delivery.redirect,'manual');
  assert.equal(delivery.headers['Idempotency-Key'],'gitblog-review/'+id(n));
  assert.deepEqual(delivery.body.to,[owner]);
  assert.ok(delivery.body.subject.includes(label+'待审核'));
  assert.match(delivery.body.text,/北京时间 2026-12-31 01:23/);
  assert.match(delivery.body.text,/https:\/\/gitpull\.cn\/admin\/comments\.html$/);
  assert.doesNotMatch(JSON.stringify(delivery.body),/private|test-fake-key/);
}
assert.deepEqual(await submit(12),[{status:'duplicate'}]);
assert.deepEqual(await moderate(12,true),[]);
row(17,{spam:1,master:1});
row(18,{spam:1});
row(19,{mail:'reader@example.invalid',optIn:true});
assert.deepEqual(await submit(18,1),[]);
assert.deepEqual(await submit(17),[{status:'ineligible'}]);
assert.deepEqual(await submit(19),[{status:'ineligible'}]);
assert.deepEqual(await submit(999),[{status:'ineligible'}]);
for(const overrides of [{RESEND_API_KEY:''},{MODERATION_EMAIL:undefined},{MODERATION_EMAIL:owner+'\r\nBcc: spam@example.invalid'}]) {
  assert.equal((await notify(18,overrides)).status,'disabled');
}
assert.equal(requests.length,5);

// A pending reply reaches the owner once. Approval has its own subscriber claim.
const thread={pid:id(19),rid:id(19)};
row(20,{...thread,spam:1});
await Promise.all([submit(20),submit(20)]);
assert.equal(requests.length,6);
assert.deepEqual(requests.at(-1).body.to,[owner]);
assert.match(requests.at(-1).body.subject,/评论回复待审核/);
assert.deepEqual(await moderate(20,false),[{status:'ineligible'}]); // still held in D1
sqlite.prepare('UPDATE comment SET isSpam=0 WHERE _id=?').run(id(20));
assert.deepEqual(await moderate(20,false),[{status:'sent'}]);
assert.deepEqual(await moderate(20,false),[{status:'duplicate'}]);
assert.equal(requests.length,7);
assert.deepEqual(requests.at(-1).body.to,['reader@example.invalid']);
assert.equal(requests.at(-1).headers['Idempotency-Key'],'gitblog-reply/'+id(20));
row(21,thread);
assert.deepEqual(await submit(21),[{status:'sent'}]);
assert.deepEqual(requests.at(-1).body.to,['reader@example.invalid']);
console.log('PASS moderation categories, trusted recipient, privacy, submission gating and distinct approval deduplication');

// Exercise both rolling limits with an isolated ledger in the in-memory database.
sqlite.exec('DELETE FROM gitblog_reply_notifications');
requests.length=0;
for(let n=100;n<=145;n++) {
  row(n,{spam:1});
  await notify(n);
}
assert.equal(requests.length,45);
for(let n=200;n<=245;n++) {
  const parent=n+100;
  row(parent,{mail:'reader@example.invalid',optIn:true});
  row(n,{pid:id(parent),rid:id(parent)});
  await notify(n);
}
assert.equal(requests.length,90);
sqlite.prepare('UPDATE gitblog_reply_notifications SET created=? WHERE reply_id=?')
  .run(Date.now()-86400001,'review-'+id(100));
assert.equal((await notify(145)).status,'sent');
assert.equal(requests.length,91);
assert.equal(unexpectedFetches,0);
console.log('PASS moderation cap, shared quota, rolling expiry and offline-only transport');
