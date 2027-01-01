#!/usr/bin/env node
// 主动推送 URL 到 IndexNow（Bing/Yandex 等）与百度普通收录 API
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import {
  parseSeoFromConfig,
  readConfigRaw,
  submissionUrls,
  selectChangedSubmissionUrls,
  ensureIndexNowKeyFile,
  pushIndexNow,
  formatIndexNowFailure,
  pushBaiduUrls,
} from './seo-build.mjs';

const args = process.argv.slice(2);
const changedMode = args.includes('--changed') || args.includes('--since');
const allowMissingBaidu = args.includes('--allow-missing-baidu');
const verifyLive = args.includes('--verify-live');
const sinceIdx = args.indexOf('--since');
const sinceRef = (sinceIdx >= 0 && args[sinceIdx + 1]) ? args[sinceIdx + 1] : (process.env.SEO_PUSH_SINCE || 'HEAD~1');

function getStr(key) {
  const m = cfgRaw.match(new RegExp(`${key}\\s*:\\s*['"]([^'"]*)['"]`));
  return m ? m[1] : '';
}

function readPreviousSitemap(ref) {
  try {
    return execFileSync('git', ['show', `${ref}:sitemap.xml`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return '';
  }
}

async function verifyKeyLive(keyLocation, expectedKey) {
  try {
    const res = await fetch(keyLocation, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const text = (await res.text()).trim();
    if (text !== expectedKey) return { ok: false, reason: '线上密钥内容与本地不一致' };
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: e.message };
  }
}

const cfgRaw = readConfigRaw();
const seo = parseSeoFromConfig(cfgRaw);
const baseUrl = (getStr('url') || '').replace(/\/$/, '');
if (!baseUrl) {
  console.error('config.site.url 未配置，无法推送');
  process.exit(1);
}

let host;
try {
  host = new URL(`${baseUrl}/`).hostname;
} catch {
  console.error('config.site.url 无效');
  process.exit(1);
}

const currentSitemap = readFileSync('sitemap.xml', 'utf8');
const selection = changedMode
  ? selectChangedSubmissionUrls(baseUrl, currentSitemap, readPreviousSitemap(sinceRef))
  : submissionUrls(baseUrl, currentSitemap);

const { urlList, recent } = selection;
if (changedMode && !urlList.length) {
  console.log(`对比 ${sinceRef}：sitemap.xml 无新增或更新 URL，跳过推送`);
  process.exit(0);
}

console.log(`准备推送 ${urlList.length} 个 URL（${baseUrl}${changedMode ? `，增量对比 ${sinceRef}` : ''}）`);

let hadError = false;

if (seo.indexNowEnabled) {
  const keyInfo = ensureIndexNowKeyFile(seo, baseUrl);
  if (keyInfo) {
    let keyReady = true;
    if (verifyLive) {
      const check = await verifyKeyLive(keyInfo.keyLocation, keyInfo.key);
      if (!check.ok) {
        keyReady = false;
        hadError = true;
        console.warn(`IndexNow：线上密钥文件校验失败（${keyInfo.keyLocation} → ${check.reason}），请确认站点已部署完成`);
      }
    }
    if (keyReady) {
      const result = await pushIndexNow({
        host,
        key: keyInfo.key,
        keyLocation: keyInfo.keyLocation,
        urlList,
      });
      if (result.skipped) {
        console.log('IndexNow：跳过（', result.reason, '）');
      } else if (result.ok) {
        console.log(`IndexNow：已推送 ${result.count} 个 URL`);
        for (const r of result.results || []) {
          console.log(`  ${r.endpoint} → HTTP ${r.status}${r.ok ? ' ✓' : ''}`);
        }
      } else {
        hadError = true;
        console.warn(`IndexNow：推送失败（${formatIndexNowFailure(result)}）`);
      }
    }
  }
} else {
  console.log('IndexNow：未启用（在 config.js → seo.indexNow.enabled 打开）');
}

if (seo.baiduPushEnabled) {
  const site = String(seo.baiduPushSite || host).trim();
  const token = String(seo.baiduPushToken || '').trim();
  if (!token) {
    if (!allowMissingBaidu) hadError = true;
    console.warn('百度推送：缺少环境变量 BAIDU_PUSH_TOKEN（已跳过）');
  } else if (!recent.length) {
    console.log('百度推送：本次无新增或更新的文章网址，跳过');
  } else {
    const result = await pushBaiduUrls({ site, token, urlList: recent });
    if (result.skipped) {
      console.log('百度推送：没有可提交的文章');
    } else if (result.ok) {
      console.log(`百度推送：已接收 ${result.count}/${recent.length} 个文章网址`);
    } else {
      hadError = true;
      console.warn('百度推送失败：', result.error);
    }
  }
} else {
  console.log('百度推送：未启用（在 config.js → seo.baiduPush.enabled 打开）');
}

console.log('\n说明：Google / 搜狗 / 360 等需在各自站长平台验证站点并提交 sitemap，无法通过此脚本代登录。');
console.log('IndexNow 覆盖 Bing、Yandex 等；百度需单独在 ziyuan.baidu.com 申请 token。');

process.exit(hadError ? 1 : 0);
