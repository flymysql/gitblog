import test from 'node:test';
import assert from 'node:assert/strict';
import { INKS, decodeInk } from '../../assets/js/ink-codec.js';
import { appendDrawing, inkTitle, prepareDrawing, readDrawing } from '../../assets/js/ink-message.js';

const origin = 'https://example.org';
const line = (points, color = INKS[0]) => ({color, width:4, eraser:false, points});
const erase = points => ({...line(points), width:30, eraser:true});

test('fully erased ink and eraser paths leave no record in the public URL', () => {
  const visible = line([[42,40,.5],[80,60,.5]]);
  const hidden = line([[100,209],[135,192],[173,206],[205,204]], INKS[1]);
  const mask = erase([[90,200],[220,200]]);
  assert.equal(prepareDrawing([hidden,mask], '', 1000), null);
  const a = prepareDrawing([visible,hidden,mask], '', 1000);
  const b = prepareDrawing([visible,erase([[100,200]])], '', 1000);
  assert.equal(a.url,b.url);
  const published = decodeInk(a.url.split('#ink-')[1]);
  assert.deepEqual(published,a.strokes);
  assert.equal(published.length,1);
  assert.equal(published[0].color,visible.color);
  assert.equal(published[0].eraser,false);
});

test('an eraser between input points splits a line and leaves later ink intact', () => {
  const strokes = [line([[0,200],[600,200]]),erase([[300,10],[300,390]]),line([[300,200]], INKS[3])];
  const before = structuredClone(strokes);
  for (const budget of [1000,85]) {
    const drawing = prepareDrawing(strokes,inkTitle,budget);
    const marks = readDrawing(drawing.url,origin);
    assert.equal(marks.length,3);
    assert.ok(marks.every(s => !s.eraser));
    assert.ok(marks.some(s => s.points.every(([x]) => x<285)));
    assert.ok(marks.some(s => s.points.every(([x]) => x>315)));
    assert.deepEqual(marks.at(-1),line([[300,200,.5]],INKS[3]));
  }
  assert.deepEqual(strokes,before);
});

test('typical mixed drawing and caption fit a 1000-character submission and never change replies', () => {
  const marks = Array.from({length:24}, (_,k) => line(Array.from({length:120}, (_,i) =>
    [45+i*.52+k%6*80,48+Math.floor(k/6)*70+Math.sin(i*.047)*32,.5]), INKS[k%5]));
  marks.push(erase([[280,0],[280,400]]));
  for (const caption of ['海边的晚风',inkTitle,'']) {
    const drawing = prepareDrawing(marks,caption,1000);
    const payload = {markdown:caption,comment:caption ? '<p>'+caption+'</p>' : ''};
    const reply = {...payload, pid:'parent'};
    appendDrawing(reply,drawing);
    assert.deepEqual(reply,{...payload,pid:'parent'});
    appendDrawing(payload,drawing);
    assert.ok(payload.markdown.length<=1000);
    assert.ok(payload.markdown.endsWith('['+inkTitle+']('+drawing.url+')'));
    assert.ok(payload.comment.includes('href="'+drawing.url+'"'));
    assert.deepEqual(readDrawing(origin+drawing.url,origin),drawing.strokes);
    assert.ok(drawing.strokes.every(s => !s.eraser));
  }
  assert.equal(prepareDrawing(marks,'a'.repeat(990),1000),null);
});

test('bad input, unsafe origins and overly complex paths fail closed', () => {
  const dot=line([[10,20]]), eraser=erase([[2,70]]);
  const {url}=prepareDrawing([dot],inkTitle,1000);
  for (const href of ['https://other.example'+url, '/index.html'+url.slice(11),
    url.replace('#','?q=a#'),url+'!',null]) assert.equal(readDrawing(href,origin),null);
  for (const source of [[null,eraser],[dot,erase([[NaN,1]])],[dot,erase([[10,-1]])],
    [dot,erase([])],[dot,erase(Array(4097).fill([3,4]))],
    [line(Array.from({length:300},(_,i)=>[600*(i%2),100])),eraser]]) {
    assert.equal(prepareDrawing(source,'',1000),null);
  }
});
