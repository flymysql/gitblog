import {readmeIntro} from './readme-intro.js';

export const owner = 'flymysql';
const api = 'https://api.github.com/users/' + owner + '/repos';
export const profile = 'https://github.com/' + owner;
export const validName = name => typeof name === 'string' &&
  /^[\w.-]{1,100}$/.test(name) && name !== '.' && name !== '..';

const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
const text = s => typeof s === 'string' ? s.trim() : '';

// Keep a public allowlist of fields. In particular we never use a URL
// supplied by the response as a navigation or a README fetch target.
export function projectList(rows) {
  const unique = new Map();
  for (const item of rows) {
    if (item?.private !== false || item.owner?.login !== owner ||
        (item.visibility && item.visibility !== 'public') || !validName(item.name) ||
        typeof item.updated_at !== 'string' || !Number.isFinite(Date.parse(item.updated_at))) continue;
    const key = item.name.toLowerCase();
    if (unique.has(key) && Date.parse(unique.get(key).updated_at) >= Date.parse(item.updated_at)) continue;
    unique.set(key, {
      name:item.name, updated_at:item.updated_at, description:text(item.description),
      language:text(item.language), stars:count(item.stargazers_count), forks:count(item.forks_count),
      fork:item.fork === true, archived:item.archived === true,
      license:text(item.license?.spdx_id).replace(/^NOASSERTION$/, '')
    });
  }
  return Array.from(unique.values()).sort((a,b) =>
    Date.parse(b.updated_at) - Date.parse(a.updated_at) || a.name.localeCompare(b.name,'en'));
}

async function githubPage(url, signal) {
  const response = await fetch(url, {
    headers:{Accept:'application/vnd.github+json'}, signal,
    credentials:'omit', referrerPolicy:'no-referrer', cache:'no-cache'
  });
  if (!response.ok) throw new Error('GitHub HTTP ' + response.status);
  return response.json();
}

export async function fetchProjects(getPage = githubPage) {
  const signal = AbortSignal.timeout(6000);
  const rows = [];
  for (let page=1; ; page++) {
    const url = api + '?type=owner&sort=updated&direction=desc&per_page=100&page=' + page;
    const data = await getPage(url,signal);
    if (!Array.isArray(data)) throw new Error('Invalid repository list');
    rows.push(...data);
    if (data.length < 100) break;
  }
  return projectList(rows);
}

export async function savedProjects() {
  const response = await fetch('projects.json', {cache:'no-cache',signal:AbortSignal.timeout(4000)});
  if (!response.ok) throw new Error('No saved projects');
  const items = await response.json();
  if (!Array.isArray(items) || !items.every(item =>
    validName(item?.name) && typeof item.updated_at === 'string' && Number.isFinite(Date.parse(item.updated_at)) &&
    typeof item.description === 'string' && typeof item.language === 'string' &&
    Number.isSafeInteger(item.stars) && Number.isSafeInteger(item.forks))) throw new Error('Invalid projects');
  return items;
}

export async function projectIntro(name, signal) {
  if (!validName(name)) return '';
  const base = 'https://raw.githubusercontent.com/' + owner + '/' + name + '/HEAD/';
  async function load(file) {
    const response = await fetch(base + file, {signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if (!response.ok) return '';
    return response.text();
  }
  const markdown = await load('README.md');
  // Only request a known local filename, never an arbitrary Markdown URL.
  if (/\bREADME\.zh\.md\)/.test(markdown)) {
    try {
      const zh = readmeIntro(await load('README.zh.md'));
      if (zh) return zh;
    } catch { /* Use the default README if its translation isn't available. */ }
  }
  return readmeIntro(markdown);
}
