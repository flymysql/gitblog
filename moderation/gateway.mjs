import { createHmac, timingSafeEqual } from 'node:crypto';

const statuses = ['waiting', 'approved', 'spam'];
const pageSize = 20;
const json = async res => {
  let data;
  try { data = await res.json(); } catch { throw new Error('Invalid Waline response'); }
  if (!res.ok || data?.errno !== 0) throw new Error('Waline request failed');
  return data.data;
};

export function validGrant(grant, key, now = Date.now()) {
  if (!/^[a-f0-9]{64}$/i.test(key || '') || typeof grant !== 'string' ||
      !/^gitblog-waline-v1\.\d{13}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(grant)) return false;
  const [, expiry, , sig] = grant.split('.');
  if (Number(expiry) <= now || Number(expiry) > now + 65_000) return false;
  const expected = createHmac('sha256', Buffer.from(key, 'hex')).update(grant.slice(0, -65)).digest();
  return timingSafeEqual(expected, Buffer.from(sig, 'hex'));
}

export function createModerationGateway({
  origin, grantKey, walineOrigin, email, password, fetchImpl = fetch, allowLoopback = false,
}) {
  const normalizeOrigin = value => {
    const u = new URL(value);
    if (u.origin !== value || !(u.protocol === 'https:' ||
        (allowLoopback && u.protocol === 'http:' && u.hostname === '127.0.0.1'))) throw new Error('Invalid service origin');
    return u.origin;
  };
  origin = normalizeOrigin(origin);
  walineOrigin = normalizeOrigin(walineOrigin);
  if (!email || !password || !/^[a-f0-9]{64}$/i.test(grantKey || '')) throw new Error('Moderation gateway not configured');
  let tokenPromise;
  let tokenUntil = 0;
  const api = async (path, { method = 'GET', body, token } = {}) => {
    const res = await fetchImpl(walineOrigin + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { Accept: 'application/json', Origin: walineOrigin, Referer: walineOrigin + '/',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return json(res);
  };
  function adminToken() {
    if (!tokenPromise || Date.now() >= tokenUntil) {
      tokenUntil = Date.now() + 5 * 60_000;
      tokenPromise = api('/api/token', { method: 'POST', body: { email, password } }).then(result => {
        if (result?.type !== 'administrator' || !result.token) throw new Error('Waline moderator unavailable');
        return result.token;
      }).catch(error => { tokenUntil = 0; throw error; });
    }
    return tokenPromise;
  }

  return async request => {
    const allowed = request.headers.get('origin') === origin;
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin', 'X-Content-Type-Options': 'nosniff',
      ...(allowed ? { 'Access-Control-Allow-Origin': origin } : {}) };
    const reply = (status, value) => Response.json(value, { status, headers });
    if (!allowed) return reply(403, { error: '来源未获授权' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '600' } });
    if (!['GET', 'POST'].includes(request.method)) return reply(405, { error: '不支持该操作' });
    const auth = request.headers.get('authorization') || '';
    if (!auth.startsWith('Bearer ') || !validGrant(auth.slice(7), grantKey)) return reply(401, { error: '审核授权已过期，请刷新后重试' });

    try {
      if (request.method === 'GET') {
        const query = new URL(request.url).searchParams;
        const status = query.get('status') || 'waiting';
        const page = Number(query.get('page') || 1);
        if (!statuses.includes(status) || !Number.isSafeInteger(page) || page < 1 || page > 10000) return reply(400, { error: '无效的筛选条件' });
        const params = new URLSearchParams({ type: 'list', status, page, pageSize });
        const result = await api('/api/comment?' + params, { token: await adminToken() });
        if (!Array.isArray(result?.data)) throw new Error('Unexpected comment list');
        // Recent Waline versions omit count while retaining per-status totals.
        const rawCount = status === 'waiting' ? result.waitingCount ?? result.count
          : status === 'spam' ? result.spamCount ?? result.count : result.count;
        return reply(200, {
          page, totalPages: Number(result.totalPages) || 0,
          count: Number.isSafeInteger(rawCount) && rawCount >= 0 ? rawCount : null,
          comments: result.data.map(row => ({
            id: String(row.objectId ?? ''), status: String(row.status ?? ''),
            nick: String(row.nick || '访客').slice(0, 100),
            path: String(row.url || '').slice(0, 512),
            comment: String(row.comment || '').slice(0, 16000),
            time: String(row.insertedAt || row.createdAt || ''),
          })),
        });
      }

      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '') || !request.body) return reply(415, { error: '需要 JSON 请求' });
      const reader = request.body.getReader();
      let bytes = 0;
      const chunks = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 1024) { await reader.cancel(); return reply(413, { error: '请求过长' }); }
        chunks.push(value);
      }
      let data;
      try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return reply(400, { error: '无法解析请求' }); }
      if (!data || typeof data.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(data.id) ||
          !statuses.includes(data.status) || Object.keys(data).length !== 2) return reply(400, { error: '无效的审核操作' });
      await api('/api/comment/' + data.id, { method: 'PUT', body: { status: data.status }, token: await adminToken() });
      return reply(200, { ok: true });
    } catch {
      tokenUntil = 0;
      return reply(502, { error: 'Waline 审核服务暂不可用，请稍后重试' });
    }
  };
}
