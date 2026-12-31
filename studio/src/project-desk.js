import './project-desk.css';
import {fetchProjects, savedProjects, projectIntro, profile} from './repositories.js';

const colors = {JavaScript:'#c39919',TypeScript:'#3178c6',Python:'#3776ab','C++':'#a64570',HTML:'#cf6339',Java:'#aa642b'};
function node(tag, value, style) {
  const el = document.createElement(tag);
  el.textContent = value;
  if (style) el.className = style;
  return el;
}
function stats(repo) {
  const meta = node('span','','project-meta');
  if (repo.language) {
    const language = node('span',repo.language,'project-language');
    language.style.setProperty('--dot', colors[repo.language] || '#5b917e');
    meta.append(language);
  }
  const star = node('span','★ ' + repo.stars,'project-stars');
  star.setAttribute('aria-label',repo.stars + ' 个星标');
  meta.append(star);
  if (repo.fork) meta.append(node('span','Fork'));
  if (repo.archived) meta.append(node('span','已归档'));
  const date = node('time',repo.updated_at.slice(0,10));
  date.dateTime = repo.updated_at;
  date.title = '最近更新 ' + new Date(repo.updated_at).toLocaleString('zh-CN',{timeZone:'UTC'}) + ' UTC';
  meta.append(date);
  return meta;
}

export function createProjectDesk(catalog, {back, select, display}) {
  const panel = catalog.querySelector('#project-panel');
  const find = selector => panel.querySelector(selector);
  const exit = find('[data-project-back]'), refresh = find('[data-refresh]');
  const heading = find('h2'), count = find('.project-title span');
  const body = find('.project-body'), status = find('[role=status]'), link = find('[data-repository]');
  const intros = new Map();
  let repos, loading = false, cached = false, synced = false, expires = 0;
  let selected = '', previous = '', scroll = 0, reading;
  exit.onclick = back;
  refresh.onclick = update;

  async function update() {
    if (loading) return;
    loading = true;
    refresh.disabled = true;
    if (!repos) body.replaceChildren(node('p','正在读取公开仓库…'));
    status.textContent = '正在同步 GitHub…';
    // While a slow public request is pending, allow the reader to open
    // the last published list. Never downgrade a live response to a snapshot.
    const saved = !synced && savedProjects().catch(() => null);
    const preview = !repos && setTimeout(async () => {
      const snapshot = await saved;
      if (!loading || repos || !snapshot) return;
      repos = snapshot;
      if (!panel.hidden) render();
    }, 450);
    try {
      repos = await fetchProjects();
      cached = false;
      synced = true;
    } catch {
      cached = true;
      if (!synced) repos = (await saved) || repos;
    } finally {
      clearTimeout(preview);
      loading = false;
      refresh.disabled = false;
    }
    expires = Date.now() + (cached ? 60000 : 180000);
    if (!panel.hidden) {
      if (!selected) scroll = body.scrollTop;
      render();
    }
  }

  function list() {
    const rows = document.createDocumentFragment();
    let focus;
    for (const repo of repos) {
      const button = node('button','','project-row');
      button.type = 'button';
      button.append(node('strong',repo.name),stats(repo));
      button.onclick = () => select(repo.name);
      if (repo.name === previous) focus = button;
      rows.append(button);
    }
    if (!repos.length) rows.append(node('p','暂无公开仓库。'));
    body.replaceChildren(rows);
    body.scrollTop = scroll;
    focus?.focus({preventScroll:true});
    previous = '';
  }

  async function introduction(repo, excerpt) {
    const request = new AbortController();
    reading = request;
    const timer = setTimeout(() => request.abort(), 5500);
    const key = repo.name + '/' + repo.updated_at;
    let text = intros.get(key);
    try {
      if (text === undefined) {
        text = await projectIntro(repo.name,request.signal);
        if (text) intros.set(key,text);
      }
    } catch { /* The GitHub description and repository link remain usable. */ }
    finally { clearTimeout(timer); }
    if (request !== reading) return;
    if (text && text !== repo.description) {
      excerpt.replaceChildren(node('h3','README 摘录'),node('p',text));
    } else if (!repo.description) {
      excerpt.textContent = '暂无文字介绍，可以到 GitHub 查看项目文件。';
    } else excerpt.remove();
  }

  function detail(repo) {
    // A list refresh can finish while the visitor is reading the README.
    // Preserve the article and its scroll offset when only counts changed.
    const same = link.href === profile + '/' + repo.name && body.dataset.updated === repo.updated_at;
    const meta = stats(repo);
    const extra = node('div','','project-facts');
    extra.append(node('span',repo.forks+' 次派生'));
    if (repo.license) extra.append(node('span',repo.license + ' 许可'));
    if (same && body.querySelector('.project-facts')) {
      body.querySelector('.project-meta').replaceWith(meta);
      body.querySelector('.project-facts').replaceWith(extra);
      return;
    }
    reading?.abort();
    body.dataset.updated = repo.updated_at;
    const excerpt = node('div','正在读取 README…','project-excerpt');
    body.replaceChildren(meta,extra);
    if (repo.description) body.append(node('p',repo.description,'project-description'));
    body.append(excerpt);
    body.scrollTop = 0;
    link.href = profile + '/' + repo.name;
    introduction(repo,excerpt);
  }

  function render() {
    const repo = selected && repos?.find(item => item.name.toLowerCase() === selected.toLowerCase());
    heading.textContent = repo?.name || (selected ? '项目介绍' : '开源项目');
    count.textContent = !selected && repos ? repos.length + ' 个仓库 · 最近更新 ↓' : '';
    link.hidden = !repo;
    refresh.hidden = !!repo;
    refresh.textContent = cached ? '重新获取' : '刷新';
    status.textContent = loading ? '正在同步 GitHub…' : cached ? (repos ? '显示上次同步的项目' : '暂时无法连接 GitHub') :
      'GitHub · 公开仓库';
    if (!repos) body.replaceChildren(node('p','暂时无法获取仓库，请稍后重试，或点击右上角的用户名。'));
    else if (!selected) list();
    else if (repo) detail(repo);
    else body.replaceChildren(node('p','未找到该公开仓库，请返回项目列表。'));
    display(repos || null,repo || null);
  }

  function open(name = '') {
    if (panel.hidden) scroll = 0;
    else if (!selected) scroll = body.scrollTop;
    previous = selected;
    selected = name;
    delete body.dataset.updated;
    reading?.abort();
    reading = null;
    catalog.dataset.projects = '';
    panel.hidden = false;
    catalog.setAttribute('aria-label',name ? '项目介绍' : '开源项目');
    exit.textContent = name ? '← 全部项目' : '← 回到房间';
    exit.focus({preventScroll:true});
    if (repos) render();
    else {
      heading.textContent = '开源项目';
      count.textContent = '';
      link.hidden = true;
      refresh.hidden = false;
    }
    if (!repos || (!previous && !name && Date.now() >= expires)) update();
  }

  function close() {
    reading?.abort();
    reading = null;
    selected = '';
    panel.hidden = true;
    delete catalog.dataset.projects;
    catalog.setAttribute('aria-label','选择文章');
    display(null,null);
  }
  return {open,close};
}
