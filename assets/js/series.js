import { fetchIndexPublic } from './api.js';
import { initSite, escapeHtml } from './site.js';
import { setMeta } from './seo.js';
import { seriesDirectory } from './article-groups.js';

(async function init() {
  initSite({ active: 'series.html' });
  setMeta({
    title: '系列', description: '按系列和阅读顺序浏览文章',
    url: document.querySelector('link[rel="canonical"]')?.href || window.location.href.replace(/[?#].*$/, ''),
  });

  const root = document.querySelector('#seriesList');
  try {
    const data = await fetchIndexPublic();
    const posts = data.posts.filter(p => !p.draft && p.type !== 'note');
    const { html, description, count } = seriesDirectory(posts);
    if (!count && root.querySelector('.series-item')) return;
    document.querySelector('#seriesDesc').textContent = description;
    root.innerHTML = html;
  } catch (e) {
    if (root.querySelector('.series-item')) return;
    root.innerHTML = `<div class="error">加载失败：${escapeHtml(e.message)}</div>`;
  }
})();
