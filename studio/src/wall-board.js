import * as T from 'three';
import {width,height,slotCenter,wallY,wallZ,arrange} from './wall-layout.js';
import {drawPaper} from './wall-paper.js';

function surface(w,h){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  return c.getContext('2d');
}
function printed(canvas){
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

// Mottled cork with a darker recess under the wooden rim.
function cork(){
  const w=2400,h=856,c=surface(w,h);
  c.fillStyle='#bf9367';c.fillRect(0,0,w,h);
  let state=417;
  const rand=()=>((state=Math.imul(16807,state)>>>0)/4294967296);
  for(const color of ['#fff0bb55','#61412d35','#361f1529','#eac49260']){
    c.fillStyle=color;
    for(let i=0;i<48000;i++)c.fillRect(rand()*w,rand()*h,.8+rand()*6,.6+rand()*3);
  }
  const shade=c.createLinearGradient(0,0,w,h);
  ['#ffe7b42b','#85472a12','#633e2338'].forEach((v,i)=>shade.addColorStop(i/2,v));
  c.fillStyle=shade;c.fillRect(0,0,w,h);
  c.shadowColor='#281505';c.shadowBlur=28;c.shadowOffsetY=8;
  c.strokeStyle='#64452d';c.lineWidth=18;c.strokeRect(-6,-6,w+12,h+12);
  c.shadowBlur=c.shadowOffsetY=0;
  c.lineWidth=2;c.setLineDash([7,9]);c.strokeStyle='#ffefd7ad';
  c.strokeRect(31,31,w-62,h-62);
  return printed(c.canvas);
}

function invitation(){
  const ctx=surface(900,800);
  ctx.fillStyle='#fff4d6';ctx.fillRect(16,103,868,616);
  ctx.strokeStyle='#ae7d56';ctx.lineWidth=3;ctx.strokeRect(38,124,824,572);
  ctx.textAlign='center';ctx.fillStyle='#2d4943';
  ctx.font='bold 102px "Songti SC","Noto Serif CJK SC",serif';
  ctx.fillText('贴张便签',450,423);
  ctx.font='46px "PingFang SC",sans-serif';
  ctx.fillText('点一下墙，写写画画',450,533);
  ctx.lineWidth=7;ctx.lineJoin=ctx.lineCap='round';
  ctx.strokeStyle='#587976';
  ctx.stroke(new Path2D('M380 217 L527 164 L490 292 L453 249 L426 280 L427 233 Z M427 233 L520 170 L452 249 L426 280'));
  ctx.setLineDash([10,15]);ctx.lineWidth=4;
  ctx.stroke(new Path2D('M135 245 C270 134 332 278 268 263 S290 159 377 212'));
  ctx.stroke(new Path2D('M296 620 H604'));
  return ctx.canvas;
}

// Illustrations on unused paper are always invitations to write, never posts.
const motifs={
  square:'M160 350 Q280 396 360 475 L705 175 L525 620 L403 481 L307 580 L322 420 L160 350 L705 175 M307 580 L360 475',
  cloud:'M210 418 Q310 372 410 418 T610 418 T732 418 M237 480 Q327 438 417 480 T597 480 L657 473 M316 540 Q390 518 471 547 T609 541 M331 383 A112 112 0 0 1 555 394 M439 217 V180 M605 282 L642 249 M271 275 L243 244',
  heart:'M287 329 L301 213 L391 276 Q455 264 510 279 L602 215 L609 338 C674 523 225 522 287 329 M342 351 Q363 330 385 352 M509 352 Q531 329 555 352 M423 374 Q448 409 473 374 M448 390 V406 Q418 439 390 411 M448 406 Q478 441 504 411 M305 374 L232 354 M303 396 L227 405 M588 375 L670 357 M592 408 L669 416',
  ticket:'M137 503 L350 270 L467 410 L570 318 L753 519 H137 Z M280 354 L342 340 L366 381 L403 344 M562 248 Q594 241 607 268 Q622 235 654 240 M442 207 Q477 201 492 230 Q507 193 541 202'
};
function sample(shape){
  const canvas=document.createElement('canvas');
  drawPaper(canvas,shape);
  const ctx=canvas.getContext('2d');
  ctx.strokeStyle='#304843cf';ctx.lineWidth=12;ctx.lineJoin=ctx.lineCap='round';
  ctx.stroke(new Path2D(motifs[shape]));
  return canvas;
}

export function createBoard(scene){
  const board=new T.Group();
  board.rotation.y=Math.PI;
  board.position.set(0,wallY,wallZ-.075);
  scene.add(board);
  function mesh(geometry,material,x,y,z,parent=board){
    const part=new T.Mesh(geometry,material);
    part.position.set(x,y,z);part.userData.spot='wall';parent.add(part);
    return part;
  }
  const wood=new T.MeshStandardMaterial({color:'#724529',roughness:.48});
  const bronze=new T.MeshStandardMaterial({color:'#d4a657',roughness:.37,metalness:.64});
  mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:cork(),color:0xe7d9ca}),0,0,0);
  for(const sign of [-1,1]){
    mesh(new T.BoxGeometry(width+.18,.09,.12),wood,0,(height+.09)*sign/2,0);
    mesh(new T.BoxGeometry(.09,height,.12),wood,(width+.09)*sign/2,0,0);
    mesh(new T.BoxGeometry(width+.11,.011,.012),bronze,0,(height+.04)*sign/2,.06);
    mesh(new T.BoxGeometry(.011,height+.04,.012),bronze,(width+.04)*sign/2,0,.06);
    for(const x of [-1,1])mesh(new T.SphereGeometry(.024,12,8),bronze,(width+.097)*x/2,(height+.09)*sign/2,.053);
  }
  const cards=new T.Group();
  board.add(cards);
  const sheet=new T.PlaneGeometry(1,8/9,12,12);
  const {position}=sheet.attributes;
  for(let i=0;i<position.count;i++){
    const u=position.getX(i),v=position.getY(i);
    position.setZ(i,.04*(.45-v)**2*(.52+u));
  }
  const pin=new T.SphereGeometry(.023,14,10);
  function attach(canvas,x,y,size,tilt,note){
    const c=surface(360,320);
    c.shadowColor='#211008aa';c.shadowBlur=8;c.shadowOffsetX=3;c.shadowOffsetY=6;
    c.drawImage(canvas,14,12,332,294);
    if(note?.pending){
      c.shadowBlur=c.shadowOffsetX=c.shadowOffsetY=0;
      c.fillStyle='#23483f';c.fillRect(114,267,132,40);
      c.fillStyle='#fff7dd';c.font='bold 22px sans-serif';c.fillText('等待公开',136,295);
    }
    const paper=mesh(sheet,new T.MeshBasicMaterial({map:printed(c.canvas),transparent:true,color:0xf7eee6}),x,y,.006,cards);
    paper.scale.setScalar(size);paper.rotation.z=tilt;
    const stud=mesh(pin,bronze,0,note?.shape==='heart'?.261:.289,.024,paper);
    paper.userData.note=stud.userData.note=note;
  }
  function show(notes){
    for(const card of [...cards.children]){
      cards.remove(card);card.material.map.dispose();card.material.dispose();
    }
    const placed=arrange(notes);
    // Make space for visitors' notes as soon as they occupy a sample's spot.
    if(placed.size<8){
      const centers=[...placed.keys()].map(slotCenter);
      function example(shape,x,y,size,tilt){
        if(centers.some(p=>Math.abs(p.x-x)<(size+.84)/2&&Math.abs(p.y-y)<(size+.9)*.435))return;
        attach(shape?sample(shape):invitation(),x,y,size,tilt);
      }
      example(null,0,.035,1.67,-.027);
      example('cloud',-1.52,.34,1.01,.13);
      example('heart',1.43,-.27,.97,-.14);
      example('square',-2.64,-.32,.85,-.105);
      example('ticket',2.61,.31,1.02,.12);
    }
    const canvas=document.createElement('canvas');
    for(const [i,note] of placed){
      drawPaper(canvas,note.shape,note.ink);
      const {x,y}=slotCenter(i);
      attach(canvas,x,y,.937,.094*Math.sin(41*i+4),note);
    }
  }
  show([]);
  return {show};
}
