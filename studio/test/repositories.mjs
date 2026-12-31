import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projectList, fetchProjects, savedProjects, projectIntro, validName} from '../src/repositories.js';

function repo(name, day = 1, fields = {}) {
  return {name,owner:{login:'flymysql'},private:false,visibility:'public',
    updated_at:'2026-11-'+String(day).padStart(2,'0')+'T00:00:00Z',
    pushed_at:'2026-01-01T00:00:00Z', ...fields};
}
test('the desk orders public, owned repositories by update, not push or star count', () => {
  const list = projectList([
    repo('old',1,{stargazers_count:20,pushed_at:'2026-12-30T00:00:00Z'}),
    repo('new',4,{fork:true,archived:true}), repo('New',3),
    repo('private',7,{private:true}),repo('other',5,{owner:{login:'other'}}),
    repo('hidden',1,{visibility:'internal'}),repo('invalid',1,{updated_at:null}),
    repo('missing',1,{private:undefined}),repo('bad/path',12), null
  ]);
  assert.deepEqual(list.map(r=>r.name),['new','old']);
  assert.ok(list[0].fork && list[0].archived);
  assert.equal(list[0].description,'');
  assert.equal(list[1].stars,20);
  assert.equal('owner' in list[0],false);
});
test('pagination uses the same public owner and order on every request', async () => {
  let calls = 0;
  const rows = await fetchProjects(async url => {
    const endpoint = new URL(url);
    assert.equal(endpoint.origin + endpoint.pathname,'https://api.github.com/users/flymysql/repos');
    assert.deepEqual(Object.fromEntries(endpoint.searchParams),{
      type:'owner', sort:'updated', direction:'desc', per_page:'100', page:String(++calls)
    });
    return calls === 1 ? Array.from({length:100},(_,i)=>repo('r'+i)) : [repo('r0',2),repo('extra',4)];
  });
  assert.equal(rows.length,101);
  assert.equal(rows[0].name,'extra');
  assert.equal(calls,2);
  await assert.rejects(fetchProjects(async()=>({message:'rate limited'})));
});
test('anonymous refresh failure can fall back to the checked-in public catalogue',async t=>{
  const raw = readFileSync(new URL('../projects.json', import.meta.url),'utf8');
  t.mock.method(globalThis,'fetch',async (url,options) => {
    if (url === 'projects.json') return new Response(raw);
    assert.equal(options.credentials,'omit');
    assert.equal(options.headers.Authorization,undefined);
    return new Response('{}',{status:403});
  });
  await assert.rejects(fetchProjects(),/403/);
  const items = await savedProjects();
  assert.ok(items.length);
  assert.equal(new Set(items.map(x=>x.name)).size,items.length);
  for (const [i,item] of items.entries()) {
    if (i) assert.ok(Date.parse(items[i-1].updated_at)>=Date.parse(item.updated_at));
    assert.ok(validName(item.name));
    assert.ok(!('url' in item) && !('owner' in item) && !('permissions' in item));
  }
});
test('README uses only the selected repository and falls back on missing translations', async t => {
  const requests=[];
  t.mock.method(globalThis,'fetch',async (url,options) => {
    requests.push(url);
    assert.equal(options.credentials,'omit');
    return url.endsWith('/README.md') ?
      new Response('[中文](https://other.test/README.zh.md)\n\nA project introduction.') :
      new Response('',{status:404});
  });
  for(const path of ['','..','x/../../y','%2e%2e','https://other.test'])assert.equal(await projectIntro(path),'');
  assert.match(await projectIntro('Valid.name-2'),/A project introduction/);
  assert.deepEqual(requests, ['README.md','README.zh.md'].map(f=>'https://raw.githubusercontent.com/flymysql/Valid.name-2/HEAD/'+f));
});
