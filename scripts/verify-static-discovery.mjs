// Verify the generated site, without a browser, JavaScript execution or network.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { load } from 'cheerio';
import { CONFIG } from '../assets/js/config.js';

const root = process.cwd();
const home = new URL(CONFIG.site.url.replace(/\/+$/, '') + '/');
const posts = JSON.parse(readFileSync('data/posts.json', 'utf8')).posts.filter(post => !post.draft);
const articleUrl = post => new URL(`post/${encodeURIComponent(post.urlKey)}/`, home).href;
const expected = new Set(posts.map(articleUrl));
assert.equal(expected.size, posts.length, 'Duplicate public article URL');
function readPage(url) {
  const relative = decodeURIComponent(url.pathname.slice(home.pathname.length));
  const filename = resolve(root, relative + (url.pathname.endsWith('/') ? 'index.html' : ''));
  if (!filename.startsWith(root + sep) || !existsSync(filename) || !filename.endsWith('.html')) return null;
  return load(readFileSync(filename, 'utf8'));
}

// The build emits one wildcard group with literal legacy redirect exclusions.
const robots = readFileSync('robots.txt', 'utf8').trim().split(/\r?\n/).filter(Boolean);
assert.deepEqual(robots.slice(0, 2), ['User-agent: *', 'Allow: /']);
assert.equal(robots.at(-1), `Sitemap: ${new URL('sitemap.xml', home)}`);
const blocked = robots.slice(2, -1).map(line => {
  assert.match(line, /^Disallow: \/[\w.-]+\.html$/);
  return line.slice('Disallow: '.length);
});
const xml = load(readFileSync('sitemap.xml', 'utf8'), { xml: true });
assert.equal(xml('urlset').attr('xmlns'), 'http://www.sitemaps.org/schemas/sitemap/0.9');
const sitemap = new Map();
for (const entry of xml('urlset > url').toArray()) {
  const loc = xml(entry).children('loc').text();
  const url = new URL(loc);
  assert.ok(loc.startsWith(home.href) && !url.search && !url.hash, `Unexpected sitemap URL: ${loc}`);
  assert.ok(!blocked.some(path => url.pathname.startsWith(path)), `Robots blocks ${loc}`);
  assert.ok(!sitemap.has(loc), `Duplicate sitemap URL: ${loc}`);
  sitemap.set(loc, xml(entry).children('lastmod').text());
}
for (const post of posts) {
  assert.equal(sitemap.get(articleUrl(post)), new Date(post.updated || post.date).toISOString(),
    `Missing or incorrect article lastmod: ${post.slug}`);
}

function checkMetadata($, href) {
  assert.equal($('head title').length, 1, href);
  assert.ok($('head title').text().trim() && !$('head title').text().includes('加载中'), href);
  assert.equal($('head meta[name="description"]').length, 1, href);
  assert.ok($('head meta[name="description"]').attr('content')?.trim(), href);
  assert.equal($('head link[rel="canonical"]').length, 1, href);
  assert.equal($('head link[rel="canonical"]').attr('href'), href, `Incorrect canonical: ${href}`);
  assert.equal($('head meta[name="robots"]').length, 1, href);
  assert.equal($('head meta[name="robots"]').attr('content'), 'index, follow', href);
  assert.doesNotMatch($('head meta[name="googlebot"]').attr('content') || '', /noindex|none/i, href);
}

for (const file of ['', 'archives.html', 'series.html', 'tags.html', 'notes.html', 'studio/']) {
  const url = new URL(file, home);
  assert.ok(sitemap.has(url.href), `Missing sitemap entry: ${url}`);
  checkMetadata(readPage(url), url.href);
}
for (const href of sitemap.keys()) {
  if (href.startsWith(home.href + 'tools/')) checkMetadata(readPage(new URL(href)), href);
}
const homeTags = readPage(home)('#tagCloud a[href]');
const tagCount = new Set(posts.flatMap(post => post.tags || [])).size;
assert.equal(homeTags.length, Math.min(20, tagCount), 'Missing homepage tag links');
for (const link of homeTags.toArray()) {
  const url = new URL(link.attribs.href, home);
  assert.ok(url.hash, 'Homepage tag must point to a group');
  url.hash = '';
  assert.equal(url.href, new URL('tags.html', home).href);
}

function checkDirectory(file, selector, entries) {
  const url = new URL(file, home);
  const $ = readPage(url);
  const links = $(selector).toArray().map(el => new URL($(el).attr('href'), url).href);
  assert.deepEqual(links.sort(), entries.map(articleUrl).sort(), `Incorrect static links: ${file}`);
}
checkDirectory('tags.html', '#groupList li a[href]',
  posts.flatMap(post => Array(Math.max(1, new Set(post.tags).size)).fill(post)));
checkDirectory('series.html', '#seriesList .series-item a[href]', posts.filter(p => p.series?.trim()));
console.log(`Verified robots.txt, ${sitemap.size} sitemap URLs, article dates, tag and series links.`);

const visited = new Set();
const queue = [home.href];
while (queue.length) {
  const href = queue.shift();
  if (visited.has(href)) continue;
  visited.add(href);
  const current = new URL(href);
  const $ = readPage(current);
  if (!$ || /noindex/i.test($('meta[name="robots"]').attr('content') || '')) continue;
  for (const link of $('a[href]').toArray()) {
    let url;
    try { url = new URL($(link).attr('href'), current); }
    catch { continue; } // Some migrated articles contain malformed external URLs.
    if (url.origin !== home.origin || !url.pathname.startsWith(home.pathname)) continue;
    url.hash = '';
    url.search = '';
    if (!visited.has(url.href)) queue.push(url.href);
  }
}
const missing = [...expected].filter(url => !visited.has(url));
assert.deepEqual(missing, [], `Articles unreachable through static HTML links: ${missing.join(', ')}`);

const archive = load(readFileSync('archives.html', 'utf8'));
assert.equal(archive('main > h1').length, 1, 'Archive must have one main heading');
assert.equal(archive('#archiveList').length, 1, 'Archive must have one list container');
assert.equal(archive('.archive-item').length, posts.length, 'Archive must list each public article once');
const archiveUrls = archive('.archive-item a.title[href]').toArray()
  .map(link => new URL(archive(link).attr('href'), home).href);
assert.equal(new Set(archiveUrls).size, posts.length, 'Archive must not duplicate article links');
assert.deepEqual(new Set(archiveUrls), expected, 'Archive must include every canonical public article');

for (const href of expected) {
  const $ = readPage(new URL(href));
  assert.ok($, `Missing generated article: ${href}`);
  assert.equal($('#article > .article-header .article-title').length, 1, `Duplicate article title: ${href}`);
  assert.equal($('#article > .article-body').length, 1, `Duplicate article body: ${href}`);
  checkMetadata($, href);
  const body = $('#article > .article-body');
  assert.ok(body.text().trim() || body.find('img, video, audio, iframe').length, `Empty article: ${href}`);
  const ldScripts = $('head script[type="application/ld+json"]').toArray().map(el => JSON.parse($(el).text()));
  const blogPosting = ldScripts.find(item => item['@type'] === 'BlogPosting');
  assert.ok(blogPosting, `Missing BlogPosting JSON-LD: ${href}`);
  if (blogPosting.publisher?.logo?.url) {
    assert.match(blogPosting.publisher.logo.url, /^https?:\/\//, `Relative publisher logo URL: ${href}`);
  }
  assert.equal($('#site-nav > nav').length, 1, `Missing or duplicate navigation: ${href}`);
  assert.equal($('#article > .post-neighbors').length, posts.length > 1 ? 1 : 0, `Missing or duplicate neighbors: ${href}`);
  assert.ok($('#article > .post-related').length <= 1, `Duplicate related list: ${href}`);
}

const adminFiles = readdirSync('admin').filter(name => name.endsWith('.html'));
for (const filename of adminFiles) {
  const $ = load(readFileSync(`admin/${filename}`, 'utf8'));
  assert.equal($('meta[name="robots"]').length, 1, `Duplicate admin robots: ${filename}`);
  assert.equal($('meta[name="robots"]').attr('content'), 'noindex, follow', `Admin page must not be indexed: ${filename}`);
}
console.log(`Static discovery verified: ${expected.size}/${expected.size} public articles reachable; archive, article markup/canonicals and ${adminFiles.length} admin exclusions passed.`);
