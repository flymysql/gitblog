import {CONFIG} from '../../assets/js/config.js';
import {decodeInk} from '../../assets/js/ink-codec.js';

const thread = '/studio/wall';
const capacity = 24;
// The longest Markdown link uses 35 characters plus ink (site limit 1000).
// Recheck the live setting before each submission in case it has changed.
export const INK_LIMIT = 950;
const shapes = new Set(['square','heart','cloud','ticket']);
const validId = id => typeof id === 'string' && /^[a-f0-9]{32}$/i.test(id);
const unavailable = '暂时无法读取便签墙，请稍后再试。';
const uncertain = '无法确认便签是否已提交，请稍后刷新查看，避免重复提交。';

function validNote(shape,slot,ink) {
  return shapes.has(shape) && Number.isInteger(slot) && slot >= 0 && slot < capacity &&
    typeof ink === 'string' && ink.length <= INK_LIMIT &&
    decodeInk(ink)?.every(stroke => !stroke.eraser);
}

export function parseWallHash(hash) {
  if (typeof hash !== 'string' || hash.length > INK_LIMIT + 24) return null;
  const match = /^#wall-v1\.([a-z]+)\.(0|[1-9]\d?)\.([\w-]+)$/.exec(hash);
  if (!match) return null;
  const [,shape,position,ink] = match, slot = Number(position);
  return validNote(shape,slot,ink) ? {shape,ink,slot} : null;
}

// Twikoo's public DTO contains comment HTML, not the original Markdown or
// the thread URL. Twikoo 2.0.23 stores this safe paragraph unchanged after
// DOMPurify. Accept exactly one versioned link and never render its HTML.
function parseNote(row) {
  if (!validId(row?.id) || row.isSpam !== false || row.pid || row.rid ||
      (row.url !== undefined && row.url !== thread) ||
      !Number.isSafeInteger(row.created) || row.created <= 0 ||
      typeof row.comment !== 'string' || row.comment.length > INK_LIMIT + 100) return null;
  const match = /^<p><a href="([^"]+)">手写便签<\/a><\/p>$/.exec(row.comment.trim());
  if (!match) return null;
  const href = match[1], path = '/studio/';
  const prefix = href.startsWith(path) ? path : new URL(path,CONFIG.site.url).href;
  if (!href.startsWith(prefix)) return null;
  const note = parseWallHash(href.slice(prefix.length));
  return note && {id:row.id,...note};
}

async function request(event,fields = {}) {
  const {enabled,envId} = CONFIG.twikoo || {};
  const host = 'https://comments.' + new URL(CONFIG.site.url).hostname;
  if (!enabled || (envId !== host && !/^http:\/\/(?:localhost|127\.0\.0\.1):\d{1,5}$/.test(envId)))
    throw new Error('便签墙暂未开放。');
  const submitting = event === 'COMMENT_SUBMIT';
  let result, status;
  try {
    // A fresh anonymous request also prevents the author's own unapproved
    // notes from appearing public. Never read or persist Twikoo credentials.
    const response = await fetch(envId, {
      method:'POST', credentials:'omit', cache:'no-store', redirect:'error',
      referrerPolicy:'no-referrer', signal:AbortSignal.timeout(8000),
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({envId,event,accessToken:null,...fields})
    });
    status = response.status;
    if (response.ok) {
      const body = await response.json();
      result = body?.result ?? body;
    }
  } catch { /* The server may already have saved the note. Never retry a write. */ }
  if (status === 429 || /频率过高|太火爆/.test(result?.message))
    throw new Error('请求过于频繁，请稍后再试。');
  if (!Number.isInteger(result?.code)) throw new Error(submitting ? uncertain : unavailable);
  if (result.code !== 0) throw new Error(submitting ? '便签未通过提交检查，请稍后再试。' : unavailable);
  return result;
}

async function page(before) {
  const result = await request('COMMENT_GET',{url:thread,sort:'newest',keyword:'',before});
  if (!Array.isArray(result.data)) throw new Error(unavailable);
  return result;
}

export async function listNotes() {
  const notes = new Map();
  let before;
  // Twikoo defaults to eight rows per page. Pinned notes appear separately
  // on the first page and must not advance the cursor or hide newer notes.
  for (let i = 0; i < 6; i++) {
    const {data,more} = await page(before);
    let oldest = Infinity;
    for (const row of data) {
      if (!row?.top && Number.isSafeInteger(row?.created) && row.created > 0)
        oldest = Math.min(oldest,row.created);
      const note = parseNote(row);
      if (note && !notes.has(note.id)) notes.set(note.id,{note,created:row.created});
    }
    if (more !== true || !Number.isFinite(oldest) || (before && oldest >= before)) break;
    if (Array.from(notes.values()).filter(item => item.created >= oldest).length >= capacity) break;
    before = oldest;
  }
  return Array.from(notes.values()).sort((a,b) => b.created - a.created)
    .slice(0,capacity).map(item => item.note);
}

export async function postNote(note) {
  const {shape,ink,slot} = note || {};
  if (!validNote(shape,slot,ink)) throw new Error('便签格式有误或笔迹过多，请调整后再试。');
  const link = ['/studio/#wall-v1',shape,slot,ink].join('.');
  const markdown = '[手写便签](' + link + ')';
  const {config} = await request('GET_CONFIG');
  if (!config || config.CAPTCHA_PROVIDER || /mail|link/.test(config.REQUIRED_FIELDS))
    throw new Error('当前留言设置暂不支持匿名便签。');
  const limit = Number(config.LIMIT_LENGTH);
  if (limit > 0 && markdown.length > limit) throw new Error('笔迹超过留言长度限制，请简化后再试。');
  const {id} = await request('COMMENT_SUBMIT',{
    url:thread,href:new URL('/studio/',CONFIG.site.url).href,title:'手写便签墙',
    nick:'匿名访客',ua:'Studio/1.0',mail:'',link:'',gitblogReplyOptIn:false,
    comment:'<p><a href="' + link + '">手写便签</a></p>',markdown
  });
  if (!validId(id)) throw new Error(uncertain);
  // Manual moderation and public posts both return an id. Announce a public
  // note only after observing that exact content in a fresh public response.
  try {
    const {data} = await page();
    const saved = parseNote(data.find(row => row?.id === id));
    if (saved && saved.shape === shape && saved.ink === ink && saved.slot === slot)
      return {id,pending:false};
  } catch { /* Submission succeeded, public visibility is unconfirmed. */ }
  return {id,pending:true};
}
