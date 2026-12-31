// Positions match the 82 keys in model/desk.py. Pairs are [shift, normal].
const rows = [
  ['Esc', ...Array.from({length: 12}, (_, n) => 'F' + (n + 1)), 'Prt', 'Del'],
  [['~', String.fromCharCode(96)], ['!', '1'], ['@', '2'], ['#', '3'], ['$', '4'],
    ['%', '5'], ['^', '6'], ['&', '7'], ['*', '8'], ['(', '9'], [')', '0'],
    ['_', '-'], ['+', '='], 'Backspace', 'Home'],
  ['Tab', ...'QWERTYUIOP', ['{', '['], ['}', ']'], ['|', String.fromCharCode(92)], 'PgUp'],
  ['Caps', ...'ASDFGHJKL', [':', ';'], ['"', "'"], 'Enter', 'PgDn'],
  ['Shift', ...'ZXCVBNM', ['<', ','], ['>', '.'], ['?', '/'], 'Shift', 'Up', 'End'],
  ['Ctrl', 'Super', 'Alt', 'Space', 'Fn', 'Ctrl', 'Left', 'Down', 'Right'],
];

const directions = {Left: Math.PI, Down: Math.PI / 2, Right: 0, Up: -Math.PI / 2};

// Browser use: keyAtlas(). For an offline render, pass node-canvas's createCanvas.
export function keyAtlas(createCanvas = () => document.createElement('canvas')) {
  const cell = 128;
  const canvas = createCanvas(cell * 16, cell * 6);
  canvas.width = cell * 16;
  canvas.height = cell * 6;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  function stroke(width, ...points) {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  }

  function type(label, x, y, size, maxWidth) {
    ctx.font = '700 ' + size + 'px "Helvetica Neue", Arial, sans-serif';
    const m = ctx.measureText(label);
    // Centre the ink itself, including punctuation above or below the baseline.
    const dy = Number.isFinite(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)
      ? (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
      : size * .34;
    ctx.fillText(label, x, y + dy, maxWidth);
  }

  function print(key, row, col) {
    const arrow = Object.hasOwn(directions, key);
    const wide = (row === 1 && col === 13) || (row === 2 && (col === 0 || col === 13))
      || (row === 3 && (col === 0 || col === 12))
      || (row === 4 && (col === 0 || col === 11)) || (row === 5 && col < 6);
    ctx.save();
    ctx.translate((col + .5) * cell, (row + .5) * cell);
    // Undo the wider UV projection of 1.25u and larger caps.
    if (wide) ctx.scale(1 / 1.45, 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = ctx.fillStyle = arrow ? '#fff3d7' : '#152121';

    if (Array.isArray(key)) {
      type(key[0], 0, -24, 36, 55);
      type(key[1], 0, 20, 44, 55);
    } else if (arrow) {
      ctx.rotate(directions[key]);
      stroke(8, -28, 0, 26, 0);
      stroke(8, 6, -20, 26, 0, 6, 20);
    } else if (key === 'Backspace') {
      stroke(6, -39, 0, -17, -19, 39, -19, 39, 19, -17, 19, -39, 0);
      stroke(5, 3, -8, 19, 8);
      stroke(5, 3, 8, 19, -8);
    } else if (key === 'Enter') {
      stroke(7, 37, -24, 37, 5, -35, 5);
      stroke(7, -17, -13, -35, 5, -17, 23);
    } else if (key === 'Shift') {
      stroke(6, 0, -29, 29, 1, 13, 1, 13, 24, -13, 24, -13, 1, -29, 1, 0, -29);
    } else if (key === 'Super') {
      for (const x of [-1, 1]) for (const y of [-1, 1]) {
        ctx.fillRect(x * 15 - 12, y * 15 - 12, 24, 24);
      }
    } else if (key === 'Space') {
      // The blog's folded paper plane, centred on the long cream space bar.
      ctx.strokeStyle = '#314c67';
      stroke(5, -33, -2, 30, -29, 13, 31, -3, 7, -33, -2);
      stroke(5, 30, -29, -3, 7, -7, 25, 6, 14);
    } else if (key.length === 1) {
      // Keep the legends clear of the tactile alignment bars on F and J.
      type(key, 0, -6, 60, 69);
    } else {
      type(key, 0, -2, wide ? 40 : key.length === 2 ? 39 : 33, wide ? 133 : 95);
    }
    ctx.restore();
  }
  rows.forEach((keys, row) => keys.forEach((key, col) => print(key, row, col)));
  return canvas;
}
