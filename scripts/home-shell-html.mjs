import { bentoHero, featureGrid, selectSideStories, mainTopics } from '../assets/js/editorial-home.js';
// 构建期首页首屏 HTML（与 assets/js/home.js 结构对齐，减少 FOUC / CLS）
import { existsSync } from 'node:fs';
import { escapeHtml } from './markdown-render.mjs';
import { thumbPathFor, normalizeLocalImagePath } from './thumbnail-lib.mjs';
import {
  commentPathForPost,
  pvPathForPost,
  buildListStatsHtml,
  formatBuildCount,
} from './stats-build-lib.mjs';

const LAZY_PLACEHOLDER = 'data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%204%203%22%2F%3E';

import { tagStyle } from '../assets/js/tag-palette.js';

function tagHtml(tag) {
  return `<span class="tag tag-colored" style="${tagStyle(tag)}">${escapeHtml(tag)}</span>`;
}

export function parseNavItems(cfgRaw) {
  const navBlock = cfgRaw.match(/nav:\s*\[([\s\S]*?)\]\s*,/);
  if (!navBlock) return [];
  const items = [];
  const re = /name:\s*"([^"]+)"\s*,\s*href:\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(navBlock[1]))) items.push({ name: m[1], href: m[2] });
  return items;
}

export function buildRootPath(rel, pathPrefix = '') {
  const r = String(rel || '').replace(/^\//, '');
  const bp = String(pathPrefix || '').replace(/\/+$/, '');
  if (bp) return `${bp}/${r}`;
  return `/${r}`;
}

function navResolveHref(href, pathPrefix) {
  const h = String(href || '').trim();
  if (!h || /^https?:\/\//i.test(h) || h.startsWith('//')) return h;
  if (h.startsWith('/')) return h;
  if (h === './' || h === 'index.html') return buildRootPath('', pathPrefix) || '/';
  return buildRootPath(h, pathPrefix);
}

function navLinkAttrs(href) {
  const h = String(href || '').trim();
  return /^https?:\/\//i.test(h) ? ' target="_blank" rel="noopener noreferrer"' : '';
}

function logoHtml(siteLogo, siteTitle) {
  if (siteLogo) {
    return `<img class="nav-logo-img" src="${escapeHtml(siteLogo)}" alt="${escapeHtml(siteTitle || 'logo')}">`;
  }
  return '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L2 7v10l10 5 10-5V7L12 2zm0 2.18L19.82 8 12 11.82 4.18 8 12 4.18zM4 9.27l7 3.5v7.46l-7-3.5V9.27zm9 10.96v-7.46l7-3.5v7.46l-7 3.5z"/></svg>';
}

const THEME_TOGGLE_HTML = `
    <button id="themeToggle" class="icon-btn" title="切换日 / 月 / 自动" aria-label="切换日 / 月 / 自动">
      <svg class="icon-light" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="4"/>
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>
      </svg>
      <svg class="icon-dark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
      </svg>
      <svg class="icon-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="9"/>
        <path d="M12 3v18M3 12a9 9 0 0 1 9-9v18a9 9 0 0 1-9-9z" fill="currentColor" stroke="none"/>
      </svg>
    </button>
    <button id="presetToggle" class="icon-btn" title="选择主题" aria-label="选择主题">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="9"/>
        <path d="M12 21a9 9 0 1 0-9-9c0 5 4 5 6 4s2-2 1-3-1-2 1-2 4 0 4-3" fill="currentColor" stroke="none" opacity="0.85"/>
      </svg>
    </button>`;

export function buildNavShell({ siteTitle, siteLogo, navItems, pathPrefix, active = './' }) {
  const homeHref = buildRootPath('', pathPrefix) || '/';
  const links = navItems.map(n => {
    const res = navResolveHref(n.href, pathPrefix);
    const isActive = n.href === active || (active === './' && (n.href === './' || n.href === 'index.html'));
    return `<a class="nav-link${isActive ? ' active' : ''}" href="${escapeHtml(res)}"${navLinkAttrs(n.href)}>${escapeHtml(n.name)}</a>`;
  }).join('');
  const drawerLinks = navItems.map(n => {
    const res = navResolveHref(n.href, pathPrefix);
    const isActive = n.href === active || (active === './' && (n.href === './' || n.href === 'index.html'));
    return `<a class="nav-drawer-link${isActive ? ' active' : ''}" href="${escapeHtml(res)}"${navLinkAttrs(n.href)}>${escapeHtml(n.name)}</a>`;
  }).join('');
  const adminHref = buildRootPath('admin/', pathPrefix);

  return `<nav class="nav">
      <div class="nav-inner">
        <button id="navMenuBtn" class="icon-btn nav-menu-btn" type="button" aria-label="菜单">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
        </button>
        <a class="nav-logo" href="${escapeHtml(homeHref)}">
          ${logoHtml(siteLogo, siteTitle)}
          <span>${escapeHtml(siteTitle || '')}</span>
        </a>
        <div class="nav-links">${links}</div>
        <div class="nav-spacer"></div>
        <button id="searchBtn" class="icon-btn" title="搜索" aria-label="搜索">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        </button>
        ${THEME_TOGGLE_HTML}
        <a class="btn-write" href="${escapeHtml(adminHref)}" title="进入创作后台">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 113 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
          <span class="btn-write-label">创作</span>
        </a>
      </div>
    </nav>
    <div id="navDrawer" class="nav-drawer is-hidden" aria-hidden="true">
      <div class="nav-drawer-panel">
        <div class="nav-drawer-header">
          <span>导航</span>
          <button id="navDrawerClose" class="icon-btn" type="button" aria-label="关闭">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div class="nav-drawer-links">${drawerLinks}</div>
        <a class="nav-drawer-cta" href="${escapeHtml(adminHref)}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 113 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
          进入创作后台
        </a>
      </div>
    </div>`;
}

function timeAgo(iso) {
  const d = new Date(iso || 0);
  if (Number.isNaN(d.getTime())) return '';
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return '刚刚';
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} 个月前`;
  return `${Math.floor(months / 12)} 年前`;
}

function publicImageUrl(url) {
  return String(url || '').replace(/^\.\.\/assets\//, 'assets/');
}

function progressiveImgAttrs(fullUrl, { eager = false, alt = '' } = {}) {
  const full = publicImageUrl(fullUrl);
  const local = normalizeLocalImagePath(fullUrl);
  const thumb = local && existsSync(thumbPathFor(local)) ? publicImageUrl(thumbPathFor(local)) : full;
  return `src="${escapeHtml(thumb)}" alt="${escapeHtml(alt)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async" fetchpriority="${eager ? 'high' : 'low'}" data-list-cover data-original="${escapeHtml(full)}"`;
}

export function postHrefFromEntry(p, postPublicAbsUrl) {
  try {
    return new URL(postPublicAbsUrl(p)).pathname;
  } catch {
    return '#';
  }
}

export function buildHeroShell({
  description,
  motto,
  author,
  siteTitle,
  avatar,
  postCount,
  tagCount,
  pathPrefix,
  showSiteStats = true,
  siteStatsLabel = '总访问',
  sitePv = null,
}) {
  const aboutHref = buildRootPath('post/about/', pathPrefix);
  const label = escapeHtml(siteStatsLabel);
  const hasSitePv = sitePv != null && Number(sitePv) >= 0;
  const saobbyStat = showSiteStats
    ? (hasSitePv
      ? `<div class="stat saobby-slot saobby-slot-stat" data-saobby-slot="site" data-saobby-prefix="${label}" data-build-pv="${Math.floor(Number(sitePv))}"><strong class="saobby-num gitblog-pv-num">${escapeHtml(formatBuildCount(sitePv))}</strong><span class="saobby-label">${label}</span></div>`
      : `<div class="stat saobby-slot saobby-slot-stat" data-saobby-slot="site" data-saobby-prefix="${label}" hidden></div>`)
    : '';
  const statsHtml = `<div class="stat"><strong>${postCount}</strong>篇文章</div><div class="stat"><strong>${tagCount}</strong>个主题</div>${saobbyStat}`;
  return bentoHero({description, motto, avatar, author, title:siteTitle, aboutHref, studioHref:buildRootPath('studio/',pathPrefix),archiveHref:buildRootPath('archives.html',pathPrefix), statsHtml});

}

export function buildPostItemShell(p, {
  author,
  avatar,
  postHrefFromEntry: hrefFn,
  showListStats = true,
  listPv = null,
  listComments = null,
}) {
  const href = hrefFn(p);
  const coverAttrs = p.cover ? progressiveImgAttrs(p.cover, { alt: p.title || '' }) : '';
  const commentPath = commentPathForPost({ slug: p.slug, urlKey: p.urlKey });
  const pvPath = pvPathForPost(p);
  const statsHtml = showListStats
    ? buildListStatsHtml(listPv, listComments, { showPv: true, showCm: true })
    : '';
  const buildPvAttr = listPv != null && listPv >= 0 ? ` data-build-pv="${Math.floor(Number(listPv))}"` : '';
  const buildCmAttr = listComments != null && listComments >= 0 ? ` data-build-cm="${Math.floor(Number(listComments))}"` : '';
  const statsHidden = statsHtml ? '' : ' hidden';
  return `<li class="post-item" data-slug="${escapeHtml(p.slug || '')}">
      <a class="post-content" href="${escapeHtml(href)}">
        <div class="post-author-row">
          <div class="post-author-main">
            <div class="avatar" style="background-image:url(${escapeHtml(p.avatar || avatar || '')})"></div>
            <span class="name">${escapeHtml(p.author || author || '')}</span>
            <span>·</span>
            <time datetime="${escapeHtml(p.date || '')}">${escapeHtml(String(p.date || '').slice(0, 10))}</time>
            ${p.pinned ? '<span class="post-pin">置顶</span>' : ''}
          </div>
          <span class="post-list-stats" data-slug="${escapeHtml(p.slug || '')}" data-pv-path="${escapeHtml(pvPath)}" data-comment-path="${escapeHtml(commentPath)}"${buildPvAttr}${buildCmAttr} aria-label="阅读与评论"${statsHidden}>${statsHtml || '…'}</span>
        </div>
        <h3 class="post-title">${escapeHtml(p.title || '无标题')}</h3>
        <p class="post-summary">${escapeHtml(p.summary || '')}</p>
        <div class="post-meta">
          ${(p.tags || []).slice(0, 3).map(t => tagHtml(t)).join('')}
        </div>
      </a>
      ${coverAttrs ? `<a href="${escapeHtml(href)}" class="post-thumbnail"><img ${coverAttrs}></a>` : ''}
    </li>`;
}

export function sortPostsForHomeList(posts) {
  return [...posts].sort((a, b) => {
    if ((b.pinned ? 1 : 0) !== (a.pinned ? 1 : 0)) return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (a.pinned && b.pinned && Number(a.pinnedOrder || 0) !== Number(b.pinnedOrder || 0)) {
      return Number(a.pinnedOrder || 9999) - Number(b.pinnedOrder || 9999);
    }
    return new Date(b.date || 0) - new Date(a.date || 0);
  });
}

export function pickCarouselItems(posts) {
  const sortFn = (a, b) => {
    if ((b.pinned ? 1 : 0) !== (a.pinned ? 1 : 0)) return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (a.pinned && b.pinned && Number(a.pinnedOrder || 0) !== Number(b.pinnedOrder || 0)) {
      return Number(a.pinnedOrder || 9999) - Number(b.pinnedOrder || 9999);
    }
    return new Date(b.date || 0) - new Date(a.date || 0);
  };
  const picked = posts.filter(p => p.carousel && p.cover);
  const latest = [...posts].filter(p => p.cover).sort((a,b) => new Date(b.date) - new Date(a.date))[0];
  const curated = picked.length ? [...picked].sort(sortFn) : [...posts].filter(p => p.cover).sort(sortFn);
  return [...(latest ? [latest] : []), ...curated.filter(p => p.slug !== latest?.slug)].slice(0, picked.length ? 8 : 5);
}

export function buildCarouselShell(items, { postHrefFromEntry: hrefFn, posts = items, pathPrefix = '' }) {
  return featureGrid({items, side:selectSideStories(posts,items[0]), href:hrefFn, image:(p,eager)=>progressiveImgAttrs(p.cover,{eager,alt:p.title||''}), archiveHref:buildRootPath('archives.html',pathPrefix), tagHref:t=>buildRootPath('tags.html',pathPrefix)+'#'+encodeURIComponent(t), topics:mainTopics(posts)});
}

export function buildCriticalHomeCss() {
  // Compiled CSS is render-blocking; avoid a stale duplicated inline stylesheet.
  return '';
}
