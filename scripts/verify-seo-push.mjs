// Exercise submission logic without spending any search engine quota.
import assert from 'node:assert/strict';
import { CONFIG } from '../assets/js/config.js';
import {
  parseSeoFromConfig,
  pushBaiduUrls,
  pushIndexNow,
  formatIndexNowFailure,
  submissionUrls,
  selectChangedSubmissionUrls,
} from './seo-build.mjs';

assert.ok(!CONFIG.seo?.baiduPush?.token, 'Do not publish Baidu credentials');
const site = 'https://example.org';
const legacy = 'seo: { baiduPush: { enabled: true, token: "legacy" } }';
delete process.env.BAIDU_PUSH_TOKEN;
assert.equal(parseSeoFromConfig(legacy).baiduPushToken, '');
process.env.BAIDU_PUSH_TOKEN = 'test-only';
assert.equal(parseSeoFromConfig(legacy).baiduPushToken, 'test-only');

const { urlList, recent } = submissionUrls(CONFIG.site.url);
assert.ok(urlList.every(url => !url.includes('/tools/tools/')));
assert.ok(recent.every(url => url.includes('/post/') && urlList.includes(url)));
const posts = Array.from({ length: 22 }, (_, i) =>
  `<url><loc>${site}/post/${i}/</loc><lastmod>2026-01-${String(i + 1).padStart(2, '0')}</lastmod></url>`);
const xml = `<urlset><url><loc>${site}/</loc></url>${posts.join('')}${posts[0]}</urlset>`;
const sample = submissionUrls(site, xml);
assert.equal(sample.urlList.length, 23);
assert.equal(sample.recent.length, 20);
assert.equal(sample.recent[0], site + '/post/21/');
assert.throws(() => submissionUrls('https://other.example.org', xml));

// Incremental selection: unchanged sitemap yields empty list
const unchanged = selectChangedSubmissionUrls(site, xml, xml);
assert.equal(unchanged.changed, false);
assert.deepEqual(unchanged.urlList, []);
assert.deepEqual(unchanged.recent, []);

// Incremental selection: added + updated entries only
const nextXml = `<urlset>
  <url><loc>${site}/</loc><lastmod>2026-02-01</lastmod></url>
  <url><loc>${site}/post/0/</loc><lastmod>2026-01-01</lastmod></url>
  <url><loc>${site}/post/1/</loc><lastmod>2026-02-01</lastmod></url>
  <url><loc>${site}/post/new/</loc><lastmod>2026-02-02</lastmod></url>
</urlset>`;
const prevXml = `<urlset>
  <url><loc>${site}/</loc><lastmod>2026-01-01</lastmod></url>
  <url><loc>${site}/post/0/</loc><lastmod>2026-01-01</lastmod></url>
  <url><loc>${site}/post/1/</loc><lastmod>2026-01-02</lastmod></url>
</urlset>`;
const diff = selectChangedSubmissionUrls(site, nextXml, prevXml);
assert.equal(diff.changed, true);
assert.deepEqual(diff.urlList, [`${site}/`, `${site}/post/1/`, `${site}/post/new/`]);
assert.deepEqual(diff.recent, [`${site}/post/new/`, `${site}/post/1/`]);

const request = { site: 'example.org', token: 'test-only', urlList: sample.recent };
const indexNowReq = {
  host: 'example.org',
  key: '0123456789abcdef0123456789abcdef',
  keyLocation: 'https://example.org/0123456789abcdef0123456789abcdef.txt',
  urlList: [`${site}/post/new/`],
};
const originalFetch = globalThis.fetch;
try {
  for (const body of ['{}', 'not JSON', '{"error":401}', '{"success":0}', '{"success":2}']) {
    globalThis.fetch = async () => new Response(body);
    const result = await pushBaiduUrls(request);
    assert.equal(result.ok, body === '{"success":2}');
    if (result.ok) assert.equal(result.count, 2);
  }
  globalThis.fetch = async url => { throw new Error(url); };
  const failure = await pushBaiduUrls(request);
  assert.ok(!failure.ok && !JSON.stringify(failure).includes(request.token));

  // IndexNow stops after primary succeeds (avoids redundant double POST)
  const called = [];
  globalThis.fetch = async url => {
    called.push(url);
    return new Response('', { status: 200 });
  };
  const okPush = await pushIndexNow(indexNowReq);
  assert.equal(okPush.ok, true);
  assert.equal(called.length, 1);

  // IndexNow records detailed 403 error code and message across fallback
  globalThis.fetch = async () => new Response(
    JSON.stringify({ errorCode: 'UserForbiddedToAccessSite', message: 'Please verify the site' }),
    { status: 403 }
  );
  const forbiddenPush = await pushIndexNow(indexNowReq);
  assert.equal(forbiddenPush.ok, false);
  assert.equal(forbiddenPush.results.length, 2);
  assert.match(formatIndexNowFailure(forbiddenPush), /HTTP 403.*UserForbiddedToAccessSite/);
} finally {
  globalThis.fetch = originalFetch;
}
console.log(`Verified submission logic for ${urlList.length} sitemap URLs and ${recent.length} recent posts.`);
