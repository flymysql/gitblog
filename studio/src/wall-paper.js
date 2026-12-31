import {decodeInk} from '../../assets/js/ink-codec.js';
import {drawStrokes} from '../../assets/js/ink-pad.js';

export const shapes={square:'方贴',heart:'爱心',cloud:'云朵',ticket:'票根'};
// The same safe writing rectangle is used by the live editor, the wall mesh
// and the enlarged note. Never crop handwriting when changing paper.
const papers={
  square:{
    box:[120,161,660],color:'#ffeb9d',edge:'#f4cf6e',
    path:'M90 24 H810 Q824 24 824 38 V684 L731 776 H90 Q76 776 76 762 V38 Q76 24 90 24 Z'
  },
  heart:{
    box:[181,160,538],color:'#ffbcb6',edge:'#eb7979',
    path:'M450 774 C359 680 22 497 22 273 C22 26 297 -58 450 139 C603 -58 878 26 878 273 C878 497 541 680 450 774 Z'
  },
  cloud:{
    box:[150,197,600],color:'#cfecfe',edge:'#90c5eb',
    path:'M159 645 C-3 635 -24 391 100 344 C55 149 235 68 331 128 C431 -33 671 34 677 176 C784 132 877 266 849 375 C955 554 782 677 701 634 C635 755 490 766 407 689 C309 805 163 751 159 645 Z'
  },
  ticket:{
    box:[103,171,694],color:'#c4e8ca',edge:'#8dc1a1',
    path:'M65 70 H835 Q835 115 880 115 V352 A48 48 0 0 0 880 448 V685 Q835 685 835 730 H65 Q65 685 20 685 V448 A48 48 0 0 0 20 352 V115 Q65 115 65 70 Z'
  }
};
export function inkBox(shape){
  const [x,y,w]=papers[shape].box;
  return {left:x/9+'%',top:y/8+'%',width:w/9+'%'};
}

export function drawPaper(canvas,shape,ink=null){
  canvas.width=900;canvas.height=800;
  const ctx=canvas.getContext('2d');
  const {box:[x,y,w],color,edge,path}=papers[shape];
  const paper=new Path2D(path);
  const gradient=ctx.createLinearGradient(180,24,300,795);
  for(const [at,c] of [[0,edge],[.14,color],[.8,color],[1,edge]])gradient.addColorStop(at,c);
  ctx.save();ctx.clip(paper);
  ctx.fillStyle=gradient;ctx.fillRect(0,0,900,800);
  ctx.lineWidth=4;ctx.strokeStyle='#fff9';ctx.stroke(paper);
  ctx.fillStyle='#fff5';
  for(let i=0;i<4100;i++)ctx.fillRect((i*433)%907,i*i%811,1.5,1.5);
  if(shape==='square'){
    ctx.fillStyle='#6e48151c';ctx.fillRect(0,0,900,77);
    ctx.fillStyle='#fff5cc';ctx.fill(new Path2D('M730 778 Q748 700 725 678 Q783 697 825 680 Z'));
  }else if(shape==='ticket'){
    ctx.strokeStyle='#375d5066';ctx.lineWidth=3;
    ctx.setLineDash([13,11]);ctx.strokeRect(0,131,900,526);
  }
  ctx.restore();
  if(ink){
    const strokes=decodeInk(ink);
    if(!strokes)return;
    ctx.save();ctx.translate(x,y);ctx.scale(w/600,w/600);
    ctx.beginPath();ctx.rect(0,0,600,400);ctx.clip();
    drawStrokes(ctx,strokes);
    ctx.restore();
  }
}
