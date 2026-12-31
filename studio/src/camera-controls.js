import {MathUtils} from 'three';

const {clamp}=MathUtils;
export const aisleX=-2.86;

// Look across the corkboard towards the bookcase, with the desk on the right.
export const desktopHome={eye:[4.02,1.683,4.87],aim:[.501,1.085,3.065],fov:48,lens:.9};
export function landscapeFov(aspect){
  return clamp(360*Math.atan(1.033/aspect)/Math.PI,40,86);
}

// A little travel below the normal lens separates a small adjustment
// from an intentional pull back. Re-arm only after a new interaction.
export function zoomControl(){
  let state='home';
  function apply(lens,factor,portrait=false){
    const next=zoomLens(lens,factor);
    // The portrait overview already uses the widest lens. Don't accumulate
    // invisible zoom or try to step through the wall at the initial pose.
    if(state==='home')return {lens:portrait?Math.max(1,next):next,retreat:false};
    if(factor>1&&next>=1)state='active';
    return {lens:next,retreat:state==='active'&&factor<1&&next<=.86};
  }
  return {apply,arm:()=>{state='active'},reset:()=>{state='retreated'},
    home:()=>{state='home'},atHome:()=>state==='home'};
}
export function zoomLens(lens,factor){
  return clamp(lens*factor,.74,1.5);
}
export function fieldOfView(base,lens,maximum=94){
  return clamp(360*Math.atan(Math.tan(base*Math.PI/360)/lens)/Math.PI,39,maximum);
}

// Look straight ahead with a little floor visible. When skirting the
// console, keep the original shelf bay in view as the reader backs away.
export function retreatAim(eye,aim,end,shelf,portraitHeight=0){
  const target=eye.clone();
  if(shelf){
    // Leave a tappable strip of floor above the mobile navigation.
    const drop=portraitHeight?clamp(630/portraitHeight,.72,.96):.34;
    return target.set(-4.2,eye.y-drop,clamp(eye.z,.45,3.79));
  }
  // When leaving the window recess along the side of the desk, keep
  // looking towards the window instead of ending up facing the side wall.
  if(Math.hypot(end.x-eye.x,end.z-eye.z)>2){
    return target.set(2*eye.x-end.x,eye.y-.76,2*eye.z-end.z);
  }
  const forward=aim.clone().sub(eye);
  forward.y=0;
  if(!forward.lengthSq())forward.z=-1;
  return target.set(end.x,eye.y-.58,end.z).addScaledVector(forward.normalize(),4);
}

// Looking west, the right-hand bay is in the negative Z direction.
// Move the eye left (+Z) on a rightward swipe so the books follow the finger.
export function shelfScale(x,width,height,fov){
  const span=(x+4.2)*2*Math.tan(fov*Math.PI/360)*width/height;
  return {metres:clamp(span,.72,4)/width,inset:Math.min(.74,span*.4)};
}

export function shelfWalk(walker){
  let goal=null;
  function cancel(){goal=null}
  function drag(eye,start,dx){
    // Keep the outer books in frame. A player already beyond either end
    // should never be pushed back in the opposite direction by a drag.
    const first=Math.min(start.z,-.16+start.inset),last=Math.max(start.z,4.4-start.inset);
    const z=clamp(start.z+dx*start.metres,first,last);
    if(!goal){
      walker.reset();
      // From the outer edge of the browsing area, enter the clear aisle
      // first so the writing table can't block the right-hand bay.
      if(eye.x> -2.71)walker.go(eye,{x:aisleX,z:eye.z});
    }
    goal={z};
  }
  function step(eye,aim,dt,reduced){
    if(!goal||walker.destination())return;
    const gap=goal.z-eye.z;
    const step=reduced?gap:clamp(gap*(1-Math.exp(-19*dt)),-3.4*dt,3.4*dt);
    const distance=Math.abs(gap)<.004?gap:step;
    const moved=walker.slide(eye,aim,distance);
    if(Math.abs(moved-distance)>.0001||Math.abs(goal.z-eye.z)<.0001)cancel();
  }
  return {drag,cancel,step,active:()=>!!goal,origin:eye=>goal?.z??eye.z};
}
