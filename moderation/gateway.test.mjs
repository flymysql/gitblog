import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import grantIssuer from '../cloudbase/functions/gitblog-comments/moderation-grant.js';
import gh from '../cloudbase/functions/gitblog-comments/github-handlers.js';
import { createModerationGateway, validGrant } from './gateway.mjs';

const origin = 'https://gitpull.cn';
const grantKey = randomBytes(32).toString('hex');
const editorKey = randomBytes(32).toString('hex');
process.env.COMMENT_ADMIN_SECRET = editorKey;
const { verifyEditorSession } = gh.createGithubHandlers({});
function editorSession(expiry) {
  const nonce = randomBytes(12).toString('hex');
  return expiry + '.' + nonce + '.' + createHmac('sha256', editorKey).update(expiry + ':' + nonce).digest('hex');
}
const issue = session => grantIssuer.issueModerationGrant({ editorSession: session }, { key: grantKey, verifyEditorSession });
const grant = issue(editorSession(Date.now() + 1000 * 60 * 60)).grant;
const call = (suffix = '', headers = {}, extra = {}) => new Request('https://comment-host.test/api/moderation' + suffix, {
  ...extra, headers: { Origin: origin, Authorization: 'Bearer ' + grant, ...headers },
});
const upstream = [];
const gateway = createModerationGateway({
  origin, grantKey, walineOrigin: 'https://waline.test', email: 'test@example.test', password: 'fixture',
  fetchImpl: async (url, init) => {
    upstream.push({ url: new URL(url), init });
    const data = url.endsWith('/api/token') ? { type: 'administrator', token: 'upstream-test-token' } :
      init.method === 'GET' ? { waitingCount: 1, totalPages: 1, data: [{
        objectId: 7, nick: '访客', url: '/post/test/', status: 'waiting', comment: '<p>示例</p>',
        mail: 'hidden@example.test', ip: '192.0.2.1',
      }] } : {};
    return Response.json({ errno: 0, data });
  },
});

test('issuer requires a valid CloudBase session and caps scope and expiry', () => {
  assert.equal(issue('').code, 401);
  assert.equal(issue(editorSession(Date.now() - 2000)).code, 401);
  assert.equal(issue(editorSession(Date.now() + 60000).replace(/.$/, x => x === '0' ? '1' : '0')).code, 401);
  const now = Date.now();
  const session = editorSession(now + 2500);
  const scoped = issue(session).grant;
  assert.ok(validGrant(scoped, grantKey, now));
  assert.equal(validGrant(scoped, grantKey, now + 2500), false);
  assert.equal(validGrant(scoped.replace(/.$/, x => x === '0' ? '1' : '0'), grantKey), false);
  assert.equal(validGrant(session, grantKey), false);
  assert.equal(verifyEditorSession(scoped), false);
});

test('gateway denies foreign origins, missing grants and use of original editor session', async () => {
  const before = upstream.length;
  assert.equal((await gateway(call('', { Origin: 'https://other.test' }))).status, 403);
  assert.equal((await gateway(call('', { Authorization: '' }))).status, 401);
  assert.equal((await gateway(call('', { Authorization: 'Bearer ' + editorSession(Date.now() + 5000) }))).status, 401);
  const preflight = await gateway(call('', {}, { method: 'OPTIONS' }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin);
  assert.equal(preflight.headers.get('Access-Control-Allow-Credentials'), null);
  assert.equal(upstream.length, before);
});

test('gateway returns a scoped queue without personal contact and network details', async () => {
  const res = await gateway(call('?status=waiting&page=1'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  const data = await res.json();
  assert.equal(data.comments[0].id, '7');
  assert.equal(data.count, 1);
  assert.equal(Object.hasOwn(data.comments[0], 'mail'), false);
  assert.equal(Object.hasOwn(data.comments[0], 'ip'), false);
  assert.equal(upstream.at(-1).url.searchParams.get('type'), 'list');
  assert.equal(upstream.at(-1).init.headers.Authorization, 'Bearer upstream-test-token');
  assert.equal(upstream.at(-1).init.redirect, 'error');
});

test('gateway allows status-only mutations and rejects arbitrary path/body/method', async () => {
  const modify = param => call('', { 'Content-Type': 'application/json' }, { method: 'POST', body: JSON.stringify(param) });
  const before = upstream.length;
  assert.equal((await gateway(modify({ id: '../user', status: 'approved' }))).status, 400);
  assert.equal((await gateway(modify({ id: '7', status: 'approved', comment: 'overwrite' }))).status, 400);
  assert.equal((await gateway(modify({ id: '7', status: 'x'.repeat(1100) }))).status, 413);
  assert.equal((await gateway(call('?page=0'))).status, 400);
  assert.equal((await gateway(call('', {}, { method: 'DELETE' }))).status, 405);
  assert.equal(upstream.length, before);
  assert.equal((await gateway(modify({ id: '7', status: 'approved' }))).status, 200);
  assert.equal(upstream.at(-1).url.pathname, '/api/comment/7');
  assert.deepEqual(JSON.parse(upstream.at(-1).init.body), { status: 'approved' });
});
