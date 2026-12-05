'use strict';

const { createHmac, randomBytes } = require('node:crypto');

function issueModerationGrant(event, { verifyEditorSession, key, now = Date.now() }) {
  if (!/^[a-f0-9]{64}$/i.test(key || '')) return { ok: false, code: 503, message: '评论审核服务尚未配置' };
  const session = event?.editorSession;
  if (typeof session !== 'string' || !/^\d{13}\.[a-f0-9]{24}\.[a-f0-9]{64}$/.test(session) || !verifyEditorSession(session)) {
    return { ok: false, code: 401, message: '登录已过期，请重新登录创作后台' };
  }
  const expires = Math.min(Number(session.split('.')[0]), now + 60_000);
  if (expires <= now) return { ok: false, code: 401, message: '登录已过期' };
  const payload = 'gitblog-waline-v1.' + expires + '.' + randomBytes(16).toString('hex');
  const sig = createHmac('sha256', Buffer.from(key, 'hex')).update(payload).digest('hex');
  return { ok: true, grant: payload + '.' + sig };
}

module.exports = { issueModerationGrant };
