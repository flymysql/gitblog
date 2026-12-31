import { INKS } from './ink-codec.js';

const stride = 601, height = 401;

// Trace the same midpoint quadratics as ink-pad.js. Never export the
// original control points: they can lie well inside a subsequently erased
// area even when the curve passes outside it.
function trace(stroke, budget) {
  const {points} = stroke, line = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i], a = points[i-1] || p, b = points[i+1] || p;
    const steps = Math.max(1, Math.ceil(Math.max(
      Math.hypot(a[0]-p[0], a[1]-p[1]), Math.hypot(b[0]-p[0], b[1]-p[1]))));
    budget.left -= steps;
    if (budget.left < 0) return null;
    const pressure = ((a[2] ?? .5) + 2 * (p[2] ?? .5) + (b[2] ?? .5)) / 4;
    for (let j = i ? 1 : 0; j <= steps; j++) {
      const t = j / steps, u = (1-t)**2 / 2, v = t*t / 2;
      const x = Math.round(p[0] + u * (a[0]-p[0]) + v * (b[0]-p[0]));
      const y = Math.round(p[1] + u * (a[1]-p[1]) + v * (b[1]-p[1]));
      const prev = line.at(-1);
      if (!prev || x !== prev[0] || y !== prev[1]) line.push([x,y,pressure]);
    }
  }
  return line;
}

function cover(mask, [x,y,p], stroke) {
  // A small margin covers rounding at the edges of the eraser.
  const radius = stroke.eraser ? stroke.width/2 + 1 : stroke.width*(.35+1.3*p)/2;
  const top = Math.max(0, Math.ceil(y-radius)), bottom = Math.min(height-1, y+radius);
  for (let row = top; row <= bottom; row++) {
    const half = Math.floor(Math.sqrt(radius*radius - (row-y)**2));
    const offset = row * stride;
    mask.fill(1, offset + Math.max(0,x-half), offset + Math.min(stride,x+half+1));
  }
}

// Walk back through the layers. A covered run becomes a hard break, so
// subsequent path simplification cannot reconnect across a deleted word.
// Only the surviving ink goes into the message. Keep the editable source
// and the eraser paths exclusively in the local draft.
export function visibleInk(strokes) {
  if (!Array.isArray(strokes) || strokes.length > 256) return null;
  const mask = new Uint8Array(stride * height), result = [], budget = {left:90000};
  let count = 0;
  for (let i = strokes.length-1; i >= 0; i--) {
    const s = strokes[i];
    if (!INKS.includes(s?.color) || !Number.isFinite(s.width) || s.width < 1 || s.width > 64 ||
        !Array.isArray(s.points) || !s.points.length || s.points.length > 4096 ||
        (count += s.points.length) > 32768) return null;
    for (const p of s.points) {
      if (!Array.isArray(p) || !Number.isFinite(p[0]) || p[0]<0 || p[0]>600 ||
          !Number.isFinite(p[1]) || p[1]<0 || p[1]>400 ||
          (p[2] !== undefined && (!Number.isFinite(p[2]) || p[2]<0 || p[2]>1))) return null;
    }
    const line = trace(s, budget);
    if (!line) return null;
    if (!s.eraser) {
      let run = null;
      for (let j = 0; j < line.length; j++) {
        const p = line[j];
        if (mask[p[1]*stride+p[0]]) { run = null; continue; }
        if (!run) {
          if (result.length >= 256) return null;
          run = [];
          result.push({color:s.color, width:s.width, eraser:false, points:run});
        }
        const prev = run.at(-1), next = line[j+1];
        if (!prev || !next || mask[next[1]*stride+next[0]] ||
            (p[0]-prev[0])**2 + (p[1]-prev[1])**2 >= 9) run.push(p);
      }
    }
    if (i) for (const p of line) cover(mask,p,s);
  }
  return result.reverse();
}
