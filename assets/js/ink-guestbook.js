import { mountNotesComments } from './comments-embed.js';
import { INKS, decodeInk } from './ink-codec.js';
import { createInkPad, drawStrokes } from './ink-pad.js';
import { inkTitle, prepareDrawing, appendDrawing, readDrawing } from './ink-message.js';

const paper = '#fffcf2';
const draftKey = 'guestbook-ink-v1';
const draftLimit = 512*1024;

// The draft stays in this tab, including editable pen pressure and erasers.
// Only the separate public representation is flattened and compressed.
function validDraft(lines) {
  if(!Array.isArray(lines)||lines.length>1024)return false;
  const within=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max;
  let count=0;
  return lines.every(s=>INKS.includes(s?.color)&&Number.isInteger(s.width)&&
    s.width>=1&&s.width<=64&&typeof s.eraser==='boolean'&&
    Array.isArray(s.points)&&s.points.length&&(count+=s.points.length)<=32768&&
    s.points.every(p=>Array.isArray(p)&&p.length===3&&
      within(p[0],600)&&within(p[1],400)&&within(p[2],1)));
}

export function loadInkDraft(storage) {
  const raw=storage.getItem(draftKey);
  if(!raw)return [];
  if(raw.length>draftLimit)throw new Error('画稿过大');
  // Previously saved drafts were compact links without the #ink- prefix.
  const lines=raw.startsWith('[')?JSON.parse(raw):decodeInk(raw);
  if(!validDraft(lines))throw new Error('画稿格式无效');
  return lines;
}

export function saveInkDraft(storage,lines) {
  if(!validDraft(lines))throw new Error('无法暂存画稿');
  if(!lines.length)return storage.removeItem(draftKey);
  const raw=JSON.stringify(lines);
  if(raw.length>draftLimit)throw new Error('画稿过大');
  storage.setItem(draftKey,raw);
}

// Twikoo reads the text first and awaits a possible CAPTCHA before onSubmit.
// Bind that attempt to the precise attachment the visitor saw at Send time.
export function bindInkSend(host,field,current) {
  const selector='.tk-comments > .tk-submit .tk-send';
  let intent;
  function capture(input) {
    if(input)intent={input,caption:input.value,attachment:current()};
  }
  host.addEventListener('click',e=>{
    const send=e.target.closest(selector);
    if(send&&!send.disabled)capture(field());
  },true);
  host.addEventListener('keyup',e=>{
    if(e.key!=='Enter'||!(e.ctrlKey||e.metaKey)||e.target!==field())return;
    // Do not start a second verification when the first is still running.
    if(e.isComposing||host.querySelector(selector)?.disabled){e.stopPropagation();return}
    capture(e.target);
  },true);
  return payload=>{
    if(typeof payload.href==='string')payload.href=payload.href.replace(/#ink-.*$/,'');
    if(payload.pid||payload.rid)return false;
    const sent=intent;
    intent=null;
    if(!sent||!host.isConnected||sent.input!==field()||sent.attachment!==current()||
      sent.caption!==payload.markdown||sent.input.value!==sent.caption){
      throw new Error('留言或画稿已变化，请确认后再发送。');
    }
    return !!sent.attachment;
  };
}

const colors = ['墨绿','海蓝','朱红','琥珀','紫罗兰'];
const sizes = [4,8,16];
const paths = {
  pen:'M4 20l5-1L21 7l-4-4L5 15l-1 5Zm10-14 4 4M4 20h16',
  undo:'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
  redo:'m15 5 6 6-6 6m6-6H10a6 6 0 0 0-6 6v2',
  clear:'M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7',
  eraser:'m3 14 11-11 7 7-10 10H9l-6-6Zm5-5 7 7m-5 4h11',
  save:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  clip:'M8 12.5 15.5 5a3.5 3.5 0 0 1 5 5L10 20.5a5 5 0 0 1-7-7L14 2.5M8 12.5a1.6 1.6 0 0 0 2.3 2.3L18 7',
  fold:'m6 9 6 6 6-6'
};
const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
const tool = (name,title) => '<button type="button" data-action="'+name+'" title="'+title+'" aria-label="'+title+'">'+icon(name)+'</button>';

function picture(strokes, large=false) {
  const canvas=document.createElement('canvas'), k=large?2:1;
  canvas.width=600*k;
  canvas.height=400*k;
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',inkTitle);
  const ctx=canvas.getContext('2d');
  ctx.scale(k,k);
  drawStrokes(ctx,strokes);
  ctx.globalCompositeOperation='destination-over';
  ctx.fillStyle=paper;
  ctx.fillRect(0,0,600,400);
  return canvas;
}
function save(strokes) {
  const a=document.createElement('a');
  a.download='海边工作室-手绘留言.png';
  a.href=picture(strokes,true).toDataURL('image/png');
  a.click();
}

function showDrawing(link) {
  if(link.querySelector('canvas') || link.textContent.trim()!==inkTitle)return;
  const strokes=readDrawing(link.getAttribute('href'),location.origin);
  if(!strokes)return;
  link.classList.add('ink-art');
  link.target='_blank';
  link.rel='noopener noreferrer';
  link.replaceChildren(picture(strokes));
}
function openFragment(host) {
  const strokes=readDrawing(location.href,location.origin);
  if(!strokes)return;
  const figure=document.createElement('figure');
  figure.className='ink-shared';
  const caption=document.createElement('figcaption');
  caption.innerHTML='<strong>手绘留言</strong><button type="button">'+icon('save')+'保存图片</button>';
  caption.querySelector('button').onclick=()=>save(strokes);
  figure.append(caption,picture(strokes,true));
  host.before(figure);
}

function editor() {
  const box=document.createElement('section');
  box.setAttribute('aria-label','手写和绘画');
  box.className='ink';
  box.innerHTML=`
    <div class="ink-head">
      <button type="button" data-action="fold">${icon('pen')}手写与绘画${icon('fold')}</button>
      <div class="ink-history">
        ${tool('undo','撤销')}${tool('redo','重做')}${tool('clear','清空画板')}
      </div>
    </div>
    <div class="ink-body">
      <div class="ink-paper">
        <canvas aria-label="手写画板"></canvas>
        <div class="ink-guide" aria-hidden="true">
          <svg viewBox="0 0 100 26"><path d="M3 19C23 19 32 4 26 4S6 30 31 18c13-6 16-15 12-15S25 24 45 16s3 8 17 2c12-6 14-5 10-2s-4 5 4 2 12-8 14-12m-4 8 10-10"/></svg>
          在这里写字或画画
        </div>
      </div>
      <div class="ink-tools">
        <div class="ink-colors" role="group" aria-label="墨水颜色">
          ${INKS.map((color,i)=>'<button type="button" style="--pigment:'+color+'" data-color="'+i+'" aria-label="'+colors[i]+'" title="'+colors[i]+'"></button>').join('')}
        </div>
        <button type="button" data-action="width"><i></i><span></span></button>
        ${tool('eraser','橡皮擦')}
      </div>
      <div class="ink-actions">
        <button type="button" data-action="save">${icon('save')}保存图片</button>
        <button type="button" data-action="attach">${icon('clip')}附到留言</button>
      </div>
    </div>
    <div class="ink-result" hidden>
      <div class="ink-thumb"></div>
      <div><strong>已附画稿</strong><div>点下方「发送」发布</div>
      <button type="button" data-action="edit">继续画</button>
      <button type="button" data-action="remove">移除</button></div>
    </div>
    <p class="ink-status" role="status" hidden></p>`;
  return box;
}

export function mountGuestbook(host) {
  if(!mountNotesComments(host,{onSubmit:compose}))return;
  const box=editor();
  host.prepend(box);
  openFragment(host);
  const get=selector=>box.querySelector(selector);
  const button=key=>get('[data-action="'+key+'"]');
  const field=()=>host.querySelector('.tk-comments > .tk-submit textarea.tk-textarea__inner');
  const result=get('.ink-result'), status=get('.ink-status'), thumb=get('.ink-thumb');
  let attachment=null, art=null, pending=false, autoCaption=false;
  let restoring=true, draftWarning='';
  let hue=0, size=0, erasing=false;
  const pad=createInkPad(get('canvas'),{onChange:changed});
  const verify=bindInkSend(host,field,()=>attachment);

  function message(text='') {
    const note=[text,draftWarning].filter(Boolean).join(' ');
    if(status.textContent!==note)status.textContent=note;
    status.hidden=!note;
  }
  function changed({canUndo,canRedo,empty}) {
    button('undo').disabled=!canUndo;
    button('redo').disabled=!canRedo;
    for(const name of ['clear','save','attach','eraser'])button(name).disabled=empty;
    get('.ink-guide').hidden=!empty;
    if(empty&&erasing){erasing=false;brush()}
    if(!restoring){
      try {
        saveInkDraft(sessionStorage,empty?[]:pad.getStrokes());
        draftWarning='';
      }catch{
        draftWarning=empty?'无法清除本页暂存的画稿。':'最新笔迹未能暂存，请在离开前保存图片。';
      }
    }
    message();
  }
  function expand(open) {
    get('.ink-body').hidden=!open;
    get('.ink-history').hidden=!open;
    button('fold').setAttribute('aria-expanded',String(open));
    message();
  }
  function brush() {
    pad.setBrush({color:INKS[hue],width:erasing?30:sizes[size],eraser:erasing});
    for(const b of box.querySelectorAll('[data-color]')){
      b.setAttribute('aria-pressed',String(!erasing&&Number(b.dataset.color)===hue));
    }
    button('eraser').setAttribute('aria-pressed',String(erasing));
    const name=['细','中','粗'][size];
    button('width').querySelector('span').textContent=name;
    button('width').setAttribute('aria-label','笔粗 · '+name+'，点击切换');
    button('width').style.setProperty('--nib',[4,7,11][size]+'px');
  }

  function writeCaption(input,value) {
    input.value=value;
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function prepare(input,source=attachment) {
    const next=prepareDrawing(source,input.value,input.maxLength);
    if(art?.url!==next?.url){
      art=next;
      thumb.hidden=!art;
      if(art)thumb.replaceChildren(picture(art.strokes));
      else thumb.replaceChildren();
      result.querySelector('strong').textContent=art?'已附画稿':'画稿暂不可发送';
      result.querySelector('strong + div').textContent=art?'点下方「发送」发布':'请缩短文字或调整画稿';
    }
    message(art?'':'画稿和文字超出了留言长度。可以精简几笔、缩短文字，或保存图片。');
    return art;
  }
  function attach() {
    const input=field();
    if(!input){message('留言服务还没连接。可以先保存图片，稍后再试。');return}
    const snapshot=pad.getStrokes();
    if(!prepare(input,snapshot))return;
    if(!input.value.trim()){
      writeCaption(input,inkTitle);
      autoCaption=true;
    }
    pending=false;
    attachment=snapshot;
    result.hidden=false;
    box.classList.add('ink-attached');
    expand(false);
    box.scrollIntoView({block:'nearest'});
  }
  function detach(edit) {
    const input=field();
    attachment=art=null;
    thumb.replaceChildren();
    pending=false;
    if(autoCaption&&input?.value===inkTitle)writeCaption(input,'');
    autoCaption=false;
    result.hidden=true;
    box.classList.remove('ink-attached');
    expand(edit);
  }
  function compose(payload) {
    if(!verify(payload))return;
    if(!prepare(field()))throw new Error(status.textContent);
    appendDrawing(payload,art);
    pending=true;
  }

  const actions={
    fold:()=>expand(get('.ink-body').hidden),
    undo:pad.undo,redo:pad.redo,clear:pad.clear,
    eraser:()=>{erasing=!erasing;brush()},
    width:()=>{size=(size+1)%sizes.length;erasing=false;brush()},
    save:()=>save(pad.getStrokes()),attach,
    edit:()=>detach(true),remove:()=>detach(false)
  };
  box.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b)return;
    if(b.dataset.color!==undefined){hue=Number(b.dataset.color);erasing=false;brush()}
    else actions[b.dataset.action]?.();
  });
  host.addEventListener('input',e=>{
    if(e.target!==field()||!attachment)return;
    autoCaption=false;
    pending=false;
    prepare(e.target);
  });
  host.addEventListener('focusout',e=>{
    if(e.target===field()&&attachment&&!e.target.value.trim()){
      writeCaption(e.target,inkTitle);
      autoCaption=true;
    }
  });

  function sync() {
    const input=field();
    // Twikoo clears the editor on an accepted post. Keep the attachment
    // intact if validation, moderation transport or networking fails.
    if(pending&&input&&input.value===''){
      detach(false);
      pad.load([]);
    }
    for(const link of host.querySelectorAll('.tk-content a[href*="#ink-"], .tk-preview-container a[href*="#ink-"]')){
      showDrawing(link);
    }
    const preview=host.querySelector('.tk-comments > .tk-submit .tk-preview-container');
    const prior=preview?.querySelector(':scope > .ink-preview');
    if(prior&&prior.dataset.url!==art?.url)prior.remove();
    if(art&&preview&&prior?.dataset.url!==art.url){
      const image=picture(art.strokes);
      image.className='ink-preview';
      image.dataset.url=art.url;
      preview.append(image);
    }
  }
  const observer=new MutationObserver(sync);
  observer.observe(host,{childList:true,characterData:true,subtree:true});
  // The homepage swaps tab contents without navigating.
  const removal=new MutationObserver(()=>{
    if(host.isConnected)return;
    observer.disconnect();removal.disconnect();pad.destroy();
  });
  removal.observe(host.parentElement.parentElement,{childList:true,subtree:true});

  let draft=[];
  try{draft=loadInkDraft(sessionStorage)}catch{
    draftWarning='无法恢复本页草稿，离开前请保存图片。';
  }
  brush();
  pad.load(draft);
  restoring=false;
  expand(!location.hash.startsWith('#ink-')&&(draft.length>0||matchMedia('(max-width:720px),(pointer:coarse)').matches));
}
