// Both the editor and previews draw on a transparent 600 × 400 surface.
// Composite the paper underneath afterwards so an eraser only removes ink.
const W = 600, H = 400;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const copy = strokes => strokes.map(s => ({...s, points: s.points.map(p => p.slice())}));

// Each quadratic joins the midpoints of two samples. As a sample arrives
// we can paint the preceding segment without repainting the whole drawing.
function segment(ctx, stroke, i, dot = false) {
  const {points, color, width, eraser} = stroke;
  const p = points[i], a = points[i - 1] || p, b = dot ? p : points[i + 1] || p;
  const pressure = ((a[2] ?? .5) + 2 * (p[2] ?? .5) + (b[2] ?? .5)) / 4;
  ctx.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
  ctx.lineWidth = eraser ? width : width * (.35 + 1.3 * pressure);
  ctx.beginPath();
  if (dot) {
    ctx.fillStyle = eraser ? '#000' : color;
    ctx.arc(p[0], p[1], ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = eraser ? '#000' : color;
    ctx.lineCap = 'round';
    ctx.moveTo((a[0] + p[0]) / 2, (a[1] + p[1]) / 2);
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + b[0]) / 2, (p[1] + b[1]) / 2);
    ctx.stroke();
  }
}

export function drawStrokes(ctx, strokes) {
  ctx.save();
  try {
    for (const stroke of strokes) {
      if (!stroke.points.length) continue;
      segment(ctx, stroke, 0, true);
      if (stroke.points.length === 1) continue;
      for (let i = 0; i < stroke.points.length; i++) segment(ctx, stroke, i);
    }
  } finally {
    ctx.restore();
  }
}

export function createInkPad(canvas, {onChange} = {}) {
  const ctx = canvas.getContext('2d');
  const win = canvas.ownerDocument.defaultView;
  const {touchAction, aspectRatio} = canvas.style;
  canvas.style.touchAction = 'none';
  canvas.style.aspectRatio = '3 / 2';
  const brush = {color:'#243e38', width:4, eraser:false};
  const past = [], future = [];
  let strokes = [], active = null, size = 0;

  function setBrush({color, width, eraser}) {
    if (/^#[a-f\d]{6}$/i.test(color)) brush.color = color;
    if (Number.isFinite(width)) brush.width = clamp(Math.round(width), 1, 64);
    if (typeof eraser === 'boolean') brush.eraser = eraser;
  }
  function notify() {
    onChange?.({canUndo:!!past.length, canRedo:!!future.length, empty:!strokes.length});
  }
  function repaint() {
    ctx.clearRect(0, 0, W, H);
    drawStrokes(ctx, strokes);
  }
  function cancel() {
    if (!active) return;
    const {id} = active;
    active = null;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    repaint();
  }
  function resize() {
    const pixels = canvas.clientWidth * (win.devicePixelRatio || 1);
    const width = clamp(Math.round(pixels / 3) * 3, W, W * 3);
    if (size === width) return;
    cancel();
    size = canvas.width = width;
    canvas.height = width * H / W;
    ctx.setTransform(width / W, 0, 0, width / W, 0, 0);
    repaint();
  }
  // A draw action stores one stroke. A clear action keeps the old array
  // so undo and redo never need to store or copy bitmap snapshots.
  function record(action) {
    past.push(action);
    if (past.length > 128) past.shift();
    future.length = 0;
    notify();
  }
  function clear() {
    cancel();
    if (!strokes.length) return;
    const before = strokes;
    strokes = [];
    repaint();
    record(before);
  }
  function undo() {
    cancel();
    if (!past.length) return;
    const action = past.pop();
    if (Array.isArray(action)) strokes = action;
    else strokes.pop();
    future.push(action);
    repaint();
    notify();
  }
  function redo() {
    cancel();
    if (!future.length) return;
    const action = future.pop();
    if (Array.isArray(action)) strokes = [];
    else strokes.push(action);
    past.push(action);
    repaint();
    notify();
  }
  function load(list) {
    cancel();
    strokes = copy(list);
    past.length = future.length = 0;
    past.push(...strokes.slice(-128));
    repaint();
    notify();
  }

  function sample(e, rect, last = false) {
    const {stroke, type} = active;
    const {points} = stroke, prev = points.at(-1);
    const x = clamp(Math.round((e.clientX - rect.left) * W / rect.width), 0, W);
    const y = clamp(Math.round((e.clientY - rect.top) * H / rect.height), 0, H);
    if (prev && x === prev[0] && y === prev[1]) return;
    // Pen up reports zero pressure even when lifted mid-stroke.
    const pressure = type === 'pen' && !last && e.pressure > 0
      ? Math.min(1, Math.round(e.pressure * 100) / 100) : prev?.[2] ?? .5;
    points.push([x, y, pressure]);
    if (points.length === 1) segment(ctx, stroke, 0, true);
    else segment(ctx, stroke, points.length - 2);
  }
  function down(e) {
    if (e.button !== 0) return;
    if (active) {
      // A stylus takes priority over the palm. A second finger cancels
      // the tentative mark left by the first during a pinch.
      if (active.type !== 'touch') return;
      cancel();
      if (e.pointerType !== 'pen') return;
    }
    if (e.isPrimary === false || (brush.eraser && !strokes.length)) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    active = {id:e.pointerId, type:e.pointerType, stroke:{...brush, points:[]}};
    sample(e, rect);
  }
  function move(e) {
    if (e.pointerId !== active?.id) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return cancel();
    const samples = e.getCoalescedEvents?.();
    if (samples?.length) for (const event of samples) sample(event, rect);
    else sample(e, rect);
  }
  function finish(e) {
    if (e.pointerId !== active?.id) return;
    const rect = canvas.getBoundingClientRect();
    if (e.type !== 'pointerup' || !rect.width || !rect.height) return cancel();
    sample(e, rect, true);
    const {stroke} = active;
    active = null;
    if (stroke.points.length > 1) segment(ctx, stroke, stroke.points.length - 1);
    if (stroke.eraser) {
      const {data} = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let i = 3;
      while (i < data.length && !data[i]) i += 4;
      if (i >= data.length) return clear();
    }
    strokes.push(stroke);
    record(stroke);
  }
  // Keep the studio's two-finger exit gesture outside this drawing area.
  const stop = e => e.stopPropagation();
  const listeners = {pointerdown:down, pointermove:move, pointerup:finish,
    pointercancel:finish, lostpointercapture:finish, touchstart:stop, touchmove:stop};
  for (const [name, fn] of Object.entries(listeners)) canvas.addEventListener(name, fn);
  const observer = new win.ResizeObserver(resize);
  observer.observe(canvas);
  win.addEventListener('resize', resize);
  win.addEventListener('blur', cancel);
  resize();
  function destroy() {
    cancel();
    observer.disconnect();
    win.removeEventListener('resize', resize);
    win.removeEventListener('blur', cancel);
    for (const [name, fn] of Object.entries(listeners)) canvas.removeEventListener(name, fn);
    Object.assign(canvas.style, {touchAction, aspectRatio});
  }
  return {setBrush, undo, redo, clear, getStrokes:() => copy(strokes), load, destroy};
}
