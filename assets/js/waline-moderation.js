import { getToken, useCloudEditorProxy } from './api.js';
import { callCloudFunction } from './cloudbase-pv.js?v=20261205';

const choices = [
  ['waiting', '待审核'], ['approved', '已公开'], ['spam', '垃圾评论'],
];

function make(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function button(text, handler, className = 'btn btn-secondary') {
  const el = make('button', text, className);
  el.type = 'button';
  el.addEventListener('click', handler);
  return el;
}

export function mountWalineModeration(ctx, url, {
  usesEditor = useCloudEditorProxy, editorToken = getToken, cloudFunction = callCloudFunction, fetchImpl = fetch,
} = {}) {
  let endpoint;
  try {
    endpoint = new URL(url);
    const local = location.hostname === '127.0.0.1' && endpoint.hostname === '127.0.0.1';
    if (!(endpoint.protocol === 'https:' || (local && endpoint.protocol === 'http:')) ||
        endpoint.username || endpoint.password || endpoint.hash || endpoint.search) throw new Error('invalid endpoint');
  } catch {
    ctx.content.replaceChildren(make('p', '评论审核地址配置无效。', 'admin-empty-card'));
    return;
  }
  if (!usesEditor()) {
    ctx.content.replaceChildren(make('p', '请用现有管理密码登录创作后台，即可审核评论。GitHub Token 登录不能用于此队列。', 'admin-empty-card'));
    return;
  }

  const section = make('section', null, 'admin-empty-card waline-moderation');
  const tabs = make('div', null, 'admin-tabs');
  const message = make('p');
  message.setAttribute('role', 'status');
  const list = make('div', null, 'waline-moderation-list');
  const pager = make('div', null, 'waline-moderation-actions');
  let status = 'waiting', page = 1, requestId = 0, updating = false;
  const tabButtons = choices.map(([value, text]) => button(text, () => {
    if (updating) return;
    status = value;
    page = 1;
    void load();
  }, ''));
  tabs.append(...tabButtons);
  section.append(tabs, message, list, pager);
  ctx.content.replaceChildren(section);
  const refresh = button('刷新', () => { if (!updating) void load(); });
  ctx.actions?.append(refresh);

  async function request(method, data, filter = {}) {
    const token = editorToken();
    if (!token || !usesEditor()) throw new Error('请重新登录创作后台。');
    const { grant } = await cloudFunction({ action: 'WALINE_MODERATION_GRANT', editorSession: token }, { timeoutMs: 20000 });
    if (!grant || editorToken() !== token) throw new Error('请重新登录创作后台。');
    const target = new URL(endpoint);
    if (method === 'GET') target.search = new URLSearchParams(filter).toString();
    const response = await fetchImpl(target.href, {
      method, redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + grant, ...(data ? { 'Content-Type': 'application/json' } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || '评论审核请求失败。');
    return body;
  }

  async function update(id, newStatus) {
    if (updating) return;
    updating = true;
    for (const control of section.querySelectorAll('button')) control.disabled = true;
    refresh.disabled = true;
    let applied = false;
    try {
      await request('POST', { id, status: newStatus });
      applied = true;
    } catch (error) {
      ctx.showToast(error.message || '操作失败，请刷新核对评论状态。', 'error');
    } finally {
      updating = false;
      refresh.disabled = false;
      for (const control of section.querySelectorAll('button')) control.disabled = false;
    }
    if (applied) {
      ctx.showToast(newStatus === 'approved' ? '评论已公开' : newStatus === 'spam' ? '已标为垃圾评论' : '已移回待审核');
      await load();
    }
  }

  function row(comment) {
    const card = make('article', null, 'waline-moderation-card');
    const head = make('p', null, 'waline-moderation-meta');
    head.append(make('strong', comment.nick));
    const date = new Date(comment.time);
    if (Number.isFinite(date.valueOf())) head.append(make('span', date.toLocaleString('zh-CN')));
    const path = String(comment.path || '');
    if (/^\/post\/[\w-]+\/?$/.test(path) || path === '/notes.html') {
      const anchor = make('a', path);
      anchor.href = path;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      head.append(anchor);
    } else if (path) head.append(make('span', path));
    // Translate markup to inert text; never parse or mount comment HTML in this admin origin.
    const body = String(comment.comment || '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]*>/g, '');
    const actions = make('div', null, 'waline-moderation-actions');
    if (status !== 'approved') actions.append(button('通过并公开', () => update(comment.id, 'approved'), 'btn btn-primary'));
    if (status !== 'spam') actions.append(button('标为垃圾', () => update(comment.id, 'spam')));
    if (status !== 'waiting') actions.append(button('移回待审核', () => update(comment.id, 'waiting')));
    card.append(head, make('p', body || '（无文本内容）', 'waline-moderation-text'), actions);
    return card;
  }

  async function load() {
    const id = ++requestId;
    tabButtons.forEach((el, index) => {
      const active = choices[index][0] === status;
      el.classList.toggle('active', active);
      el.setAttribute('aria-pressed', String(active));
    });
    list.replaceChildren();
    pager.replaceChildren();
    message.textContent = '正在加载评论…';
    try {
      const result = await request('GET', null, { status, page });
      if (id !== requestId) return;
      if (page > 1 && !result.comments.length && page > result.totalPages) {
        page = Math.max(result.totalPages, 1);
        return load();
      }
      message.textContent = result.comments.length
        ? (result.count == null ? `第 ${page} 页` : `共 ${result.count} 条`)
        : '暂无此类评论。';
      list.append(...result.comments.map(row));
      if (page > 1) pager.append(button('上一页', () => { page--; void load(); }));
      if (page < result.totalPages) pager.append(button('下一页', () => { page++; void load(); }));
    } catch (error) {
      if (id === requestId) message.textContent = error.message || '加载失败，请刷新重试。';
    }
  }
  return load();
}
