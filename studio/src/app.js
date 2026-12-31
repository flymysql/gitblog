import './app.css';
import {createProjectDesk} from './project-desk.js';
import {phoneHome as portrait,portraitFov,placeLabels} from './phone-layout.js';
import {createWalker} from './walker.js';
import {aisleX,desktopHome,fieldOfView,landscapeFov,retreatAim,shelfScale,shelfWalk,zoomControl} from './camera-controls.js';
import './library.css';
import * as T from 'three';
import {makeScene} from './scene.js';
import {createWall} from './wall.js';
import {wallZ} from './wall-layout.js';
import {createLetter} from './letter.js';
import {createExtras} from './extras.js';
import {createLibrary} from './library.js';
import {mountPaperHands} from './paper-hands.js';
import {roomGestures,pinchToLeave} from './shelf-gestures.js';
import {setupMusic} from './music.js';
import {createAnimals} from './animals.js';

const q=sel=>document.querySelector(sel);
const el=q('#studio'),canvas=q('canvas'),pins=q('.pins'),catalog=q('#catalog'),start=q('#start');
const base=new URL('../',location.href).href;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const {clamp,lerp,smootherstep}=T.MathUtils;
const vec=a=>new T.Vector3(...a);
const stops={
  desk:{label:'开源项目',pin:[1.09,1.34,-1.38],eye:[.51,1.61,.86],aim:[1.14,1.19,-1.38],fov:47},
  rack:{label:'机柜',title:'分布式存储',pin:[-2.73,1.32,-1.90],eye:[-2.36,1.51,.01],aim:[-2.69,1.23,-2.04],fov:51,filter:p=>p.tags.includes('分布式存储')||p.tags.includes('AI 基础设施')},
  window:{label:'海门回声',title:'窗外的故事',pin:[2.34,2.31,-3.34],eye:[1.97,1.82,-2.37],aim:[4.67,.37,-12],fov:49,filter:p=>p.tags.some(t=>['随想','邻家酒肆','海门回声'].includes(t))},
  books:{label:'文章书架',pin:[-4.16,1.69,1.83]},
  light:{label:'旧文',pin:[.08,1.6,-1.31],eye:[.5,1.56,.23],aim:[-.01,1.22,-1.33],fov:48,post:'20190101-2'},
  about:{label:'关于我',pin:[-1.67,2.33,-3.27],eye:[-1.08,1.7,-1.11],aim:[-1.28,1.92,-3.26],fov:48,post:'about'},
  tools:{label:'工具箱',pin:[2.26,1.01,-.92],eye:[3.21,1.54,.34],aim:[2.21,.91,-1.02],fov:47},
  wall:{label:'便签墙',pin:[0,3.14,5.43]},
  notes:{label:'留言板',pin:[-1.22,.827,1.01],eye:[-1.1,1.58,2.28],aim:[-1.28,.77,.9],fov:48}
};
const paper={eye:[.18,1.47,.02],aim:[-.123,.85,-1.033],fov:48};
const keys=new Set(),places=Object.keys(stops),dots=new Map(),named=k=>Object.hasOwn(stops,k);
const letter=createLetter({host:q('#letter'),base,onClose:back,onOutside:outside,onRead:key=>navigate('read/'+key),
  onPlace:key=>key==='home'?leave({home:true}):navigate(key)});
const extras=createExtras({host:q('#extras'),base,onWall:()=>leave({wall:true}),onClose:back,onOutside:outside,onFrame:frameGestures});
let renderer,scene,lighting,lift,letterCenter,library,desk,wall,posts=[],visible=[],prior=null,view='',anim=null;
let w=0,h=0,raf=0,last=0,active=true,loaded=false,selected='',epoch=0;
let afterFirstFrame,animals;
const camera=new T.PerspectiveCamera(46,1,.041,150);
const current=pose(desktopHome,0,0);
const ray=new T.Raycaster(),point=new T.Vector3();
let input;
const phone=matchMedia('(max-width:720px),(pointer:coarse),(max-height:500px) and (max-width:960px)');
const isNarrow=()=>w<=720&&h>500;
const front=()=>w/h<.86?portrait:desktopHome;
const snapshot=()=>({...current,eye:current.eye.clone(),aim:current.aim.clone()});
const postFor=key=>posts.find(p=>p.urlKey===key);
function pose(value,side=0,zoom=1,dim=0){
  return {eye:vec(value.eye),aim:vec(value.aim),fov:value.fov,side,dim,zoom,lift:0,lens:value.lens??1};
}
function schedule(){
  if(!raf&&active&&!document.hidden&&renderer)raf=requestAnimationFrame(tick);
}
function move(to,ms,done){
  stopWalking();input.clear();
  anim={from:snapshot(),to,time:performance.now(),ms:reduced.matches?0:ms,done};
  schedule();
}
const walker=createWalker(),stick=q('#stick'),action=q('#interact'),roam=q('#roam');
const alongShelf=shelfWalk(walker),lensControl=zoomControl();
const labels={wall:'写张便签',rack:'查看机柜',desk:'查看项目',window:'眺望海岸',notes:'翻开留言簿',tools:'打开工具箱',light:'点灯读旧文',letters:'拿起信封',about:'关于我'};
const axis={x:0,y:0,id:null};
let nearby='',roaming=false,walkBody,approach=null,exitTo=null;
const marker=new T.Mesh(new T.RingGeometry(.123,.15,48),new T.MeshBasicMaterial({
  color:0xffedb5,transparent:true,opacity:.95,depthWrite:false
}));
marker.rotation.x=-Math.PI/2;
marker.visible=false;
marker.raycast=()=>{};
function stopWalking(){
  input?.stop();alongShelf.cancel();walker.reset();resetStick();keys.clear();approach=null;marker.visible=false;
}
function freeCamera(){
  if(!anim)return;
  // Input may interrupt the trip away from a desk. Release any remaining
  // off-axis projection, lifted envelope or lamp state with the animation.
  anim=null;
  Object.assign(current,{side:0,dim:0,zoom:0,lift:0});
  current.eye.y=clamp(current.eye.y,1.55,1.73);
  schedule();
}
function startWalk(point,goal=null){
  freeCamera();stopWalking();
  const dest=walker.go(current.eye,point);
  if(!dest)return;
  lensControl.arm();
  approach=goal;
  marker.visible=!goal;
  marker.position.set(dest.x,.007,dest.z);
  schedule();
}
function stepBack(shelf=library.show()){
  if(approach?.retreat)return;
  freeCamera();stopWalking();lensControl.reset();
  const {eye,aim}=current;
  // The shelf controls can disappear when looking straight down.
  shelf ||= eye.x< -2.5&&eye.z>=-.19&&eye.z<=4.43&&aim.x<eye.x;
  const portraitScreen=!roaming&&isNarrow()&&w/h<.86;
  const point=walker.retreatPoint(eye,aim,{shelf,portrait:portraitScreen});
  const end=point&&walker.go(eye,point);
  approach={retreat:true,target:retreatAim(eye,aim,end||eye,shelf,portraitScreen?h:0)};
  library.hud(false);
  schedule();
}
function toShelf(book=null,take=false){
  const target=library.target(book);
  // At arm's length keep the player's exact pose, including yaw and zoom.
  if(take&&Math.hypot(target.x-current.eye.x,target.z-current.eye.z)<2.28){
    navigate('read/'+book.post.urlKey,false,book);
    return;
  }
  startWalk({x:aisleX,z:target.z},{target,book,take});
}
function takeBook(book){
  // Enter can arrive before the walk to a search result has finished.
  if(approach?.book===book){approach.take=true;return}
  toShelf(book,true);
}
function orient(target,dt){
  const v=current.aim.clone().sub(current.eye).normalize();
  const u=target.clone().sub(current.eye).normalize();
  const yaw=Math.atan2(v.x,-v.z),dyaw=Math.atan2(u.x,-u.z)-yaw;
  const a=reduced.matches?1:1-Math.exp(-dt*9);
  look(yaw+a*Math.atan2(Math.sin(dyaw),Math.cos(dyaw)),lerp(Math.asin(v.y),Math.asin(u.y),a));
  return v.dot(u)>.9998;
}
function setRoaming(value){
  roaming=value;el.classList.toggle('roam',value);
  roam.textContent=value?'退出漫游':'第一人称漫游';
  roam.setAttribute('aria-pressed',String(value));
  q('.hint').textContent=value&&w<721?'左手摇杆走动 · 右手滑动转身':'点地板走动 · WASD 移动 · E 互动';
  resetStick();schedule();
}
function resetStick(){
  axis.id=null;axis.x=axis.y=0;stick.firstChild.style.transform='';
}
function joystick(e){
  if(e.pointerId!==axis.id)return;
  const r=stick.getBoundingClientRect(),x=e.clientX-r.x-r.width/2,y=e.clientY-r.y-r.height/2;
  const scale=Math.max(39,Math.hypot(x,y));
  axis.x=x/scale;axis.y=-y/scale;
  stick.firstChild.style.transform='translate('+axis.x*36+'px,'+(-axis.y*36)+'px)';
  schedule();
}
function look(yaw,pitch){
  pitch=clamp(pitch,-1.49,1.21);
  current.aim.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(4).add(current.eye);
}
function locomotion(dt){
  if(keys.size||axis.id!==null||approach||wall.isOpen())input.stop();
  else input.step(dt);
  const k=n=>Number(keys.has(n));
  if(keys.has('ArrowRight')||keys.has('ArrowLeft')){
    const v=current.aim.clone().sub(current.eye).normalize();
    look(Math.atan2(v.x,-v.z)+(k('ArrowRight')-k('ArrowLeft'))*dt*1.94,Math.asin(v.y));
  }
  const forward=k('KeyW')+k('ArrowUp')-k('KeyS')-k('ArrowDown')+axis.y;
  const strafe=k('KeyD')-k('KeyA')+axis.x;
  if(strafe||forward||keys.size){
    if(approach?.retreat)walker.cancel();
    approach=null;
    lensControl.arm();
    alongShelf.cancel();
    library.highlight(null);
  }
  const moving=walker.step(current.eye,current.aim,strafe,forward,dt,reduced.matches);
  alongShelf.step(current.eye,current.aim,dt,reduced.matches);
  if(!walker.destination())marker.visible=false;
  if(approach?.retreat){
    current.lens=reduced.matches?.9:T.MathUtils.damp(current.lens,.9,9,dt);
  }
  if(approach&&orient(approach.target,dt)&&!moving){
    const {take,book,retreat}=approach;
    approach=null;
    if(retreat)current.lens=.9;
    if(take)navigate('read/'+book.post.urlKey,false,book);
  }
  if(moving||keys.size||axis.x||axis.y||approach||alongShelf.active())schedule();
}
function proximity(){
  const key=view||anim||approach?.retreat?'':walker.nearest(current.eye,current.aim);
  // Keep the search field live while following a search result along the wall.
  const following=!!approach?.book&&library.show();
  library.hud(!view&&!anim&&(key==='books'||following));
  if(nearby===key)return;
  nearby=key;
  action.hidden=!labels[key];
  action.lastChild.textContent=labels[key]||'';
}
function tick(t){
  raf=0;
  if(!active||document.hidden||!w||!h)return;
  const dt=clamp((t-last)*.001,0,.06);last=t;
  let finished;
  const petting=animals?.petting();
  el.classList.toggle('petting',!!petting);
  if(anim){
    const {from,to,time,ms,done}=anim;
    const u=ms?clamp((t-time)/ms,0,1):1,a=smootherstep(u,0,1);
    current.eye.lerpVectors(from.eye,to.eye,a);current.aim.lerpVectors(from.aim,to.aim,a);
    current.eye.y+=Math.sin(a*Math.PI)*(Math.min(from.eye.z,to.eye.z)<-1.9?.57:.185);
    for(const k of ['side','zoom','fov','dim','lift','lens'])current[k]=lerp(from[k],to[k],a);
    if(u===1){anim=null;finished=done}
  }else if(!view&&!petting)locomotion(dt);
  if(!petting)proximity();
  walkBody(current.eye,current.aim,!view&&!anim&&!petting,dt,reduced.matches);
  const ratio=w/h;
  const wide=ratio<.86?portraitFov(ratio,current.eye,current.aim):landscapeFov(ratio);
  const close=isNarrow()?clamp(360*Math.atan(Math.tan(current.fov*Math.PI/360)*1.72)/Math.PI,51,86):current.fov;
  camera.clearViewOffset();camera.aspect=ratio;camera.fov=lerp(roaming?clamp(75/Math.sqrt(ratio),53,74):wide,close,current.zoom);
  camera.fov=fieldOfView(camera.fov,current.lens,Math.max(94,camera.fov));
  camera.position.copy(current.eye);camera.lookAt(current.aim);
  if(current.side>0){
    const shift=current.side*(isNarrow()?(catalog.offsetHeight||h*.48)/2:((catalog.offsetWidth||w*.31)+16)/2);
    camera.setViewOffset(w,h,isNarrow()?0:shift,isNarrow()?shift:0,w,h);
  }
  camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
  wall.update(scene,camera);
  library?.animate(t,dt,camera);
  animals?.animate(dt,camera,!view&&!anim&&!wall.isOpen(),walker.destination());
  lift(current.lift);lighting(current.dim);renderer.render(scene,camera);
  if(!petting&&!view&&!roaming&&!library.show()&&!pins.hidden)positionPins();
  if(afterFirstFrame){
    start.hidden=true;
    performance.mark('studio-interactive');
    requestAnimationFrame(afterFirstFrame);
    afterFirstFrame=null;
  }
  if(finished)finished();
  if(anim||keys.size)schedule();
}
function resize(){
  input.stop();
  const prev=w/h;w=el.clientWidth;h=el.clientHeight;if(!w||!h)return;
  if(phone.matches){
    if(roaming)setRoaming(false);
    if(pins.hidden)togglePins();
  }
  q('#search-books').placeholder=w<376?'搜书':'搜索书名或标签';
  if((prev<.86)!==(w/h<.86)&&lensControl.atHome()&&!roaming&&!walker.destination()){
    // Rotate the overview and any saved return to it, even during the opening
    // animation. Leave a live reader and pending walks or retreats untouched.
    const home=pose(front(),0,0);
    animals?.place(w/h<.86);
    if(prior)prior=home;
    if(!view&&!anim?.done){Object.assign(current,home);anim=null}
  }
  renderer.setDrawingBufferSize(w,h,Math.min(devicePixelRatio||1,1.7,Math.sqrt(2440000/w/h)));schedule();
}
function project(pos){
  point.fromArray(pos).project(camera);
  return {x:Math.round((point.x+1)*w/2),y:Math.round((1-point.y)*h/2),z:point.z};
}
function setupPins(){
  for(const [key,info] of Object.entries(stops)){
    const button=document.createElement('button');
    button.setAttribute('aria-label',info.label);
    button.innerHTML='<i></i><span></span>';button.lastChild.textContent=info.label;
    button.dataset.go=key;pins.append(button);dots.set(key,button);
  }
}
function positionPins(){
  if(phone.matches){
    const points=new Map(places.map(key=>[key,{...project(stops[key].pin),label:stops[key].label}]));
    // In portrait only the leftmost pane of the window is in frame.
    const windowPin=points.get('window');
    if(windowPin.x>w-4||windowPin.x<4||windowPin.z>1){
      Object.assign(windowPin,project([-.09,2.29,-3.34]));
    }
    const labels=placeLabels(points,w,h);
    for(const [key,b] of dots){
      const p=labels.get(key);
      b.hidden=!p;
      if(!p)continue;
      const dx=p.x-p.cx,dy=p.y-p.cy;
      b.lastChild.hidden=false;
      b.style.flexDirection='';
      b.style.transform='translate('+p.cx+'px,'+p.cy+'px) translate(-50%,-50%)';
      b.style.setProperty('--dx',dx+'px');
      b.style.setProperty('--dy',dy+'px');
      b.style.setProperty('--arm',Math.hypot(dx,dy)+'px');
      b.style.setProperty('--angle',Math.atan2(dy,dx)+'rad');
    }
    return;
  }
  const boxes=[];
  for(const [name,b] of dots){
    const {x,y,z}=project(stops[name].pin);
    b.hidden=z<0||z>1||x<14||x>w-12||y<79||y>h-62;
    if(b.hidden)continue;
    const width=stops[name].label.length*13+50;
    const free=flip=>{
      const left=flip?x-width:x-9,right=flip?x+9:x+width;
      if(left<3||right>w-3||boxes.some(a=>a.left<right&&a.right>left&&Math.abs(a.y-y)<38))return false;
      boxes.push({left,right,y});return true;
    };
    const flip=!free(false);
    const short=flip&&!free(true);
    b.lastChild.hidden=short;
    b.style.flexDirection=flip?'row-reverse':'row';
    b.style.transform='translate('+x+'px,'+y+'px) translate('+(flip&&!short?'calc(-100% + 7px)':'-7px')+',-50%)';
  }
}
function pick(x,y){
  ray.setFromCamera({x:x/w*2-1,y:1-y/h*2},camera);
  const hit=ray.intersectObjects(scene.children,true).find(h=>h.object.visible&&h.object.material?.visible!==false);
  const obj=hit?.object,spot=obj?.userData.spot;
  const floor=obj?.material?.name==='floor'?hit.point:null;
  const plaster=obj?.material?.name==='plaster'&&Math.abs(hit.point.z-wallZ)<.01;
  const key=plaster?'wall':spot==='library'?'books':named(spot)||spot==='letters'?spot:'';
  return {book:library.bookFor(obj),key,floor,hit,animal:animals?.pick(hit,x,y,camera,w,h)};
}
function readLatest(){if(visible.length)navigate('read/'+visible[0].urlKey)}
function writeNote(pickResult){
  freeCamera();stopWalking();input.clear();
  wall.open(pickResult?.key==='wall'?pickResult.hit:null);
}
function enter(key){
  if(key==='wall'){writeNote();return}
  if(key==='letters'){readLatest();return}
  if(key==='books'){
    if(view)leave({shelf:true});
    else toShelf();
    return;
  }
  if(named(key))navigate(key);
}
function touchAnimal(name,x,y){
  if(name==='cat'&&!animals.petting()){
    freeCamera();stopWalking();library.hud(false);library.highlight(null);
  }
  canvas.title='';
  animals.touch(name,camera,x,y);
}
function interact(){
  if(animals?.petting()){animals.endPet();return}
  const hit=pick(w/2,h/2);
  if(hit.animal){touchAnimal(hit.animal,w/2,h/2);return}
  if(library.show()){
    const book=library.focused()||hit.book||library.nearest(ray);
    if(book)takeBook(book);
  }else if(nearby==='wall'){
    writeNote(hit);
  }else if(nearby)enter(nearby);
}
function outside(e){
  const {floor}=pick(e.clientX,e.clientY);
  leave(floor?{floor}:{home:true});
}
function tap(e){
  if(view){outside(e);return}
  const hit=pick(e.clientX,e.clientY);
  const {book,key,floor}=hit;
  if(animals?.petting()&&hit.animal!=='cat'){animals.endPet();return}
  if(hit.animal){touchAnimal(hit.animal,e.clientX,e.clientY);return}
  if(key==='wall'){writeNote(hit);return}
  if(book){takeBook(book);return}
  if(floor){startWalk(floor);return}
  if(key==='books'&&library.show()){leave({home:true});return}
  if(key){enter(key);return}
  leave({home:true});
}
function begin(contact,event){
  if(animals?.petting())return {petting:true,x:contact?.x||0,scale:0};
  const v=current.aim.clone().sub(current.eye).normalize();
  // Track along the entire wall while browsing, including the empty
  // margins. Shift or the walk stick keeps free look available in the aisle.
  const slide=!contact?.span&&library.show()&&!event?.shiftKey&&axis.id===null;
  const gain=event?.pointerType==='touch'&&!slide?1.15:1;
  return {yaw:Math.atan2(v.x,-v.z),pitch:Math.asin(v.y),z:alongShelf.origin(current.eye),slide,
    ...shelfScale(current.eye.x,w,h,camera.fov),
    scale:gain*2*Math.tan(camera.fov*Math.PI/360)/h};
}
function drag(start,dx,dy){
  if(start.petting||animals?.petting()){
    if(start.petting)animals?.stroke(((start.x+dx)/w-.28)/.43);
    return;
  }
  if(view)return;
  freeCamera();
  lensControl.arm();
  if(approach){approach=null;walker.cancel()}
  let yaw=start.yaw;
  if(start.slide){
    if(Math.abs(dx)>4||alongShelf.active()){
      marker.visible=false;
      alongShelf.drag(current.eye,start,dx);
    }
  }else{
    if(alongShelf.active()){alongShelf.cancel();walker.cancel()}
    yaw-=dx*start.scale;
  }
  library.highlight(null);
  look(yaw,start.pitch+dy*start.scale);
  schedule();
}
let wheelUntil=0,overlayZoom=1;
function leaveCloseUp(){
  if(view&&view!=='returning')leave({retreat:true});
}
// Input in the embedded tools and guestbook doesn't bubble to the room.
// Keep native scrolling and magnification unless the gesture zooms out.
function frameGestures(doc){
  pinchToLeave(doc.documentElement,leaveCloseUp,window);
  doc.addEventListener('wheel',e=>{
    if(e.ctrlKey&&e.deltaY>0&&window.visualViewport?.scale===1)wheel(e);
  },{passive:false});
}
function zoom(factor){
  if(animals?.petting()){animals.endPet();return}
  if(view){
    overlayZoom=Math.min(1,overlayZoom*factor);
    if(overlayZoom<.82)leaveCloseUp();
    return;
  }
  if(anim||approach?.retreat)return;
  const {lens,retreat}=lensControl.apply(current.lens,factor,front()===portrait);
  if(retreat){stepBack();return}
  current.lens=lens;
  schedule();
}
function wheel(e){
  input.stop();
  if(wall.isOpen())return;
  if(e.target.closest('.sl-sheet,.sx-surface,#catalog,input')&&
    !(e.ctrlKey&&e.deltaY>0&&window.visualViewport?.scale===1))return;
  e.preventDefault();
  const unit=e.deltaMode===1?16:e.deltaMode===2?h:1;
  const dx=e.deltaX*unit,dy=e.deltaY*unit;
  if(performance.now()<wheelUntil)return;
  if(library.show()&&!e.ctrlKey&&(Math.abs(dx)>Math.abs(dy)||e.shiftKey)){
    // A wheel delta is a viewport scroll, opposite to pointer travel.
    drag({...begin(),slide:true},-(dx||dy),0);
  }else zoom(Math.exp(-dy*(e.ctrlKey?.012:.00215)));
}
function hoverAt(e){
  if(view||anim)return;
  const {book,key,floor,animal}=pick(e.clientX,e.clientY);
  library.highlight(book);
  canvas.style.cursor=book||key||floor||animal?'pointer':'grab';
  const title=animal==='cat'?(animals.petting()?'拖动轻抚':'摸摸小白猫'):animal==='bird'?'听听鸟叫':'';
  if(canvas.title!==title)canvas.title=title;
}
function togglePins(){
  pins.hidden=!pins.hidden;
  q('#toggle').textContent=pins.hidden?'显示标记':'隐藏标记';
  q('#toggle').setAttribute('aria-pressed',String(!pins.hidden));schedule();
}
function events(){
  const turn=(start,dx,dy)=>drag({...start,slide:false},dx,dy);
  input=roomGestures(canvas,{begin,drag,turn,zoom,tap,hover:hoverAt,pins,activate:enter,schedule,reduced});
  // Also brake when a finger lands on a control outside the scene canvas.
  window.addEventListener('pointerdown',input.stop,true);
  for(const surface of [q('#letter'),q('#extras'),catalog]){
    pinchToLeave(surface,leaveCloseUp);
  }
  q('#step-back').onclick=()=>stepBack(true);
  q('nav').addEventListener('click',e=>{
    const dest=e.target.closest('[data-go]');
    if(dest)enter(dest.dataset.go);
  });
  q('#home').onclick=()=>leave({home:true});
  roam.onclick=()=>setRoaming(!roaming);
  action.onclick=interact;
  stick.onpointerdown=e=>{
    if(axis.id!=null||e.button!==0)return;
    axis.id=e.pointerId;stick.setPointerCapture(e.pointerId);joystick(e);
  };
  stick.onpointermove=joystick;
  stick.onlostpointercapture=stick.onpointercancel=stick.onpointerup=e=>{if(axis.id===e.pointerId)resetStick()};
  q('#toggle').onclick=togglePins;
  q('#browse').onclick=readLatest;
  q('[data-return]').onclick=back;
  q('#next').onclick=()=>navigate(places[(places.indexOf(selected)+1)%places.length],true);
  window.addEventListener('wheel',wheel,{passive:false});
  window.addEventListener('keydown',e=>{
    input.stop();
    if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||wall.isOpen()||letter.isOpen()||extras.isOpen())return;
    if(animals?.petting()){
      if(e.key==='Escape'||e.code==='KeyE'){animals.endPet();return}
      if(/^Arrow|^Key[WASD]$/.test(e.code))animals.endPet();
      else return;
    }
    if(library.keyboard(e))return;
    if(e.key==='Escape'&&view){if(view!=='returning')back();return}
    if(view)return;
    if(e.key==='Escape'&&library.show()){stepBack(true);return}
    if(e.key==='Escape'&&(roaming||walker.destination())){leave({home:true});return}
    if(e.code==='KeyE'&&!e.repeat){e.preventDefault();interact();return}
    if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){
      freeCamera();
      e.preventDefault();keys.add(e.code);schedule();
    }
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',()=>{keys.clear();resetStick();input.clear()});
  document.addEventListener('visibilitychange',()=>{keys.clear();input.clear();schedule()});
  window.addEventListener('popstate',()=>{
    wall.close();
    const path=location.hash.slice(1);
    if(path==='books')exitTo={shelf:true};
    const book=history.state?.fromShelf&&path.startsWith('read/')?library.forPost(postFor(path.slice(5))):null;
    route(path,book);
  });
  new ResizeObserver(resize).observe(el);
  new ResizeObserver(schedule).observe(catalog);
  new IntersectionObserver(([e])=>{active=e.isIntersecting;if(active)schedule();else input.clear()}).observe(el);
}
function list(key){
  const filtered=visible.filter(stops[key].filter);
  q('#count').textContent=filtered.length+' 篇';
  const entries=q('#entries');entries.replaceChildren();entries.scrollTop=0;
  for(const item of filtered){
    const b=document.createElement('button'),time=document.createElement('time');
    time.dateTime=item.date;time.textContent=item.date.slice(0,10).replaceAll('-','.');
    b.append(time,item.title);b.onclick=()=>navigate('read/'+item.urlKey);entries.append(b);
  }
  if(!filtered.length)entries.textContent='没有找到相关文章。';
}
function navigate(path,replace=false,book=null){
  if(!loaded||view===path)return;
  if(path==='books'){enter(path);return}
  if(path==='wall'){leave({wall:true});return}
  if(path.startsWith('read/')&&!postFor(path.slice(5)))return;
  const state={studio:true,depth:(history.state?.depth||0)+(replace?0:1),fromShelf:!!book};
  if(replace)history.replaceState(state,'','#'+path);
  else history.pushState(state,'','#'+path);
  route(path,book);
}
function back(){
  if(history.state?.studio&&history.state.depth){history.back();return}
  if(view.startsWith('desk/')){navigate('desk',true);return}
  history.replaceState(null,'',location.pathname+location.search);route('');
}
function leave(dest){
  if(exitTo)return;
  if(dest.home||dest.retreat)wheelUntil=performance.now()+650;
  if(!view){resume(dest);return}
  // A blank click leaves a whole chain of articles, including a parent list.
  exitTo=dest;
  if(history.state?.depth){history.go(-history.state.depth);return}
  route('');
}
const wallView={eye:[0,1.68,1.57],aim:[0,1.78,5.47],fov:52};
function resume(dest){
  prior=null;selected='';
  library.clear();
  if(dest.home){
    lensControl.home();setRoaming(false);move(pose(front(),0,0),760);
    return;
  }
  const start=()=>{
    if(dest.floor)startWalk(dest.floor);
    else if(dest.wall)startWalk(vec(wallView.eye),{target:vec(wallView.aim)});
    else if(dest.shelf)toShelf();
    else if(dest.retreat)stepBack(false);
  };
  if(current.zoom||current.side||current.lift){
    // Straighten up from a desk, then follow the floor point obtained with
    // the old camera projection. Do not teleport back to the room entrance.
    const upright=snapshot();
    upright.eye.y=1.63;
    Object.assign(upright,{side:0,zoom:0,dim:0,lift:0,lens:1});
    move(upright,420,start);
  }else start();
}
function route(path,book=null){
  animals?.endPet();
  const ticket=++epoch;
  const dest=exitTo;
  exitTo=null;overlayZoom=1;
  if(dest){
    history.replaceState(null,'',location.pathname+location.search);
    path='';
  }
  input.clear();stopWalking();
  if(path==='wall'||path.startsWith('wall-v1.')){
    history.replaceState(null,'',location.pathname+location.search);
    view='';prior=null;selected='';anim=null;
    desk.close();catalog.hidden=true;
    letter.close();extras.close();el.inert=false;el.classList.remove('in-hand');
    delete el.dataset.view;
    library.clear();setRoaming(false);lensControl.arm();
    Object.assign(current,pose(wallView,0,0));
    if(path!=='wall')wall.fromLink('#'+path);
    schedule();return;
  }
  const post=path.startsWith('read/')?postFor(path.slice(5)):null;
  const repoName=path.match(/^desk\/([\w.-]{1,100})$/)?.[1];
  const key=repoName?'desk':named(path)?path:'';
  const inDesk=catalog.hasAttribute('data-projects');
  if(inDesk&&key!=='desk')desk.close();
  if(!view&&(key||post))prior=snapshot();
  if(letter.isOpen()&&post){
    view=path;el.dataset.view=view;letter.open(post);return;
  }
  const closing=letter.isOpen();
  letter.close();extras.close();el.inert=false;el.classList.remove('in-hand');
  view=post||repoName?path:key;
  if(view)el.dataset.view=view;else delete el.dataset.view;
  if(key==='desk'){
    selected='desk';catalog.hidden=false;
    if(!inDesk){library.clear();move(pose(stops.desk,1),1050)}
    desk.open(repoName);
    return;
  }
  catalog.hidden=true;anim=null;
  if(!view){
    selected='';
    if(dest&&!(dest.retreat&&library.holding())){
      resume(dest);return;
    }
    if(library.holding()){
      // Finish replacing the book before backing away. Esc and the
      // ordinary return button keep the original stance.
      view='returning';el.dataset.view=view;
      library.putBack(()=>{
        if(ticket!==epoch)return;
        view='';delete el.dataset.view;prior=null;
        if(dest?.retreat)stepBack(true);
        else schedule();
      });
      return;
    }
    move(prior||pose(front(),0,0),closing?1000:820);
    prior=null;
    q('#browse').focus({preventScroll:true});
    return;
  }
  if(post&&book){
    library.pull(book,()=>{
      if(ticket!==epoch)return;
      el.classList.add('in-hand');
      letter.open(post,{x:w/2,y:h*.56});el.inert=true;
    });
    return;
  }
  library.clear();
  const place=post?paper:stops[key],reading=post||postFor(place.post);
  if(place.post&&!reading){leave({shelf:true});return}
  if(place.filter){
    const reuse=selected===key;
    selected=key;catalog.hidden=false;q('#catalog h2').textContent=place.title;
    if(!reuse)list(key);
    move(pose(place,1),1050);q('[data-return]').focus({preventScroll:true});return;
  }
  const dim=key==='light'?1:0;
  const arrive=()=>{
    if(ticket!==epoch)return;
    if(reading){
      move({...pose(paper,0,1,dim),lift:1},440,()=>{
        if(ticket!==epoch)return;
        el.classList.add('in-hand');
        letter.open(reading,project(letterCenter.toArray()));el.inert=true;
      });
    }else extras.open(key);
  };
  if(key==='light'||key==='about'){
    move(pose(place,0,1,dim),900,()=>{
      if(ticket===epoch)move(pose(paper,0,1,dim),760,arrive);
    });
  }else move(pose(place),post?850:990,arrive);
}
async function init(){
  setupMusic(q('#music'),STUDIO_MUSIC);
  const progress=q('#start progress'),status=q('#start [role=status]');
  function report(value){
    progress.value=value;
    const message=value===1?'正在准备房间…':'正在下载模型 · '+Math.floor(value*100)+'%';
    if(status.textContent!==message)status.textContent=message;
  }
  wall=createWall(schedule);
  const note=q('#early-note');
  note.hidden=false;
  note.onclick=()=>{
    if(loaded)route('wall');
    else history.replaceState(null,'','#wall');
    wall.open(null);
  };
  const world=await makeScene(canvas,schedule,report);
  ({scene,renderer,lighting,lift,letterCenter,walk:walkBody}=world);
  posts=JSON.parse(q('#shelf-index').textContent);
  visible=posts.filter(p=>!['about','welcome'].includes(p.urlKey)&&!p.page).sort((a,b)=>b.date.localeCompare(a.date));
  scene.add(marker);
  desk=createProjectDesk(catalog,{
    back,select:name=>navigate('desk/'+name),
    display:(items,item)=>{world.setDeskScreen(items,item);schedule()}
  });
  afterFirstFrame=()=>{
    world.refine(hand=>mountPaperHands(hand,q('#letter .sl-sheet')));
    animals=createAnimals(scene,schedule,reduced,w/h<.86);
    schedule();
  };
  library=createLibrary({scene,posts:visible,schedule,reduced,hands:world.hands,onFind:toShelf,onTake:takeBook});
  setupPins();events();resize();loaded=true;
  const initial=location.hash.slice(1);
  if(initial==='books'){history.replaceState(null,'',location.pathname+location.search);toShelf()}
  else if(initial)route(initial);
}
function fail(e){
  console.error(e);
  afterFirstFrame=null;q('#start progress').hidden=true;q('#retry').hidden=false;
  start.hidden=false;q('#start [role=status]').textContent='工作室暂时无法加载。请检查网络和 WebGL 2，或直接浏览博客。';
}
canvas.addEventListener('webglcontextlost',fail);
init().catch(fail);
