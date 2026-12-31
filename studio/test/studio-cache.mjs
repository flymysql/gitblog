import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../../sw.js',import.meta.url),'utf8');
const origin = 'https://example.org';

function worker() {
  const handlers = {}, stores = new Map(), requests = [];
  const caches = {
    keys:async () => [...stores.keys()],
    delete:async key => stores.delete(key),
    match:async (req,{cacheName} = {}) => {
      for (const [name,entries] of stores) {
        if ((!cacheName || name === cacheName) && entries.has(req.url)) return entries.get(req.url).clone();
      }
    },
    open:async name => {
      if (!stores.has(name)) stores.set(name,new Map());
      const entries = stores.get(name);
      return {
        put:async (req,res) => entries.set(req.url,res),
        keys:async req => [...entries.keys()].filter(url => url.split('?')[0] === req.url.split('?')[0]).map(url => new Request(url)),
        delete:async req => entries.delete(req.url)
      };
    }
  };
  const self = {location:{origin}, registration:{}, clients:{claim(){}},
    addEventListener:(type,handler) => {handlers[type]=handler}};
  const api = {caches,requests,online:true,
    async get(path,options) {
      const request = new Request(origin+path, options), pending = [];
      let answer;
      handlers.fetch({request,respondWith:p=>{answer=p},waitUntil:p=>pending.push(p)});
      const result = await answer;
      await Promise.all(pending);
      return result?.text();
    },
    activate() {
      const pending = [];
      handlers.activate({waitUntil:p=>pending.push(p)});
      return Promise.all(pending);
    }
  };
  runInNewContext(source,{self,caches,URL,Request,fetch:async req => {
    requests.push(req.url);
    if (!api.online) throw Error('offline');
    return new Response(String(requests.length));
  }});
  return api;
}

test('hashed room resources survive blog cache cleanup and offline visits without revalidation',async () => {
  const sw=worker();
  const files=['assets/geometry.bin','assets/coast.webp','dist/room.js','dist/room.css']
    .map(path=>'/blog/studio/'+path+'?v=012345abcdef');
  for(const path of files) await sw.get(path);
  await sw.caches.open('runtime-20251231000000');
  await sw.caches.open('unrelated');
  await sw.activate();
  assert.ok(!(await sw.caches.keys()).includes('runtime-20251231000000'));
  assert.ok((await sw.caches.keys()).includes('unrelated'));
  sw.online=false;
  for(const [i,path] of files.entries()) assert.equal(await sw.get(path),String(i+1));
  assert.equal(sw.requests.length,files.length);
});

test('only reuse matching hashes and retain one previous version per resource',async () => {
  const sw=worker();
  const file=n=>'/studio/assets/person.bin?v=00000000000'+n;
  for(const n of [1,2,3,2,3]) assert.equal(await sw.get(file(n)),String(n));
  sw.online=false;
  await assert.rejects(sw.get(file(1)),/offline/);
  await assert.rejects(sw.get(file(4)),/offline/);
});

test('article and project catalogues still refresh when explicitly requested',async () => {
  for (const path of ['/studio/projects.json','/data/posts.json']) {
    const sw=worker();
    await sw.get(path,{cache:'no-cache'});
    assert.equal(await sw.get(path,{cache:'no-cache'}),'2');
    sw.online=false;
    assert.equal(await sw.get(path,{cache:'no-cache'}),'2');
  }
});
