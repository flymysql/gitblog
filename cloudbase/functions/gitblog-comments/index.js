'use strict';

const cloudbase = require('@cloudbase/node-sdk');
const crypto = require('crypto');
const { createPvHandlers } = require('./pv-handlers');

const app = cloudbase.init({ env: cloudbase.SYMBOL_CURRENT_ENV });
const db = app.database();

const COLLECTION = 'gitblog_comments';
const RATE_COLLECTION = 'gitblog_comment_rates';
const UPLOAD_COLLECTION = 'gitblog_comment_uploads';
const MAX_HTML_LEN = 12000;
const MAX_PLAIN_HINT = 8000;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 8;
const UPLOAD_MAX_BYTES = 2 * 1024 * 1024;
const ORPHAN_IMAGE_MIN_AGE_MS = Number(process.env.COMMENT_ORPHAN_IMAGE_MIN_AGE_MS) || 24 * 60 * 60 * 1000;
const CLEANUP_BATCH = Math.min(Math.max(Number(process.env.COMMENT_CLEANUP_BATCH) || 40, 1), 100);

const COMMENT_AVATAR_FILES = [
  'badboy.webp', 'badgirl.webp', 'boundary-female.webp', 'boundary-male.webp',
  'caveman-female.webp', 'caveman-male.webp', 'daddy.webp', 'foodie-female.webp',
  'foodie-male.webp', 'goodman-female.webp', 'goodman-male.webp', 'hollow-female.webp',
  'hollow-male.webp', 'kitten-female.webp', 'kitten-male.webp', 'lovebrain-female.webp',
  'lovebrain-male.webp', 'manmom.webp', 'mom.webp', 'mute-female.webp', 'mute-male.webp',
  'netchat-female.webp', 'netchat-male.webp', 'newbie-female.webp', 'newbie-male.webp',
  'player-female.webp', 'player-male.webp', 'puppy-female.webp', 'puppy-male.webp',
  'purelove-female.webp', 'purelove-male.webp', 'rush-female.webp', 'rush-male.webp',
  'simp-female.webp', 'simp-male.webp', 'siren-female.webp', 'siren-male.webp',
  'solo-female.webp', 'solo-male.webp', 'spender-female.webp', 'spender-male.webp',
  'straight-female.webp', 'straight-male.webp', 'swordsman-female.webp', 'swordsman-male.webp',
  'zen-female.webp', 'zen-male.webp',
];
const COMMENT_AVATAR_SET = new Set(COMMENT_AVATAR_FILES);

const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'code', 'pre',
  'blockquote', 'a', 'img', 'ul', 'ol', 'li', 'span',
]);

function jsonOk(data = {}) {
  return { ok: true, ...data };
}

function jsonErr(message, code = 400) {
  return { ok: false, message: String(message || 'error'), code };
}

function hashIp(ip) {
  return crypto.createHash('sha256').update(String(ip || '') + (process.env.COMMENT_SALT || 'gitblog')).digest('hex').slice(0, 24);
}

function sanitizeNick(raw) {
  const nick = String(raw || '').replace(/\d/g, '').trim().slice(0, 40);
  return nick || '访客';
}

function sanitizeAvatar(raw, nick) {
  const name = String(raw || '').trim();
  if (COMMENT_AVATAR_SET.has(name)) return name;
  let h = 0;
  const s = String(nick || '访客');
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) >>> 0;
  return COMMENT_AVATAR_FILES[h % COMMENT_AVATAR_FILES.length];
}

function extractFileIdsFromHtml(html) {
  const ids = new Set();
  const raw = String(html || '');
  raw.replace(/data-cb-fileid\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (full, d1, d2) => {
    const v = String(d1 || d2 || '').trim();
    if (v.startsWith('cloud://')) ids.add(v);
    return full;
  });
  return [...ids];
}

const IMAGE_PROXY_CACHE_MAX_AGE = 604800;
const COMMENT_IMG_PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function getCommentEnvId() {
  return String(process.env.TCB_ENV || process.env.SCF_NAMESPACE || '').trim();
}

function parseCloudPathFromFileId(fileId) {
  const m = String(fileId || '').match(/^cloud:\/\/[^/]+\/(.+)$/);
  return m ? decodeURIComponent(m[1]) : '';
}

function pickHtmlAttr(attrs, name) {
  const m = String(attrs || '').match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  return m ? (m[2] || m[3] || '') : '';
}

function isAllowedCommentImageFileId(fileId) {
  const cloudPath = parseCloudPathFromFileId(fileId);
  if (!cloudPath.startsWith('comments/')) return false;
  return /\.(jpe?g|png|gif|webp)$/i.test(cloudPath);
}

function mimeFromCloudPath(cloudPath) {
  const ext = String(cloudPath || '').split('.').pop().toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

function getImageProxyBaseUrl() {
  const custom = String(process.env.COMMENT_IMAGE_BASE_URL || process.env.COMMENT_HTTP_URL || '').trim().replace(/\/+$/, '');
  if (custom) return custom;
  const envId = getCommentEnvId();
  const region = String(process.env.TCB_REGION || process.env.SCF_REGION || 'ap-shanghai').trim() || 'ap-shanghai';
  const fn = String(process.env.COMMENT_FUNCTION_NAME || 'gitblog-comments').trim() || 'gitblog-comments';
  if (!envId) return '';
  return `https://${envId}.${region}.app.tcloudbase.com/${fn}`;
}

function buildCommentImageProxyUrl(fileId) {
  if (!isAllowedCommentImageFileId(fileId)) return '';
  const base = getImageProxyBaseUrl();
  if (!base) return '';
  const url = new URL(base);
  url.searchParams.set('action', 'IMAGE');
  url.searchParams.set('fileId', fileId);
  return url.toString();
}

function guessFileIdFromImageSrc(src, fileIdAttr = '') {
  const fid = String(fileIdAttr || '').trim();
  if (fid.startsWith('cloud://')) return fid;
  const raw = String(src || '').trim();
  if (raw.startsWith('cloud://')) return raw;
  try {
    const u = new URL(raw);
    const proxyFileId = u.searchParams.get('fileId');
    if (String(u.searchParams.get('action') || '').toUpperCase() === 'IMAGE' && proxyFileId?.startsWith('cloud://')) {
      return proxyFileId;
    }
    if (/\.tcb\.qcloud\.la$/i.test(u.hostname) && u.pathname.includes('/comments/')) {
      const cloudPath = decodeURIComponent(u.pathname.replace(/^\//, ''));
      const envId = getCommentEnvId();
      if (envId && cloudPath) return `cloud://${envId}/${cloudPath}`;
    }
  } catch { /* ignore */ }
  return '';
}

function resolveImagePlaceholderUrls(fileIds) {
  const urlMap = new Map();
  [...new Set((fileIds || []).filter(id => String(id).startsWith('cloud://')))].forEach(fileId => {
    if (isAllowedCommentImageFileId(fileId)) urlMap.set(fileId, COMMENT_IMG_PLACEHOLDER);
  });
  return urlMap;
}

function buildCommentImgTag(attrs, url, fileId) {
  const alt = (pickHtmlAttr(attrs, 'alt') || '评论图片').replace(/"/g, '&quot;');
  const safeUrl = String(url || '').replace(/"/g, '&quot;');
  const fid = String(fileId || '').startsWith('cloud://')
    ? ` data-cb-fileid="${String(fileId).replace(/"/g, '&quot;')}"`
    : '';
  return `<img src="${safeUrl}" alt="${alt}" loading="lazy"${fid}>`;
}

async function resolveCommentImageUrls(html) {
  const raw = String(html || '');
  if (!/<img\b/i.test(raw)) return raw;

  const tags = [];
  raw.replace(/<img\b([^>]*)>/gi, (full, attrs) => {
    tags.push({ full, attrs });
    return full;
  });
  if (!tags.length) return raw;

  const fileIds = tags.map(t => guessFileIdFromImageSrc(
    pickHtmlAttr(t.attrs, 'src'),
    pickHtmlAttr(t.attrs, 'data-cb-fileid'),
  )).filter(Boolean);
  const urlMap = resolveImagePlaceholderUrls(fileIds);

  let result = raw;
  tags.forEach(tag => {
    const fileId = guessFileIdFromImageSrc(
      pickHtmlAttr(tag.attrs, 'src'),
      pickHtmlAttr(tag.attrs, 'data-cb-fileid'),
    );
    const url = fileId ? urlMap.get(fileId) : '';
    if (!url) return;
    result = result.replace(tag.full, buildCommentImgTag(tag.attrs, url, fileId));
  });
  return result;
}

function stripPlain(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function sanitizeHtml(raw) {
  let html = String(raw || '').trim();
  if (!html) return '';
  if (html.length > MAX_HTML_LEN) html = html.slice(0, MAX_HTML_LEN);

  // 移除 script/style
  html = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '');

  // 逐标签过滤（简单 DOM 不可用时的正则方案）
  html = html.replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (full, tag, attrs) => {
    const t = String(tag || '').toLowerCase();
    if (!ALLOWED_TAGS.has(t)) return '';
    if (full.startsWith('</')) return `</${t}>`;
    if (t === 'br') return '<br>';

    const pick = (name) => {
      const m = attrs.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
      return m ? (m[2] || m[3] || '') : '';
    };

    if (t === 'a') {
      const href = pick('href');
      if (!/^https?:\/\//i.test(href) && !href.startsWith('mailto:')) return '<a>';
      return `<a href="${href.replace(/"/g, '&quot;')}" target="_blank" rel="nofollow noopener noreferrer">`;
    }
    if (t === 'img') {
      const src = pick('src');
      const fileId = pick('data-cb-fileid');
      if (!/^https?:\/\//i.test(src) && !src.startsWith('cloud://') && !src.startsWith('data:image/') && !fileId.startsWith('cloud://')) return '';
      const alt = pick('alt').replace(/"/g, '&quot;');
      if (fileId.startsWith('cloud://')) {
        return `<img src="${COMMENT_IMG_PLACEHOLDER}" alt="${alt || '评论图片'}" loading="lazy" data-cb-fileid="${fileId.replace(/"/g, '&quot;')}">`;
      }
      const fid = fileId.startsWith('cloud://')
        ? ` data-cb-fileid="${fileId.replace(/"/g, '&quot;')}"`
        : '';
      return `<img src="${src.replace(/"/g, '&quot;')}" alt="${alt}" loading="lazy"${fid}>`;
    }
    if (t === 'span') {
      const cls = pick('class');
      if (cls === 'cb-uploading' || cls === 'cb-mention') {
        return cls === 'cb-mention' ? '<span class="cb-mention">' : '<span class="cb-uploading">';
      }
      return '<span>';
    }
    return `<${t}>`;
  });

  return html.trim();
}

async function ensureCollections() {
  try {
    await db.createCollection(COLLECTION);
  } catch (_) { /* exists */ }
  try {
    await db.createCollection(RATE_COLLECTION);
  } catch (_) { /* exists */ }
  try {
    await db.createCollection(UPLOAD_COLLECTION);
  } catch (_) { /* exists */ }
  await pvApi.ensurePvCollections(db);
}

async function trackCommentUpload(fileId, cloudPath) {
  try {
    await db.collection(UPLOAD_COLLECTION).add({
      fileId,
      cloudPath,
      used: false,
      createdAt: Date.now(),
    });
  } catch (err) {
    console.error('track upload failed', err);
  }
}

async function markUploadsUsed(fileIds) {
  const ids = [...new Set((fileIds || []).filter(id => String(id).startsWith('cloud://')))];
  if (!ids.length) return;
  const now = Date.now();
  await Promise.all(ids.map(fileId =>
    db.collection(UPLOAD_COLLECTION).where({ fileId }).update({ used: true, usedAt: now }).catch(() => null)
  ));
}

async function checkRate(ipHash) {
  const now = Date.now();
  const _ = db.command;
  const ref = db.collection(RATE_COLLECTION).doc(ipHash);
  const got = await ref.get().catch(() => null);
  const doc = got?.data?.[0];
  if (!doc) {
    await ref.set({ count: 1, windowStart: now });
    return true;
  }
  if (now - doc.windowStart > RATE_WINDOW_MS) {
    await ref.set({ count: 1, windowStart: now });
    return true;
  }
  if (doc.count >= RATE_MAX) return false;
  await ref.update({ count: _.inc(1) });
  return true;
}

function nestComments(rows) {
  const map = new Map();
  rows.forEach(r => map.set(r._id, { ...r, replies: [] }));

  function findRootId(row) {
    let id = row.parentId;
    const seen = new Set();
    while (id && map.has(id) && !seen.has(id)) {
      seen.add(id);
      const p = map.get(id);
      if (!p?.parentId) return id;
      id = p.parentId;
    }
    return row.parentId;
  }

  const roots = [];
  map.forEach(c => {
    if (!c.parentId) {
      roots.push(c);
      return;
    }
    const rootId = findRootId(c);
    const root = rootId ? map.get(rootId) : null;
    if (root && root._id !== c._id) {
      root.replies.push(c);
    } else {
      roots.push(c);
    }
  });

  const sortNewest = (a, b) => (b.createdAt || 0) - (a.createdAt || 0);
  const sortOldest = (a, b) => (a.createdAt || 0) - (b.createdAt || 0);
  roots.sort(sortNewest);
  map.forEach(c => {
    if (c.replies?.length) c.replies.sort(sortOldest);
  });
  return roots;
}

function stripMentionHtml(html) {
  return String(html || '')
    .replace(/<span class="cb-mention">@[^<]*<\/span>\s*/gi, '')
    .trim();
}

async function publicComment(row) {
  const nick = row.nick || '访客';
  return {
    _id: row._id,
    path: row.path,
    nick,
    avatar: sanitizeAvatar(row.avatar, nick),
    contentHtml: await resolveCommentImageUrls(stripMentionHtml(row.contentHtml)),
    parentId: row.parentId || null,
    replyToNick: row.replyToNick || null,
    createdAt: row.createdAt,
    createdAtIso: row.createdAtIso,
  };
}

function isValidEmail(s) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());
}

function isSmtpConfigured() {
  return !!(String(process.env.SMTP_HOST || '').trim() && String(process.env.SMTP_USER || '').trim());
}

function isReplyNotifyEnabled() {
  return String(process.env.REPLY_NOTIFY_ENABLED || '0') === '1' && isSmtpConfigured();
}

function isNewCommentNotifyEnabled() {
  return String(process.env.COMMENT_NOTIFY_ENABLED || '0') === '1'
    && isValidEmail(process.env.COMMENT_NOTIFY_EMAIL)
    && isSmtpConfigured();
}

function getCommentNotifyEmail() {
  return String(process.env.COMMENT_NOTIFY_EMAIL || '').trim();
}

function verifyAdminSecret(event) {
  const expected = String(process.env.COMMENT_ADMIN_SECRET || '').trim();
  const got = String(event?.adminSecret || '').trim();
  return !!expected && expected === got;
}

const pvApi = createPvHandlers({
  db,
  hashIp,
  jsonOk,
  jsonErr,
  verifyAdminSecret,
});

const { createGithubHandlers } = require('./github-handlers');
const ghApi = createGithubHandlers({ jsonOk, jsonErr, verifyAdminSecret });

function escapeHtmlText(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function resolveNotifyPageUrl(pageUrl, path) {
  const u = String(pageUrl || '').trim();
  if (/^https?:\/\//i.test(u)) return u;
  const base = String(process.env.SITE_URL || 'https://gitpull.cn').replace(/\/+$/, '');
  const p = String(path || '').trim();
  if (!p) return base;
  if (/^https?:\/\//i.test(p)) return p;
  if (p.startsWith('/')) return `${base}${p}`;
  if (p.includes('/')) return `${base}/${p}`;
  return `${base}/post/${p}/`;
}

function createMailTransporter() {
  const nodemailer = require('nodemailer');
  const port = Number(process.env.SMTP_PORT) || 465;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port !== 587,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS || '',
    },
  });
}

async function sendReplyNotifyEmail({ to, parentNick, replyNick, excerpt, pageTitle, pageUrl, path }) {
  if (!isValidEmail(to) || !isReplyNotifyEnabled()) return;
  const transporter = createMailTransporter();
  const title = escapeHtmlText(String(pageTitle || '博客').slice(0, 80));
  const link = resolveNotifyPageUrl(pageUrl, path);
  const safeLink = escapeHtmlText(link);
  const safeReply = escapeHtmlText(replyNick);
  const safeParent = escapeHtmlText(parentNick);
  const safeExcerpt = escapeHtmlText(excerpt);
  const from = String(process.env.SMTP_FROM || process.env.SMTP_USER).trim();
  await transporter.sendMail({
    from,
    to,
    subject: `【${String(pageTitle || '博客').slice(0, 80)}】${replyNick} 回复了你的评论`,
    text: `${replyNick} 在《${pageTitle || '博客'}》回复了 @${parentNick}：\n\n${excerpt}\n\n查看原文：${link}`,
    html: `<div style="font-family:sans-serif;font-size:14px;line-height:1.6;color:#333;">
<p><strong>${safeReply}</strong> 在《${title}》回复了 <strong>@${safeParent}</strong>：</p>
<blockquote style="margin:12px 0;padding:8px 12px;border-left:3px solid #ea6c5c;background:#f7f7f7;">${safeExcerpt}</blockquote>
<p><a href="${safeLink}" style="color:#ea6c5c;text-decoration:underline;" target="_blank" rel="noopener">查看原文</a></p>
<p style="font-size:12px;color:#999;">${safeLink}</p>
</div>`,
  });
}

async function sendNewCommentNotifyEmail({ nick, excerpt, pageTitle, pageUrl, path, isReply, replyToNick, status }) {
  if (!isNewCommentNotifyEnabled()) return;
  const to = getCommentNotifyEmail();
  const transporter = createMailTransporter();
  const title = escapeHtmlText(String(pageTitle || '博客').slice(0, 80));
  const link = resolveNotifyPageUrl(pageUrl, path);
  const safeLink = escapeHtmlText(link);
  const safeNick = escapeHtmlText(nick);
  const safeExcerpt = escapeHtmlText(excerpt);
  const safeReplyTo = escapeHtmlText(replyToNick || '');
  const from = String(process.env.SMTP_FROM || process.env.SMTP_USER).trim();
  const pending = status === 'pending';
  const kind = isReply ? `回复 @${replyToNick || '某人'}` : '新评论';
  const subject = `【${String(pageTitle || '博客').slice(0, 80)}】${kind} · ${nick}${pending ? '（待审核）' : ''}`;
  const textKind = isReply ? `${nick} 回复了 @${replyToNick || '某人'}` : `${nick} 发表了新评论`;
  await transporter.sendMail({
    from,
    to,
    subject,
    text: `${textKind}（${pending ? '待审核' : '已显示'}）\n\n${excerpt}\n\n查看原文：${link}`,
    html: `<div style="font-family:sans-serif;font-size:14px;line-height:1.6;color:#333;">
<p><strong>${safeNick}</strong> ${isReply ? `回复了 <strong>@${safeReplyTo}</strong>` : '发表了新评论'}${pending ? '（<span style="color:#c97a00;">待审核</span>）' : ''}：</p>
<blockquote style="margin:12px 0;padding:8px 12px;border-left:3px solid #ea6c5c;background:#f7f7f7;">${safeExcerpt}</blockquote>
<p><a href="${safeLink}" style="color:#ea6c5c;text-decoration:underline;" target="_blank" rel="noopener">查看原文</a></p>
<p style="font-size:12px;color:#999;">${safeLink}</p>
<p style="font-size:12px;color:#999;">页面：${title}</p>
</div>`,
  });
}

function adminComment(row) {
  const nick = row.nick || '访客';
  return {
    _id: row._id,
    path: row.path,
    nick,
    avatar: sanitizeAvatar(row.avatar, nick),
    contentPlain: stripPlain(stripMentionHtml(row.contentHtml)).slice(0, 300),
    parentId: row.parentId || null,
    replyToNick: row.replyToNick || null,
    pageTitle: row.pageTitle || '',
    pageUrl: row.pageUrl || '',
    status: row.status || 'visible',
    createdAt: row.createdAt,
    createdAtIso: row.createdAtIso,
  };
}

async function handleAdminList(event) {
  if (!verifyAdminSecret(event)) return jsonErr('管理密钥无效', 403);
  const limit = Math.min(Math.max(Number(event.limit) || 50, 1), 200);
  const skip = Math.max(Number(event.skip) || 0, 0);
  const path = String(event.path || '').trim();
  const status = String(event.status || '').trim();
  const _ = db.command;
  let query = db.collection(COLLECTION);
  const where = {};
  if (path) where.path = path;
  if (status && status !== 'all') where.status = status;
  else where.status = _.neq('deleted');
  query = query.where(where);
  const res = await query.orderBy('createdAt', 'desc').skip(skip).limit(limit).get();
  const comments = (res.data || []).map(adminComment);
  return jsonOk({ comments, skip, limit });
}

function backupCommentRow(row) {
  return {
    _id: row._id,
    path: row.path,
    nick: row.nick || '访客',
    avatar: sanitizeAvatar(row.avatar, row.nick || '访客'),
    contentHtml: String(row.contentHtml || ''),
    parentId: row.parentId || null,
    replyToNick: row.replyToNick || null,
    pageTitle: row.pageTitle || '',
    pageUrl: row.pageUrl || '',
    status: row.status || 'visible',
    createdAt: row.createdAt,
    createdAtIso: row.createdAtIso,
    deletedAt: row.deletedAt || null,
  };
}

/** 管理端全量导出（备份用，不含 email / ipHash / ua） */
async function handleAdminExport(event) {
  if (!verifyAdminSecret(event)) return jsonErr('管理密钥无效', 403);
  const limit = Math.min(Math.max(Number(event.limit) || 200, 1), 200);
  const skip = Math.max(Number(event.skip) || 0, 0);
  const path = String(event.path || '').trim();
  const status = String(event.status || 'all').trim();
  const _ = db.command;
  let query = db.collection(COLLECTION);
  const where = {};
  if (path) where.path = path;
  if (status && status !== 'all') where.status = status;
  query = query.where(where);
  const res = await query.orderBy('createdAt', 'desc').skip(skip).limit(limit).get();
  const rows = res.data || [];
  const comments = rows.map(backupCommentRow);
  return jsonOk({ comments, skip, limit, hasMore: rows.length === limit });
}

async function handleAdminDelete(event) {
  if (!verifyAdminSecret(event)) return jsonErr('管理密钥无效', 403);
  const id = String(event.id || '').trim();
  if (!id) return jsonErr('缺少 id');
  const got = await db.collection(COLLECTION).doc(id).get();
  const doc = got?.data?.[0];
  if (!doc) return jsonErr('评论不存在', 404);
  if ((doc.status || 'visible') === 'deleted') return jsonOk({ deleted: true });

  const now = Date.now();
  const _ = db.command;
  await db.collection(COLLECTION).doc(id).update({
    status: 'deleted',
    deletedAt: now,
  });

  const childRes = await db.collection(COLLECTION).where({ parentId: id, status: _.neq('deleted') }).get();
  const children = childRes?.data || [];
  await Promise.all(children.map(child =>
    db.collection(COLLECTION).doc(child._id).update({ status: 'deleted', deletedAt: now }).catch(() => null)
  ));

  return jsonOk({ deleted: true, cascaded: children.length });
}

async function handleCommentCountBatch(event) {
  const raw = Array.isArray(event.paths) ? event.paths : [];
  const paths = [...new Set(raw.map(s => String(s || '').trim()).filter(Boolean))].slice(0, 100);
  const counts = {};
  paths.forEach(p => { counts[p] = 0; });
  if (!paths.length) return jsonOk({ counts });

  const _ = db.command;
  const CHUNK = 10;
  for (let i = 0; i < paths.length; i += CHUNK) {
    const chunk = paths.slice(i, i + CHUNK);
    const res = await db.collection(COLLECTION).where({ path: _.in(chunk) })
      .field({ path: true, status: true })
      .limit(1000)
      .get()
      .catch(() => null);
    for (const row of res?.data || []) {
      const status = row.status || 'visible';
      if (status !== 'visible') continue;
      const p = String(row.path || '').trim();
      if (p && Object.prototype.hasOwnProperty.call(counts, p)) counts[p] += 1;
    }
  }
  return jsonOk({ counts });
}

async function handleGet(event, { textOnly = false } = {}) {
  const path = String(event.path || '').trim();
  if (!path) return jsonErr('缺少 path');
  const limit = Math.min(Math.max(Number(event.limit) || 50, 1), 200);
  const res = await db.collection(COLLECTION)
    .where({ path })
    .orderBy('createdAt', 'desc')
    .limit(limit)
    .get();
  const rows = (res.data || []).filter(r => {
    const s = r.status || 'visible';
    return s === 'visible';
  });
  const comments = await Promise.all(rows.map(row => publicComment(textOnly
    ? { ...row, contentHtml: String(row.contentHtml || '').replace(/<img\b[^>]*>/gi, '') }
    : row)));
  return jsonOk({ comments: nestComments(comments) });
}

function hasStoredCommentImages(html) {
  return /<img\b[^>]*\bdata-cb-fileid\s*=\s*["']cloud:\/\//i.test(String(html || ''));
}

async function handlePost(event, context) {
  const path = String(event.path || '').trim();
  let contentHtml = await resolveCommentImageUrls(sanitizeHtml(event.contentHtml));
  const plain = stripPlain(contentHtml);
  if (!path) return jsonErr('缺少 path');
  if (!plain && !hasStoredCommentImages(contentHtml)) return jsonErr('评论内容不能为空');
  if (plain.length > MAX_PLAIN_HINT) return jsonErr('评论内容过长');

  const ip = context?.requestContext?.sourceIp || context?.CLIENTIP || '';
  const ipHash = hashIp(ip);
  if (!(await checkRate(ipHash))) return jsonErr('操作过于频繁，请稍后再试', 429);

  const parentIdRaw = event.parentId ? String(event.parentId).trim() : null;
  let parentId = parentIdRaw;
  let parentDoc = null;
  let replyToNick = null;
  if (parentId) {
    const got = await db.collection(COLLECTION).doc(parentId).get();
    parentDoc = got?.data?.[0] || null;
    if (!parentDoc || parentDoc.path !== path) return jsonErr('回复目标不存在');
    if ((parentDoc.status || 'visible') !== 'visible') return jsonErr('无法回复该评论');
    replyToNick = String(parentDoc.nick || '访客').trim() || '访客';
    if (parentDoc.parentId) {
      parentId = String(parentDoc.parentId).trim();
    }
  }

  const moderation = String(process.env.COMMENT_MODERATION || '0') === '1';
  const now = Date.now();
  const pageTitle = String(event.pageTitle || '').slice(0, 200);
  const pageUrl = String(event.pageUrl || '').slice(0, 500);
  const nick = sanitizeNick(event.nick);
  const avatar = sanitizeAvatar(event.avatar, nick);
  const doc = {
    path,
    nick,
    avatar,
    email: String(event.email || '').trim().slice(0, 120),
    contentHtml,
    parentId,
    replyToNick,
    pageTitle,
    pageUrl,
    status: moderation ? 'pending' : 'visible',
    createdAt: now,
    createdAtIso: new Date(now).toISOString(),
    ipHash,
    ua: String(context?.requestContext?.userAgent || '').slice(0, 300),
  };

  const addRes = await db.collection(COLLECTION).add(doc);

  await markUploadsUsed(extractFileIdsFromHtml(contentHtml));

  const excerpt = stripPlain(contentHtml).slice(0, 200);
  if (parentDoc && isValidEmail(parentDoc.email) && !moderation) {
    sendReplyNotifyEmail({
      to: parentDoc.email,
      parentNick: replyToNick,
      replyNick: nick,
      excerpt,
      pageTitle,
      pageUrl,
      path,
    }).catch(err => console.error('reply notify failed', err));
  }

  sendNewCommentNotifyEmail({
    nick,
    excerpt,
    pageTitle,
    pageUrl,
    path,
    isReply: !!parentId,
    replyToNick,
    status: doc.status,
  }).catch(err => console.error('new comment notify failed', err));

  return jsonOk({ id: addRes.id, status: doc.status });
}

async function handleUpload(event, context) {
  const path = String(event.path || '').trim();
  if (!path) return jsonErr('缺少 path');
  const ip = context?.requestContext?.sourceIp || '';
  if (!(await checkRate(hashIp(ip)))) return jsonErr('上传过于频繁', 429);

  const mime = String(event.mime || 'image/jpeg');
  if (!/^image\//i.test(mime)) return jsonErr('仅支持图片');
  const buf = Buffer.from(String(event.base64 || ''), 'base64');
  if (!buf.length || buf.length > UPLOAD_MAX_BYTES) return jsonErr('图片过大（最大 2MB）');

  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : mime.includes('gif') ? 'gif' : 'jpg';
  const cloudPath = `comments/${path.replace(/[^\w\-./]/g, '_')}/${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;

  const uploadRes = await app.uploadFile({
    cloudPath,
    fileContent: buf,
  });
  const fileId = uploadRes.fileID;
  if (!isAllowedCommentImageFileId(fileId)) return jsonErr('图片上传失败');

  await trackCommentUpload(fileId, cloudPath);

  return jsonOk({ url: COMMENT_IMG_PLACEHOLDER, fileId });
}

async function handleDiscardUpload(event, context) {
  const fileId = String(event.fileId || '').trim();
  if (!isAllowedCommentImageFileId(fileId)) return jsonErr('无效图片', 400);
  const ip = context?.requestContext?.sourceIp || context?.CLIENTIP || '';
  if (!(await checkRate(hashIp(ip)))) return jsonErr('操作过于频繁', 429);

  const got = await db.collection(UPLOAD_COLLECTION).where({ fileId, used: false }).limit(1).get();
  const row = got?.data?.[0];
  if (!row) return jsonOk({ discarded: false });

  try {
    await app.deleteFile({ fileList: [fileId] });
    await db.collection(UPLOAD_COLLECTION).doc(row._id).remove();
    return jsonOk({ discarded: true });
  } catch (err) {
    console.error('discard upload failed', err);
    return jsonErr('删除失败', 500);
  }
}

async function handleCleanupOrphans() {
  const _ = db.command;
  const cutoff = Date.now() - ORPHAN_IMAGE_MIN_AGE_MS;
  const res = await db.collection(UPLOAD_COLLECTION)
    .where({ used: false, createdAt: _.lt(cutoff) })
    .limit(CLEANUP_BATCH)
    .get();

  const rows = res?.data || [];
  let deleted = 0;
  let failed = 0;

  for (const row of rows) {
    const fileId = String(row.fileId || '').trim();
    if (!isAllowedCommentImageFileId(fileId)) {
      await db.collection(UPLOAD_COLLECTION).doc(row._id).remove().catch(() => null);
      continue;
    }
    try {
      await app.deleteFile({ fileList: [fileId] });
      await db.collection(UPLOAD_COLLECTION).doc(row._id).remove();
      deleted += 1;
    } catch (err) {
      failed += 1;
      console.error('orphan cleanup failed', fileId, err);
    }
  }

  return jsonOk({ deleted, failed, scanned: rows.length });
}

async function handleImage(event) {
  const fileId = String(event.fileId || '').trim();
  if (!isAllowedCommentImageFileId(fileId)) return jsonErr('无权访问该图片', 403);
  try {
    const res = await app.downloadFile({ fileID: fileId });
    const buf = res.fileContent;
    if (!buf || !buf.length) return jsonErr('图片不存在', 404);
    const cloudPath = parseCloudPathFromFileId(fileId);
    return jsonOk({
      mime: mimeFromCloudPath(cloudPath),
      base64: buf.toString('base64'),
    });
  } catch (err) {
    console.error('image fetch failed', err);
    return jsonErr('图片读取失败', 404);
  }
}

async function handleImageHttp(params, origin) {
  const fileId = decodeURIComponent(String(params.fileId || '').trim());
  if (!isAllowedCommentImageFileId(fileId)) {
    return httpResponse(403, jsonErr('无权访问该图片', 403), origin);
  }
  try {
    const res = await app.downloadFile({ fileID: fileId });
    const buf = res.fileContent;
    if (!buf || !buf.length) return httpResponse(404, jsonErr('图片不存在', 404), origin);
    const cloudPath = parseCloudPathFromFileId(fileId);
    return {
      statusCode: 200,
      headers: {
        ...corsHeaders(origin),
        'Content-Type': mimeFromCloudPath(cloudPath),
        'Cache-Control': `public, max-age=${IMAGE_PROXY_CACHE_MAX_AGE}, immutable`,
      },
      body: buf.toString('base64'),
      isBase64Encoded: true,
    };
  } catch (err) {
    console.error('image proxy failed', err);
    return httpResponse(404, jsonErr('图片读取失败', 404), origin);
  }
}

async function dispatch(event, context) {
  const action = String(event?.action || '').toUpperCase();
  if (action === 'GET') return await handleGet(event);
  if (action === 'POST') return await handlePost(event, context);
  if (action === 'UPLOAD') return await handleUpload(event, context);
  if (action === 'IMAGE') return await handleImage(event);
  if (action === 'DISCARD_UPLOAD') return await handleDiscardUpload(event, context);
  if (action === 'CLEANUP') return await handleCleanupOrphans();
  if (action === 'ADMIN_LIST') return await handleAdminList(event);
  if (action === 'ADMIN_EXPORT') return await handleAdminExport(event);
  if (action === 'ADMIN_DELETE') return await handleAdminDelete(event);
  if (action === 'PV_HIT') return await pvApi.handlePvHit(event, context);
  if (action === 'PV_GET') return await pvApi.handlePvGet(event);
  if (action === 'PV_BATCH_GET') return await pvApi.handlePvBatchGet(event);
  if (action === 'PV_SITE') return await pvApi.handlePvSite();
  if (action === 'COMMENT_COUNT_BATCH') return await handleCommentCountBatch(event);
  if (action === 'PV_ADMIN_TOP') return await pvApi.handlePvAdminTop(event);
  if (action === 'PV_ADMIN_DAILY') return await pvApi.handlePvAdminDaily(event);
  if (action === 'PV_ADMIN_EXPORT') return await pvApi.handlePvAdminExport(event);
  if (action === 'PV_IMPORT') return await pvApi.handlePvImport(event);
  if (action === 'EDITOR_AUTH') return await ghApi.handleEditorAuth(event, context);
  if (action === 'GH_USER') return await ghApi.handleGhUser(event);
  if (action === 'GH_GET_CONTENTS') return await ghApi.handleGhGetContents(event);
  if (action === 'GH_PUT_CONTENTS') return await ghApi.handleGhPutContents(event);
  if (action === 'GH_DELETE_CONTENTS') return await ghApi.handleGhDeleteContents(event);
  if (action === 'GH_LIST_DIR') return await ghApi.handleGhListDir(event);
  if (action === 'GH_GET_REPO') return await ghApi.handleGhGetRepo(event);
  if (action === 'GH_GET_BRANCH') return await ghApi.handleGhGetBranch(event);
  if (action === 'GH_GET_TREE') return await ghApi.handleGhGetTree(event);
  return jsonErr('未知 action');
}

function getAllowedOrigins() {
  return String(process.env.ALLOWED_ORIGINS || 'https://gitpull.cn,https://www.gitpull.cn,http://127.0.0.1:8788,http://localhost:8788')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function pickOrigin(requestOrigin) {
  if (requestOrigin) {
    try {
      const host = new URL(requestOrigin).hostname.toLowerCase();
      if (host.endsWith('.tcloudbaseapp.com')) return requestOrigin;
    } catch (_) { /* ignore */ }
  }
  const allowed = getAllowedOrigins();
  if (requestOrigin && allowed.includes(requestOrigin)) return requestOrigin;
  return allowed[0] || 'https://gitpull.cn';
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': pickOrigin(origin),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

function isHttpEvent(event) {
  return !!(event && (event.httpMethod || event.method));
}

function httpResponse(statusCode, body, origin) {
  return {
    statusCode,
    headers: {
      ...corsHeaders(origin),
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  };
}

function buildHttpContext(event, context) {
  const headers = event.headers || {};
  const ip = context?.requestContext?.sourceIp
    || event.requestContext?.sourceIp
    || String(headers['x-forwarded-for'] || headers['X-Forwarded-For'] || '').split(',')[0]?.trim()
    || '';
  return {
    ...context,
    requestContext: {
      ...(context?.requestContext || {}),
      sourceIp: ip,
      userAgent: String(headers['user-agent'] || headers['User-Agent'] || '').slice(0, 300),
    },
  };
}

function isTimerEvent(event) {
  const t = String(event?.Type || event?.type || '').toLowerCase();
  return t === 'timer' || !!(event?.TriggerName || event?.triggerName);
}

exports.main = async (event, context) => {
  try {
    await ensureCollections();

    if (isTimerEvent(event)) {
      return await handleCleanupOrphans();
    }

    if (isHttpEvent(event)) {
      const origin = event.headers?.origin || event.headers?.Origin || '';
      const method = String(event.httpMethod || event.method || '').toUpperCase();
      if (method === 'OPTIONS') {
        return httpResponse(204, '', origin);
      }
      if (method === 'GET') {
        const qs = event.queryStringParameters || {};
        if (String(qs.action || '').toUpperCase() === 'IMAGE') {
          return await handleImageHttp(qs, origin);
        }
        return httpResponse(400, jsonErr('未知 GET 请求'), origin);
      }
      let payload = event;
      if (event.body != null && event.body !== '') {
        try {
          payload = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
        } catch {
          return httpResponse(400, jsonErr('JSON 解析失败'), origin);
        }
      }
      const result = await dispatch(payload, buildHttpContext(event, context));
      const code = result.ok === false ? Number(result.code) || 400 : 200;
      return httpResponse(code, result, origin);
    }

    return await dispatch(event, context);
  } catch (err) {
    console.error(err);
    if (isHttpEvent(event)) {
      const origin = event.headers?.origin || event.headers?.Origin || '';
      return httpResponse(500, jsonErr(err.message || '服务器错误', 500), origin);
    }
    return jsonErr(err.message || '服务器错误', 500);
  }
};

// The separate browser-callable function uses index.publicMain, never index.main.
// Do not route it through the legacy dispatcher: that also handles maintenance.
exports.publicMain = async (event, context) => {
  const action = String(event?.action || '').toUpperCase();
  if (action !== 'GET' && action !== 'POST') return jsonErr('不支持此评论操作', 403);
  try {
    if (action === 'GET') return await handleGet(event, { textOnly: true });
    const contentHtml = String(event?.contentHtml || '');
    if (/<img\b/i.test(contentHtml)) return jsonErr('暂不支持评论图片');
    return await handlePost({ ...event, contentHtml }, context);
  } catch (err) {
    console.error('public comments failed', err);
    return jsonErr('评论服务暂不可用', 500);
  }
};
