// Reuse the public pages so tools stay in sync with the site and guestbook
// messages retain the same Twikoo path, moderation and privacy behaviour.
const frameStyle = `
  html:root[data-mode] {
    --primary:#245b50; --primary-hover:#123d36; --primary-soft:#dfede6;
    --text-main:#253e36; --text-secondary:#586b60; --text-tertiary:#65786f;
    --border:#d9dcd2; --border-strong:#a5b1a7; --nav-height:0px;
    --bg:#f6f6ef; --bg-elev:#fffef9; --bg-soft:#eeeee6;
    --shadow:none; --shadow-strong:none; color-scheme:light;
    scrollbar-color:#98a899 transparent; overscroll-behavior:contain;
  }
  #site-nav,#site-footer,#site-overlays,#site-pc-corner-decor,
  .tool-actions,.tool-comments,.tools-hero,.notes-page>h1,.notes-page>.desc {display:none!important}
  body:not(.admin-page):not(.editor-page){padding-top:0}
  .tools-page,.tool-kit-page,.ac-page {max-width:none; padding:clamp(12px,3vw,30px)}
  .tools-page {padding-top:5px}
  .tool-grid {grid-template-columns:repeat(auto-fit,minmax(min(315px,100%),1fr)); gap:0 28px;counter-reset:tool}
  .tool-grid .tool-card {
    counter-increment:tool; min-width:0; gap:12px; padding:16px 6px;
    border:0; border-bottom:1px solid var(--border); border-radius:0;
    background:none; box-shadow:none; transform:none; transition:background .15s;
  }
  .tool-grid .tool-card:hover,.tool-grid .tool-card:focus-visible {background:var(--primary-soft)}
  .tool-grid .tool-icon {display:none}
  .tool-grid .tool-card:before {content:counter(tool,decimal-leading-zero); font:13px var(--font-mono); color:#50766a}
  .tool-grid .tool-meta {gap:3px; min-width:0; overflow-wrap:anywhere}
  .tool-grid .tool-meta strong {font-size:15px}
  .tool-grid .tool-arrow {font-size:20px}
  .tool-kit-hero {padding:0 0 12px; margin-bottom:14px; background:none; border:0; border-radius:0; border-bottom:1px solid var(--border)}
  .tool-kit-hero .eyebrow {font:11px var(--font-mono); letter-spacing:.08em}
  .tool-kit-hero h1 {font-size:clamp(21px,4vw,28px); margin-bottom:4px}
  .tool-kit-panels {padding:0; border:0; background:none}
  .tool-kit-textarea {max-height:45vh}
  body main.notes-page {max-width:none; margin:0; padding:0 4px 14px 0}
  #notesGiscusHost {background:none; padding:0; border:0; overflow-wrap:anywhere}
  #notesGiscusHost .tk-button--primary {background:var(--primary); border-color:var(--primary); color:white}
  #notesGiscusHost .tk-button--primary.is-disabled {opacity:.5}
  #notesGiscusHost :is(.tk-action-icon,.tk-button--text) {color:var(--primary)}
  #notesGiscusHost :is(.tk-input__inner,.tk-textarea__inner):focus {border-color:var(--primary)}
  #notesGiscusHost .tk-nick-link {text-decoration:underline; text-underline-offset:3px}
  #notesGiscusHost .comments-status {color:#8e3c26; padding:0 0 12px}
  @media(max-width:490px) {
    #notesGiscusHost .tk-submit>.tk-avatar {display:none}
    .tool-grid .tool-card {padding:12px 4px}
    .tool-grid .tool-meta em {font-size:12px}
    input,select,textarea,#notesGiscusHost :is(.tk-input__inner,.tk-textarea__inner){font-size:16px}
  }
`;

const flyleaf = `
  <aside class="sx-flyleaf" aria-hidden="true">
    <div class="sx-bookplate">
      <small>GITPULL.CN</small>
      <strong>访客簿</strong>
      <svg viewBox="0 0 260 116" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="156" cy="52" r="24" fill="#d4a467" stroke="none" opacity=".6"/>
        <path d="M8 87Q23 78 32 79T56 72L66 74 78 67 96 66 108 61 125 64 136 71 148 72 166 80 174 87M65 74L82 75 88 73 103 74M37 82L75 81 85 78 103 79 113 75 142 81M164 79Q186 67 197 72T214 68L229 66 249 78"/>
        <path d="M106 61L109 35H117L120 63M105 35H121V32H105ZM108 32V23H118V32M105 23H121L113 17ZM113 17V12M111 25V30M115 25V30M109 44H117L118 49H108ZM113 55V60"/>
        <path d="M52 65V56L62 51 72 56V72M49 56H76M57 65V63H61V65M67 69V63M42 71V63L49 60 52 62M89 73Q81 59 88 55Q96 53 93 65M126 65Q124 55 130 56T133 68"/>
        <path d="M22 88H243M16 92H62M76 92H120M138 92H181M51 98H108M169 98H219M118 101H142M86 106H173M174 38Q181 35 184 40Q187 35 193 36M188 46Q193 44 195 48Q198 43 203 45M38 33Q44 32 48 36Q50 31 57 31"/>
        <path d="M198 82H218L216 85H201ZM207 80V57L198 80ZM211 64L218 79H211Z"/>
      </svg>
      <p>桃李春风一杯酒，<br>江湖夜雨十年灯。</p>
      <em>Jimmy</em>
    </div>
  </aside>`;

export function createExtras({ host, base, onClose, onOutside, onFrame, onWall }) {
  const tools = new URL('tools/', base);
  const notes = new URL('notes.html', base);
  const dialog = document.createElement('dialog');
  dialog.className = 'studio-extras';
  dialog.innerHTML = `
    <div class="sx-surface">
      ${flyleaf}
      <div class="sx-page">
        <header class="sx-bar">
          <button class="sx-back" type="button" hidden>← 工具列表</button>
          <h2 class="sx-title"></h2>
          <button class="sx-wall" type="button" hidden>去便签墙 →</button>
          <a class="sx-source" target="_blank" rel="noopener noreferrer">打开原页 ↗</a>
          <button class="sx-close" type="button" aria-label="关闭并返回工作室" autofocus>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 3L15 15M15 3L3 15"/></svg>
          </button>
        </header>
        <div class="sx-view">
          <div class="sx-notice">
            <p role="status"></p>
            <button type="button" hidden>重新加载</button>
          </div>
        </div>
      </div>
    </div>`;
  host.hidden = true;
  host.replaceChildren(dialog);

  const get = sel => dialog.querySelector(sel);
  const barTitle = get('.sx-title');
  const back = get('.sx-back');
  const exit = get('.sx-close');
  const wall = get('.sx-wall');
  wall.onclick = onWall;
  const nativeLink = get('.sx-source');
  const view = get('.sx-view');
  const notice = get('.sx-notice');
  const status = get('[role="status"]');
  const retry = get('.sx-notice button');
  let kind = '', current = null, timer, opener, lastTool = null;
  const isOpen = () => dialog.open;

  function handleKey(event) {
    if (event.isComposing || event.defaultPrevented) return;
    const doc = event.target.ownerDocument;
    // The embedded site search is hidden, so don't send focus to its input.
    if ((event.key === '/' && doc.activeElement === doc.body) ||
        ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) {
      event.stopPropagation();
      return;
    }
    if (event.key !== 'Escape') return;
    event.preventDefault();
    // Let the tool's own share preview or Twikoo lightbox close first.
    if (doc.querySelector('.tool-share-modal, .tk-lightbox, [role="dialog"][aria-modal="true"]')) return;
    event.stopPropagation();
    requestClose();
  }

  function requestClose() {
    if (!isOpen()) return;
    if (!back.hidden) showList();
    else onClose();
  }

  function chooseTool(event) {
    const link = event.target.closest('a.tool-card[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.altKey || event.shiftKey || link.target === '_blank') return;
    const url = new URL(link.href);
    if (url.origin !== tools.origin || !url.pathname.startsWith(tools.pathname)) return;
    event.preventDefault();
    lastTool = link;
    current.hidden = true;
    back.hidden = false;
    barTitle.hidden = true;
    back.focus();
    load(url, link.querySelector('strong')?.textContent || '工具');
  }

  function showList() {
    clearTimeout(timer);
    current?.remove();
    current = view.querySelector('iframe');
    current.hidden = false;
    retry.onclick = null;
    nativeLink.href = tools.href;
    back.hidden = notice.hidden = true;
    barTitle.hidden = false;
    if (lastTool?.isConnected) lastTool.focus({ preventScroll:true });
    else exit.focus();
    lastTool = null;
  }

  // A new frame for each detail keeps the directory's scroll position and
  // avoids pushing iframe entries into the studio's back/forward history.
  function load(url, title) {
    clearTimeout(timer);
    current = document.createElement('iframe');
    const frame = current;
    frame.title = title;
    frame.hidden = true;
    nativeLink.href = url.href;
    notice.hidden = false;
    retry.hidden = true;
    status.textContent = '正在打开' + title + '…';
    const unavailable = () => {
      if (frame !== current || !frame.hidden) return;
      clearTimeout(timer);
      status.textContent = '页面暂时无法在工作室内打开。可以重试，或从右上角打开原页。';
      retry.hidden = false;
    };
    retry.onclick = () => {
      frame.remove();
      (back.hidden ? exit : back).focus();
      load(url, title);
    };
    frame.addEventListener('error', unavailable);
    frame.addEventListener('load', () => {
      if (frame !== current) return;
      const doc = frame.contentDocument;
      const list = url.href === tools.href;
      const expected = kind === 'notes' ? '#notesGiscusHost' : list ? '.tool-grid' : '.tool-kit-page, .ac-page';
      // X-Frame-Options, a redirect, a missing dist bundle or an offline page
      // can still fire load. Only expose the expected same-origin application.
      if (!doc?.querySelector(expected) || !doc.querySelector('#site-nav .nav')) {
        frame.hidden = true;
        notice.hidden = false;
        unavailable();
        return;
      }
      clearTimeout(timer);
      const style = doc.createElement('style');
      style.textContent = frameStyle;
      if (kind === 'notes') style.textContent += 'html:root[data-mode]{--bg:#fff9e9}';
      doc.head.append(style);
      // Only change this document's presentation. Don't change blog preferences.
      doc.documentElement.dataset.mode = doc.documentElement.dataset.theme = 'light';
      doc.addEventListener('keydown', handleKey, true);
      onFrame(doc);
      if (list) doc.addEventListener('click', chooseTool);
      notice.hidden = true;
      frame.hidden = false;
    });
    timer = setTimeout(unavailable, 14000);
    frame.src = url.href;
    view.append(frame);
  }

  function open(next) {
    if (next !== 'notes' && next !== 'tools') return;
    if (isOpen() && kind === next) return;
    if (isOpen()) close();
    opener = document.activeElement;
    kind = dialog.dataset.kind = next;
    wall.hidden = next !== 'notes';
    const title = next === 'notes' ? '留言板' : '工具箱';
    barTitle.textContent = title;
    dialog.setAttribute('aria-label', title);
    back.hidden = true;
    barTitle.hidden = false;
    host.hidden = false;
    dialog.showModal();
    exit.focus({preventScroll:true});
    load(next === 'notes' ? notes : tools, title);
  }

  function close() {
    clearTimeout(timer);
    current = lastTool = retry.onclick = null;
    view.querySelectorAll('iframe').forEach(frame => frame.remove());
    if (isOpen()) dialog.close();
    host.hidden = true;
    kind = '';
    if (opener?.isConnected) opener.focus({preventScroll:true});
    opener = null;
  }

  exit.addEventListener('click', () => onClose());
  dialog.addEventListener('cancel', e => { e.preventDefault(); requestClose(); });
  dialog.addEventListener('click', e => { if (e.target === dialog) onOutside(e); });
  return { open, close, isOpen };
}
