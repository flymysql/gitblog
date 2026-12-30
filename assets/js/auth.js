// GitHub 直连认证。不存储服务器端凭证；仅接受 repo-scoped fine-grained PAT。
import { CONFIG } from './config.js';
import { setToken, setUser, getToken, getUser, clearAuth, getCurrentUser, ghFetchDirect, isFineGrainedToken } from './api.js';

function assertWhitelisted(user) {
  const allowed = (CONFIG.authorizedUsers || []).map(s => String(s).toLowerCase());
  if (!allowed.length || !allowed.includes(String(user?.login || '').toLowerCase())) {
    throw new Error('当前 GitHub 账号不在后台白名单内');
  }
}
export async function loginWithToken(token) {
  clearAuth();
  const trimmed = String(token || '').trim();
  if (!isFineGrainedToken(trimmed)) throw new Error('请输入 github_pat_ 开头的细粒度 Personal Access Token');
  try {
    const user = await getCurrentUser(trimmed);
    assertWhitelisted(user);
    const {owner, name, branch} = CONFIG.repo;
    const repo = '/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(name);
    const metadata = await ghFetchDirect(repo, {}, trimmed);
    if (!metadata?.permissions?.push) throw new Error('此账号没有目标仓库的协作写权限');
    await ghFetchDirect(repo + '/branches/' + encodeURIComponent(branch), {}, trimmed);
    setUser({login:user.login, name:user.name || user.login, avatar_url:user.avatar_url, html_url:user.html_url});
    setToken(trimmed);
    return user;
  } catch(e) {
    clearAuth();
    if (e.status === 401) throw new Error('Token 无效或过期');
    throw e;
  }
}

export function logout(returnTo) {
  clearAuth();
  window.location.href = returnTo || './';
}

export function isAuthorized() {
  if (!getToken() || !getUser()) return false;
  try { assertWhitelisted(getUser()); return true; } catch { return false; }
}

const RETURN_KEY = 'login_return_to';

export function rememberReturnTo(url) {
  if (url) { const target = new URL(url, location.href); if (target.origin === location.origin && target.pathname.includes('/admin/')) sessionStorage.setItem(RETURN_KEY,target.href); }
}

export function popReturnTo() {
  const url = sessionStorage.getItem(RETURN_KEY);
  sessionStorage.removeItem(RETURN_KEY);
  try { const target = new URL(url); return target.origin === location.origin && target.pathname.includes('/admin/') ? target.href : null; } catch { return null; }
}

export { getToken, getUser, clearAuth };

const SESSION_LAST_CHECK_KEY = 'gitblog_pat_last_check_v2';
const SESSION_EXPIRES_KEY = 'gitblog_pat_expires_v2';
const SESSION_CHECK_INTERVAL_MS = 60 * 60 * 1000;

export async function checkPatStatus({force = false} = {}) {
  const token = getToken();
  if (!token) return {state:'no-token'};
  const last = Number(sessionStorage.getItem(SESSION_LAST_CHECK_KEY) || 0);
  if (!force && last && Date.now()-last < SESSION_CHECK_INTERVAL_MS)
    return classifyExpiry(sessionStorage.getItem(SESSION_EXPIRES_KEY));
  try {
    const response = await fetch('https://api.github.com/user', {
      headers: {Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28'},
      credentials:'omit',redirect:'error',cache:'no-store',
    });
    if (response.status === 401) { clearAuth(); return {state:'invalid'}; }
    if (!response.ok) return {state:'unknown',status:response.status};
    const user = await response.json();
    try { assertWhitelisted(user); } catch { clearAuth(); return {state:'invalid'}; }
    const expiry = response.headers.get('GitHub-Authentication-Token-Expiration') || '';
    sessionStorage.setItem(SESSION_EXPIRES_KEY, expiry);
    sessionStorage.setItem(SESSION_LAST_CHECK_KEY, String(Date.now()));
    return classifyExpiry(expiry);
  } catch(e) { return {state:'unknown',error:e.message}; }
}
function classifyExpiry(raw) {
  const ts = Date.parse(raw || '');
  if (!Number.isFinite(ts)) return {state:'ok'};
  const ms = ts-Date.now(), days=Math.floor(ms/(24*60*60*1000));
  if (ms<=0) return {state:'expired',expiresAt:raw,days};
  if (days<=7) return {state:'expiring',expiresAt:raw,days};
  return {state:'ok',expiresAt:raw,days};
}
