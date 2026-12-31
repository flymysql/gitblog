import test from 'node:test';
import assert from 'node:assert/strict';
import { renderCommentText } from '../../assets/js/comment-ink-preview.js';
import { encodeInk, INKS } from '../../assets/js/ink-codec.js';
import { appendDrawing, prepareDrawing } from '../../assets/js/ink-message.js';

const mark = [{color:INKS[0], width:4, eraser:false, points:[[15,75,.5]]}];
const ink = encodeInk(mark, 950);
const note = shape => '[手写便签](/studio/#wall-v1.' + shape + '.12.' + ink + ')';
const message = markdown => {
  const payload = {markdown, comment:''};
  appendDrawing(payload, prepareDrawing(mark, markdown, 1000));
  return payload.markdown;
};

function render(term, text, available = true) {
  const dots = [];
  const ctx = {
    save(){}, restore(){}, clip(){}, stroke(){}, fill(){}, beginPath(){},
    fillRect(){}, strokeRect(){}, setLineDash(){}, translate(){}, scale(){}, rect(){},
    createLinearGradient(){return {addColorStop(){}}},
    arc(x,y){dots.push([x,y])}
  };
  const target = {
    ownerDocument:{createElement(tag){
      assert.equal(tag,'canvas');
      return {style:{},setAttribute(k,v){this[k]=v},getContext(){return available ? ctx : null}};
    }},
    append(node){this.canvas=node},
    set innerHTML(_){assert.fail('must not interpret comment HTML')}
  };
  renderCommentText(target,{term,text});
  return {...target, dots};
}

test('moderators can read each kind of note without visiting a public URL', t => {
  const original = globalThis.Path2D;
  globalThis.Path2D = class {};
  t.after(() => {if (original) globalThis.Path2D=original; else delete globalThis.Path2D});
  for (const shape of ['square','heart','cloud','ticket']) {
    const view = render('/studio/wall',note(shape));
    assert.equal(view.textContent,'');
    assert.match(view.canvas['aria-label'],/^手写便签/);
    assert.deepEqual(view.dots,[[15,75]]);
  }
});

test('guestbook attachments keep their entire caption as literal text', () => {
  for (const caption of ['', '<b>你好</b>\n第二行']) {
    const view = render('gitblog-notes-feed',message(caption));
    assert.equal(view.textContent,caption);
    assert.equal(view.canvas['aria-label'],'手绘留言');
    assert.deepEqual(view.dots,[[15,75]]);
  }
});

test('ordinary comments, wrong threads, invalid attachments and canvas failures keep the original text', () => {
  for (const [term,text,available] of [
    ['about',message('caption')],['/studio/wall',message('')],['about',note('heart')],
    ['/studio/wall',note('unknown')],['/studio/wall',note('cloud')+' extra'],
    ['gitblog-notes-feed','<img src=x onerror=bad()>'],
    ['gitblog-notes-feed',message('').replace('/notes.html','https://other.invalid/notes.html')],
    ['gitblog-notes-feed',message('').replace(ink,'broken')],
    ['gitblog-notes-feed',message('caption'),false]
  ]) {
    const view=render(term,text,available);
    assert.equal(view.textContent,text);
    assert.equal(view.canvas,undefined);
  }
});
