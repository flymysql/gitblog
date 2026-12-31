import './wall-editor.css';
import { createInkPad } from '../../assets/js/ink-pad.js';
import { INKS, encodeInk } from '../../assets/js/ink-codec.js';
import { visibleInk } from '../../assets/js/ink-visible.js';
import { drawPaper, inkBox, shapes } from './wall-paper.js';
import { INK_LIMIT } from './wall-store.js';

const draftKey = 'studio-wall-draft-v1';
const colors = ['墨绿','海蓝','朱红','琥珀','紫罗兰'];
const widths = [4,8,14];
const paths = {
  close:'M6 6l12 12M6 18 18 6',
  pen:'M3 21l5-1 13-13a2.8 2.8 0 0 0-4-4L4 16l-1 5ZM14 6l4 4M13 21h8',
  pin:'M14 3l7 7M15 4l-6 5-5 1 10 10 1-5 5-6M3 21l6-6',
  undo:'M9 5 3 11l6 6M3 11h11c4 0 6 2 7 7',
  redo:'M15 5l6 6-6 6m6-6H10c-4 0-6 2-7 7',
  clear:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  erase:'M4 17l-1-1a2 2 0 0 1 0-3L13 3a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3L11 21H8ZM8 8l9 9M10 21h11',
  expand:'M3 9V4h6m6 0h6v5M3 15v5h6m6 0h6v-5',
  fit:'M9 4v5H3m12-5v5h6M9 20v-5H3m12 5v-5h6'
};
const icon = key => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
const tool = (key, label, show=true) =>
  `<button type="button" data-tool="${key}" title="${label}" aria-label="${label}">${icon(key)}${show?label:''}</button>`;

export function createWallEditor({onClose, onPost}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'we-editor';
  dialog.setAttribute('aria-labelledby','we-title');
  dialog.innerHTML = `
    <div class="we-layout">
      <header><h2 id="we-title"></h2>${tool('close','关闭',false)}</header>
      <div class="we-stage">
        <div class="we-paper">
          <canvas class="we-sheet" role="img" aria-label="便签纸"></canvas>
          <div class="we-box">
            <canvas aria-label="手写画板"></canvas>
            <div class="we-guide">${icon('pen')}在这里写字或画画</div>
          </div>
        </div>
        ${tool('expand','放大书写',false)}
      </div>
      <div class="we-shapes" role="group" aria-label="便签形状">
        ${Object.entries(shapes).map(([id,label]) =>
          `<button type="button" data-shape="${id}"><canvas aria-hidden="true"></canvas>${label}</button>`).join('')}
      </div>
      <div class="we-brush" role="group" aria-label="绘画工具">
        ${INKS.map((ink,i)=>`<button type="button" data-ink="${i}" style="--ink:${ink}" title="${colors[i]}" aria-label="${colors[i]}"></button>`).join('')}
        <button type="button" data-tool="width"><i></i><span></span></button>
        ${tool('erase','橡皮擦',false)}
      </div>
      <div class="we-history">${tool('undo','撤销')}${tool('redo','重做')}${tool('clear','清空')}</div>
      <footer>
        <p role="status" hidden></p>
        <div class="we-send"><span>贴出后，所有访客可见</span>
          <button type="button" data-tool="post">${icon('pin')}<b>贴到墙上</b></button>
          <button type="button" data-tool="write">${icon('pen')}我也写一张</button>
        </div>
      </footer>
    </div>`;
  document.body.append(dialog);
  const q = selector => dialog.querySelector(selector);
  const button = key => q('[data-tool="'+key+'"]');
  const paper = q('.we-sheet'), box = q('.we-box'), status = q('[role=status]');
  const shapeButtons = dialog.querySelectorAll('[data-shape]');
  const inkButtons = dialog.querySelectorAll('[data-ink]');
  const pad = createInkPad(q('.we-box canvas'), {onChange:changed});
  let shape='square', hue=0, width=0, eraser=false, busy=false, initialized=false;

  function message(text='') {
    status.textContent = text;
    status.hidden = !text;
  }
  function save() {
    try {
      const strokes = pad.getStrokes();
      if (!strokes.length) return sessionStorage.removeItem(draftKey);
      const json = JSON.stringify({shape,strokes});
      if (json.length > 524288) throw new Error();
      sessionStorage.setItem(draftKey,json);
    } catch {
      message('草稿仅在当前页面保留，请勿刷新。');
    }
  }
  function initialize() {
    // Reuse the full-size sheet to make thumbnails without keeping four
    // extra full-resolution canvas backing stores on a phone.
    for (const b of shapeButtons) {
      drawPaper(paper,b.dataset.shape);
      const thumb=b.querySelector('canvas');
      thumb.width=126;
      thumb.height=112;
      thumb.getContext('2d').drawImage(paper,0,0,126,112);
    }
    let strokes = [];
    try {
      const raw = sessionStorage.getItem(draftKey);
      if (raw && raw.length <= 524288) {
        const draft = JSON.parse(raw);
        if (Object.hasOwn(shapes,draft.shape) && Array.isArray(draft.strokes) &&
            draft.strokes.every(s => INKS.includes(s?.color) && Number.isInteger(s.width) &&
              s.width>0 && s.width<=64 && typeof s.eraser==='boolean' && Array.isArray(s.points) &&
              s.points.every(p => Array.isArray(p) && p.length===3 && p.every(Number.isFinite) &&
                p[0]>=0 && p[0]<=600 && p[1]>=0 && p[1]<=400 && p[2]>=0 && p[2]<=1))) {
          shape=draft.shape;
          strokes=draft.strokes;
        }
      }
    } catch { /* Session storage may be unavailable. Keep the editor in memory. */ }
    pad.load(strokes);
    initialized=true;
  }
  function changed({empty,canUndo,canRedo}) {
    button('undo').disabled=!canUndo;
    button('redo').disabled=!canRedo;
    button('clear').disabled=button('erase').disabled=button('post').disabled=empty;
    q('.we-guide').hidden=!empty;
    if (empty && eraser) { eraser=false; brush(); }
    message();
    if (initialized) save();
  }
  function brush() {
    pad.setBrush({color:INKS[hue],width:eraser?32:widths[width],eraser});
    for (const b of inkButtons) b.setAttribute('aria-pressed',String(!eraser && +b.dataset.ink===hue));
    button('erase').setAttribute('aria-pressed',String(eraser));
    box.classList.toggle('we-erasing',eraser);
    const size=button('width'), label=['细','中','粗'][width];
    size.style.setProperty('--tip',[4,7,11][width]+'px');
    size.querySelector('span').textContent=label;
    size.title='笔粗 · '+label+'，点击切换';
    size.setAttribute('aria-label',size.title);
  }
  function resizeBox(large) {
    dialog.classList.toggle('we-large',large);
    const expand=button('expand');
    expand.title=large?'查看整张':'放大书写';
    expand.setAttribute('aria-label',expand.title);
    expand.setAttribute('aria-pressed',String(large));
    expand.innerHTML=icon(large?'fit':'expand');
  }
  function choose(id) {
    shape=id;
    for (const b of shapeButtons) b.setAttribute('aria-pressed',String(b.dataset.shape===id));
    drawPaper(paper,shape);
    Object.assign(box.style,inkBox(shape));
    resizeBox(false);
  }
  function open(note=null) {
    if (!initialized) initialize();
    dialog.classList.toggle('we-preview',!!note);
    q('h2').textContent=note?'墙上的便签':'手写便签';
    paper.setAttribute('aria-label',note?'手绘便签':'便签纸');
    message();
    if (note) {
      resizeBox(false);
      drawPaper(paper,note.shape,note.ink);
    } else {
      choose(shape);
      brush();
    }
    if (!dialog.open) dialog.showModal();
    else button('close').focus({preventScroll:true});
    dialog.scrollTop=0;
  }
  function close() {
    dialog.close();
  }
  async function post() {
    if (busy || button('post').disabled) return;
    const strokes=pad.getStrokes();
    // Erased marks belong to the editable draft only.
    const visible=strokes.some(s=>s.eraser) ? visibleInk(strokes) : strokes;
    if (visible?.length===0) return message('先写几笔，再贴到墙上。');
    const ink=encodeInk(visible,INK_LIMIT);
    if (!ink) return message('笔迹太多，请撤销几笔再试。');
    busy=true;
    q('.we-layout').inert=true;
    button('post').querySelector('b').textContent='正在贴…';
    message();
    try {
      await onPost({shape,ink});
      pad.load([]);
    } catch (error) {
      message(error?.message || '暂时没贴上，画稿已保留。');
    } finally {
      busy=false;
      q('.we-layout').inert=false;
      button('post').querySelector('b').textContent='贴到墙上';
    }
  }
  const actions = {
    close:onClose, write:()=>open(), post,
    undo:pad.undo, redo:pad.redo, clear:pad.clear,
    width:()=>{ width=(width+1)%widths.length; eraser=false; brush(); },
    erase:()=>{ eraser=!eraser; brush(); },
    expand:()=>resizeBox(!dialog.classList.contains('we-large'))
  };
  dialog.addEventListener('click', e=>{
    if (busy) return;
    if (e.target===dialog) return onClose();
    const b=e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.shape) { choose(b.dataset.shape); save(); }
    else if (b.dataset.ink!==undefined) { hue=+b.dataset.ink; eraser=false; brush(); }
    else actions[b.dataset.tool]?.();
  });
  dialog.addEventListener('cancel', e=>{ e.preventDefault(); if (!busy) onClose(); });
  for (const type of ['keydown','keyup','wheel','touchstart','touchmove']) {
    dialog.addEventListener(type, e=>e.stopPropagation());
  }
  return {open,close};
}
