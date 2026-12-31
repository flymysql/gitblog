// All coordinates are local to a single UV region. No font or image downloads.
const cloth = [
  '#224947', '#843f34', '#465970', '#5a392c', '#d5c39c', '#33432f',
  '#613343', '#566d70', '#3a3543', '#8c593c', '#ddcfb2', '#233852',
  '#6d352c', '#375751', '#a98e67', '#4c4434', '#624a3d', '#343d4b',
];
const serif = 'Georgia, "Songti SC", STSong, "Noto Serif CJK SC", SimSun, "PingFang SC", serif';
const sans = '"Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Songti SC", sans-serif';
const roman = 'Georgia, "Times New Roman", serif';
const tau = 2 * Math.PI;

// Keep Latin words together and avoid opening a line with Chinese punctuation.
// Widths are measured once at 40px, then reused for each candidate point size.
function coverType(ctx, title, family, width, height) {
  ctx.font = '700 40px ' + family;
  const series = title.split(/\s+\|\s+/u);
  if (series.length === 2 && series.every(s => ctx.measureText(s).width <= width)) {
    return {size:40,lines:series,step:52};
  }
  const tokens = title.match(/[a-zA-Z0-9]+(?:[.+_/-][a-zA-Z0-9]+)*[+#]*|\s+|./gu) || [];
  const widths = tokens.map(s => ctx.measureText(s).width);
  for (let size = 43; size >= 17; size -= 2) {
    const lines = [];
    let line = '', used = 0;
    for (let i = 0; i < tokens.length; i++) {
      const word = tokens[i];
      if (line && used + widths[i] > width*40/size && !/^[？！。，、；：”）】….,:!?|]/.test(word)) {
        lines.push(line.trim());
        used = 0;
        line = '';
      }
      if (line || word.trim()) {
        used += widths[i];
        line += word;
      }
    }
    if (line.trim()) lines.push(line.trim());
    const step = size*1.29;
    if (lines.length*step <= height || size === 17) {
      const count = Math.max(1, Math.floor(height/step));
      if (lines.length > count) lines.splice(count-1, lines.length, lines[count-1] + '…');
      return {size,lines,step};
    }
  }
}

function bookSpine(ctx, title, family, ink, base, foil, variant) {
  const wide = variant === 2 || variant === 4;
  const limit = wide ? 422 : 442;
  const measure = t => ctx.measureText(t).width;
  ctx.font = '700 48px ' + family;
  // At shelf distance, keeping the type substantial matters more than squeezing
  // the last few words on the spine. The full title is on the front board.
  if (measure(title) > limit*48/22) {
    const chars = [...title];
    let lo = 1, hi = chars.length;
    while (lo+1 < hi) {
      const mid = (lo+hi)>>1;
      if (measure(chars.slice(0,mid).join('')+'…') <= limit*48/22) lo = mid;
      else hi = mid;
    }
    title = chars.slice(0,lo).join('').replace(/[\s，。；:：|、—-]+$/u,'') + '…';
  }
  const px = Math.max(29, Math.min(55, Math.floor(limit*49/Math.max(1,measure(title)))));
  const shade = ctx.createLinearGradient(0,0,0,112);
  ['#12090085','#fff2d610','#ffffff03','#170a0025','#110906a6'].forEach((c,i) => shade.addColorStop(i/4,c));
  ctx.fillStyle = shade;
  ctx.fillRect(0,0,512,112);
  for (const x of [18,494]) {
    ctx.save();
    ctx.translate(x,0);
    ctx.scale(x === 18 ? 1 : -1,1);
    ctx.fillStyle = '#1e0e0a51';
    ctx.fillRect(-3,0,17,112);
    ctx.fillStyle = foil;
    ctx.fillRect(0,8,3,96);
    ctx.fillRect(9,8,1.5,96);
    if (wide) {
      ctx.fillRect(14,13,6,86);
      ctx.fillStyle = base;
      ctx.fillRect(14,47,6,18);
    }
    ctx.restore();
  }
  ctx.font = '700 '+px+'px '+family;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1409068c';
  ctx.fillText(title,256,58,limit);
  ctx.fillStyle = ink;
  ctx.fillText(title,256,56,limit);
}

// Six engraved plates, with proportions and linework derived from the article.
function engraving(ctx, variant, seed, pen, accent) {
  const s = seed % 19;
  ctx.save();
  ctx.translate(201,329);
  ctx.strokeStyle = pen;
  ctx.fillStyle = accent;
  ctx.lineWidth = 1.4;
  function disc(x,y,r) {
    ctx.beginPath();
    ctx.arc(x,y,r,0,tau);
    ctx.fill();
  }
  if (variant === 0) {
    // Layers of a storage stack.
    const layers = 3 + s%3;
    for (let i=0; i<layers; i++) {
      const y = (i-(layers-1)/2)*23;
      ctx.beginPath();
      ctx.moveTo(-99,y);
      ctx.lineTo(0,y-38);
      ctx.lineTo(99,y);
      ctx.lineTo(0,y+38);
      ctx.closePath();
      ctx.stroke();
      if (i === 0) disc(0,y-3,7);
    }
  } else if (variant === 1) {
    // A network diagram on two offset rings.
    const n = 7 + s%6;
    const pts = Array.from({length:n}, (_,i) => {
      const a = tau*i/n + .18;
      return [107*Math.cos(a),78*Math.sin(a)];
    });
    ctx.beginPath();
    pts.forEach(([x,y],i) => {
      ctx.moveTo(x,y);
      ctx.lineTo(...pts[(i+1)%n]);
      ctx.lineTo(...pts[(i+3+s%3)%n]);
    });
    ctx.stroke();
    pts.forEach(([x,y],i) => disc(x,y,i%3 ? 4 : 7));
  } else if (variant === 2) {
    // A coastal woodcut, alternating ridgelines, low sun and tide.
    disc(-76+8*s,-43,26+s*.5);
    for (let row=0;row<15;row++) {
      ctx.beginPath();
      for (let j=-24; j<=24; j++) {
        const x = j*5;
        const y = row<6 ? -20+row*7-15*Math.sin(j*.19+s+row*.31)-4*Math.cos(j*.48+row*.22)
                         : 23+(row-6)*6+2.5*Math.sin(j*.41+row*.59);
        ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
  } else if (variant === 3) {
    // Compass rose.
    const n = 8+s%4*2;
    for (let i=0;i<n;i++) {
      ctx.rotate(tau/n);
      ctx.beginPath();
      ctx.moveTo(0,-77);
      ctx.quadraticCurveTo(39,-34,0,0);
      ctx.quadraticCurveTo(-39,-34,0,-77);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0,0,85,0,tau);
    ctx.stroke();
    disc(0,0,8);
  } else if (variant === 4) {
    // A set of interleaved orbital paths.
    for(let i=0;i<8;i++) {
      ctx.beginPath();
      ctx.ellipse(0,0,101-i*2,27+s,.145*i-.5,0,tau);
      ctx.stroke();
    }
    disc(-23,0,14);
    disc(63,-33,6);
  } else {
    // Hand-set parallel rules suggest the leaves of a book.
    for (let i=0;i<16;i++) {
      const y = i*6-47;
      ctx.beginPath();
      ctx.moveTo(-114,y);
      ctx.bezierCurveTo(-63,y-42,-25,y-9,0,y+9);
      ctx.bezierCurveTo(32,y-7,57,y-29-s,114,y);
      ctx.stroke();
    }
    disc(0,-64,9);
  }
  ctx.restore();
}

function bookCover(ctx, post, index, title, family, ink, base, foil, variant, seed) {
  const center = variant === 2 || variant === 3 || variant === 5;
  const paper = variant === 2 || variant === 4;
  const panel = paper ? '#f0e5c9' : base;
  const contrast = paper ? '#362d25' : ink;
  const frame = (x,y,w,h,c,t) => {
    ctx.strokeStyle = c;
    ctx.lineWidth = t;
    ctx.strokeRect(x,y,w,h);
  };
  const name = (s,x,y,style,c,align='left',length=302) => {
    ctx.fillStyle = c;
    ctx.font = style;
    ctx.textAlign = align;
    ctx.fillText(s,x,y,length);
  };
  const tag = post.tags?.[0] || '小红鸡';
  const number = String(index+1).padStart(2,'0');
  const date = String(post.date || '').slice(0,10).replaceAll('-','.');
  if (variant === 3 || variant === 0) {
    frame(34,17,333,478,foil,1.5);
    frame(40,23,321,466,foil,.8);
    for (const x of [40,361]) for (const y of [23,489]) {
      ctx.fillStyle = foil;
      ctx.fillRect(x-3,y-3,6,6);
    }
  } else if (paper) {
    ctx.fillStyle = '#1c0c0755';
    ctx.fillRect(42,32,318,200);
    ctx.fillStyle = panel;
    ctx.fillRect(40,29,318,200);
    frame(46,35,306,188,'#745733',1.2);
  } else if (variant === 1) {
    ctx.fillStyle = '#1410153a';
    ctx.fillRect(0,0,384,76);
  } else {
    frame(46,242,310,173,foil,1.3);
  }
  ctx.textBaseline = 'alphabetic';
  name(tag,56,65,'600 16px '+sans,contrast,'left',185);
  name('Nº  '+number,343,65,'600 18px '+roman,contrast,'right',82);
  ctx.fillStyle = paper ? '#8c7653' : foil;
  ctx.fillRect(56,78,287,1.5);
  const {size,lines,step} = coverType(ctx,title,family,281,132);
  ctx.textBaseline = 'middle';
  lines.forEach((str,i) => {
    const y = 150+(i-(lines.length-1)/2)*step;
    const x = center ? 200 : 56, align = center ? 'center' : 'left';
    const style = '700 '+size+'px '+family;
    name(str,x,y+1.5,style,paper ? '#fff7df' : '#16070077',align,285);
    name(str,x,y,style,contrast,align,285);
  });
  engraving(ctx,variant,seed,foil,ink);
  ctx.fillStyle = foil;
  ctx.fillRect(56,437,287,1.5);
  name('GitPull.cn',56,464,'bold 19px '+roman,ink);
  name(date,343,464,'500 15px '+roman,ink,'right',135);
  // A pressed hinge catches light at the left edge of the board.
  const joint = ctx.createLinearGradient(0,0,30,0);
  joint.addColorStop(0,'#1205027a');
  joint.addColorStop(.34,'#ffedc63a');
  joint.addColorStop(.62,'#240e0970');
  joint.addColorStop(.74,'#fff5d728');
  joint.addColorStop(1,'#ffedc600');
  ctx.fillStyle = joint;
  ctx.fillRect(0,0,30,512);
  frame(1,1,382,510,'#1c100d66',2);
}

// A pair of batched paths leaves a subtle woven surface without allocating or
// reading back a second canvas per book.
function linen(ctx, w, h) {
  ctx.lineWidth = .7;
  ctx.strokeStyle = '#ffffea18';
  ctx.beginPath();
  for (let x = 1; x < w; x += 3) {
    ctx.moveTo(x,0);
    ctx.lineTo(x,h);
  }
  ctx.stroke();
  ctx.strokeStyle = '#160a0618';
  ctx.beginPath();
  for (let y = 1; y < h; y += 3) {
    ctx.moveTo(0,y);
    ctx.lineTo(w,y);
  }
  ctx.stroke();
}

export function drawBinding(ctx, post, index, face) {
  const spine = face === 'spine';
  const w = spine ? 512 : 384, h = spine ? 112 : 512;
  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(0,0,w,h);
    ctx.clip();
    const title = String(post.title || post.urlKey || '').trim().replace(/\s+/gu,' ');
    const key = String(post.urlKey || title);
    let seed = index + 17;
    for (let i=0; i<key.length; i++) seed = (31*seed + key.charCodeAt(i)) >>> 0;
    const life = post.tags?.some(t => ['随想','海门回声','谙风','邻家酒肆'].includes(t));
    const variant = life ? [2,3,5][(index+Math.floor(index/3))%3] : [0,1,4,3,5,2][(index+Math.floor(index/6))%6];
    const color = (index+Math.floor(index/cloth.length)*5)%cloth.length;
    const light = color === 4 || color === 10 || color === 14;
    const base = cloth[color];
    const ink = light ? '#281f1a' : '#fff0ce';
    const foil = light ? '#614328' : '#e0bc78';
    const family = [1,4].includes(variant) ? sans : serif;
    ctx.fillStyle = base;
    ctx.fillRect(0,0,w,h);
    ctx.lineCap = ctx.lineJoin = 'round';
    if (spine) bookSpine(ctx,title,family,ink,base,foil,variant);
    else bookCover(ctx,post,index,title,family,ink,base,foil,variant,seed);
    linen(ctx,w,h);
  } finally {
    ctx.beginPath();
    ctx.restore();
  }
}
