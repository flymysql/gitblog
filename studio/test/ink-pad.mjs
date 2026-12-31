import test from 'node:test';
import assert from 'node:assert/strict';
import {createInkPad, drawStrokes} from '../../assets/js/ink-pad.js';

function recorder() {
  const calls = [];
  return {
    calls, hasInk:true, save(){}, restore(){}, beginPath(){}, moveTo(){}, arc(){},
    clearRect(){ calls.length = 0; },
    fill(){ calls.push(['dot', this.globalCompositeOperation, this.fillStyle, this.lineWidth]); },
    stroke(){ calls.push(['line', this.globalCompositeOperation, this.strokeStyle, this.lineWidth]); },
    quadraticCurveTo(...coords){ calls.push(['curve', ...coords]); },
    getImageData(){ return {data:[0,0,0,this.hasInk ? 255 : 0]}; },
    setTransform(scale){ this.scale = scale; }
  };
}

function setup() {
  const win = new EventTarget(), ctx = recorder(), canvas = new EventTarget(), states = [];
  win.devicePixelRatio = 3;
  win.ResizeObserver = class {
    observe() {}
    disconnect() { win.disconnected = true; }
  };
  let capture;
  Object.assign(canvas, {
    ownerDocument:{defaultView:win}, style:{touchAction:'auto'}, clientWidth:300,
    getBoundingClientRect:() => ({left:10, top:20, width:canvas.clientWidth, height:canvas.clientWidth * 2 / 3}),
    getContext:() => ctx,
    setPointerCapture:id => { capture = id; },
    hasPointerCapture:id => capture === id,
    releasePointerCapture:() => { capture = undefined; }
  });
  const pad = createInkPad(canvas, {onChange:s => states.push(s)});
  function send(type, x, y, props = {}) {
    canvas.dispatchEvent(Object.assign(new Event(type, {cancelable:true}), {
      pointerType:'touch', pointerId:1, isPrimary:true, clientX:x + 10, clientY:y + 20, button:0, ...props
    }));
  }
  function tap(x, y) { send('pointerdown', x, y); send('pointerup', x, y); }
  return {win, ctx, canvas, states, pad, send, tap};
}

test('touch, mouse and pen use logical paper positions, preserving taps and coalesced pen samples', () => {
  const {pad, canvas, send, tap, ctx} = setup();
  assert.equal(canvas.style.touchAction, 'none');
  assert.deepEqual([canvas.width, canvas.height, ctx.scale], [900,600,1.5]);
  tap(150,100);
  pad.setBrush({color:'#b63c32', width:6});
  send('pointerdown', 10, 10, {pointerType:'pen', pressure:.2});
  send('pointermove', 30, 50, {getCoalescedEvents:() => [
    {clientX:30,clientY:50,pressure:.4}, {clientX:40,clientY:70,pressure:.8}
  ]});
  send('pointerup', 40, 70, {pressure:0});
  send('pointerdown', 150, 90, {pointerType:'mouse'});
  send('pointerup', 310, -25);
  const marks = pad.getStrokes();
  assert.deepEqual(marks[0].points, [[300,200,.5]]);
  assert.deepEqual(marks[1], {
    color:'#b63c32', width:6, eraser:false, points:[[20,20,.2],[40,60,.4],[60,100,.8],[80,140,.8]]
  });
  assert.deepEqual(marks[2].points, [[300,180,.5],[600,0,.5]]);
  const replay = recorder();
  drawStrokes(replay, marks);
  assert.deepEqual(replay.calls, ctx.calls);
  const widths = ctx.calls.filter(c => c[0] === 'line').map(c => c[3]);
  assert.ok(widths[0] < widths[2]);
  assert.ok(ctx.calls.some(c => c[0] === 'curve' && c[3] === 50 && c[4] === 80));
});

test('eraser, reversible clear and redo share history without changing a saved snapshot', () => {
  const {pad, states, tap, ctx} = setup();
  pad.setBrush({eraser:true, width:24});
  tap(10,20);
  assert.deepEqual(pad.getStrokes(), []);
  pad.setBrush({eraser:false, width:4});
  tap(20,30);
  tap(150,40);
  const saved = pad.getStrokes();
  pad.setBrush({eraser:true, width:24});
  tap(20,30);
  assert.equal(ctx.calls.at(-1)[1], 'destination-out');
  pad.clear();
  assert.deepEqual(states.at(-1), {canUndo:true,canRedo:false,empty:true});
  pad.undo();
  assert.equal(pad.getStrokes().length, 3);
  pad.undo();
  assert.deepEqual(pad.getStrokes(), saved);
  pad.redo();
  pad.redo();
  assert.deepEqual(pad.getStrokes(), []);
  pad.undo();
  ctx.hasInk = false;
  tap(150,40);
  assert.equal(states.at(-1).empty, true);
  pad.undo();
  assert.equal(pad.getStrokes().length, 3);
  pad.load(saved);
  saved[0].points[0][0] = 0;
  assert.equal(pad.getStrokes()[0].points[0][0], 40);
  pad.undo();
  pad.setBrush({eraser:false});
  tap(10,10);
  assert.deepEqual(states.at(-1), {canUndo:true,canRedo:false,empty:false});
});

test('pinching, losing capture and cancelling do not add stray strokes or break the next tap', () => {
  const {send, tap, pad, win} = setup();
  send('pointerdown', 25, 20);
  send('pointerdown', 60, 50, {pointerId:2, isPrimary:false});
  send('pointerup', 40, 20);
  send('pointerup', 60, 50, {pointerId:2});
  for (const reason of ['pointercancel','lostpointercapture','blur']) {
    send('pointerdown', 40, 20);
    if (reason === 'blur') win.dispatchEvent(new Event(reason));
    else send(reason, 45, 30);
    send('pointerup', 50, 40);
  }
  assert.deepEqual(pad.getStrokes(), []);
  tap(45,60);
  send('pointerdown', 80, 90, {pointerType:'pen'});
  send('pointerdown', 50, 80, {pointerId:2});
  send('pointerup', 45, 85, {pointerId:2});
  send('pointerup', 100, 110, {pointerType:'pen'});
  assert.equal(pad.getStrokes().length, 2);
  assert.deepEqual(pad.getStrokes()[1].points, [[160,180,.5],[200,220,.5]]);
});

test('rotating redraws at the new density and destroy removes gesture handlers', () => {
  const {win, canvas, pad, tap, ctx} = setup();
  tap(150,100);
  const before = ctx.calls.slice();
  canvas.clientWidth = 700;
  win.dispatchEvent(new Event('resize'));
  assert.deepEqual([canvas.width, canvas.height, ctx.scale], [1800,1200,3]);
  assert.deepEqual(ctx.calls, before);
  tap(350,700 / 3);
  const marks = pad.getStrokes();
  assert.deepEqual(marks[0], marks[1]);
  pad.destroy();
  tap(20,20);
  assert.deepEqual(pad.getStrokes(), marks);
  assert.equal(canvas.style.touchAction, 'auto');
  assert.equal(win.disconnected, true);
});
