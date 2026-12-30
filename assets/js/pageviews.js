// ============================================================================
// 访问计数 — Cloudflare 自建统计（站点总访问 + 文章阅读量）
// ============================================================================

import { CONFIG } from './config.js';
import {
  isCloudflarePvEnabled,
  renderSitePvSlot,
  renderPagePvEl,
  fetchListPageViews,
  batchGetCommentCounts,
  formatCount,
  getCachedArticlePv,
  preloadPvBeacon,
  waitForPvBeacon,
} from './cloudflare-pv.js';
import { isCommentsReady } from './comments-embed.js';
import { holdLazyImages, releaseLazyImages } from './load-priority.js';

const STATE = {
  articlePvTask: null,
  listStatsTask: null,
};

const LIST_STATS_CACHE_KEY = 'gitblog_cf_list_stats_v1';
const LIST_STATS_CACHE_MS = 5 * 60 * 1000;
const PV_IMAGE_RELEASE_TIMEOUT_MS = 8000;

let _pvImageHoldActive = false;
let _pvWorkCount = 0;
let _pvReleaseTimer = null;

function shouldPrioritizeStatsOverImages() {
  const cfg = pvCfg();
  if (cfg.enabled === false) return false;
  if (useCloudflare()) return true;
  return isCommentsReady();
}

function beginPvImageHold() {
  if (!shouldPrioritizeStatsOverImages() || _pvImageHoldActive) return;
  _pvImageHoldActive = true;
  holdLazyImages();
}

function schedulePvImageRelease() {
  clearTimeout(_pvReleaseTimer);
  _pvReleaseTimer = setTimeout(() => {
    _pvWorkCount = 0;
    finishPvImageHold();
  }, PV_IMAGE_RELEASE_TIMEOUT_MS);
}

function finishPvImageHold() {
  clearTimeout(_pvReleaseTimer);
  _pvReleaseTimer = null;
  if (!_pvImageHoldActive) return;
  _pvImageHoldActive = false;
  releaseLazyImages();
}

function endPvWorkUnit() {
  _pvWorkCount = Math.max(0, _pvWorkCount - 1);
  if (_pvWorkCount === 0) finishPvImageHold();
  else schedulePvImageRelease();
}

function runWithPageviewPriority(task) {
  if (!shouldPrioritizeStatsOverImages()) {
    return Promise.resolve(task());
  }
  beginPvImageHold();
  _pvWorkCount += 1;
  schedulePvImageRelease();
  return Promise.resolve(task()).finally(() => endPvWorkUnit());
}

function pvCfg() {
  return CONFIG.pageviews || {};
}

function useCloudflare() {
  return isCloudflarePvEnabled();
}

function hideAllSitePvSlots(root = document) {
  root.querySelectorAll('[data-saobby-slot]').forEach(el => {
    if (el.dataset.buildPv != null && el.dataset.buildPv !== '') return;
    el.hidden = true;
  });
}

function siteSlotPrefix() {
  return String(pvCfg().siteLabel || '人来过').trim() || '人来过';
}

function pagePvLabel() {
  return String(pvCfg().label || '阅读').trim() || '阅读';
}

function injectCloudflareSiteSlots(root = document) {
  root.querySelectorAll('[data-saobby-slot="site"]').forEach(el => {
    if (el.dataset.pvSiteDone === '1') {
      const buildPv = readBuildStat(el, 'buildPv');
      if (buildPv == null || !el.hidden) return;
      delete el.dataset.pvSiteDone;
    }
    runWithPageviewPriority(() => renderSitePvSlot(el));
  });
}

/** 仅挂载指定区域内的站点统计（Hero 重绘后补挂） */
export function mountSitePvSlots(root = document) {
  const cfg = pvCfg();
  if (cfg.enabled === false || !useCloudflare()) return;
  injectCloudflareSiteSlots(root);
}

function ensureArticlePagePvPlaceholder(root = document) {
  const cfg = pvCfg();
  if (cfg.enabled === false || cfg.showPostViews === false || !useCloudflare()) return;
  if (root.getElementById('gitblog_page_pv')) return;
  const meta = root.querySelector('#article .article-author .meta');
  if (!meta) return;
  const html = bszPagePvHtml();
  if (!html) return;
  meta.insertAdjacentHTML('beforeend', `<span class="dot" hidden></span>${html}`);
}

function findPagePvEl(root = document) {
  return root.getElementById('gitblog_page_pv');
}

export async function trackAndRenderArticleView(meta = {}) {
  return startArticlePageView(meta);
}

/** 文章页尽早拉阅读数（不阻塞图片与其它增强逻辑） */
export function startArticlePageView(meta = {}) {
  ensureArticlePagePvPlaceholder(document);
  if (!useCloudflare()) return Promise.resolve();
  if (!STATE.articlePvTask) {
    STATE.articlePvTask = (async () => {
      const el = findPagePvEl(document);
      if (!el) return;
      const article = document.querySelector('#article');
      const slug = meta.slug || article?.dataset?.slug || '';
      const title = meta.title || article?.querySelector('h1')?.textContent?.trim() || '';
      const urlKey = String(meta.urlKey || article?.dataset?.urlKey || '').trim();
      const path = meta.path || ((urlKey && /^[a-z0-9-]+$/i.test(urlKey))
        ? `/post/${urlKey}`
        : location.pathname);
      await renderPagePvEl(el, { ...meta, path, slug, title, hit: true });
    })();
  }
  return STATE.articlePvTask;
}

/** 构建期站点 PV：首屏可见，带 data-build-pv 供懒加载刷新 */
export function buildSitePvStatHtml(pv, { compact = false } = {}) {
  const cfg = pvCfg();
  if (cfg.enabled === false || !useCloudflare()) return '';
  const prefix = siteSlotPrefix();
  const hasPv = pv != null && Number(pv) >= 0;
  const pvNum = hasPv ? Math.floor(Number(pv)) : null;
  const pvText = hasPv ? formatCount(pvNum) : '…';
  if (compact) {
    const buildAttr = hasPv ? ` data-build-pv="${pvNum}"` : '';
    return `<span class="saobby-slot saobby-slot-compact" data-saobby-slot="site" data-saobby-suffix="${escapeAttr(prefix)}"${buildAttr}><span class="saobby-prefix">${escapeHtml(prefix)}</span><span class="gitblog-pv-num">${escapeHtml(pvText)}</span></span>`;
  }
  const buildAttr = hasPv ? ` data-build-pv="${pvNum}"` : '';
  const hiddenAttr = hasPv ? '' : ' hidden';
  return `<div class="stat saobby-slot saobby-slot-stat" data-saobby-slot="site" data-saobby-prefix="${escapeAttr(prefix)}"${buildAttr}${hiddenAttr}><strong class="saobby-num gitblog-pv-num">${escapeHtml(pvText)}</strong><span class="saobby-label">${escapeHtml(prefix)}</span></div>`;
}

export function bszSiteStatsHtml({ compact = false } = {}) {
  return buildSitePvStatHtml(null, { compact });
}

export function bszPagePvHtml() {
  const cfg = pvCfg();
  if (cfg.enabled === false || cfg.showPostViews === false || !useCloudflare()) return '';
  const label = pagePvLabel();
  return `<span class="gitblog-pv-inline" hidden><span class="gitblog-pv-prefix">${escapeHtml(label)} </span><span id="gitblog_page_pv"></span><span class="gitblog-pv-suffix"> 次</span></span>`;
}

export function articleListPvHtml() {
  return '';
}

function readListStatsCacheAny() {
  try {
    const raw = sessionStorage.getItem(LIST_STATS_CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    const age = Number.isFinite(data.ts) ? Date.now() - data.ts : Infinity;
    return {
      pv: data.pv && typeof data.pv === 'object' ? data.pv : {},
      comments: data.comments && typeof data.comments === 'object' ? data.comments : {},
      fresh: age <= LIST_STATS_CACHE_MS,
      stale: age > LIST_STATS_CACHE_MS,
    };
  } catch {
    return null;
  }
}

function readListStatsCache() {
  const data = readListStatsCacheAny();
  if (!data || data.stale) return null;
  return { pv: data.pv, comments: data.comments };
}

function readBuildStat(el, key) {
  const raw = el?.dataset?.[key];
  if (raw === undefined || raw === '') return null;
  const v = Number(raw);
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
}

function cachedListPv(pvPath, el = null) {
  const path = String(pvPath || '').trim();
  if (!path) return null;
  const fromBuild = el ? readBuildStat(el, 'buildPv') : null;
  const fromArticle = getCachedArticlePv(path);
  if (fromArticle != null) return fromArticle;
  const fromList = readListStatsCache()?.pv?.[path];
  if (fromList != null) return fromList;
  return fromBuild;
}

function cachedListComments(commentPath, el = null) {
  const key = String(commentPath || '').trim();
  if (!key) return null;
  const v = readListStatsCache()?.comments?.[key];
  return v != null ? v : readBuildStat(el, 'buildCm');
}

function writeListStatsCache(pvMap, commentMap) {
  try {
    const prev = readListStatsCacheAny() || { pv: {}, comments: {} };
    sessionStorage.setItem(LIST_STATS_CACHE_KEY, JSON.stringify({
      ts: Date.now(),
      pv: { ...(prev.pv || {}), ...pvMap },
      comments: { ...(prev.comments || {}), ...commentMap },
    }));
  } catch { /* ignore */ }
}

function listStatsHtml(pv, comments, { showPv, showCm }) {
  const parts = [];
  if (showPv && pv != null) {
    const pvText = escapeHtml(formatCount(pv));
    parts.push(`<span class="post-stat-pv" title="阅读">👀 ${pvText}</span>`);
  }
  if (showCm && comments != null) {
    const cmText = escapeHtml(formatCount(comments));
    parts.push(`<span class="post-stat-cm" title="评论">💬 ${cmText}</span>`);
  }
  return parts.join(' ');
}

function applyListStatsToSlot(el, pv, comments, opts, { finalize = true } = {}) {
  if (!el) return;
  const html = listStatsHtml(pv, comments, opts);
  if (!html) {
    el.hidden = true;
    el.innerHTML = '';
    if (finalize) el.dataset.listStatsDone = '1';
    return;
  }
  el.innerHTML = html;
  el.hidden = false;
  if (finalize) el.dataset.listStatsDone = '1';
  else delete el.dataset.listStatsDone;
}

/** 列表渲染后：仅展示已确认有效的缓存（不展示无依据的 0） */
export function syncArticleListStatsFromCache(root = document) {
  const list = root.querySelector ? root.querySelector('#postList') : null;
  if (!list || list.classList.contains('post-list--giscus')) return;

  const showPv = useCloudflare() && pvCfg().showPostViews !== false;
  const showCm = isCommentsReady() || !!list.querySelector('.post-list-stats[data-build-cm]');
  if (!showPv && !showCm) return;

  list.querySelectorAll('.post-list-stats').forEach(el => {
    if (el.dataset.listStatsDone === '1') return;
    const pvPath = String(el.dataset.pvPath || '').trim();
    const commentPath = String(el.dataset.commentPath || '').trim();
    const pv = showPv && pvPath ? cachedListPv(pvPath, el) : null;
    const cm = showCm && commentPath ? cachedListComments(commentPath, el) : null;
    if (pv == null && cm == null) return;
    applyListStatsToSlot(el, pv, cm, { showPv, showCm }, { finalize: false });
  });
}

export function queueArticleListViews(root = document) {
  renderArticleListViews(root).catch(() => {
    setTimeout(() => {
      root.querySelectorAll('.post-list-stats[data-list-stats-done="1"]').forEach(el => {
        delete el.dataset.listStatsDone;
      });
      renderArticleListViews(root).catch(() => {});
    }, 2500);
  });
}

export async function renderArticleListViews(root = document) {
  const list = root.querySelector ? root.querySelector('#postList') : null;
  if (!list || list.classList.contains('post-list--giscus')) return;

  const showPv = useCloudflare() && pvCfg().showPostViews !== false;
  syncArticleListStatsFromCache(root);

  const slots = [...list.querySelectorAll('.post-list-stats:not([data-list-stats-done="1"])')];
  const showCm = isCommentsReady() || slots.some(el => el.dataset.buildCm != null && el.dataset.buildCm !== '');
  if (!showPv && !showCm) return;

  if (!slots.length) return;

  if (STATE.listStatsTask) {
    try { await STATE.listStatsTask; } catch { /* ignore */ }
  }

  const task = (async () => {
    const slotMeta = slots.map(el => ({
      el,
      slug: String(el.dataset.slug || '').trim(),
      pvPath: String(el.dataset.pvPath || '').trim(),
      commentPath: String(el.dataset.commentPath || '').trim(),
    }));

    const needPv = [];
    const needCm = new Set();

    for (const row of slotMeta) {
      const pv = showPv && row.pvPath ? cachedListPv(row.pvPath, row.el) : null;
      const cm = showCm && row.commentPath ? cachedListComments(row.commentPath, row.el) : null;
      applyListStatsToSlot(row.el, pv, cm, { showPv, showCm }, { finalize: false });

      if (showPv && row.pvPath && getCachedArticlePv(row.pvPath) == null && readListStatsCache()?.pv?.[row.pvPath] == null) {
        needPv.push({ path: row.pvPath, slug: row.slug || undefined });
      }
      if (showCm && row.commentPath && readListStatsCache()?.comments?.[row.commentPath] == null) {
        needCm.add(row.commentPath);
      }
    }

    if (!needPv.length && !needCm.size) {
      slotMeta.forEach(({ el, pvPath, commentPath }) => {
        applyListStatsToSlot(
          el,
          showPv && pvPath ? cachedListPv(pvPath, el) : null,
          showCm && commentPath ? cachedListComments(commentPath, el) : null,
          { showPv, showCm },
        );
      });
      return;
    }

    let pvMap = {};
    let cmMap = {};

    const fetches = [];
    if (needPv.length) {
      fetches.push(fetchListPageViews(needPv).then(data => { pvMap = data || {}; }));
    }
    if (needCm.size) {
      fetches.push(
        waitForPvBeacon()
          .then(() => batchGetCommentCounts([...needCm]))
          .then(data => { cmMap = data || {}; })
          .catch(() => {}),
      );
    }
    await Promise.all(fetches);

    if (Object.keys(pvMap).length) writeListStatsCache(pvMap, {});
    if (Object.keys(cmMap).length) writeListStatsCache({}, cmMap);

    for (const { el, pvPath, commentPath } of slotMeta) {
      const pv = showPv && pvPath
        ? (pvMap[pvPath] ?? cachedListPv(pvPath, el))
        : null;
      const cm = showCm && commentPath
        ? (cmMap[commentPath] ?? cachedListComments(commentPath, el))
        : null;
      applyListStatsToSlot(el, pv, cm, { showPv, showCm });
    }
  })();

  STATE.listStatsTask = task;
  try {
    await task;
  } finally {
    if (STATE.listStatsTask === task) STATE.listStatsTask = null;
  }
}

export function initPageviews() {
  const cfg = pvCfg();
  if (!cfg.enabled) {
    hideAllSitePvSlots(document);
    return;
  }

  preloadPvBeacon();

  if (!useCloudflare()) return;

  injectCloudflareSiteSlots(document);
  ensureArticlePagePvPlaceholder(document);
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

function escapeAttr(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}
