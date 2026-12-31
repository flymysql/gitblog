import test from 'node:test';
import assert from 'node:assert/strict';
import {roomGestures,pinchToLeave} from '../src/shelf-gestures.js';

function simulate(callbacks={}){
  const frames=new Map();
  let serial=0;
  const win={
    requestAnimationFrame(fn){frames.set(++serial,fn);return serial},
    cancelAnimationFrame(id){frames.delete(id)}
  };
  const canvas={style:{},setPointerCapture(){},ownerDocument:{defaultView:win}};
  const pins={};
  const input={taps:0,zoom:1,drag:0};
  const {clear,stop,step}=roomGestures(canvas,{
    begin:pos=>pos, tap:()=>input.taps++, zoom:scale=>input.zoom*=scale,
    drag:(_,dx)=>input.drag=dx,pins,...callbacks
  });
  function send(type,id,x,y=50,timeStamp=0,pointerType='touch'){
    canvas['on'+type]({type,pointerId:id,pointerType,clientX:x,clientY:y,button:0,timeStamp});
  }
  function flush(){
    for(const [id,fn] of [...frames])if(frames.delete(id))fn();
  }
  const target={closest:()=>({dataset:{go:'books'}})};
  const pinDown=(id,x)=>pins.onpointerdown({target,pointerId:id,pointerType:'touch',clientX:x,clientY:50,button:0});
  const pinClick=detail=>pins.onclick({target,detail});
  return {send,input,clear,stop,step,flush,pinDown,pinClick};
}

function swipe({slide=false,pointer='touch',reduced={matches:false},end='pointerup',release=64}={}){
  const turns=[];
  let requests=0;
  const rig=simulate({
    begin:()=>({slide,scale:.004}),
    turn:(_,x,y)=>turns.push([x,y]),schedule:()=>requests++,reduced
  });
  rig.send('pointerdown',1,120,100,0,pointer);
  rig.send('pointermove',1,75,120,30,pointer);
  rig.send('pointermove',1,30,140,60,pointer);
  rig.send(end,1,30,140,release,pointer);
  return {...rig,turns,requests};
}

test('touch look coasts in the release direction, eases to rest and caps angular travel',()=>{
  const destinations=[];
  for(const hz of [30,60,120]){
    const {step,turns,requests}=swipe();
    assert.equal(requests,1);
    for(let i=0;i<hz;i++)step(1/hz);
    assert.ok(turns.length<=Math.ceil(hz*.25)+1);
    let prev=0,increment=Infinity;
    for(const [x,y] of turns){
      assert.ok(x< -90&&y>40);
      const angle=Math.hypot(x+90,y-40)*.004;
      assert.ok(angle>prev&&angle-prev<increment&&angle<=.19001);
      increment=angle-prev;prev=angle;
    }
    destinations.push(turns.at(-1));
  }
  assert.deepEqual(destinations[0],destinations[1]);
  assert.deepEqual(destinations[0],destinations[2]);
});

test('touch inertia excludes shelves, mouse, holds, cancellations and reduced motion',()=>{
  for(const options of [{slide:true},{pointer:'mouse'},{pointer:'pen'},{release:120},
    {end:'pointercancel'},{end:'lostpointercapture'},{reduced:{matches:true}}]){
    const {turns,requests,step}=swipe(options);
    step(1/60);
    assert.equal(requests,0);
    assert.equal(turns.length,0);
  }
  for(const cancel of ['clear','stop','pointerdown','motion']){
    const reduced={matches:false},rig=swipe({reduced});
    rig.step(1/60);
    if(cancel==='motion')reduced.matches=true;
    else if(cancel==='pointerdown')rig.send('pointerdown',3,190,70,83);
    else rig[cancel]();
    rig.step(1/60);
    assert.equal(rig.turns.length,1);
  }
});

test('a quick correction carries the last direction instead of the first swipe',()=>{
  const turns=[];
  const {send,step}=simulate({begin:()=>({scale:.003}),schedule(){},turn:(_,x)=>turns.push(x)});
  send('pointerdown',1,40,50,0);
  send('pointermove',1,160,50,30);
  send('pointermove',1,140,50,58);
  send('pointerup',1,140,50,60);
  step(1/60);
  assert.ok(turns[0]<100);
});

test('only a two-finger turn can carry through the shelf, a pinch cancels the first flick',()=>{
  for(const pinch of [true,false]){
    const turns=[];
    const {send,step}=simulate({begin:()=>({slide:true,scale:.003}),schedule(){},turn:(_,x)=>turns.push(x)});
    send('pointerdown',1,60,50,0);
    send('pointermove',1,90,50,15);
    send('pointerdown',2,220,50,16);
    send('pointermove',1,120,50,39);
    send('pointermove',2,pinch?190:250,50,40);
    send('pointerup',2,pinch?190:250,50,47);
    step(1/60);
    assert.deepEqual(turns,pinch?[]:[30]);
    send('pointerup',1,120,50,49);
    step(1/60);
    if(pinch)assert.deepEqual(turns,[]);
    else assert.ok(turns.at(-1)>30);
  }
});

test('a label supports drag and one activation per tap or keyboard click',()=>{
  const keys=[];
  const {send,input,pinDown,pinClick}=simulate({activate:key=>keys.push(key)});
  pinDown(1,40);
  send('pointermove',1,130);
  send('pointerup',1,155);
  pinClick(1);
  assert.deepEqual(keys,[]);
  assert.equal(input.drag,115);
  pinDown(2,120);
  send('pointerup',2,122);
  pinClick(1);
  assert.deepEqual(keys,['books']);
  pinClick(0);
  assert.deepEqual(keys,['books','books']);
  assert.equal(input.taps,0);
});

test('pinching with either or both fingers on a label never opens it',()=>{
  for(const mask of [1,2,3]){
    const {send,input,pinDown,pinClick}=simulate({activate:()=>assert.fail('unexpected activation')});
    if(mask&1)pinDown(1,70);else send('pointerdown',1,70);
    if(mask&2)pinDown(2,270);else send('pointerdown',2,270);
    send('pointermove',2,230);
    send('pointermove',1,110);
    send('pointerup',1,110);
    send('pointerup',2,230);
    pinClick(1);
    assert.deepEqual(input,{taps:0,zoom:.6,drag:0});
  }
});

test('small finger drift taps once, dragging and lost capture never tap',()=>{
  const {send,input,clear}=simulate();
  send('pointerdown',1,100);
  send('pointerup',1,104);
  send('lostpointercapture',1,104);
  send('pointerdown',2,100);
  send('pointermove',2,178);
  send('pointerup',2,185);
  send('pointerdown',3,185);
  send('pointercancel',3,185);
  send('pointerdown',4,183);
  clear();
  send('pointerup',4,180);
  assert.deepEqual(input,{taps:1,zoom:1,drag:85});
});

test('pinch tracks the ratio, then ignores the remaining finger until release',()=>{
  const {send,input}=simulate();
  send('pointerdown',1,70);
  send('pointerdown',2,270);
  send('pointermove',2,240);
  send('pointermove',1,120);
  send('pointerup',1,120);
  send('pointermove',2,122);
  send('pointerup',2,122);
  assert.ok(Math.abs(input.zoom-.6)<1e-8);
  assert.equal(input.drag,0);
  assert.equal(input.taps,0);
  send('pointerdown',3,55);
  send('pointerup',3,55);
  assert.equal(input.taps,1);
});

test('parallel motion turns from the pair midpoint and never drags the shelf',()=>{
  const turns=[],origins=[];
  const {send,input,flush}=simulate({
    begin:pos=>{const origin={...pos,slide:true};origins.push(origin);return origin},
    turn:(origin,dx,dy)=>turns.push([origin,dx,dy])
  });
  send('pointerdown',1,60,70);
  send('pointerdown',2,260,110);
  send('pointermove',1,94,57);
  assert.equal(input.zoom,1);
  send('pointermove',2,290,95);
  flush();
  assert.equal(turns[0][0],origins[1]);
  assert.deepEqual(turns[0].slice(1),[32,-14]);
  assert.deepEqual([origins[1].x,origins[1].y],[160,90]);
  // A change in span after locking must not switch to zoom.
  send('pointermove',2,370,130);
  send('pointerup',1,98,70);
  assert.deepEqual(turns.at(-1).slice(1),[74,10]);
  const count=turns.length;
  send('pointermove',2,10,100);
  send('pointerup',2,10,100);
  assert.equal(turns.length,count);
  assert.deepEqual(input,{taps:0,zoom:1,drag:0});
});

test('pinch uses the initial span through jitter, then only incremental factors',()=>{
  const factors=[];
  const {send,input,flush}=simulate({
    turn:()=>assert.fail('a pinch turned the camera'),
    zoom:f=>factors.push(f)
  });
  send('pointerdown',1,100);
  send('pointerdown',2,300);
  send('pointermove',1,98);
  send('pointermove',2,303);
  flush();
  assert.deepEqual(factors,[]);
  send('pointermove',1,80);
  send('pointermove',2,320);
  assert.deepEqual(factors,[240/200]);
  send('pointermove',2,340);
  assert.equal(factors[1],260/240);
  send('pointermove',1,120);
  send('pointermove',2,380);
  send('pointerup',1,120);
  send('pointerup',2,380);
  assert.ok(Math.abs(factors.reduce((a,b)=>a*b,1)-1.3)<1e-8);
  assert.equal(input.taps,0);
});

test('one stationary finger can zoom, even if released before the frame',()=>{
  for(const quick of [false,true]){
    const {send,input,flush}=simulate();
    send('pointerdown',1,150,100);
    send('pointerdown',2,150,300);
    send('pointermove',2,150,250);
    if(!quick){flush();assert.equal(input.zoom,.75)}
    send('pointerup',2,150,240);
    send('pointerup',1,150,100);
    flush();
    assert.deepEqual(input,{taps:0,zoom:.7,drag:0});
  }
});

test('two-finger jitter, cancellation, and lost capture never become taps',()=>{
  for(const end of ['pointerup','pointercancel','lostpointercapture','clear']){
    const {send,input,flush,clear}=simulate({turn:()=>assert.fail('unexpected turn')});
    send('pointerdown',1,40);
    send('pointerdown',2,190);
    send('pointermove',1,end==='pointerup'?44:91);
    if(end==='clear')clear();
    else send(end,1,44);
    flush();
    send('pointermove',2,42);
    send('pointerup',2,42);
    assert.deepEqual(input,{taps:0,zoom:1,drag:0});
    send('pointerdown',4,100);
    send('pointerup',4,127);
    assert.deepEqual(input,{taps:0,zoom:1,drag:27});
  }
});

test('an existing single drag can become a two-finger pan without a turn handler',()=>{
  const {send,input,flush}=simulate();
  send('pointerdown',1,100);
  send('pointermove',1,130);
  send('pointerdown',2,245);
  send('pointermove',2,265);
  send('pointermove',1,150);
  send('pointerup',1,150);
  send('pointerup',2,265);
  flush();
  assert.deepEqual(input,{taps:0,zoom:1,drag:30});
});

test('reading accepts deliberate inward pinch without taking over scrolling or page zoom',()=>{
  const listeners={};
  let exits=0,blocked=0;
  const device={visualViewport:{scale:1}};
  const surface={ownerDocument:{defaultView:device},addEventListener:(k,v)=>listeners[k]=v};
  pinchToLeave(surface,()=>exits++);
  function touch(type,...xs){
    listeners[type]({touches:xs.map(clientX=>({clientX,clientY:50})),cancelable:true,preventDefault:()=>blocked++});
  }
  touch('touchstart',30);touch('touchmove',20);
  touch('touchstart',30,230);touch('touchmove',10,250);touch('touchmove',90,150);
  device.visualViewport.scale=1.5;
  touch('touchstart',30,230);touch('touchmove',70,180);
  assert.deepEqual([exits,blocked],[0,0]);
  device.visualViewport.scale=1;
  touch('touchstart',30,230);touch('touchmove',50,205);
  assert.equal(exits,0);
  touch('touchmove',75,170);touch('touchmove',80,160);
  assert.equal(exits,1);
});
