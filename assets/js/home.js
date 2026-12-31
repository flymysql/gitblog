import { bentoHero, featureGrid, selectSideStories, mainTopics } from './editorial-home.js';
// ============================================================================
// 首页：Hero + 文章列表 + 侧栏（标签云、最近文章）
// ============================================================================

import { CONFIG } from './config.js';
import { fetchIndexPublic } from './api.js';
import { initSite, escapeHtml, fmtDate, timeAgo, tagHtml, bindLazyImages, LAZY_PLACEHOLDER, postPathFromPost, postPath, rootPath, thumbUrlFor } from './site.js';
import { initPageviews, bszSiteStatsHtml, buildSitePvStatHtml, queueArticleListViews, syncArticleListStatsFromCache, mountSitePvSlots } from './pageviews.js';
import { preloadPvBeacon } from './cloudflare-pv.js';
import { commentPathForPost } from './comment-term.js';
import { setMeta, setJsonLd } from './seo.js';
import { isCommentsReady } from './comments-embed.js';
import { mountGuestbook } from './ink-guestbook.js';

const $ = sel => document.querySelector(sel);

// 从文章页返回首页时恢复列表滚动位置（配合无限加载先铺到离开前的条数）
const HOME_SCROLL_KEY = 'gitblog_home_scroll_v1';
function hasHomePrerenderList() {
  return document.querySelectorAll('#postList li.post-item').length > 0;
}

function canDeferHomeIndexFetch() {
  return hasHomePrerenderList();
}

function navEntryType() {
  const n = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  return (n && n.type) || 'navigate';
}

function scheduleRestoreHomeScroll(y) {
  const apply = () => {
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo(0, Math.min(Math.max(0, Number(y) || 0), max));
  };
  requestAnimationFrame(() => requestAnimationFrame(apply));
  setTimeout(apply, 80);
  setTimeout(apply, 320);
}

function publicImageUrl(url) {
  return String(url || '').replace(/^\.\.\/assets\//, 'assets/');
}

function progressiveImgAttrs(fullUrl, { eager = false, alt = '', thumbnail = '' } = {}) {
 const full = publicImageUrl(fullUrl);
 const thumb = thumbnail ? publicImageUrl(thumbnail) : full;
 return `src="${escapeHtml(thumb)}" alt="${escapeHtml(alt)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async" fetchpriority="${eager ? 'high' : 'low'}" data-list-cover data-original="${escapeHtml(full)}"`;
}

function preserveSitePvStatHtml(statsEl) {
  const slot = statsEl?.querySelector('[data-saobby-slot="site"]');
  if (!slot) return '';
  const hasBuild = slot.dataset.buildPv != null && slot.dataset.buildPv !== '';
  const hasContent = !slot.hidden && String(slot.textContent || '').trim();
  if (!hasBuild && !hasContent) return '';
  return slot.outerHTML
    .replace(/\s*hidden(?:=(?:"[^"]*"|'[^']*'|[^\s>]*))?/gi, '')
    .replace(/\s*data-pv-site-done="1"/g, '');
}

function readSitePvFromStats(statsEl) {
  const slot = statsEl?.querySelector('[data-saobby-slot="site"]');
  if (!slot) return null;
  const raw = slot.dataset.buildPv;
  if (raw != null && raw !== '') {
    const v = Number(raw);
    if (Number.isFinite(v) && v >= 0) return Math.floor(v);
  }
  const txt = slot.querySelector('.gitblog-pv-num')?.textContent?.trim();
  if (txt && txt !== '…' && txt !== '—') {
    const v = Number(String(txt).replace(/,/g, ''));
    if (Number.isFinite(v) && v >= 0) return Math.floor(v);
  }
  return null;
}

function heroSiteStatHtml(statsEl) {
  if ((CONFIG.pageviews || {}).showHomeStats === false) return '';
  const preserved = preserveSitePvStatHtml(statsEl);
  if (preserved) return preserved;
  const pv = readSitePvFromStats(statsEl);
  if (pv != null) return buildSitePvStatHtml(pv);
  return bszSiteStatsHtml();
}

function renderHero(posts) {
  const hero = $('#hero');
  if (!hero) return;
  hero.hidden = false;
  const tagCount = new Set();
  posts.forEach(p => (p.tags || []).forEach(t => tagCount.add(t)));
  const statsEl = hero.querySelector('.hero-stats');
  const siteStatHtml = heroSiteStatHtml(statsEl);

  if (hero.dataset.shell === 'prerender' && hero.querySelector('.hero-link')) {
    if (statsEl) {
      statsEl.innerHTML = `
          <div class="stat"><strong>${posts.length}</strong>篇文章</div>
          <div class="stat"><strong>${tagCount.size}</strong>个主题</div>
          ${siteStatHtml}`;
    }
    hero.removeAttribute('data-shell');
    return;
  }

  const statsInner = `<div class="stat"><strong>${posts.length}</strong>篇文章</div><div class="stat"><strong>${tagCount.size}</strong>个主题</div>${siteStatHtml}`;
  hero.innerHTML = bentoHero({description:CONFIG.site.description,motto:CONFIG.site.motto,avatar:CONFIG.site.avatar?.startsWith(CONFIG.site.url+'/') ? new URL(CONFIG.site.avatar).pathname : CONFIG.site.avatar,author:CONFIG.site.author,title:CONFIG.site.title,aboutHref:postPath('about'),studioHref:rootPath('studio/'),archiveHref:rootPath('archives.html'),statsHtml:statsInner});

}

/** 移动端首屏预渲染 hero 缺少访客统计位时补上（defer 路径不调 renderHero） */
function hydratePrerenderHeroStats() {
  const hero = $('#hero');
  if (!hero) return;
  const statsEl = hero.querySelector('.hero-stats');
  if (!statsEl) return;
  if ((CONFIG.pageviews || {}).showHomeStats === false) return;

  const existingSlot = statsEl.querySelector('[data-saobby-slot="site"]');
  if (existingSlot) {
    const hasBuild = existingSlot.dataset.buildPv != null && existingSlot.dataset.buildPv !== '';
    const visible = !existingSlot.hidden && String(existingSlot.textContent || '').trim();
    if (hasBuild || visible) return;
  }

  let postCount = 0;
  let tagCount = 0;
  let recentText = '';
  statsEl.querySelectorAll('.stat').forEach(el => {
    const text = el.textContent || '';
    const pm = text.match(/(\d+)\s*篇文章/);
    const tm = text.match(/(\d+)\s*个标签/);
    if (pm) postCount = Number(pm[1]);
    if (tm) tagCount = Number(tm[1]);
    if (el.classList.contains('stat-recent')) {
      const strong = el.querySelector('strong');
      if (strong) recentText = strong.textContent.trim();
    }
  });

  const sitePv = readSitePvFromStats(statsEl);
  statsEl.innerHTML = `
    <div class="stat"><strong>${postCount}</strong>篇文章</div>
    <div class="stat"><strong>${tagCount}</strong>个主题</div>
    ${recentText ? `<div class="stat stat-recent"><span class="stat-label">最近更新</span><strong>${escapeHtml(recentText)}</strong></div>` : ''}
    ${sitePv != null ? buildSitePvStatHtml(sitePv) : bszSiteStatsHtml()}`;
}

function renderCarousel(posts) {
  const root = $('#homeCarousel');
  if (!root || root.hidden) return;

  const hasShell = root.dataset.shell === 'prerender' && root.querySelector('.carousel-viewport');
  if (hasShell) {
    root.hidden = false;
    root.removeAttribute('data-shell');
    bindCarouselInteractions(root);
    return;
  }

  // 轮播策略：
  // 1. 如果有任何文章在后台被勾选 carousel=true，只展示这些（按 pinned + date 排，最多 8 张）
  // 2. 否则回退到「按 pinned + cover + date 取前 5 张」的旧行为，保证未配置时也有内容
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
  const items = [...(latest ? [latest] : []), ...curated.filter(p => p.slug !== latest?.slug)].slice(0, picked.length ? 8 : 5);

  if (!items.length) {
    root.hidden = true;
    return;
  }

  root.hidden = false;
  root.innerHTML = featureGrid({items,side:selectSideStories(posts,items[0]),href:postPathFromPost,image:(p,eager)=>progressiveImgAttrs(p.cover,{eager,thumbnail:p.thumbnail,alt:p.title||''}),archiveHref:rootPath('archives.html'),tagHref:t=>rootPath('tags.html')+'#'+encodeURIComponent(t),topics:mainTopics(posts)});
  root.removeAttribute('data-shell');
  bindCarouselInteractions(root);
}

function bindCarouselInteractions(root) {
  let current = 0;
  const slides = [...root.querySelectorAll('.carousel-slide')];
  const dots = [...root.querySelectorAll('.carousel-dots button')];
  const setActive = index => {
    current = (index + slides.length) % slides.length;
    slides.forEach((slide, i) => { slide.classList.toggle('active', i === current); slide.hidden = i !== current; });
    dots.forEach((dot, i) => { dot.classList.toggle('active', i === current); dot.setAttribute('aria-current', i === current ? 'true' : 'false'); });
  };

  // 轮播图：第一张立即加载（LCP 关键），其它走视口懒加载
  bindLazyImages(root, { eagerCount: 1 });

  root.querySelector('.prev').addEventListener('click', () => { setActive(current - 1); restartAuto(); });
  root.querySelector('.next').addEventListener('click', () => { setActive(current + 1); restartAuto(); });
  dots.forEach((dot, i) => dot.addEventListener('click', () => { setActive(i); restartAuto(); }));

  // -------- 自动播放（鼠标悬停 / 触摸拖动期间暂停） --------
  let timer = null;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let hovered = false, focused = false, gesture = false, paused = false;
  let inViewport = !('IntersectionObserver' in window);
  const startAuto = () => {
    stopAuto();
    if (slides.length <= 1 || !inViewport || paused || hovered || focused || gesture || document.hidden || reducedMotion.matches || !root.isConnected) return;
    timer = setInterval(() => {
      if (!root.isConnected || document.hidden) { stopAuto(); return; }
      setActive(current + 1);
    }, 5000);
  };
  const stopAuto = () => {
    if (timer) { clearInterval(timer); timer = null; }
  };
  const restartAuto = () => { stopAuto(); startAuto(); };
  startAuto();
  const viewportForAuto = root.querySelector('.carousel-viewport');
  // Never move later content while the reader is elsewhere on the page.
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!root.isConnected) { observer.disconnect(); stopAuto(); return; }
      const visible = entry.isIntersecting && entry.intersectionRatio >= 0.25;
      if (visible === inViewport) return;
      inViewport = visible;
      startAuto();
    }, {threshold:[0,0.25]});
    observer.observe(viewportForAuto);
  }
  const pause = root.querySelector('.carousel-pause');
  if(pause) {
    pause.hidden = slides.length <= 1 || reducedMotion.matches;
    pause.addEventListener('click', () => {
      paused = !paused;
      pause.textContent = paused ? '▶' : 'Ⅱ';
      pause.setAttribute('aria-label', paused ? '继续轮播' : '暂停轮播');
      pause.title = paused ? '继续轮播' : '暂停轮播';
      startAuto();
    });
  }
  viewportForAuto.addEventListener('mouseenter', () => { hovered = true; stopAuto(); });
  viewportForAuto.addEventListener('mouseleave', () => { hovered = false; startAuto(); });
  viewportForAuto.addEventListener('focusin', () => { focused = true; stopAuto(); });
  viewportForAuto.addEventListener('focusout', e => { focused = viewportForAuto.contains(e.relatedTarget); startAuto(); });
  document.addEventListener('visibilitychange', startAuto);
  reducedMotion.addEventListener('change', () => { if(pause) pause.hidden = slides.length <= 1 || reducedMotion.matches; startAuto(); });

  // -------- 触摸 / 鼠标拖动手势（移动端核心需求） --------
  if (slides.length > 1) {
    const viewport = root.querySelector('.carousel-viewport');
    const SWIPE_DIST = 40;     // 至少滑这么多 px 才算切换
    const MAX_OFF_AXIS = 60;   // 纵向偏移大于这个就认为是滚页面，不是 swipe
    let startX = 0, startY = 0, startT = 0;
    let tracking = false;      // 当前正在按住跟踪手势
    let swiping = false;       // 这次按下是否构成"拖动"，用于阻止 <a> 的 click 跳转

    const begin = (x, y) => {
      tracking = true; gesture = true;
      swiping = false;
      startX = x; startY = y; startT = Date.now();
      stopAuto();
      viewport.classList.add('is-swiping');
    };
    const move = (x, y) => {
      if (!tracking) return;
      if (Math.abs(x - startX) > 8 && Math.abs(x - startX) > Math.abs(y - startY)) {
        swiping = true;
      }
    };
    const end = (x, y) => {
      if (!tracking) { startAuto(); return; }
      tracking = false; gesture = false;
      viewport.classList.remove('is-swiping');
      const dx = x - startX;
      const dy = y - startY;
      const dt = Date.now() - startT;
      // 横向位移够大 + 纵向位移没超 + 不是长按（< 800ms 内的快速滑）
      if (Math.abs(dx) >= SWIPE_DIST && Math.abs(dy) <= MAX_OFF_AXIS && dt < 800) {
        setActive(current + (dx < 0 ? 1 : -1));
      }
      startAuto();
    };

    // Pointer Events 覆盖现代移动端 + 桌面鼠标拖动
    if (window.PointerEvent) {
      viewport.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        begin(e.clientX, e.clientY);
      });
      viewport.addEventListener('pointermove', e => move(e.clientX, e.clientY));
      viewport.addEventListener('pointerup', e => end(e.clientX, e.clientY));
      viewport.addEventListener('pointercancel', () => {
        tracking = false; gesture = false; swiping = false;
        viewport.classList.remove('is-swiping');
        startAuto();
      });
    } else {
      // 旧 iOS Safari 等不支持 Pointer Events
      viewport.addEventListener('touchstart', e => {
        const t = e.changedTouches[0];
        begin(t.clientX, t.clientY);
      }, { passive: true });
      viewport.addEventListener('touchmove', e => {
        const t = e.changedTouches[0];
        move(t.clientX, t.clientY);
      }, { passive: true });
      viewport.addEventListener('touchend', e => {
        const t = e.changedTouches[0];
        end(t.clientX, t.clientY);
      }, { passive: true });
      viewport.addEventListener('touchcancel', () => {
        tracking = false; gesture = false; swiping = false;
        viewport.classList.remove('is-swiping');
        startAuto();
      });
    }

    // slide 是 <a>，如果刚才是 swipe 就不要触发跳转
    viewport.addEventListener('click', e => {
      if (!swiping) return;
      e.preventDefault();
      e.stopPropagation();
      swiping = false;
    }, true);
  }
}

const PAGE_SIZE = 15;

function pvPathForPost(p) {
  const urlKey = String(p?.urlKey || '').trim();
  if (urlKey && /^[a-z0-9-]+$/i.test(urlKey)) return `/post/${urlKey}`;
  const slug = String(p?.slug || '').trim();
  return slug ? `/post/${slug}` : '';
}

function postItemHtml(p, author, avatar) {
  const commentPath = commentPathForPost({ slug: p.slug, urlKey: p.urlKey });
  const pvPath = pvPathForPost(p);
  return `
    <li class="post-item" data-slug="${escapeHtml(p.slug)}">
      <a class="post-content" href="${postPathFromPost(p)}">
        <div class="post-author-row">
          <div class="post-author-main">
            <div class="avatar" style="background-image:url(${escapeHtml(p.avatar || avatar || '')})"></div>
            <span class="name">${escapeHtml(p.author || author || '')}</span>
            <span>·</span>
            <time datetime="${escapeHtml(p.date || '')}">${escapeHtml(String(p.date || '').slice(0, 10))}</time>
            ${p.pinned ? '<span class="post-pin">置顶</span>' : ''}
          </div>
          <span class="post-list-stats" data-slug="${escapeHtml(p.slug)}" data-pv-path="${escapeHtml(pvPath)}" data-comment-path="${escapeHtml(commentPath)}" ${Number.isSafeInteger(p.buildPv)&&p.buildPv>=0?`data-build-pv="${p.buildPv}"`:''} ${Number.isSafeInteger(p.buildCm)&&p.buildCm>=0?`data-build-cm="${p.buildCm}"`:''} aria-label="阅读与评论" hidden></span>
        </div>
        <h3 class="post-title">${escapeHtml(p.title || '无标题')}</h3>
        <p class="post-summary">${escapeHtml(p.summary || '')}</p>
        <div class="post-meta">
          ${(p.tags || []).slice(0, 3).map(t => tagHtml(t)).join('')}
        </div>
      </a>
      ${p.cover ? `<a href="${postPathFromPost(p)}" class="post-thumbnail"><img ${progressiveImgAttrs(p.cover, { alt: p.title || '', thumbnail: p.thumbnail })}></a>` : ''}
    </li>
  `;
}

// 懒加载状态：每次切 tab/筛选都会被替换
let listState = null;
/** 首屏预渲染列表仅允许复用一次（切 tab 后必须重绘） */
let homePrerenderConsumed = false;

function renderList(posts, tab = 'latest') {
  const ul = $('#postList');
  // 销毁上一次的观察器
  if (listState && listState.observer) listState.observer.disconnect();

  if (!posts.length) {
    const emptyMsg = tab === 'series'
      ? '暂无归入系列的文章（在文章 frontmatter 里设置 series 即可）'
      : '还没有文章。点击右上角"写文章"开始第一篇～';
    ul.innerHTML = `<li class="empty">${emptyMsg}</li>`;
    listState = null;
    return;
  }

  const author = CONFIG.site.author;
  const avatar = CONFIG.site.avatar;

  // 第一页 + sentinel
  const firstChunk = posts.slice(0, PAGE_SIZE);
  ul.innerHTML = firstChunk.map(p => postItemHtml(p, author, avatar)).join('')
    + (posts.length > PAGE_SIZE
      ? `<li class="load-more-sentinel" id="loadMoreSentinel" aria-hidden="true">
           <span class="load-more-spinner"></span>
           <span class="load-more-text">加载更多</span>
         </li>`
      : `<li class="load-more-end">已经到底啦 · 共 ${posts.length} 篇</li>`);
  syncArticleListStatsFromCache(ul);
  // 列表缩略图全部走视口懒加载（首屏前几张视口可见时会立刻加载）
  bindLazyImages(ul, { eagerCount: 0 });

  const state = { loaded: firstChunk.length, observer: null, loadNext: null };
  const sentinel = document.getElementById('loadMoreSentinel');

  function loadNext() {
    const nextChunk = posts.slice(state.loaded, state.loaded + PAGE_SIZE);
    if (!nextChunk.length) return;
    const frag = document.createElement('div');
    frag.innerHTML = nextChunk.map(p => postItemHtml(p, author, avatar)).join('');
    const inserted = [...frag.children];
    inserted.forEach(node => ul.insertBefore(node, sentinel));
    inserted.forEach(node => bindLazyImages(node, { eagerCount: 0 }));
    syncArticleListStatsFromCache(ul);
    state.loaded += nextChunk.length;
    if (state.loaded >= posts.length) {
      // 全部加载完，把 sentinel 替换成"到底"提示
      if (state.observer) state.observer.disconnect();
      sentinel.outerHTML = `<li class="load-more-end">已经到底啦 · 共 ${posts.length} 篇</li>`;
    }
    queueArticleListViews();
  }

  state.loadNext = loadNext;

  let observer = null;
  if (sentinel && 'IntersectionObserver' in window) {
    observer = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) loadNext();
    }, { rootMargin: '300px 0px' });
    observer.observe(sentinel);
  } else if (sentinel) {
    sentinel.style.cursor = 'pointer';
    sentinel.addEventListener('click', loadNext);
  }

  state.observer = observer;
  listState = state;
  queueArticleListViews();
}

function prerenderListMatches(ul, posts) {
  const items = [...ul.querySelectorAll('li.post-item')];
  if (!items.length) return false;
  const slugs = items.map(li => li.dataset.slug);
  const expected = posts.slice(0, slugs.length).map(p => p.slug);
  return slugs.length === expected.length && slugs.every((s, i) => s === expected[i]);
}

/** 保留 build 预渲染的首页列表 DOM，只绑定懒加载与无限滚动 */
function bindPrerenderedPostList(posts) {
  const ul = $('#postList');
  if (!ul) return false;
  if (listState && listState.observer) listState.observer.disconnect();

  const existing = ul.querySelectorAll('li.post-item');
  if (!existing.length) return false;
  if (!prerenderListMatches(ul, posts)) return false;

  const author = CONFIG.site.author;
  const avatar = CONFIG.site.avatar;
  bindLazyImages(ul, { eagerCount: 0 });
  syncArticleListStatsFromCache(ul);

  const state = { loaded: existing.length, observer: null, loadNext: null };
  const sentinel = document.getElementById('loadMoreSentinel');

  function loadNext() {
    const nextChunk = posts.slice(state.loaded, state.loaded + PAGE_SIZE);
    if (!nextChunk.length) return;
    const frag = document.createElement('div');
    frag.innerHTML = nextChunk.map(p => postItemHtml(p, author, avatar)).join('');
    const inserted = [...frag.children];
    const anchor = document.getElementById('loadMoreSentinel');
    inserted.forEach(node => ul.insertBefore(node, anchor));
    inserted.forEach(node => bindLazyImages(node, { eagerCount: 0 }));
    syncArticleListStatsFromCache(ul);
    state.loaded += nextChunk.length;
    if (state.loaded >= posts.length && anchor) {
      if (state.observer) state.observer.disconnect();
      anchor.outerHTML = `<li class="load-more-end">已经到底啦 · 共 ${posts.length} 篇</li>`;
    }
    queueArticleListViews();
  }

  state.loadNext = loadNext;

  if (sentinel && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) loadNext();
    }, { rootMargin: '300px 0px' });
    observer.observe(sentinel);
    state.observer = observer;
  } else if (sentinel) {
    sentinel.style.cursor = 'pointer';
    sentinel.addEventListener('click', loadNext);
  }

  listState = state;
  queueArticleListViews();
  return true;
}

/** 移动端首屏：保留预渲染 DOM，滚动加载更多时再拉 posts.json */
function bindPrerenderedPostListLazy(resolvePosts) {
  const ul = $('#postList');
  if (!ul) return false;
  if (listState && listState.observer) listState.observer.disconnect();

  const existing = ul.querySelectorAll('li.post-item');
  if (!existing.length) return false;

  const author = CONFIG.site.author;
  const avatar = CONFIG.site.avatar;
  bindLazyImages(ul, { eagerCount: 0 });
  syncArticleListStatsFromCache(ul);

  const state = { loaded: existing.length, observer: null, loadNext: null, loading: false };
  const sentinel = document.getElementById('loadMoreSentinel');

  async function loadNext() {
    if (state.loading) return;
    state.loading = true;
    try {
      const posts = await resolvePosts();
      const nextChunk = posts.slice(state.loaded, state.loaded + PAGE_SIZE);
      if (!nextChunk.length) {
        const anchor = document.getElementById('loadMoreSentinel');
        if (anchor && state.loaded >= posts.length) {
          if (state.observer) state.observer.disconnect();
          anchor.outerHTML = `<li class="load-more-end">已经到底啦 · 共 ${posts.length} 篇</li>`;
        }
        return;
      }
      const frag = document.createElement('div');
      frag.innerHTML = nextChunk.map(p => postItemHtml(p, author, avatar)).join('');
      const inserted = [...frag.children];
      const anchor = document.getElementById('loadMoreSentinel');
      inserted.forEach(node => ul.insertBefore(node, anchor));
      inserted.forEach(node => bindLazyImages(node, { eagerCount: 0 }));
      syncArticleListStatsFromCache(ul);
      state.loaded += nextChunk.length;
      if (state.loaded >= posts.length && anchor) {
        if (state.observer) state.observer.disconnect();
        anchor.outerHTML = `<li class="load-more-end">已经到底啦 · 共 ${posts.length} 篇</li>`;
      }
      queueArticleListViews();
    } finally {
      state.loading = false;
    }
  }

  state.loadNext = loadNext;

  if (sentinel && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) loadNext();
    }, { rootMargin: '300px 0px' });
    observer.observe(sentinel);
    state.observer = observer;
  } else if (sentinel) {
    sentinel.style.cursor = 'pointer';
    sentinel.addEventListener('click', () => loadNext());
  }

  listState = state;
  queueArticleListViews();
  return true;
}

function renderTags(posts) {
  const cloud = $('#tagCloud');
  if (!cloud) return;
  const counts = new Map();
  for (const p of posts) {
    for (const t of (p.tags || [])) counts.set(t, (counts.get(t) || 0) + 1);
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);
  if (!sorted.length) {
    cloud.innerHTML = '<span style="color:var(--text-tertiary);font-size:12px;">暂无标签</span>';
    return;
  }
  cloud.innerHTML = sorted.map(([t, n]) => tagHtml(t, { href: `tags.html#${encodeURIComponent(t)}`, count: ` · ${n}` })).join('');
}

function renderRecent(posts) {
  const list = $('#recentList');
  if (!list) return;
  const recent = [...posts].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0)).slice(0, 6);
  if (!recent.length) {
    list.innerHTML = '<li style="color:var(--text-tertiary);font-size:12px;">暂无</li>';
    return;
  }
  list.innerHTML = recent.map(p => `
    <li><a href="${postPathFromPost(p)}">${escapeHtml(p.title || '无标题')}</a></li>
  `).join('');
}

function buildHomeList({ allPosts, tab, q, tag }) {
  let r = [...allPosts];
  if (tab === 'series') r = r.filter(p => String(p.series || '').trim());
  if (q) {
    const lq = q.toLowerCase();
    r = r.filter(p =>
      String(p.title || '').toLowerCase().includes(lq) ||
      String(p.summary || '').toLowerCase().includes(lq) ||
      (p.tags || []).some(t => String(t).toLowerCase().includes(lq))
    );
  }
  if (tag) r = r.filter(p => (p.tags || []).includes(tag));
  r.sort((a, b) => {
    if ((b.pinned ? 1 : 0) !== (a.pinned ? 1 : 0)) return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (a.pinned && b.pinned && Number(a.pinnedOrder || 0) !== Number(b.pinnedOrder || 0)) {
      return Number(a.pinnedOrder || 9999) - Number(b.pinnedOrder || 9999);
    }
    return new Date(b.date || 0) - new Date(a.date || 0);
  });
  return r;
}

/** 移动端：轮播 + Tab 滚过阈值后 fixed；滑过 5 篇后收起 */
const MOBILE_COLLAPSE_AFTER_POSTS = 5;

(async function init() {
  preloadPvBeacon();
  document.addEventListener('error', event => {
    const img = event.target;
    if (img instanceof HTMLImageElement && img.hasAttribute('data-list-cover') && img.dataset.original && img.getAttribute('src') !== img.dataset.original) img.src = img.dataset.original;
  }, true);
  // 避免 hero 与 footer 各有一份站点 Saobby 图（会各请求一次、+2）
  initSite({ active: './', skipDuplicateSitePv: true });
  setMeta({
    title: '', description: CONFIG.site.description, type: 'website',
    url: document.querySelector('link[rel="canonical"]')?.href || window.location.href.replace(/[?#].*$/, ''),
  });
  if (!document.querySelector('script[type="application/ld+json"]')) setJsonLd({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: CONFIG.site.title,
    description: CONFIG.site.description,
    url: CONFIG.site.url || window.location.origin,
    inLanguage: CONFIG.site.locale || 'zh-CN',
    publisher: {
      '@type': 'Person',
      name: CONFIG.site.author,
      image: CONFIG.site.avatar,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${(CONFIG.site.url || window.location.origin).replace(/\/$/, '')}/?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  });

  let allPosts = [];
  let indexFetchPromise = null;

  async function ensureIndexPosts() {
    if (allPosts.length) return allPosts;
    if (!indexFetchPromise) {
      indexFetchPromise = fetchIndexPublic()
        .then(data => {
          allPosts = (Array.isArray(data.posts) ? data.posts : []).filter(p => !p.draft && p.type !== 'note');
          return allPosts;
        })
        .catch(err => {
          indexFetchPromise = null;
          throw err;
        });
    }
    return indexFetchPromise;
  }

  const deferIndexFetch = canDeferHomeIndexFetch();

  if (!deferIndexFetch) {
    try {
      await ensureIndexPosts();
    } catch (e) {
      $('#postList').innerHTML = `<li class="error">加载文章列表失败：${escapeHtml(e.message)}</li>`;
      return;
    }
    renderHero(allPosts);
    mountSitePvSlots($('#hero'));
    renderCarousel(allPosts);
    renderTags(allPosts);
    renderRecent(allPosts);
  } else {
    renderCarousel(allPosts);
  }

  hydratePrerenderHeroStats();
  mountSitePvSlots($('#hero'));

  let tab = 'latest';
  let activeTag = '';
  let pendingRestore = null;

  if (navEntryType() === 'back_forward') {
    try {
      const raw = sessionStorage.getItem(HOME_SCROLL_KEY);
      if (raw) {
        const o = JSON.parse(raw);
        if (typeof o.y === 'number' && o.y >= 0 && Number.isFinite(o.y)) {
          pendingRestore = o;
          if (o.tab === 'latest' || o.tab === 'series' || o.tab === 'notes') tab = o.tab;
          else if (o.tab === 'hot' || o.tab === 'all') tab = 'latest';
          if (typeof o.tag === 'string') activeTag = o.tag;
        }
      }
    } catch {}
  } else {
    try { sessionStorage.removeItem(HOME_SCROLL_KEY); } catch {}
  }

  async function refresh() {
    const ul = $('#postList');
    if (tab === 'notes') {
      if (listState && listState.observer) listState.observer.disconnect();
      listState = null;
      ul.classList.add('post-list--giscus');
      if (!isCommentsReady('notes')) {
        ul.innerHTML = `<li class="empty">暂时无法加载留言。</li>`;
      } else {
        ul.innerHTML = `
          <li class="home-giscus-only">
            <p class="home-notes-lead">欢迎留言，随便聊聊。</p>
            <div class="home-notes-giscus" id="homeNotesGiscusRoot"></div>
          </li>`;
        const root = $('#homeNotesGiscusRoot');
        if (root) mountGuestbook(root);
      }
    } else {
      ul.classList.remove('post-list--giscus');
      if (!allPosts.length && tab !== 'latest') {
        try {
          await ensureIndexPosts();
        } catch (e) {
          ul.innerHTML = `<li class="error">加载文章列表失败：${escapeHtml(e.message)}</li>`;
          return;
        }
      }
      const filtered = allPosts.length
        ? buildHomeList({ allPosts, tab, q: '', tag: activeTag })
        : [];
      const canReusePrerender = tab === 'latest' && !activeTag && !homePrerenderConsumed;
      let reused = false;
      if (canReusePrerender) {
        if (allPosts.length) {
          reused = bindPrerenderedPostList(filtered);
        } else {
          reused = bindPrerenderedPostListLazy(async () => {
            await ensureIndexPosts();
            return buildHomeList({ allPosts, tab, q: '', tag: activeTag });
          });
        }
        if (reused) homePrerenderConsumed = true;
      }
      if (!reused) {
        if (!allPosts.length) {
          try {
            await ensureIndexPosts();
          } catch (e) {
            ul.innerHTML = `<li class="error">加载文章列表失败：${escapeHtml(e.message)}</li>`;
            return;
          }
        }
        renderList(buildHomeList({ allPosts, tab, q: '', tag: activeTag }), tab);
      }
    }

    if (pendingRestore) {
      const pr = pendingRestore;
      pendingRestore = null;
      if (tab !== 'notes' && listState && typeof listState.loadNext === 'function') {
        if (!allPosts.length) {
          try {
            await ensureIndexPosts();
          } catch {
            scheduleRestoreHomeScroll(pr.y);
            requestAnimationFrame(() => window.dispatchEvent(new Event('scroll')));
            return;
          }
        }
        const filtered = buildHomeList({ allPosts, tab, q: '', tag: activeTag });
        const targetLoaded = Math.min(
          Math.max(Number(pr.loaded) || PAGE_SIZE, PAGE_SIZE),
          filtered.length,
        );
        let guard = 0;
        while (listState.loaded < targetLoaded && guard++ < 250) {
          const r = listState.loadNext();
          if (r && typeof r.then === 'function') await r;
        }
      }
      scheduleRestoreHomeScroll(pr.y);
    }
    requestAnimationFrame(() => window.dispatchEvent(new Event('scroll')));
  }

  document.querySelectorAll('.tab').forEach(el => {
    el.addEventListener('click', async () => {
      document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
      el.classList.add('active');
      tab = el.dataset.tab;
      await refresh();
    });
  });

  document.querySelectorAll('.tab').forEach(el => {
    el.classList.toggle('active', el.dataset.tab === tab);
  });

  window.addEventListener('pagehide', () => {
    try {
      sessionStorage.setItem(HOME_SCROLL_KEY, JSON.stringify({
        y: window.scrollY || document.documentElement.scrollTop || 0,
        tab,
        tag: activeTag,
        loaded: listState && typeof listState.loaded === 'number' ? listState.loaded : PAGE_SIZE,
      }));
    } catch {}
  });

  await refresh();
})();
