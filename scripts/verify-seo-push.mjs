// Exercise submission logic without spending any search engine quota.
import assert from 'node:assert/strict';
import { CONFIG } from '../assets/js/config.js';
import { parseSeoFromConfig, pushBaiduUrls, submissionUrls } from './seo-build.mjs';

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

const request = { site: 'example.org', token: 'test-only', urlList: sample.recent };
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
} finally {
  globalThis.fetch = originalFetch;
}
console.log(`Verified submission logic for ${urlList.length} sitemap URLs and ${recent.length} recent posts.`);
