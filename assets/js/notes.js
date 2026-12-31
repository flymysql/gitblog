// ============================================================================
// 留言板页：嵌入评论（Twikoo，与首页「留言板」Tab 共用 notesTerm）
// ============================================================================

import { initSite } from './site.js';
import { setMeta } from './seo.js';
import { isCommentsReady } from './comments-embed.js';
import { mountGuestbook } from './ink-guestbook.js';

const $ = sel => document.querySelector(sel);

(async function init() {
  initSite({ active: 'notes.html' });
  setMeta({
    title: '留言板',
    description: '欢迎留言，随便聊聊。',
  });

  const host = $('#notesGiscusHost');
  if (!host) return;

  if (!isCommentsReady('notes')) {
    host.innerHTML = `
      <div class="comments-hint">
        暂时无法加载留言。
      </div>
    `;
    return;
  }

  mountGuestbook(host);
})();
