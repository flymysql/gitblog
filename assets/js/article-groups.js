// Shared by the static build and browser so hydration preserves the same links.
import { escapeHtml, postPathFromPost, tagHtml, tagStyle } from './site.js';

export function groupByTag(posts) {
  const groups = new Map();
  for (const post of posts) {
    for (const tag of new Set(post.tags || [])) {
      if (!groups.has(tag)) groups.set(tag, []);
      groups.get(tag).push(post);
    }
  }
  return [...groups].sort(([a, left], [b, right]) =>
    right.length - left.length || a.localeCompare(b, 'zh-CN'));
}

export function tagCloudHtml(groups, active = '', home = false) {
  return groups.map(([tag, items]) => tagHtml(tag, {
    href: `${home ? 'tags.html' : ''}#${encodeURIComponent(tag)}`,
    active: active === tag,
    count: home ? ` · ${items.length}` : items.length,
  })).join('');
}

export function tagDirectory(posts, groups) {
  const untagged = posts.filter(p => !p.tags?.length);
  const sections = untagged.length ? [...groups, [null, untagged]] : groups;
  const html = sections.map(([tag, items]) => {
    const heading = tag === null ? '未设置标签'
      : `<a class="group-tag-title" style="${tagStyle(tag)}" href="#${encodeURIComponent(tag)}">#${escapeHtml(tag)}</a>`;
    return `<section class="group-block"${tag === null ? '' : ` id="${escapeHtml(tag)}"`}>
      <h2 class="group-title">${heading}<span class="count">${items.length} 篇</span></h2>
      <ul class="tag-articles">${items.map(p => `
        <li><time>${escapeHtml(String(p.date || '').slice(0, 10))}</time>
          <a href="${postPathFromPost(p)}">${escapeHtml(p.title || '无标题')}</a></li>`).join('')}
      </ul>
    </section>`;
  }).join('');
  return { html, description: `共 ${groups.length} 个标签，${posts.length} 篇文章。点击标签查看文章摘要。` };
}

const ORDER_FALLBACK = 1e9;

function seriesOrderNum(o) {
  if (o == null || o === '') return ORDER_FALLBACK;
  const n = Number(o);
  return Number.isFinite(n) ? n : ORDER_FALLBACK;
}

function groupBySeries(posts) {
  const map = new Map();
  for (const p of posts) {
    const s = String(p.series || '').trim();
    if (!s) continue;
    if (!map.has(s)) map.set(s, []);
    map.get(s).push(p);
  }
  for (const [, arr] of map) {
    arr.sort((a, b) => {
      const ao = seriesOrderNum(a.seriesOrder);
      const bo = seriesOrderNum(b.seriesOrder);
      if (ao !== bo) return ao - bo;
      const da = new Date(a.date || 0).getTime();
      const db = new Date(b.date || 0).getTime();
      return da - db;
    });
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'zh-CN'));
}

export function seriesDirectory(posts) {
  const groups = groupBySeries(posts);
  const count = groups.reduce((sum, [, items]) => sum + items.length, 0);
  const description = `共 ${groups.length} 个系列，收录 ${count} 篇文章`;
  const html = groups.map(([name, posts]) => `
    <section class="series-group">
      <h2 class="series-title">${escapeHtml(name)} <span style="font-size:13px;color:var(--text-tertiary);font-weight:400">· ${posts.length} 篇</span></h2>
      <ul class="series-list">${posts.map((p, i) => {
          const ord = seriesOrderNum(p.seriesOrder);
          const orderLabel = ord < ORDER_FALLBACK ? String(ord) : String(i + 1);
          const dateStr = String(p.date || '').slice(0, 10);
          return `
            <li class="series-item">
              <span class="order">${escapeHtml(orderLabel)}</span>
              <a class="title" href="${postPathFromPost(p)}">${escapeHtml(p.title || '无标题')}</a>
              <span class="meta">${escapeHtml(dateStr)}</span>
            </li>`;
        }).join('')}
      </ul>
    </section>`).join('');
  return { html: html || '<div class="empty">暂无系列文章</div>', description, count };
}
