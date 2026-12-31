// One finger browses the shelf. Two fingers either turn the camera together
// or change the lens, with the choice held until both fingers leave.
export function roomGestures(canvas,{begin,drag,turn,zoom,tap,hover,pins,activate,schedule,reduced}){
  const contacts=new Map();
  const win=canvas.ownerDocument?.defaultView;
  let start,origin,pair,pin,dragging=false,frame=0;
  let samples,glide;
  function stop(){samples=glide=null}
  function sample(time,x,y){
    if(!samples)return;
    // Ignore stationary pointerup events so lifting after a pause stops dead.
    const prev=samples.at(-1);
    if(prev&&prev.x===x&&prev.y===y)return;
    while(samples.length&&time-samples[0].time>80)samples.shift();
    // A quick reversal should carry the new direction, not the longer stroke.
    const a=samples[0];
    if(samples.length>1&&(x-prev.x)*(prev.x-a.x)+(y-prev.y)*(prev.y-a.y)<0)samples=[prev];
    samples.push({time,x,y});
  }
  function release(time){
    if(!samples||samples.length<2||reduced?.matches)return;
    const a=samples[0],b=samples.at(-1);
    const dx=b.x-a.x,dy=b.y-a.y,distance=Math.hypot(dx,dy);
    const ms=Math.max(16,time-a.time);
    if(time-b.time>50||distance<3||distance/ms<.12)return;
    // Carry about 50 ms of finger travel, capped at 11 degrees even at
    // the wide portrait lens. Continue from the actual lifted position.
    const gain=Math.min(50/ms,.19/(distance*origin.scale));
    return {origin,x:b.x,y:b.y,dx:dx*gain,dy:dy*gain,elapsed:0};
  }
  function step(dt){
    if(!glide)return;
    if(reduced?.matches){stop();return}
    // Absolute progress gives the same final heading at 30, 60 and 120 Hz.
    const g=glide;
    g.elapsed+=dt;
    const amount=1-(1-Math.min(1,g.elapsed/.25))**4;
    if(amount===1)glide=null;
    turn(g.origin,g.x+g.dx*amount,g.y+g.dy*amount);
  }
  function center(){
    const [a,b]=contacts.values();
    return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.hypot(a.x-b.x,a.y-b.y)}:{...a,span:0};
  }
  function update(e){contacts.set(e.pointerId,{x:e.clientX,y:e.clientY})}
  function stopFrame(){
    if(frame)win.cancelAnimationFrame(frame);
    frame=0;
  }
  function clear(){
    stopFrame();stop();
    contacts.clear();dragging=false;pair=pin=null;canvas.style.cursor='grab';
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0||pair||contacts.has(e.pointerId))return;
    stopFrame();stop();
    pin=e.target?.closest('[data-go]')?.dataset.go;
    canvas.setPointerCapture(e.pointerId);
    update(e);
    start=center();
    origin=begin(start,e);
    if(e.pointerType==='touch'&&origin?.scale>0&&turn&&schedule&&!reduced?.matches){
      samples=[{time:e.timeStamp,x:0,y:0}];
    }
    if(contacts.size===2){
      const [a,b]=contacts.values();
      pair={a,b,mode:null,last:start};
    }
  };
  if(pins){
    // A label may be the first or second contact. Capture both on the canvas
    // so moving a label under a finger cannot break the gesture.
    pins.onpointerdown=canvas.onpointerdown;
    pins.onclick=e=>{
      // Pointer taps are dispatched on pointerup. Preserve native activation
      // from the keyboard and assistive technologies without firing twice.
      const key=e.target.closest('[data-go]')?.dataset.go;
      if(key&&e.detail===0)activate(key);
    };
  }
  function twoFingers(settled,time){
    const now=center();
    const dx=now.x-start.x,dy=now.y-start.y;
    if(!pair.mode){
      const [a,b]=contacts.values();
      const ax=a.x-pair.a.x,ay=a.y-pair.a.y,bx=b.x-pair.b.x,by=b.y-pair.b.y;
      const both=Math.min(Math.hypot(ax,ay),Math.hypot(bx,by))>=4;
      const spread=Math.abs(now.span-start.span);
      const pinch=start.span>0&&now.span>0&&spread>=Math.max(10,Math.min(18,start.span*.05));
      // Pointer moves arrive separately. Give the other contact a frame to
      // follow before classifying a stationary-finger pinch.
      if(!both&&!settled){
        if(pinch&&win&&!frame)frame=win.requestAnimationFrame(()=>{
          frame=0;
          twoFingers(true,time);
        });
        return;
      }
      const parallel=both&&ax*bx+ay*by>0;
      const travel=Math.hypot(dx,dy);
      if(parallel&&travel>=9&&(!pinch||spread<=travel*1.35))pair.mode='turn';
      else if(pinch)pair.mode='zoom';
      else return;
      stopFrame();
      canvas.style.cursor='grabbing';
    }
    const last=pair.last;
    if(pair.mode==='zoom'){
      if(!now.span||now.span===last.span)return;
      pair.last=now;
      zoom(now.span/last.span);
    }else if(now.x!==last.x||now.y!==last.y){
      pair.last=now;
      sample(time,dx,dy);
      turn?.(origin,dx,dy);
    }
  }
  function move(e,settled=false){
    if(!contacts.has(e.pointerId)){
      if(!contacts.size&&e.pointerType==='mouse'&&hover&&win&&!frame)frame=win.requestAnimationFrame(()=>{
        frame=0;
        if(!contacts.size)hover(e);
      });
      return;
    }
    if(pair&&contacts.size<2)return;
    update(e);
    if(pair)return twoFingers(settled,e.timeStamp);
    const {x,y}=center();
    if(!dragging&&Math.hypot(x-start.x,y-start.y)<(e.pointerType==='mouse'?5:9))return;
    dragging=true;
    canvas.style.cursor='grabbing';
    if(!origin?.slide)sample(e.timeStamp,x-start.x,y-start.y);
    drag(origin,x-start.x,y-start.y);
  }
  canvas.onpointermove=move;
  canvas.onpointerup=canvas.onlostpointercapture=canvas.onpointercancel=e=>{
    if(!contacts.has(e.pointerId))return;
    stopFrame();
    if(e.type==='pointerup')move(e,true);
    else stop();
    if(!contacts.delete(e.pointerId)||contacts.size)return;
    const click=!pair&&!dragging&&e.type==='pointerup',key=pin;
    const tail=release(e.timeStamp);
    clear();
    if(tail){glide=tail;schedule()}
    if(click){
      if(key)activate(key);
      else tap(e);
    }
  };
  return {clear,stop,step};
}

// Keep normal document scrolling and browser magnification in the reader.
// Only claim a deliberate inward pinch that starts at native scale.
export function pinchToLeave(element,leave,viewport=element.ownerDocument.defaultView){
  let span=0;
  const distance=([a,b])=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  element.addEventListener('touchstart',e=>{
    const scale=viewport.visualViewport?.scale??1;
    span=e.touches.length===2&&scale===1?distance(e.touches):0;
  },{passive:true});
  element.addEventListener('touchmove',e=>{
    if(!span||e.touches.length!==2)return;
    const ratio=distance(e.touches)/span;
    if(ratio>1.02){span=0;return}
    if(ratio<.98&&e.cancelable)e.preventDefault();
    if(ratio<.75){span=0;leave()}
  },{passive:false});
}
