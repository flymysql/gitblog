// Original surface artwork. Draw in logical units and oversample the small type.
const sans = '"Helvetica Neue", Arial, "PingFang SC", "Microsoft YaHei", "Heiti TC", "Songti SC", sans-serif';
const mono = 'Menlo, Consolas, "Liberation Mono", monospace';
const hand = '"Chalkboard SE", "Segoe Print", "Kaiti SC", KaiTi, cursive';
const serif = '"Songti SC", STSong, SimSun, Georgia, serif';

function paper(width, height, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.lineJoin = ctx.lineCap = 'round';
  let seed = 723;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  function fill(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function circle(x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function text(str, x, y, color, size, font = sans, weight = 500, align = 'left') {
    ctx.font = weight + ' ' + size + 'px ' + font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(str, x, y);
    return ctx.measureText(str).width;
  }
  function line(points, color, stroke = 1) {
    ctx.beginPath();
    points.forEach(([x,y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.strokeStyle = color;
    ctx.lineWidth = stroke;
    ctx.stroke();
  }
  function fade(x1, y1, x2, y2, colors) {
    const grad = ctx.createLinearGradient(x1, y1, x2, y2);
    colors.forEach((color, i) => grad.addColorStop(i / (colors.length - 1), color));
    return grad;
  }
  // Tiny repeating grain avoids an expensive readback of a full-size canvas.
  function grain(opacity, brushed = false) {
    const tile = document.createElement('canvas');
    tile.width = 181;
    tile.height = 151;
    const g = tile.getContext('2d');
    const pixels = g.createImageData(tile.width, tile.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const l = Math.round(255 * random());
      pixels.data.set([l, l, l, 255], i);
    }
    g.putImageData(pixels, 0, 0);
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.scale(brushed ? 40 : 1, 1);
    fill(0, 0, width, height, ctx.createPattern(tile, 'repeat'));
    ctx.restore();
  }
  return { canvas, ctx, fill, circle, text, line, fade, grain, random };
}

function screen(terminal) {
  const [w, h] = terminal ? [576, 1024] : [1280, 720];
  const { canvas, fill, text, circle, line, fade, random } = paper(w,h,1.25);
  const ink = '#e5ebf6', pale = '#93a7bd', blue = '#79dffc', green = '#9be5b5';
  const peach = '#ffc086', rose = '#ff92b3', violet = '#ceadff';
  const type = (str, x, y, color = ink, size = 19) => text(str, x, y, color, size, mono);
  fill(0, 0, w, h, '#101a2a');
  fill(0, 0, w, 46, '#243045');
  ['#ff7166','#f6bd4a','#61d486'].forEach((c,i) => circle(24 + i*22,23,6.5,c));
  text(terminal ? 'jimmy@studio   —   zsh' : 'cache.cc   —   gitpull', w/2, 30, ink, 17, mono, 500, 'center');
  if (terminal) {
    const cmd = (str,y) => { type('›',24,y,green,31); type(str,50,y,ink,22); };
    cmd('git status',95);
    type('On branch main',24,134,blue,21);
    type('Working tree clean',24,168,pale,20);
    cmd('cmake --build build -j8',232);
    const targets = ['runtime','client','allocator','transfer','storage','server','runner','unit_tests'];
    targets.forEach((target,i) => {
      const y = 276 + i*34;
      type('[' + String(Math.round((i+1)*12.5)).padStart(3) + '%]',24,y,blue);
      type('Built target',113,y,pale);
      type(target,273,y,ink);
    });
    line([[24,550],[548,550]],'#35445a');
    cmd('ctest --output-on-failure',602);
    ['index','transport','read','write','cache'].forEach((name,i) => {
      const y = 651 + i*35;
      type((i+1) + '/5',24,y,pale);
      type('test_' + name,84,y,ink);
      type('Passed',355,y,green);
      type('0.0'+[1,6,2,2,3][i]+'s',471,y,pale);
    });
    type('100% tests passed',24,854,green,24);
    type('0 failed out of 5',24,889,pale);
    cmd('',947);
    fill(50,926,12,25,peach);
  } else {
    fill(0,46,205,h,'#162235');
    type('EXPLORER',17,82,pale,16);
    const nodes = ['⌄ GITPULL','  › build','  › include','  ⌄ src','    cache.cc','    client.cc','    engine.cc','    server.cc','  › tests','  .gitignore','  README.md'];
    nodes.forEach((name,i) => {
      if (i === 4) fill(0,101 + i*35,205,35,'#2a4866');
      type(name,14,126 + i*35,i === 4 ? blue : ink,18);
    });
    line([[12,597],[192,597]],'#35445a');
    type('› OUTLINE',17,629,pale,16);
    type('› TIMELINE',17,665,pale,16);
    fill(205,46,w,48,'#1c2a40');
    fill(205,46,205,48,'#101a2a');
    fill(205,46,205,3,blue);
    type('C++',223,76,blue,17);
    type('cache.cc  ×',267,76,ink,18);
    type('client.cc',436,76,pale,18);
    type('src  ›  cache.cc  ›  Cache::Lookup',233,122,pale,16);
    const code = [
      [[rose,'#include '],[peach,'<optional>']],
      [[rose,'#include '],[peach,'"cache.h"']],
      [],
      [[pale,'// Reuse a shared prefix before prefill.']],
      [[blue,'std::optional<Block> '],[peach,'Cache::Lookup'],[ink,'(']],
      [[rose,'    const '],[blue,'Key& '],[ink,'key) {']],
      [[violet,'  auto '],[ink,'owner = ring_.'],[green,'Find'],[ink,'(key);']],
      [[rose,'  if '],[ink,'(!owner) '],[rose,'return '],[blue,'std::nullopt;']],
      [],
      [[violet,'  auto '],[ink,'block = owner->'],[green,'Read'],[ink,'(key);']],
      [[rose,'  if '],[ink,'(block) metrics_.'],[green,'Hit'],[ink,'();']],
      [[rose,'  return '],[ink,'block;']],
      [[ink,'}']]
    ];
    code.forEach((row,i) => {
      const y = 166 + i*36;
      if (i === 9) fill(205,y-26,w-320,36,'#1d304a');
      type(String(i+1).padStart(2),228,y,i === 9 ? ink : pale,18);
      let x = 282;
      for (const [c,s] of row) x += type(s,x,y,c,28);
      if (i === 9) fill(x+1,y-23,2,29,ink);
    });
    // A code minimap and two highlighted edits.
    fill(w-116,94,116,512,'#131e31');
    for (let i = 0; i < 58; i++) {
      if (i%11 === 2) continue;
      let x = w-105+(i%11 > 3 ? 9 : 0);
      for (const color of [violet,pale,blue,green]) {
        const length = 5 + random()*14;
        fill(x,110+i*5,length,2,color);
        x += length+3;
      }
    }
    fill(w-116,104,116,109,'#98bce62d');
    fill(266,187,3,38,green);
    fill(266,461,3,86,blue);
    fill(205,632,w-205,52,'#152235');
    type('✓  Build finished',228,664,green,18);
    type('C++20      UTF-8      Spaces: 2',w-373,664,pale,17);
  }
  fill(0,h-36,w,36,'#225884');
  type(terminal ? ' 1  zsh      2  logs' : ' main      gitpull / src',15,h-12,ink,17);
  type(terminal ? 'studio' : 'Ln 10, Col 34',w-(terminal ? 88 : 166),h-12,ink,17);
  fill(0,0,w,h,fade(w*.45,h,w,0,['#86b8f200','#86b8f206','#b3dfff28']));
  return canvas;
}

// A single reusable canvas for the physical monitor, allocated on first visit.
// The overlay carries the full description, so the monitor uses large type.
export function createDeskPrint() {
  const {canvas,ctx,fill,text,circle,line,fade}=paper(1280,720,1.25);
  const white='#edf4ff', muted='#abbad1', blue='#78bdff', green='#7ee2a4';
  const stats=new Intl.NumberFormat('en',{notation:'compact'});
  function fit(value,width){
    const chars=Array.from(value);
    if(ctx.measureText(value).width<=width)return value;
    while(chars.length&&ctx.measureText(chars.join('')+'…').width>width)chars.pop();
    return chars.join('')+'…';
  }
  function summary(value){
    ctx.font='500 42px '+sans;
    let row='', y=341;
    // Keep English words intact, splitting only words wider than the panel.
    for(const word of value.replace(/\s+/g,' ').match(/[a-zA-Z0-9_.-]+|./gu)||[]){
      const parts=ctx.measureText(word).width>1150?Array.from(word):[word];
      for(const part of parts){
        if(ctx.measureText(row+part).width>1150){
          if(y===521){text(fit(row.trimEnd()+'…',1150),58,y,white,42);return}
          text(row,58,y,white,42);row='';y+=60;
        }
        row+=row?part:part.trimStart();
      }
    }
    text(row,58,y,white,42);
  }
  function language(name,x,y){
    if(!name)return;
    const colors={JavaScript:'#f1e05a',Python:'#5eabeb',HTML:'#ff7f64','C++':'#f58abb',Java:'#d79c64'};
    circle(x,y-12,12,colors[name]||green);
    ctx.font='500 34px '+sans;
    text(fit(name,235),x+26,y,muted,34);
  }
  function draw(repos,selected){
    fill(0,0,1280,720,'#0d141e');
    fill(0,0,1280,69,'#222e41');
    ['#ff7166','#f6bd4a','#61d486'].forEach((c,i)=>circle(35+i*32,34,10,c));
    text('github.com/flymysql',640,45,muted,30,mono,500,'center');
    fill(0,69,1280,178,'#131e2d');
    line([[66,133],[66,187],[111,161],[111,122]],green,7);
    for(const [x,y] of [[66,132],[66,187],[111,122]]){
      circle(x,y,12,green);circle(x,y,5,'#131e2d');
    }
    ctx.font='700 62px '+sans;
    text(fit('flymysql / '+(selected?.name||'Repositories'),1075),150,177,white,62,sans,700);
    fill(0,246,1280,2,'#354458');fill(52,242,178,7,'#ff9973');
    if(selected){
      summary(selected.description||'github.com/flymysql/'+selected.name);
      fill(58,574,1164,2,'#354458');
      language(selected.language,72,655);
      text('★ '+stats.format(selected.stars),368,655,'#ffda80',40);
      text(stats.format(selected.forks)+' forks',603,655,white,38);
      text(selected.updated_at.slice(0,10),1220,655,muted,35,mono,500,'right');
    }else{
      text('Recently updated',58,314,muted,32,sans,600);
      text(repos.length+' public',1220,314,muted,32,mono,500,'right');
      repos.slice(0,3).forEach((repo,i)=>{
        const y=408+i*116;
        ctx.font='600 46px '+sans;
        text(fit(repo.name,630),58,y,blue,46,sans,600);
        language(repo.language,734,y);
        text('★ '+stats.format(repo.stars),1220,y,'#ffda80',38,sans,500,'right');
        if(i<2)fill(58,y+43,1164,2,'#303d51');
      });
    }
    fill(0,0,1280,720,fade(500,720,1280,0,['#86b8f200','#86b8f206','#b3dfff24']));
  }
  return {canvas,draw};
}

function plate(mail) {
  const w = mail ? 1024 : 1536, h = mail ? 256 : 192;
  const { canvas, ctx, fill, line, text, circle, fade, grain, random } = paper(w,h,1);
  const base = mail ? ['#956c37','#e0bd7c','#b88c54','#e5c58b','#a0773d']
                    : ['#15191b','#343a3b','#242828','#101419'];
  fill(0,0,w,h,fade(0,0,w,h,base));
  grain(.14,true);
  const ink = mail ? '#362913' : '#efede1';
  ctx.strokeStyle = mail ? '#765328' : '#92958d';
  ctx.lineWidth = mail ? 3 : 2;
  ctx.strokeRect(15,15,w-30,h-30);
  for (const x of [50,w-50]) {
    const y = h/2;
    circle(x,y+1,15,'#0007');
    circle(x,y,13,fade(x-7,y-10,x+8,y+12,mail ? ['#e1c07d','#957240'] : ['#a6aaa9','#484e4d']));
    line([[x-7,y+5],[x+7,y-5]],'#2b241a',4);
  }
  if (mail) {
    line([[177,84],[315,84],[315,173],[177,173],[177,84],[246,136],[315,84]],ink,9);
    line([[178,171],[223,128]],ink,7);
    line([[314,171],[270,128]],ink,7);
    fill(365,68,2,120,'#6f542c');
    ctx.shadowColor = '#ffdf9baa';
    ctx.shadowOffsetY = 2;
    text('留 言 簿',424,173,ink,128,serif,700);
  } else {
    for (let i=0;i<3;i++) {
      const y=52+i*34;
      line([[111,y],[160,y+13],[209,y]],'#8bd3bf',12);
    }
    text('UltraCache',247,137,ink,116,sans,700);
    fill(900,46,2,100,'#8e9996');
    text('KV NODE',952,123,'#cadad6',74,mono,600);
    for (let x=1320; x<1439;) {
      const t = 2+Math.floor(random()*6);
      fill(x,63,t,67,'#bdc7c4');
      x += t+2+Math.floor(random()*4);
    }
  }
  grain(.043);
  return canvas;
}

function calendar() {
  const { canvas, fill, text, line, circle, grain } = paper(600,420,1);
  const today = new Date(), month = today.getMonth(), year = today.getFullYear();
  const start = new Date(year,month,1).getDay();
  const days = new Date(year,month+1,0).getDate();
  const red = '#a53526', ink = '#292a27';
  fill(0,0,600,420,'#fcf5e5');
  fill(0,0,600,12,red);
  text(String(month+1).padStart(2,'0'),26,99,red,90,sans,750);
  text(today.toLocaleString('en-US',{month:'long'}).toUpperCase(),155,76,ink,31,mono,600);
  text(String(year),570,77,ink,40,mono,500,'right');
  line([[25,114],[575,114]],ink,2);
  [...'日一二三四五六'].forEach((label,i) => text(label,60+i*80,150,i%6 ? ink : red,23,sans,600,'center'));
  const rows = Math.ceil((start+days)/7);
  const rowHeight = 246/rows;
  for (let i=1;i<=days;i++) {
    const cell = start+i-1, col = cell%7;
    const x = 60+col*80, y = 165+rowHeight*(Math.floor(cell/7)+.5);
    const now = i === today.getDate();
    if (now) circle(x,y,Math.min(22,rowHeight*.47),red);
    text(String(i),x,y+10,now ? '#fffdf3' : col%6 ? ink : red,29,sans,600,'center');
  }
  grain(.035);
  return canvas;
}

function pinboard() {
  const { canvas, ctx, fill, text, circle, line, fade, grain, random } = paper(1376,1184,1);
  const white = '#f4f2df', aqua = '#99d7d1', yellow = '#f4d18b', coral = '#e69778';
  fill(0,0,1376,1184,fade(0,0,1140,1184,['#153c33','#254b3d','#123a33']));
  for (let i=0;i<12000;i++) {
    const x = random()*1376, y = random()*1184;
    line([[x,y],[x+random()*5-2,y+random()*3]],i%2 ? '#d5d9b716' : '#10211843',random()*2);
  }
  const chalk = (coords,col=white,weight=5) => {
    const points = [coords[0]];
    for(let i=1;i<coords.length;i++) {
      const [x,y] = coords[i-1], dx=coords[i][0]-x, dy=coords[i][1]-y;
      const n = Math.ceil(Math.hypot(dx,dy)/13);
      for(let j=1;j<=n;j++) points.push([x+dx*j/n+random()*2-1,y+dy*j/n+random()*2-1]);
    }
    line(points,col,weight);
    ctx.save();
    ctx.globalAlpha = .26;
    line(points.map(([x,y]) => [x+random()*5-2,y+random()*5-2]),col,weight+1);
    ctx.restore();
  };
  const label = (s,x,y,c=white,size=45,rotation=0) => {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(rotation);
    text(s,0,0,c,size,hand,500,'center');
    ctx.restore();
  };
  const pin = (x,y,c) => {
    circle(x+4,y+9,15,'#071d1666');
    circle(x,y,14,'#113025');
    circle(x,y,13,c);
    circle(x-3,y-4,5,'#ffffff70');
  };
  const arrow = (x,y,xx,yy,color) => {
    const a = Math.atan2(yy-y,xx-x);
    const tip = offset => [xx-Math.cos(a+offset)*24,yy-Math.sin(a+offset)*24];
    chalk([[x,y],[xx,yy]],color);
    chalk([tip(.52),[xx,yy],tip(-.52)],color);
  };
  const node = (x,y,w,h,s,col) => {
    chalk([[x,y],[x+w,y+1],[x+w-2,y+h],[x+1,y+h-2],[x,y]],col);
    label(s,x+w/2,y+h/2+15,col,46,-.012);
  };
  text('JIMMY / ENGINEERING NOTES',85,99,white,32,mono,600);
  chalk([[86,126],[1298,121]],'#b0cfb999',2);
  // The same folded paper plane as the blog mark.
  ctx.save();
  ctx.translate(213,163);
  ctx.scale(7.2,7.2);
  line([[3,14.8],[28,4],[21,28],[14.8,18.5],[3,14.8]],white,1.8);
  line([[28,4],[14.8,18.5],[13.1,25.8],[18.6,21.2]],white,1.8);
  ctx.restore();
  text('GitPull.cn',470,332,white,156,sans,700);
  label('KV cache',213,471,yellow,57,-.065);
  chalk([[92,501],[193,494],[338,488]],yellow,4);
  label('reuse the prefix',1010,476,aqua,41,-.072);
  chalk([[836,491],[888,487],[913,498],[936,514]],aqua,3);
  node(92,557,272,118,'Request',white);
  node(510,557,257,118,'Lookup',white);
  node(943,550,323,122,'Memory',aqua);
  arrow(375,618,491,618,white);
  arrow(783,616,925,610,aqua);
  label('hit',853,586,aqua,37,-.08);
  chalk([[638,688],[637,806]],coral,5);
  arrow(637,806,924,804,coral);
  label('miss',733,775,coral,36,-.04);
  node(942,746,323,115,'SSD',yellow);
  label('RDMA',240,823,yellow,45,-.072);
  chalk([[134,844],[247,842],[358,834]],yellow,3);
  chalk([[237,767],[237,741],[285,727],[508,717]],yellow,3);
  arrow(508,717,555,683,yellow);
  grain(.085);
  pin(1240,78,'#cf6a49');
  pin(1293,82,'#ecbf5a');
  pin(82,906,'#80b4ca');
  pin(604,942,'#dd704a');
  pin(1296,904,'#e2be56');
  return canvas;
}

function spineAtlas() {
  const { canvas, ctx, fill, text, line, fade, grain, random } = paper(2048,768,1);
  // One 128 px strip per binding. Keep the gold tooling away from UV seams.
  const books = [
    ['#593f31','算法导论','CLRS','leather'],
    ['#385457','The C++ Programming Language','STROUSTRUP','cloth'],
    ['#b3a185','唐诗三百首','蘅塘退士','label'],
    ['#773e3f','Computer Networks','TANENBAUM','leather'],
    ['#344639','数据库系统概念','SILBERSCHATZ','cloth'],
    ['#516477','Effective C++','MEYERS','label'],
    ['#45372e','史记','司马迁','leather'],
    ['#cabc9e','Design Patterns','GOF','cloth'],
    ['#724638','瓦尔登湖','梭罗','label'],
    ['#344c43','Distributed Systems','VAN STEEN','leather'],
    ['#8b7962','人间词话','王国维','cloth'],
    ['#444e60','The Mythical Man-Month','BROOKS','leather'],
    ['#6a3536','庄子','庄周','label'],
    ['#b8ab91','UNIX Network Programming','STEVENS','cloth'],
    ['#2e4544','宋词三百首','朱祖谋','leather'],
    ['#654d40','The C Programming Language','K & R','cloth'],
  ];
  const roman = 'Georgia, "Times New Roman", serif';
  const chinese = '"Songti SC", STSong, SimSun, "Noto Serif CJK SC", "PingFang SC", "Microsoft YaHei", serif';
  const weave = document.createElement('canvas');
  weave.width = weave.height = 24;
  const thread = weave.getContext('2d');
  for (let i = 0; i < 24; i += 3) {
    thread.fillStyle = '#ffe9c512';
    thread.fillRect(i,0,1,24);
    thread.fillStyle = '#170c0822';
    thread.fillRect(0,i,24,1);
  }
  const fabric = ctx.createPattern(weave,'repeat');
  books.forEach(([base,title,author,style],i) => {
    ctx.save();
    ctx.translate(i*128,0);
    ctx.beginPath();
    ctx.rect(0,0,128,768);
    ctx.clip();
    const leather = style === 'leather', label = style === 'label';
    const light = [2,7,10,13].includes(i);
    const gold = fade(9,0,119,10,['#b99458','#f7dfac','#d2aa68','#f9e5ba','#b58a48']);
    const foil = light ? '#422f26' : gold;
    const type = light ? '#382a22' : (leather ? gold : '#f2e4c9');
    fill(0,0,128,768,base);
    if (!leather) fill(0,0,128,768,fabric);
    // The dipped headcap, rolled edges and faint scuffs survive mipmapping.
    fill(0,0,128,768,fade(0,0,128,0,['#0c0604ad','#1005002b','#f7dac517','#fff1dc0f','#160b0614','#12070338','#0d0705b0']));
    for (const x of [6,119]) {
      fill(x,0,2,768,'#180b084d');
      fill(x+2,0,1,768,'#ffffeb35');
    }
    for (let n = 0; n < 100; n++) {
      const x = random()*128, y = random()*768;
      line([[x,y],[x+random()*7,y+random()*4]],'#ffe9c41a',.9);
    }
    function band(y) {
      fill(0,y-9,128,24,fade(0,y-9,0,y+15,['#1d0d0700','#ffe9bd33','#150b060d','#12080666','#170d0600']));
      fill(15,y-2,98,2,foil);
      fill(15,y+4,98,1,foil);
    }
    if (leather) {
      [34,105,599,705].forEach(band);
      fill(13,124,102,454,'#1a0c0d29');
      ctx.strokeStyle = gold;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(17,128,94,446);
    } else if (label) {
      fill(14,87,100,482,'#17090065');
      fill(15,84,98,482,light ? '#503733' : '#eee0bc');
      ctx.strokeStyle = light ? gold : '#624330';
      ctx.lineWidth = 2;
      ctx.strokeRect(21,90,86,470);
      ctx.lineWidth = 1;
      ctx.strokeRect(25,94,78,462);
      band(698);
    } else {
      fill(0,0,128,15,'#22170d4d');
      fill(15,90,98,4,foil);
      fill(15,97,98,1,foil);
      fill(0,595,128,82,light ? '#483b32' : '#120e092b');
    }
    const color = label ? (light ? gold : '#482e20') : type;
    // Blind deboss under the ink or gold leaf.
    function stamp(s,x,y,size,font,ink,weight=600) {
      text(s,x,y+1.6,'#170d08a6',size,font,weight,'center');
      text(s,x,y,ink,size,font,weight,'center');
    }
    const center = label ? 325 : 352;
    if (/[\u3400-\u9fff]/.test(title)) {
      const chars = [...title];
      const size = Math.min(label ? 54 : 66, Math.floor(402/chars.length));
      const step = Math.min(size*1.47,405/chars.length);
      chars.forEach((char,n) => stamp(char,64,center + size*.34 + (n-(chars.length-1)/2)*step,size,chinese,color));
    } else {
      ctx.save();
      ctx.translate(64,center);
      ctx.rotate(Math.PI/2);
      ctx.font = '600 48px '+roman;
      const size = Math.min(49,48*410/ctx.measureText(title).width);
      stamp(title,0,size*.34,size,roman,color);
      ctx.restore();
    }
    const local = /[\u3400-\u9fff]/.test(author);
    const font = local ? chinese : roman;
    ctx.font = '600 21px '+font;
    const size = Math.min(local ? 23 : 19,21*95/ctx.measureText(author).width);
    stamp(author,64,646,size,font,light && style==='cloth' ? '#ede0c3' : foil);
    const y = leather ? 71 : 51;
    line([[42,y],[64,y-12],[86,y],[64,y+12],[42,y]],foil,2);
    line([[55,y],[73,y]],foil,2);
    line([[64,y-6],[64,y+6]],foil,2);
    text('G · P',64,743,foil,16,roman,600,'center');
    fill(0,0,128,768,fade(0,0,0,768,['#150b0733','#ffffff00','#281a0c00','#21130b30']));
    ctx.restore();
  });
  grain(.078);
  return canvas;
}

export function printTexture(name) {
  switch (name) {
    case 'monitor': return screen(false);
    case 'terminal': return screen(true);
    case 'rackBadge': return plate(false);
    case 'pinboard': return pinboard();
    case 'calendar': return calendar();
    case 'mailplate': return plate(true);
    case 'spineAtlas': return spineAtlas();
    default: return null;
  }
}
