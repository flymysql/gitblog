import { encodeInk, decodeInk } from './ink-codec.js';
import { visibleInk } from './ink-visible.js';

export const inkTitle = '手绘留言';
const prefix = '/notes.html#ink-';
const flattened = new WeakMap();

// Attachments own an immutable snapshot for the life of one edit.
// Changing the caption can change the token budget, never the geometry.
function publicInk(strokes) {
  if (!Array.isArray(strokes) || !strokes.some(s => s?.eraser)) return strokes;
  if (!flattened.has(strokes)) flattened.set(strokes,visibleInk(strokes));
  return flattened.get(strokes);
}

// Twikoo uses a shared, plain-text draft. Only the explicit Send action
// should turn the attached sketch into a link on the guestbook thread.
export function prepareDrawing(strokes, caption, limit) {
  const budget = limit > 0 ? limit : 4096;
  const text = caption.trim() === inkTitle ? '' : caption;
  const overhead = text.length + (text ? 2 : 0) + prefix.length + inkTitle.length + 4;
  const token = encodeInk(publicInk(strokes), budget - overhead);
  if (!token) return null;
  return {url:prefix + token, strokes:decodeInk(token)};
}

export function appendDrawing(payload, drawing) {
  if (payload.pid || payload.rid || !drawing) return;
  const onlyInk = payload.markdown.trim() === inkTitle;
  const md = onlyInk || !payload.markdown ? '' : payload.markdown + '\n\n';
  const html = onlyInk ? '' : payload.comment;
  payload.markdown = md + '[' + inkTitle + '](' + drawing.url + ')';
  payload.comment = html + '<p><a href="' + drawing.url + '">' + inkTitle + '</a></p>';
}

export function readDrawing(href, origin) {
  if (typeof href !== 'string' || href.length > 4200) return null;
  try {
    const url = new URL(href, origin);
    if (url.origin !== origin || url.search || url.pathname !== '/notes.html' ||
        !url.hash.startsWith('#ink-')) return null;
    return decodeInk(url.hash.slice(5));
  } catch { return null; }
}
