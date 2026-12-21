// SEO 构建辅助：站长验证 meta、结构化数据、IndexNow / 百度推送
import { readFileSync, writeFileSync } from 'node:fs';
import { load } from 'cheerio';
import { randomBytes } from 'node:crypto';

export function parseSeoFromConfig(cfgRaw = '') {
  const raw = String(cfgRaw || '');
  function nestedStr(...keys) {
    let block = raw;
    for (let i = 0; i < keys.length - 1; i++) {
      const re = new RegExp(`${keys[i]}\\s*:\\s*\\{`);
      const m = block.match(re);
      if (!m) return '';
      block = block.slice(m.index);
    }
    const last = keys[keys.length - 1];
    const re = new RegExp(`${last}\\s*:\\s*"([^"]*)"`);
    const m = block.match(re);
    return m ? m[1] : '';
  }
  function nestedBool(keys, fallback = false) {
    let block = raw;
    for (let i = 0; i < keys.length - 1; i++) {
      const re = new RegExp(`${keys[i]}\\s*:\\s*\\{`);
      const m = block.match(re);
      if (!m) return fallback;
      block = block.slice(m.index);
    }
    const last = keys[keys.length - 1];
    const re = new RegExp(`${last}\\s*:\\s*(true|false)`);
    const m = block.match(re);
    if (!m) return fallback;
    return m[1] === 'true';
  }
  return {
    indexNowEnabled: nestedBool(['seo', 'indexNow', 'enabled'], false),
    indexNowKey: nestedStr('seo', 'indexNow', 'key'),
    indexNowPushOnBuild: nestedBool(['seo', 'indexNow', 'pushOnBuild'], true),
    baiduPushEnabled: nestedBool(['seo', 'baiduPush', 'enabled'], false),
    baiduPushSite: nestedStr('seo', 'baiduPush', 'site'),
    baiduPushToken: process.env.BAIDU_PUSH_TOKEN?.trim() || '',
  };
}

export function buildWebsiteJsonLd({
  siteTitle,
  siteDesc,
  homeUrl,
  siteLocale,
  siteAuthor,
  siteLogo,
  siteAvatar,
}) {
  const publisher = siteAuthor
    ? { '@type': 'Person', name: siteAuthor, image: siteAvatar || undefined }
    : { '@type': 'Organization', name: siteTitle, logo: siteLogo || undefined };
  return stripUndefined({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: siteTitle,
    description: siteDesc || undefined,
    url: homeUrl,
    inLanguage: siteLocale || 'zh-CN',
    publisher,
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${homeUrl}?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  });
}

export function ensureIndexNowKeyFile(seo, baseUrl) {
  if (!seo.indexNowEnabled) return null;
  let key = String(seo.indexNowKey || '').trim();
  if (!key) {
    key = randomBytes(16).toString('hex');
    console.warn('[seo] IndexNow 已启用但未配置 key，本次使用临时 key（请写入 config.js 后重新 build）：', key);
  }
  if (!/^[a-zA-Z0-9-]{8,128}$/.test(key)) {
    console.warn('[seo] IndexNow key 格式无效（8–128 位字母数字或连字符），已跳过 key 文件');
    return null;
  }
  const fileName = `${key}.txt`;
  writeFileSync(fileName, key, 'utf8');
  console.log(`IndexNow 密钥文件已生成：${fileName}`);
  return { key, keyLocation: `${baseUrl.replace(/\/$/, '')}/${fileName}` };
}

export async function pushIndexNow({ host, key, keyLocation, urlList }) {
  const urls = [...new Set((urlList || []).map(u => String(u || '').trim()).filter(Boolean))];
  if (!host || !key || !keyLocation || !urls.length) {
    return { ok: false, skipped: true, reason: 'missing config or urls' };
  }
  const body = { host, key, keyLocation, urlList: urls.slice(0, 10000) };
  const endpoints = [
    'https://api.indexnow.org/indexnow',
    'https://www.bing.com/indexnow',
  ];
  const results = [];
  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(body),
      });
      results.push({ endpoint, status: res.status, ok: res.ok || res.status === 202 });
    } catch (e) {
      results.push({ endpoint, ok: false, error: e.message });
    }
  }
  const ok = results.some(r => r.ok);
  return { ok, results, count: urls.length };
}

export async function pushBaiduUrls({ site, token, urlList }) {
  const urls = [...new Set((urlList || []).map(u => String(u || '').trim()).filter(Boolean))];
  if (!site || !token || !urls.length) {
    return { ok: false, skipped: true, reason: 'missing site/token or urls' };
  }
  const endpoint = `https://data.zz.baidu.com/urls?site=${encodeURIComponent(site)}&token=${encodeURIComponent(token)}`;
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      body: urls.slice(0, 2000).join('\n'),
    });
    const data = await res.json().catch(() => null);
    const count = Number.isInteger(data?.success) ? data.success : 0;
    // Never log the raw response or request URL. Both may contain the token.
    if (!res.ok || data?.error || count <= 0) {
      const code = Number.isInteger(data?.error) ? ' / API ' + data.error : '';
      return { ok: false, error: 'HTTP ' + res.status + code + '，未确认接收网址' };
    }
    return { ok: true, count };
  } catch {
    return { ok: false, error: '百度推送请求失败，请检查网络或超时情况' };
  }
}

function stripUndefined(value) {
  if (Array.isArray(value)) return value.map(stripUndefined).filter(v => v !== undefined);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined || v === '') continue;
      out[k] = stripUndefined(v);
    }
    return out;
  }
  return value;
}

export function readConfigRaw() {
  return readFileSync('assets/js/config.js', 'utf8');
}

// Both submission paths use the published sitemap, including its canonical paths.
export function submissionUrls(baseUrl, sitemap = readFileSync('sitemap.xml', 'utf8')) {
  const home = new URL(baseUrl.replace(/\/+$/, '') + '/');
  const xml = load(sitemap, { xml: true });
  const all = new Set();
  const articles = [];
  for (const entry of xml('urlset > url').toArray()) {
    const loc = xml(entry).children('loc').text().trim();
    const url = new URL(loc);
    if (!url.href.startsWith(home.href) || url.search || url.hash) {
      throw new Error('sitemap 含站外地址或非规范链接，取消推送');
    }
    if (all.has(url.href)) continue;
    all.add(url.href);
    if (url.href.startsWith(home.href + 'post/')) {
      articles.push({ href: url.href, modified: Date.parse(xml(entry).children('lastmod').text()) || 0 });
    }
  }
  if (!all.size) throw new Error('sitemap 中没有网址');
  articles.sort((a, b) => b.modified - a.modified);
  return { urlList: [...all], recent: articles.slice(0, 20).map(a => a.href) };
}
