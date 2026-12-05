const { strict: assert } = require('node:assert');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../functions/gitblog-comments/index.js'), 'utf8');
function fixture() {
  const path = 'test-post';
  const rows = [
    { _id: 'visible', path, status: 'visible', contentHtml: '<p>Visible comment</p><img src="https://test.invalid/a.png">', email: 'private@example.test' },
    { _id: 'hidden', path, status: 'deleted', contentHtml: '<p>Do not publish</p>' },
    { _id: 'pending', path, status: 'pending', contentHtml: '<p>Pending private comment</p>' },
  ];
  const calls = [];
  const rate = { doc: () => ({
    get: async () => ({ data: [] }),
    set: async () => { calls.push('rate'); },
  }) };
  const comments = {
    where(params) {
      return {
        orderBy: () => ({ limit: () => ({ get: async () => ({ data: rows.filter(r => r.path === params.path) }) }) }),
      };
    },
    add: async row => { calls.push('comment add'); rows.push({ ...row, _id: 'new' }); return { id: 'new' }; },
  };
  const db = {
    collection(name) {
      calls.push(name);
      if (name === 'gitblog_comments') return comments;
      if (name === 'gitblog_comment_rates') return rate;
      throw new Error('Unexpected collection: ' + name);
    },
  };
  const sandbox = {
    exports: {}, console, process: { env: {} },
    require(name) {
      if (name === '@cloudbase/node-sdk') return { init: () => ({ database: () => db }) };
      if (name === './pv-handlers') return { createPvHandlers: () => ({}) };
      if (name === './github-handlers') return { createGithubHandlers: () => ({}) };
      if (name === 'crypto') return require('node:crypto');
      throw new Error('Unexpected dependency: ' + name);
    },
  };
  vm.runInNewContext(source, sandbox);
  return { path, rows, calls, run: sandbox.exports.publicMain };
}

test('a visitor sees existing visible comments but not deleted, pending, or private fields', async () => {
  const { path, run } = fixture();
  const result = await run({ action: 'GET', path }, {});
  assert.equal(result.ok, true);
  assert.equal(result.comments.length, 1);
  assert.equal(result.comments[0]._id, 'visible');
  assert.equal(result.comments[0].contentHtml, '<p>Visible comment</p>');
  assert.equal(result.comments[0].email, undefined);
});

test('text comment writes through the existing collection and reads back', async () => {
  const { path, run, calls } = fixture();
  const res = await run({ action: 'POST', path, nick: 'Tester', contentHtml: '<p>Test text</p>' }, {});
  assert.equal(res.ok, true);
  assert.equal(res.id, 'new');
  assert.ok(calls.includes('rate'));
  const result = await run({ action: 'GET', path }, {});
  assert.equal(result.comments.find(c => c._id === 'new').contentHtml, '<p>Test text</p>');
});

test('visitor handler never runs admin, backup, cleanup or upload actions', async () => {
  const { run, calls } = fixture();
  for (const action of ['CLEANUP', 'ADMIN_EXPORT', 'ADMIN_LIST', 'ADMIN_DELETE', 'PV_IMPORT', 'GH_PUT_CONTENTS', 'UPLOAD', 'IMAGE', 'DISCARD_UPLOAD']) {
    assert.equal((await run({ action }, {})).code, 403);
  }
  assert.equal((await run({ type: 'timer' }, {})).code, 403);
  assert.equal(calls.length, 0);
});

test('the visitor iframe selects only the configured public endpoint, without an old HTTP fallback', () => {
  const front = readFileSync(join(__dirname, '../../assets/js/cloudbase-comments.js'), 'utf8');
  const router = front.slice(front.indexOf('function resolveEmbedPageUrl('), front.indexOf('const EMBED_BASE_HINT'));
  const makeUrl = vm.runInNewContext(router + '\nresolveEmbedPageUrl', {
    URL, document: { documentElement: { getAttribute: () => 'light' } },
    shouldUseMobileCommentDock: () => false,
  });
  const old = {
    envId: 'test-env', embedBaseUrl: 'https://old.example.test', functionName: 'gitblog-comments',
    httpUrl: 'https://old-api.example.test/',
  };
  const prior = new URL(makeUrl(old, 'test-post'));
  assert.equal(prior.searchParams.get('fn'), 'gitblog-comments');
  const pub = { ...old, publicCommentFunctionName: 'gitblog-comments-public', publicCommentEmbedBaseUrl: 'https://comments.example.test' };
  const url = new URL(makeUrl(pub, 'test-post'));
  assert.equal(url.origin, 'https://comments.example.test');
  assert.equal(url.searchParams.get('fn'), 'gitblog-comments-public');
  assert.equal(url.searchParams.get('allowImage'), '0');
  assert.equal(url.searchParams.has('httpUrl'), false);
});
