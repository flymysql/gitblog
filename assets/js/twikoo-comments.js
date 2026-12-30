import { CONFIG } from './config.js';

const CLIENT = '/assets/vendor/twikoo/2.0.23/twikoo.private.min.js';
let loader;

export function isTwikooReady() {
  const config = CONFIG.twikoo;
  return config?.enabled === true && typeof config.envId === 'string' && !!config.envId;
}
let mountId = 0;

function loadTwikoo() {
  if (window.twikoo?.init) return Promise.resolve(window.twikoo);
  if (!loader) loader = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = CLIENT;
    script.async = true;
    script.onload = () => window.twikoo?.init ? resolve(window.twikoo) : reject(new Error('Twikoo unavailable'));
    script.onerror = () => reject(new Error('Twikoo client failed to load'));
    document.head.append(script);
  }).catch(error => { loader = undefined; throw error; });
  return loader;
}

export function mountTwikoo(target, term) {
  const child = document.createElement('div');
  child.id = 'gitblog-twikoo-' + (++mountId);
  const status = document.createElement('p');
  status.className = 'comments-hint';
  status.setAttribute('role', 'status');
  status.textContent = '正在加载评论…';
  const note = document.createElement('p');
  note.className = 'comments-hint';
  note.textContent = '这里是新版评论区；此前留言暂未迁移。昵称、邮箱均可不填。填写邮箱即表示同意收到该评论被回复时的邮件提醒；通知仅通过 Resend 发送，不公开邮箱，不用于营销。';
  target.replaceChildren(note, status, child);
  const fail = () => {
    if (child.isConnected) status.textContent = '评论暂时无法加载，文章阅读不受影响。可稍后刷新重试。';
  };
  // Twikoo.init resolves after mounting, not after the comment list arrives.
  // Wait for a real list/empty state; errors and in-flight requests aren't readiness.
  const observer = new MutationObserver(check);
  const deadline = setTimeout(fail, 15000);
  const cleanup = () => {
    observer.disconnect();
    clearTimeout(deadline);
    clearTimeout(expiry);
  };
  const expiry = setTimeout(cleanup, 60000);
  function check() {
    if (!child.isConnected) { cleanup(); return; }
    if (child.querySelector('.tk-error')) { fail(); return; }
    const ready = child.querySelector('.tk-comments-no, .tk-comments-container .tk-comment');
    if (!ready) return;
    cleanup();
    status.remove();
    // Only hide the static empty placeholder after actual live data arrives.
    // A legacy preview containing comments is not discarded during this pilot.
    const wrap = target.closest('.comments-build-preview');
    const preview = wrap?.querySelector('.comments-build-empty');
    if (preview) {
      preview.hidden = true;
      wrap.classList.remove('comments-build-preview');
    }
  }
  observer.observe(child, { subtree: true, childList: true, attributes: true });
  loadTwikoo().then(twikoo => {
    if (!child.isConnected) { cleanup(); return; }
    return twikoo.init({ envId: CONFIG.twikoo.envId, el: '#' + child.id, path: term, lang: 'zh-CN' });
  }).then(check).catch(() => { cleanup(); fail(); });
  return true;
}
