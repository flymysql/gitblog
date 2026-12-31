// Shared static and fallback rendering. No runtime framework or extra network.
import {tagStyle} from './tag-palette.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function bentoHero({description, motto, avatar, title='小红鸡', author='Jimmy', aboutHref, archiveHref, studioHref, statsHtml}) {
  return `<div class="hero-link bento-hero">
    <div class="bento-intro"><div class="bento-intro-content">
      <span class="hero-kicker">THE INTERNET IS MY NOTEBOOK.</span>
      <h1 class="hero-title">你好，<br>我是 <span>${esc(author)}.</span></h1>
      <p class="hero-subtitle">${esc(description)}</p>
      <div class="hero-links"><a class="bento-primary" href="${esc(archiveHref)}">探索我的博客 →</a><a class="bento-secondary" href="${esc(studioHref)}">进入 3D 工作室 ↗</a><a class="bento-secondary" href="${esc(aboutHref)}">了解更多 ↗</a></div>
    </div></div>
    <div class="bento-profile">
      <a class="profile-person" href="${esc(aboutHref)}"><img class="profile-avatar" src="${esc(avatar)}" width="60" height="60" alt="" decoding="async"><div><strong>${esc(title)}</strong><small>GitPull.cn · Personal blog</small></div></a>
      <p class="hero-motto">${esc(motto).replace('，','，<br>')}</p>
      <div class="hero-stats">${statsHtml}</div>
    </div>
  </div>`;
}
const date = p => String(p.date || '').slice(0,10).replaceAll('-','.');
const category = p => p.tags?.[0] || '文章';
export function featureGrid({items, side, href, image, archiveHref, tagHref, topics}) {
  if (!items.length) return '';
  return `<div class="bento-section-heading"><div><h2>最近在写 <small>Latest stories</small></h2></div><a href="${esc(archiveHref)}">全部文章 ↗</a></div>
    <div class="bento-topics"><a class="active" href="${esc(archiveHref)}">全部</a>${topics.map(t=>`<a class="tag tag-colored" style="${tagStyle(t)}" href="${esc(tagHref(t))}">${esc(t)}</a>`).join('')}</div>
    <div class="bento-feature-grid">
      <div class="carousel-viewport">
        ${items.map((p,i)=>`<a class="carousel-slide${i===0?' active':''}" ${i===0?'':'hidden'} href="${esc(href(p))}" aria-label="${esc(p.title)}">
          <div class="feature-art"><div class="feature-art-label"><span>STORY / ${String(i+1).padStart(2,'0')}</span><strong>${esc(String(p.title || '').split(/[：:—|]/)[0].slice(0,24))}</strong><small>${esc(category(p))}</small></div><img ${image(p,i===0)}></div>
          <div class="carousel-content"><div class="carousel-badge">${i===0?'最新':p.pinned?'置顶':'精选'} · ${esc(category(p))}</div><h3>${esc(p.title)}</h3><em>${esc(p.summary || '')}</em><div class="feature-meta"><time datetime="${esc(p.date)}">${esc(date(p))}</time><span>阅读全文 ↗</span></div></div>
        </a>`).join('')}
        <div class="feature-controls" aria-label="精选文章切换"><button class="carousel-btn prev" type="button" aria-label="上一篇精选">‹</button><div class="carousel-dots">${items.map((_,i)=>`<button class="${i===0?'active':''}" type="button" aria-label="第 ${i+1} 篇精选" aria-current="${i===0?'true':'false'}"></button>`).join('')}</div><button class="carousel-pause" type="button" aria-label="暂停轮播" title="暂停轮播">Ⅱ</button><button class="carousel-btn next" type="button" aria-label="下一篇精选">›</button></div>
      </div>
      <div class="bento-side">${side.map(p=>`<a class="bento-small" href="${esc(href(p))}"><img ${image(p,false)}><div><span class="small-meta">${esc(category(p))} · ${esc(date(p))}</span><h3>${esc(p.title)}</h3></div><span class="small-arrow" aria-hidden="true">↗</span></a>`).join('')}
        <a class="bento-small bento-small-more" href="${esc(archiveHref)}"><span>找到更多感兴趣的文章</span><span class="small-arrow">→</span></a>
      </div>
    </div>`;
}
export function selectSideStories(posts, featured) {
  const recent=[...posts].filter(p=>p.cover&&p.slug!==featured?.slug).sort((a,b)=>new Date(b.date)-new Date(a.date));
  // Two technical entries and one latest life note, if present.
  const primary=recent.filter(p=>p.tags?.some(t=>['AI 基础设施','分布式存储','C++'].includes(t))).slice(0,2);
  const life=recent.find(p=>p.tags?.some(t=>['随想','海门回声','邻家酒肆'].includes(t)));
  return [...new Map([...primary,...(life?[life]:[]),...recent].map(p=>[p.slug,p])).values()].slice(0,3);
}
export function mainTopics(posts) {
  const tags=new Set(posts.flatMap(p=>p.tags||[]));
  return ['AI 基础设施','分布式存储','C++','教程','随想'].filter(t=>tags.has(t));
}
