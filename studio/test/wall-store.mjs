import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG} from '../../assets/js/config.js';
import {encodeInk,INKS} from '../../assets/js/ink-codec.js';
import {INK_LIMIT,listNotes,parseWallHash,postNote} from '../src/wall-store.js';

const stroke = {color:INKS[1],width:8,points:[[10,10,.5],[120,220,.6]]};
const ink = encodeInk([stroke]);
const eraser = encodeInk([stroke,{...stroke,eraser:true}]);
const large = encodeInk(Array.from({length:101},() => stroke),4096);
const note = {shape:'square',slot:23,ink};
const hash = '#wall-v1.square.23.' + ink;
const html = '<p><a href="/studio/' + hash + '">手写便签</a></p>';
const id = n => n.toString(16).padStart(32,'0');
const row = (n,extra) => ({id:id(n),created:n,comment:html,isSpam:false,...extra});
const page = (data,more=false) => ({code:0,data,more});
const config = {code:0,config:{REQUIRED_FIELDS:'none',LIMIT_LENGTH:'1000'}};
const saved = {code:0,id:id(1),accessToken:'private-token'};

// All requests end here, including malformed submissions and transport failures.
function fixture(t,...responses) {
  const calls = [];
  t.mock.method(globalThis,'fetch',async (endpoint,options) => {
    calls.push({endpoint,options,...JSON.parse(options.body)});
    const body = responses.shift();
    if (!body) throw new TypeError('offline');
    return body instanceof Response ? body : Response.json(body);
  });
  return calls;
}

test('anonymous submission uses a separate thread and verifies the exact public link',async t => {
  const calls = fixture(t,config,saved,page([row(1)]));
  assert.deepEqual(await postNote({...note,nick:'private',mail:'private@example.org'}),{id:id(1),pending:false});
  assert.deepEqual(calls.map(c => c.event),['GET_CONFIG','COMMENT_SUBMIT','COMMENT_GET']);
  for (const c of calls) {
    assert.equal(c.options.credentials,'omit');
    assert.equal(c.options.referrerPolicy,'no-referrer');
    assert.equal(c.options.redirect,'error');
    assert.equal(c.options.method,'POST');
    assert.equal(c.options.headers.Authorization,undefined);
    assert.equal(c.endpoint,CONFIG.twikoo.envId);
    assert.equal(c.accessToken,null);
    assert.ok(!c.options.body.includes('private'));
  }
  const [,submit,check] = calls;
  assert.equal(submit.url,'/studio/wall');
  assert.equal(check.url,submit.url);
  assert.equal(submit.mail,'');
  assert.equal(submit.gitblogReplyOptIn,false);
  assert.ok(submit.ua && submit.nick);
  assert.equal(submit.markdown,'[手写便签](/studio/'+hash+')');
  assert.equal(submit.comment,html);
  assert.ok(submit.markdown.length - ink.length + INK_LIMIT <= 1000);
  assert.deepEqual(parseWallHash(hash),note);
});

test('a detailed drawing fits the 1000-character site but is blocked if that limit drops',async t => {
  const drawing = {...note,ink:encodeInk(Array.from({length:100},()=>stroke),INK_LIMIT)};
  assert.ok(drawing.ink.length > 900 && drawing.ink.length <= 950);
  const calls = fixture(t,config,saved,page([row(1,{comment:html.replace(ink,drawing.ink)})]),
    {code:0,config:{LIMIT_LENGTH:'500'}});
  assert.deepEqual(await postNote(drawing),{id:id(1),pending:false});
  assert.ok(calls[1].markdown.length <= 1000);
  await assert.rejects(postNote(drawing),/长度限制/);
  assert.equal(calls.filter(c => c.event === 'COMMENT_SUBMIT').length,1);
});

test('pending if hidden, missing, changed, or the public read fails after a successful submission',async t => {
  for (const reply of [page([row(1,{isSpam:true,isOwner:true})]),page([row(2)]),
    page([row(1,{comment:html.replace('square','cloud')})]),{code:1000},null]) {
    const calls = fixture(t,config,saved,reply);
    assert.deepEqual(await postNote(note),{id:id(1),pending:true});
    assert.equal(calls.filter(c => c.event === 'COMMENT_SUBMIT').length,1);
  }
});

test('uncertain writes never retry and errors never reflect untrusted server markup',async t => {
  for (const reply of [null,new Response('bad gateway',{status:502}),{code:0},{code:0,id:'bad id'}]) {
    const calls = fixture(t,config,reply);
    await assert.rejects(postNote(note),/无法确认/);
    assert.equal(calls.length,2);
  }
  fixture(t,config,{code:1000,message:'<script>'},config,{code:1000,message:'发言频率过高'},null);
  await assert.rejects(postNote(note),/^Error: 便签未通过提交检查，请稍后再试。$/);
  await assert.rejects(postNote(note),/频繁/);
  await assert.rejects(listNotes(),/暂时无法读取/);
});

test('site settings that disallow the anonymous note prevent submission',async t => {
  for (const settings of [{LIMIT_LENGTH:'8'},{REQUIRED_FIELDS:'nick,mail'},{CAPTCHA_PROVIDER:'Cap'}]) {
    const calls = fixture(t,{code:0,config:settings});
    await assert.rejects(postNote(note),/限制|匿名/);
    assert.deepEqual(calls.map(c => c.event),['GET_CONFIG']);
  }
});

test('invalid, erased or oversized drawings cannot become public or be opened via a hash',async t => {
  const calls = fixture(t);
  assert.ok(large.length > INK_LIMIT);
  for (const entry of [{shape:'constructor'},{shape:'circle'},{slot:-1},{slot:24},{slot:2.5},
    {slot:'1'},{ink:large},{ink:eraser},{ink:ink+'x'},{ink:null}])
    await assert.rejects(postNote({...note,...entry}),/便签格式/);
  assert.equal(calls.length,0);
  for (const shape of ['heart','square','cloud','ticket']) {
    assert.deepEqual(parseWallHash('#wall-v1.'+shape+'.0.'+ink),{shape,slot:0,ink});
  }
  for (const bad of [null,hash.slice(1),hash+'!',hash.replace('v1','v2'),hash.replace('23','03'),
    hash.replace('23','24'),hash.replace('square','other'),hash.replace(ink,large),hash.replace(ink,eraser)])
    assert.equal(parseWallHash(bad),null);
});

test('only public top-level notes with a trusted canonical link and correct thread are returned',async t => {
  const invalid = [{isSpam:true},{isSpam:undefined},{pid:id(1)},{rid:id(1)},{url:'gitblog-notes-feed'},
    {created:'now'},{id:'unsafe'},{comment:html + '<img>'},{comment:html.replace(ink,large)},
    {comment:html.replace('/studio/','https://evil.invalid/studio/')},
    {comment:html.replace('/studio/','/notes.html')},{comment:html.replace(ink,ink+'x')}];
  fixture(t,page([null,...invalid.map((extra,i)=>row(i+10,extra)),row(1),row(1),
    row(2,{comment:html.replace('/studio/',CONFIG.site.url+'/studio/'),nick:'private',replies:[row(3)]})]));
  assert.deepEqual(await listNotes(),[{id:id(2),...note},{id:id(1),...note}]);
});

test('older pinned entries do not skip pages or displace any of the latest 24 notes',async t => {
  const rows = Array.from({length:24},(_,i)=>row(30-i));
  const calls = fixture(t,page([row(1,{top:true}),...rows.slice(0,8)],true),
    page(rows.slice(8,16),true),page(rows.slice(16),true));
  const notes = await listNotes();
  assert.deepEqual(notes.map(n => n.id),rows.map(r=>r.id));
  assert.deepEqual(calls.map(c=>c.before),[undefined,23,15]);
  assert.ok(calls.every(c=>c.sort === 'newest' && c.url === '/studio/wall'));
});
