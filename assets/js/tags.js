// ============================================================================
// 标签聚合页：所有标签 + 按标签筛选文章
// 选中标签时通过 URL hash (#标签名) 持久化
// ============================================================================

import { groupByTag, tagCloudHtml, tagDirectory } from './article-groups.js';
import { fetchIndexPublic } from './api.js';
import { initSite, escapeHtml, fmtDate, tagHtml, postPathFromPost } from './site.js';
import { setMeta } from './seo.js';

const $ = sel => document.querySelector(sel);

function renderFiltered(posts, tag, groups) {
  const list = $('#postList');
  const grouped = $('#groupList');
  if (!tag) {
    list.innerHTML = '';
    const { html, description } = tagDirectory(posts, groups);
    grouped.innerHTML = html;
    $('#tagDesc').textContent = description;
    return;
  }
  grouped.innerHTML = '';
  const filtered = posts.filter(p => (p.tags || []).includes(tag));
  $('#tagDesc').innerHTML = `已筛选 <strong>#${escapeHtml(tag)}</strong>，共 ${filtered.length} 篇 · <a href="#" id="clearFilter" style="color:var(--primary)">清除筛选</a>`;
  list.innerHTML = filtered.map(p => postCard(p)).join('');
  const clear = $('#clearFilter');
  if (clear) clear.addEventListener('click', e => {
    e.preventDefault();
    history.replaceState(null, '', window.location.pathname);
    update();
  });
}

function postCard(p) {
  return `
    <li class="post-item">
      <a class="post-content" href="${postPathFromPost(p)}">
        <h3 class="post-title">${escapeHtml(p.title || '无标题')}</h3>
        <p class="post-summary">${escapeHtml(p.summary || '')}</p>
        <div class="post-meta">
          <span>${fmtDate(p.date)}</span>
          ${(p.tags || []).map(t => tagHtml(t)).join('')}
        </div>
      </a>
    </li>
  `;
}

let allPosts = [];

function update() {
  const hash = decodeURIComponent(window.location.hash.replace(/^#/, ''));
  const groups = groupByTag(allPosts);
  const active = groups.some(([tag]) => tag === hash) ? hash : '';
  $('#tagCloud').innerHTML = tagCloudHtml(groups, active);
  renderFiltered(allPosts, active, groups);
}

(async function init() {
  initSite({ active: 'tags.html' });
  setMeta({
    title: '标签', description: '按标签浏览所有文章',
    url: $('link[rel="canonical"]')?.href || window.location.href.replace(/[?#].*$/, ''),
  });

  try {
    const data = await fetchIndexPublic();
    allPosts = (data.posts || []).filter(p => !p.draft && p.type !== 'note');
    if (!allPosts.length && $('#groupList a')) return;
    allPosts.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  } catch (e) {
    if ($('#groupList a')) return;
    $('#tagDesc').innerHTML = `<span style="color:#d9534f">加载失败：${escapeHtml(e.message)}</span>`;
    return;
  }

  update();
  window.addEventListener('hashchange', update);
})();
