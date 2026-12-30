// ============================================================================
// GitHub API 封装
// GitHub API 直连：仅使用细粒度 PAT，不经过第三方代理
// ============================================================================

import { CONFIG } from './config.js';
const API_BASE = 'https://api.github.com';

// 新登录状态只存当前标签页的 sessionStorage；旧代理凭证不能被当作 GitHub PAT。
const TOKEN_KEY = 'gitblog_github_pat_v2';
const USER_KEY = 'gitblog_github_user_v2';
export function isFineGrainedToken(token) {
  return /^github_pat_[A-Za-z0-9_]{30,}$/.test(String(token || ''));
}
export function setToken(token) {
  if (token) {
    if (!isFineGrainedToken(token)) throw new Error('请使用细粒度 GitHub PAT');
    sessionStorage.setItem(TOKEN_KEY, token);
  } else sessionStorage.removeItem(TOKEN_KEY);
}
export function getToken() {
  const token = sessionStorage.getItem(TOKEN_KEY);
  return isFineGrainedToken(token) ? token : null;
}
export function setUser(user) {
  if (user) sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  else sessionStorage.removeItem(USER_KEY);
}
export function getUser() {
  try { return JSON.parse(sessionStorage.getItem(USER_KEY) || 'null'); }
  catch { return null; }
}
export function clearAuth() {
  setToken(null);
  setUser(null);
  sessionStorage.removeItem('gitblog-cf-stats-admin-v1');
  sessionStorage.removeItem('gitblog_pat_last_check_v2');
  sessionStorage.removeItem('gitblog_pat_expires_v2');
  for (const key of ['gh_oauth_token','gh_oauth_token_session','gh_oauth_user','gitblog-auth-mode','gh_token_persistent','gh_token_last_check','gh_token_expires_at']) {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }
}

// ---------- 底层 fetch ----------
export async function ghFetchDirect(path, options = {}, suppliedToken = getToken()) {
  if (!String(path).startsWith('/') || String(path).startsWith('//')) throw new Error('GitHub API 路径无效');
  const url = new URL(API_BASE + path);
  if (url.origin !== API_BASE) throw new Error('GitHub API 域名无效');
  const headers = Object.assign({
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }, options.headers || {});
  if (suppliedToken) {
    if (!isFineGrainedToken(suppliedToken)) throw new Error('请使用细粒度 GitHub PAT');
    headers.Authorization = `Bearer ${suppliedToken}`;
  }
  if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.body);
  }
  const res = await fetch(url, { ...options, headers, redirect: 'error', credentials: 'omit' });
  if (res.status === 204) return null;
  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) data = await res.json();
  else data = await res.text();
  if (!res.ok) {
    const err = new Error(
      (data && data.message) || `GitHub API ${res.status}`
    );
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

const ghFetch = ghFetchDirect;
export function getCurrentUser(token = getToken()) {
  return ghFetchDirect('/user', {}, token);
}

// ---------- Contents API ----------
function repoPath(p) {
  const { owner, name } = CONFIG.repo;
  return `/repos/${owner}/${name}/contents/${String(p).split('/').map(encodeURIComponent).join('/')}`;
}

// 读取文件（返回 { content, sha, path } 或 null）
export async function readFile(path) {
  try {
    const data = await ghFetch(
      `${repoPath(path)}?ref=${encodeURIComponent(CONFIG.repo.branch)}&t=${Date.now()}`
    );
    if (Array.isArray(data)) return null;
    return {
      sha: data.sha,
      path: data.path,
      content: b64DecodeUtf8(data.content || ''),
    };
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

// 写入或更新文件（commit 一次）
export async function writeFile(path, content, message, sha) {
  const body = {
    message,
    content: b64EncodeUtf8(content),
    branch: CONFIG.repo.branch,
  };
  if (sha) body.sha = sha;
  try {
    return await ghFetch(repoPath(path), { method: 'PUT', body });
  } catch (e) {
    // GitHub 在 fine-grained PAT 缺少 Contents:write 权限时会返回 404 而不是 403
    // 这里改写错误信息，给用户更清晰的提示
    if (e.status === 404) {
      const hint = `\n可能原因：\n  1) Token 没有 "Contents: Read and write" 权限\n  2) Token 没有授权访问 ${CONFIG.repo.owner}/${CONFIG.repo.name}\n  3) config.js 里的仓库或分支 (${CONFIG.repo.branch}) 写错了`;
      e.message = (e.message || 'Not Found') + hint;
    }
    throw e;
  }
}

// 删除文件
export async function deleteFile(path, sha, message) {
  return ghFetchDirect(repoPath(path), {
    method: 'DELETE',
    body: { message, sha, branch: CONFIG.repo.branch },
  });
}

// 列举文件夹下文件
export async function listDir(path) {
  try {
    const data = await ghFetch(
      `${repoPath(path)}?ref=${encodeURIComponent(CONFIG.repo.branch)}&t=${Date.now()}`
    );
    return Array.isArray(data) ? data : [];
  } catch (e) {
    if (e.status === 404) return [];
    throw e;
  }
}

// Explicit owner action only: test Contents permissions in an isolated temporary ref.
export async function verifyRepositoryWrite() {
  if (!getToken()) throw new Error('请先登录');
  const {owner,name,branch} = CONFIG.repo;
  const base = '/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(name);
  const source = await ghFetchDirect(base+'/branches/'+encodeURIComponent(branch));
  const head = source?.commit?.sha;
  if (!/^[a-f0-9]{40}$/i.test(head || '')) throw new Error('无法取得当前分支 SHA');
  const suffix = crypto.randomUUID();
  const temp = 'gitblog-auth-check-'+suffix;
  const path = 'gitblog-auth-check-'+suffix+'.txt';
  const contents = base+'/contents/'+encodeURIComponent(path);
  let created = false, verified = false, failure;
  try {
    await ghFetchDirect(base+'/git/refs',{method:'POST',body:{ref:'refs/heads/'+temp,sha:head}});
    created = true;
    const text = 'Temporary GitBlog authentication test '+suffix;
    const result = await ghFetchDirect(contents,{method:'PUT',body:{branch:temp,message:'test: GitBlog authentication probe [skip ci]',content:b64EncodeUtf8(text)}});
    const readback = await ghFetchDirect(contents+'?ref='+encodeURIComponent(temp));
    if (readback.sha !== result?.content?.sha || b64DecodeUtf8(readback.content) !== text)
      throw new Error('测试文件回读不一致');
    verified = true;
  } catch (err) { failure = err; }
  finally {
    if (created) {
      try { await ghFetchDirect(base+'/git/refs/heads/'+encodeURIComponent(temp),{method:'DELETE'}); }
      catch { throw new Error('临时测试分支未能清理，请在 GitHub 删除 '+temp); }
    }
  }
  if (failure) throw failure;
  return {verified, cleaned:created};
}

// ---------- 站点根路径（与 site.js 中 siteBasePath 一致，避免 api ↔ site 循环依赖）----------
function siteBasePathFromConfig() {
  try {
    const u = String(CONFIG.site.url || '').trim();
    if (!u) return '';
    const o = new URL(u.endsWith('/') ? u : `${u}/`);
    const p = o.pathname.replace(/\/+$/, '');
    return p === '/' || !p ? '' : p;
  } catch {
    return '';
  }
}

/** 从 /post/.../ 等子路径发起 fetch 时须用站点根下的绝对 path（以 / 开头） */
function publicAssetAbsPath(relPath) {
  const r = String(relPath || '').replace(/^\//, '');
  const bp = siteBasePathFromConfig();
  if (!bp) return `/${r}`;
  return `${bp}/${r}`.replace(/\/{2,}/g, '/');
}

/** 浏览器里用「当前 origin + 站点 path 前缀」拉静态 JSON/HTML，避免仅靠相对路径在 SW 下长时间挂起 */
function publicAssetFetchUrl(relPath) {
  const path = publicAssetAbsPath(relPath);
  if (typeof window !== 'undefined' && window.location && window.location.origin && path.startsWith('/')) {
    try {
      return new URL(path, window.location.origin).href;
    } catch {
      /* 忽略 */
    }
  }
  return `./${String(relPath || '').replace(/^\//, '')}`;
}

function cacheBust(url, opts = {}) {
  const useVersion = opts.version && CONFIG.VERSION;
  if (useVersion) {
    return `${url}${String(url).includes('?') ? '&' : '?'}v=${encodeURIComponent(CONFIG.VERSION)}`;
  }
  return `${url}${String(url).includes('?') ? '&' : '?'}t=${Date.now()}`;
}

async function fetchWithTimeout(url, options = {}, ms = 15000) {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(id);
  }
}

/** 拉取 build 生成的 JSON（绝对 URL + 超时；失败时静默重试一次；同页去重） */
const staticJsonInflight = new Map();

export async function fetchStaticJson(relPath, ms = 15000) {
  const rel = String(relPath || '').replace(/^\//, '');
  const cacheKey = `${rel}::v=${CONFIG.VERSION || ''}`;
  if (staticJsonInflight.has(cacheKey)) {
    return staticJsonInflight.get(cacheKey);
  }

  const promise = (async () => {
    const base = publicAssetFetchUrl(rel);
    const tryOnce = async () => {
      try {
        const res = await fetchWithTimeout(cacheBust(base, { version: true }), { cache: 'default' }, ms);
        if (!res || !res.ok) return null;
        return await res.json();
      } catch {
        return null;
      }
    };
    let j = await tryOnce();
    if (j) return j;
    j = await tryOnce();
    return j;
  })();

  staticJsonInflight.set(cacheKey, promise);
  const j = await promise;
  if (!j) staticJsonInflight.delete(cacheKey);
  return j;
}

export function clearStaticJsonCache() {
  staticJsonInflight.clear();
}

// ---------- 文章索引 ----------
// posts.json 形如：
// { posts: [ { slug, title, date, summary, tags, author, cover, path } ] }
export async function readIndex() {
  const file = await readFile(CONFIG.paths.index);
  if (!file) {
    // 尝试 fallback 到静态资源（首页未登录时也能加载）
    return null;
  }
  try {
    return { sha: file.sha, data: JSON.parse(file.content) };
  } catch (e) {
    return { sha: file.sha, data: { posts: [] } };
  }
}

// 用 fetch 直接拿静态文件版本（首页未登录时使用，避免 API 限流）
export async function fetchIndexPublic() {
  const j = await fetchStaticJson(CONFIG.paths.index, 15000);
  if (j && Array.isArray(j.posts)) return j;
  return { posts: [] };
}

export async function fetchPostMarkdownPublic(slug) {
  const rel = `${CONFIG.paths.posts}/${encodeURIComponent(slug)}.md`;
  const ms = 20000;
  const base = publicAssetFetchUrl(rel);
  const tryText = async () => {
    try {
      const res = await fetchWithTimeout(cacheBust(base), { cache: 'no-cache' }, ms);
      if (!res || !res.ok) return null;
      return await res.text();
    } catch {
      return null;
    }
  };
  let t = await tryText();
  if (t) return t;
  t = await tryText();
  if (t) return t;
  throw new Error(`无法加载文章 ${slug}`);
}

// 保存索引
export async function writeIndex(data, message, sha) {
  const json = JSON.stringify(data, null, 2) + '\n';
  return writeFile(CONFIG.paths.index, json, message, sha);
}

// ---------- 图片 / 二进制上传 ----------
// blob 直接 PUT 到指定路径，返回相对路径用于插入 Markdown
// 上传前会按 CONFIG.upload 自动：
//   - 把 PNG/JPEG 转成 WebP（除非禁用），可大幅省体积
//   - 超出 maxWidth 时按比例缩小
//   - GIF / SVG / 其它格式保留原样
export async function uploadImage(blob, suggestedName) {
  const upCfg = CONFIG.upload || {};
  const original = blob;
  let working = blob;
  let extOverride = null;
  try {
    working = await maybeOptimizeImage(blob, upCfg);
    if (working !== original) extOverride = 'webp';
  } catch (e) {
    console.warn('[uploadImage] optimize failed, fallback to original', e);
    working = original;
  }
  const ext = extOverride || (suggestedName && suggestedName.match(/\.([a-z0-9]+)$/i) || ['', 'png'])[1].toLowerCase();
  const safeExt = /^[a-z0-9]+$/i.test(ext) ? ext : 'png';
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const random = Math.random().toString(36).slice(2, 8);
  const stem = (suggestedName || 'image').replace(/\.[^.]+$/, '').replace(/[^\w\u4e00-\u9fa5\-]/g, '-').slice(0, 24) || 'image';
  const path = `${CONFIG.paths.uploads}/${yyyy}/${mm}/${now.getTime()}-${random}-${stem}.${safeExt}`;
  const b64 = await blobToBase64(working);
  const body = {
    message: `upload: ${path.split('/').pop()}`,
    content: b64,
    branch: CONFIG.repo.branch,
  };
  await ghFetch(repoPath(path), { method: 'PUT', body });
  try {
    const thumbBlob = await generateThumbBlob(working);
    if (thumbBlob) {
      const thumbPath = path.replace(/\.[^.]+$/, '.thumb.webp');
      await ghFetch(repoPath(thumbPath), {
        method: 'PUT',
        body: {
          message: `upload thumb: ${thumbPath.split('/').pop()}`,
          content: await blobToBase64(thumbBlob),
          branch: CONFIG.repo.branch,
        },
      });
    }
  } catch (e) {
    console.warn('[uploadImage] thumb upload failed', e);
  }
  return {
    path,
    optimized: working !== original,
    originalSize: original.size,
    finalSize: working.size,
  };
}

// 移动端缩略图（480px WebP），上传时同步生成 .thumb.webp
async function generateThumbBlob(blob, maxWidth = 480, quality = 0.82) {
  if (!blob || !blob.type) return null;
  const type = blob.type.toLowerCase();
  if (type === 'image/gif' || type === 'image/svg+xml') return null;
  if (!type.startsWith('image/')) return null;

  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return null;
  }
  const sw = bitmap.width;
  const sh = bitmap.height;
  if (!sw || !sh) return null;

  const scale = sw > maxWidth ? (maxWidth / sw) : 1;
  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);
  if (scale === 1 && blob.size < 48 * 1024) {
    bitmap.close && bitmap.close();
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, dw, dh);
  bitmap.close && bitmap.close();

  return await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
}

// 静态图片（PNG / JPEG）：转 WebP + 缩放
// 不动 GIF / SVG / WebP / AVIF 等特殊格式
async function maybeOptimizeImage(blob, cfg) {
  if (!blob || !blob.type) return blob;
  const type = blob.type.toLowerCase();
  if (type === 'image/gif' || type === 'image/svg+xml' || type === 'image/webp' || type === 'image/avif') return blob;
  if (!type.startsWith('image/')) return blob;

  const preferWebp = cfg.preferWebp !== false;
  const maxWidth = Number(cfg.maxWidth) || 1920;
  const quality = Math.max(0.1, Math.min(1, Number(cfg.webpQuality) || 0.85));

  // 用 createImageBitmap 比 Image 更快、不会内存泄漏
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return blob;
  }
  const sw = bitmap.width;
  const sh = bitmap.height;
  if (!sw || !sh) return blob;
  const scale = sw > maxWidth ? (maxWidth / sw) : 1;
  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);

  // 没缩放也不转格式 → 保留原 blob
  if (scale === 1 && !preferWebp) return blob;

  const canvas = document.createElement('canvas');
  canvas.width = dw; canvas.height = dh;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, dw, dh);
  bitmap.close && bitmap.close();

  const targetType = preferWebp ? 'image/webp' : type;
  const out = await new Promise(resolve => canvas.toBlob(resolve, targetType, quality));
  if (!out) return blob;
  // 如果输出反而更大（小图很常见），保留原 blob
  if (out.size >= blob.size && scale === 1) return blob;
  return out;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// ---------- 一些 base64 utf8 工具 ----------
function b64EncodeUtf8(str) {
  return btoa(unescape(encodeURIComponent(str)));
}

function b64DecodeUtf8(b64) {
  const clean = b64.replace(/\s/g, '');
  return decodeURIComponent(escape(atob(clean)));
}
