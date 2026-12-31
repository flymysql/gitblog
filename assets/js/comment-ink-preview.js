import { CONFIG } from './config.js';
import { inkTitle, readDrawing } from './ink-message.js';
import { drawStrokes } from './ink-pad.js';
import { parseWallHash } from '../../studio/src/wall-store.js';
import { drawPaper, shapes } from '../../studio/src/wall-paper.js';

// Only recognize the Markdown emitted by the two editors. Untrusted text
// stays literal, and opening the queue never follows an attachment URL.
export function renderCommentText(target, {term, text}) {
  target.textContent = text || '（无文本）';
  if (!text) return;
  let caption = '', label, canvas;
  try {
    if (term === '/studio/wall') {
      const match = /^\[手写便签\]\(\/studio\/(#[\w.-]+)\)$/.exec(text);
      const note = match && parseWallHash(match[1]);
      if (!note) return;
      canvas = target.ownerDocument.createElement('canvas');
      drawPaper(canvas, note.shape, note.ink);
      label = '手写便签 · ' + shapes[note.shape];
    } else if (term === CONFIG.twikoo.notesTerm) {
      const match = /(?:^|\r?\n\r?\n)\[手绘留言\]\((\/notes\.html#ink-[\w-]+)\)$/.exec(text);
      const strokes = match && readDrawing(match[1], CONFIG.site.url);
      if (!strokes) return;
      caption = text.slice(0, match.index);
      canvas = target.ownerDocument.createElement('canvas');
      canvas.width = 600;
      canvas.height = 400;
      canvas.style.background = '#fffcf2';
      drawStrokes(canvas.getContext('2d'), strokes);
      label = inkTitle;
    } else return;
  } catch {
    // Keep the original text if this device cannot allocate a canvas.
    return;
  }
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  Object.assign(canvas.style, {display:'block', width:'min(100%, 360px)', height:'auto', marginTop:'8px'});
  target.textContent = caption;
  target.append(canvas);
}
