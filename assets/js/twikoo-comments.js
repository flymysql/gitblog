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

export function mountTwikoo(target, term, {onSubmit} = {}) {
  const child = document.createElement('div');
  child.id = 'gitblog-twikoo-' + (++mountId);
  const status = document.createElement('p');
  status.className = 'comments-status';
  status.setAttribute('role', 'status');
  status.hidden = true;
  target.replaceChildren(status, child);
  const fail = () => {
    if (child.isConnected) {
      status.textContent = '评论暂不可用，稍后再试。';
      status.hidden = false;
      if (!child.classList.contains('comments-load-failed')) child.classList.add('comments-load-failed');
    }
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
    const email = child.querySelector('input[type="email"], input[placeholder*="邮箱"]');
    if(email && email.getAttribute('title') !== '选填；填写即同意接收回复提醒，邮箱不公开。') {
      email.setAttribute('title','选填；填写即同意接收回复提醒，邮箱不公开。');
      email.setAttribute('placeholder','邮箱（选填，回复提醒）');
    }
    if (child.querySelector('.tk-error')) { fail(); return; }
    const ready = child.querySelector('.tk-comments-no, .tk-comments-container .tk-comment');
    if (!ready) return;
    cleanup();
    status.remove();
    child.classList.remove('comments-load-failed');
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
    return twikoo.init({ envId: CONFIG.twikoo.envId, el: '#' + child.id, path: term, lang: 'zh-CN', onSubmit });
  }).then(check).catch(() => { cleanup(); fail(); });
  return true;
}
