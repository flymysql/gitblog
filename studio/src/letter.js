// Only copy the static article, never the page's controls, styles or scripts.
const readable = new Set(('p br hr div span section h1 h2 h3 h4 h5 h6 blockquote pre code kbd samp var ' +
  'ol ul li dl dt dd em i strong b small s del ins u abbr mark sup sub time ruby rt rp ' +
  'a img figure figcaption table caption thead tbody tfoot tr th td details summary').split(' '));
const discard = new Set('script style link base template noscript iframe object embed svg math form button textarea select video audio canvas'.split(' '));
const keyPattern = /^[a-zA-Z0-9_-]+$/;
const make = tag => document.createElement(tag);

function resolveURL(raw, root, article, image = false) {
  const value = raw?.trim();
  if (!value) return;
  try {
    // Some imported posts use ../assets/, some /assets/, and others include the site prefix.
    const stripped = value.replace(/^(?:\.\.?\/)+/, '');
    const relativeToRoot = /^(?:assets\/|posts?\/|tools\/|[\w-]+\.(?:xml|html)\b)/i.test(stripped);
    let url = relativeToRoot ? new URL(stripped, root) : new URL(value, article);
    if (!image && url.protocol === 'mailto:') return url;
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return;
    if (url.hostname === 'gitpull.cn' && url.origin !== root.origin && /^\/(?:post|assets|tools)\//.test(url.pathname)) {
      url = new URL(url.pathname + url.search + url.hash, root);
    }
    if (url.origin === root.origin && !url.pathname.startsWith(root.pathname)) {
      url.pathname = root.pathname + url.pathname.replace(/^\/+/, '');
    }
    return url;
  } catch { return; }
}

function articleContents(source, root, article) {
  const targets = new Map();
  const result = document.createDocumentFragment();
  function copy(node, parent) {
    if (node.nodeType === 3) {
      parent.append(node.data);
      return;
    }
    if (node.nodeType !== 1 || node.namespaceURI !== 'http://www.w3.org/1999/xhtml') return;
    const tag = node.localName;
    if (discard.has(tag)) return;
    if (tag === 'input' && node.type === 'checkbox') {
      parent.append(node.checked ? '☑ ' : '☐ ');
      return;
    }
    if (node.hasAttribute('data-mermaid') || node.hasAttribute('data-tex')) {
      const literal = make(tag === 'span' ? 'code' : 'pre');
      literal.textContent = node.dataset.mermaid || node.dataset.tex || node.textContent;
      parent.append(literal);
      return;
    }
    if (!readable.has(tag)) {
      node.childNodes.forEach(child => copy(child, parent));
      return;
    }
    const el = make(tag);
    if (node.title) el.title = node.title;
    if (tag === 'img') {
      const url = resolveURL(node.dataset.fullSrc || node.dataset.original || node.dataset.src || node.getAttribute('src'), root, article, true);
      if (!url) {
        parent.append(node.alt || '');
        return;
      }
      el.alt = node.alt || '';
      el.loading = 'lazy';
      el.decoding = 'async';
      el.referrerPolicy = 'no-referrer';
      if (node.width && node.height) {
        el.width = node.width;
        el.height = node.height;
      }
      el.src = url.href;
    } else if (tag === 'a') {
      const url = resolveURL(node.getAttribute('href'), root, article);
      if (url) {
        el.href = url.href;
        el.rel = 'noopener noreferrer';
        if (url.protocol !== 'mailto:') el.target = '_blank';
        if (url.origin === root.origin && url.pathname.startsWith(root.pathname)) {
          const path = url.pathname.slice(root.pathname.length);
          const key = path.match(/^post\/([\w-]+)(?:\/(?:index\.html)?)?$/)?.[1];
          if (url.pathname === article.pathname && url.hash) el.dataset.anchor = url.hash.slice(1);
          else if (key && !url.hash) el.dataset.key = key;
          else if (path === 'studio/' && !url.search && url.hash === '#books') el.dataset.place = 'books';
          else if (!url.hash && !url.search && (path === 'studio/' || path === 'notes.html')) {
            el.dataset.place = path === 'studio/' ? 'home' : 'notes';
          }
        }
      }
    } else if (tag === 'ol') el.start = node.start;
    else if (tag === 'th' || tag === 'td') {
      el.colSpan = node.colSpan;
      el.rowSpan = node.rowSpan;
    }
    node.childNodes.forEach(child => copy(child, el));
    if (node.id) targets.set(node.id, el);
    if (/^h[1-6]$/.test(tag)) {
      const slug = el.textContent.trim().toLowerCase().replace(/\s+/g, '-');
      let id = slug, n = 1;
      while (targets.has(id) && targets.get(id) !== el) id = slug + '-v' + (++n);
      targets.set(id, el);
    }
    if (tag === 'pre' || tag === 'table') {
      const scroller = make('div');
      scroller.className = 'sl-wide';
      scroller.tabIndex = 0;
      scroller.append(el);
      parent.append(scroller);
    } else parent.append(el);
  }
  source.childNodes.forEach(node => copy(node, result));
  if (!result.textContent.trim() && !result.querySelector('img')) throw new Error('Empty article');
  return {result, targets};
}

const plane = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 14.8 28 4l-7 24-6.2-9.5L3 14.8ZM14.8 18.5 28 4M14.8 18.5l-1.7 7.3 5.5-4.6"/></svg>';
const stamp = '<span class="sl-stamp" aria-hidden="true"><span>小 红 鸡</span>' + plane + '<small>GITPULL.CN</small></span>';

export function createLetter({host, base, onClose, onRead, onOutside, onPlace}) {
  const root = new URL(base);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let request, dismissTimer, returnFocus, targets = new Map(), opened = false;
  host.hidden = true;
  host.classList.add('studio-letter');
  host.setAttribute('role', 'dialog');
  host.setAttribute('aria-modal', 'true');
  host.innerHTML = `
    <div class="sl-sheet">
      <div class="sl-middle" aria-hidden="true"></div>
      <div class="sl-fold sl-top" aria-hidden="true"><div>${stamp}</div></div>
      <div class="sl-fold sl-bottom" aria-hidden="true"></div>
      <div class="sl-paper">
        <article class="sl-reader" tabindex="0" aria-label="信纸正文">
          <header class="sl-head">
            <div class="sl-brand">${plane} 小红鸡手记 <small>GITPULL.CN</small></div>
            ${stamp}
            <h1 class="sl-title"></h1>
            <p class="sl-info"></p>
          </header>
          <div class="sl-content"></div>
          <div class="sl-end" aria-hidden="true">❧</div>
        </article>
        <div class="sl-foot">
          <div class="sl-meter" aria-hidden="true"></div>
          <a target="_blank" rel="noopener noreferrer">查看原文 ↗</a>
          <button type="button" aria-label="放回信纸，关闭阅读">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 3v13m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>
            放回 <kbd>Esc</kbd>
          </button>
        </div>
      </div>
    </div>`;
  const $ = selector => host.querySelector(selector);
  const reader = $('.sl-reader'), content = $('.sl-content'), meter = $('.sl-meter');
  const original = $('.sl-foot a'), back = $('.sl-foot button'), info = $('.sl-info');
  const updateMeter = () => {
    if (reader.hasAttribute('aria-busy')) return;
    const distance = reader.scrollHeight - reader.clientHeight;
    const fraction = distance > 0 ? Math.max(0, Math.min(1, reader.scrollTop / distance)) : 1;
    meter.style.transform = 'scaleX(' + fraction + ')';
  };
  reader.addEventListener('scroll', updateMeter, {passive: true});
  const observer = new ResizeObserver(updateMeter);
  observer.observe(reader);
  observer.observe(content);

  function requestClose() {
    if (!opened) return;
    if (onClose) onClose();
    else close();
  }
  back.addEventListener('click', requestClose);
  host.addEventListener('click', event => {
    if (event.target === host && opened) return onOutside(event);
    const link = event.target.closest('.sl-content a[href]');
    if (!opened || !link || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (link.dataset.key && onRead) {
      event.preventDefault();
      onRead(link.dataset.key);
    } else if (link.dataset.place && onPlace) {
      event.preventDefault();
      onPlace(link.dataset.place);
    } else if (link.dataset.anchor) {
      let id;
      try { id = decodeURIComponent(link.dataset.anchor); } catch { return; }
      const target = targets.get(id) || targets.get(id.toLowerCase());
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({block:'start', behavior:reduced.matches ? 'instant' : 'smooth'});
    }
  });
  function keys(event) {
    if (!opened || event.isComposing) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      requestClose();
    } else if (event.key === 'Tab') {
      if (!host.contains(document.activeElement) || (event.shiftKey && document.activeElement === reader)) {
        event.preventDefault();
        back.focus();
      } else if (!event.shiftKey && document.activeElement === back) {
        event.preventDefault();
        reader.focus({preventScroll:true});
      }
    }
  }

  function articleDate(post) {
    return post.urlKey === 'about' && post.updated
      ? '更新于 ' + post.updated.slice(0, 10)
      : post.date?.slice(0, 10);
  }

  async function load(post, url, controller) {
    const timeout = setTimeout(() => controller.abort(), 18000);
    try {
      if (!keyPattern.test(post.urlKey || '') || url.origin !== location.origin) throw new Error('Bad post URL');
      // Validate the HTML independently of its catalogue entry. A normal
      // fetch can otherwise reuse a pre-edit article from the HTTP cache.
      const response = await fetch(url, {
        signal:controller.signal, mode:'same-origin', redirect:'error',
        cache:'no-cache', headers:{ Accept:'text/html' }
      });
      if (!response.ok) throw new Error('Post unavailable');
      const raw = await response.text();
      if (request !== controller) return;
      const doc = new DOMParser().parseFromString(raw, 'text/html');
      const page = doc.querySelector('article#article[data-url-key]');
      const source = page?.querySelector('.article-body');
      if (!source || page.dataset.urlKey !== post.urlKey) throw new Error('Missing article');
      const article = articleContents(source, root, url);
      targets = article.targets;
      const by = page.querySelector('.article-author .name')?.textContent.trim() || post.author;
      const minutes = page.querySelector('.meta-read-mins')?.textContent.trim();
      info.textContent = [by, articleDate(post), minutes].filter(Boolean).join('　·　');
      content.replaceChildren(article.result);
      reader.removeAttribute('aria-busy');
    } catch {
      if (request !== controller) return;
      reader.removeAttribute('aria-busy');
      const message = make('p'), link = make('a');
      message.setAttribute('role','alert');
      link.href = url.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = '打开原文 ↗';
      message.append('暂时无法读取这封信。', link);
      content.replaceChildren(message);
    } finally {
      clearTimeout(timeout);
    }
  }

  function open(post, origin) {
    const url = keyPattern.test(post.urlKey || '') ? new URL('post/' + post.urlKey + '/', root) : new URL('post.html?slug=' + encodeURIComponent(post.slug || ''), root);
    clearTimeout(dismissTimer);
    request?.abort();
    if (host.hidden) returnFocus = document.activeElement;
    const first = !opened;
    opened = true;
    host.hidden = false;
    host.inert = false;
    host.removeAttribute('aria-hidden');
    host.setAttribute('aria-label', post.title);
    $('.sl-title').textContent = post.title;
    info.textContent = [post.author, articleDate(post)].filter(Boolean).join('　·　');
    original.href = url.href;
    targets.clear();
    const loading = make('p');
    loading.setAttribute('role', 'status');
    loading.textContent = '正在展开信纸…';
    content.replaceChildren(loading);
    reader.setAttribute('aria-busy', 'true');
    reader.scrollTop = 0;
    meter.style.transform = 'scaleX(0)';
    if (first) {
      host.style.setProperty('--sl-x', ((origin?.x ?? innerWidth / 2) - innerWidth / 2) + 'px');
      host.style.setProperty('--sl-y', ((origin?.y ?? innerHeight * .8) - innerHeight / 2) + 'px');
      // Force a folded starting pose before starting the lift.
      $('.sl-sheet').getBoundingClientRect();
      host.classList.add('sl-open');
      window.addEventListener('keydown', keys, true);
    }
    reader.focus({preventScroll:true});
    request = new AbortController();
    load(post, url, request);
  }
  function close() {
    if (!opened) return;
    opened = false;
    window.removeEventListener('keydown', keys, true);
    request?.abort();
    request = null;
    host.classList.remove('sl-open');
    if (host.contains(document.activeElement)) returnFocus?.focus?.({preventScroll:true});
    host.inert = true;
    host.setAttribute('aria-hidden', 'true');
    const done = () => {
      host.hidden = true;
      content.replaceChildren();
      targets.clear();
      returnFocus = null;
    };
    if (reduced.matches) done();
    else dismissTimer = setTimeout(done, 680);
  }
  return {open, close, isOpen: () => opened};
}
