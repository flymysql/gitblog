import {Vector3,MathUtils} from 'three';
import {clearFloorRun,visibleFloor} from './walker.js';
import {furnitureVisit,returnSpot} from './cat-furniture.js';

const ease=t=>MathUtils.smoothstep(t,0,1);
const turn=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));

// Keep short runs within sight when possible, especially in a narrow phone
// viewport. Test the whole path, including the landing of each leap.
function destination(from,camera,range,level,random){
  const eye=camera.position;
  const stroll=level===0;
  const startDistance=Math.hypot(from.x-eye.x,from.z-eye.z);
  const minimum=Math.min(startDistance+(stroll ? .04 : .28),1.1);
  const angle=Math.atan2(from.z-eye.z,from.x-eye.x)+random()*.25;
  const projected=new Vector3();
  let best,high=-Infinity;
  for(const scale of [1,.65,.34,.17]){
    let hasVisible=false;
    for(let i=0;i<32;i++){
      const dir=angle+i*Math.PI/16;
      const distance=range*scale;
      const x=from.x+Math.cos(dir)*distance,z=from.z+Math.sin(dir)*distance;
      const away=Math.hypot(x-eye.x,z-eye.z);
      if(away<minimum||!clearFloorRun(from,{x,z}))continue;
      // Never cross the viewer's position on a lateral dash.
      const along=MathUtils.clamp((eye.x-from.x)*Math.cos(dir)+(eye.z-from.z)*Math.sin(dir),0,distance);
      if(Math.hypot(from.x+along*Math.cos(dir)-eye.x,from.z+along*Math.sin(dir)-eye.z)<Math.min(.9,startDistance-.001))continue;
      projected.set(x,.24,z).project(camera);
      const inView=projected.z<1&&Math.abs(projected.x)<.83&&Math.abs(projected.y)<.85;
      const visible=inView&&visibleFloor(eye,{x,z});
      hasVisible||=visible;
      const forward=Math.cos(dir+from.yaw);
      const preference=stroll
        ? .55*forward-.24*Math.abs(away-3.3)+1.95*random()
        : Math.min(1,away-startDistance)*.52+Math.abs(Math.sin(dir-angle))*.65+
          (level===3 ? .72*forward+random()*1.1 : random()*.8);
      const offscreen=projected.z>1 ? 3 : Math.min(3,Math.max(0,Math.abs(projected.x)-.6));
      const score=(visible?9:inView?2:-offscreen)+scale*1.8+preference;
      if(score>high){high=score;best={x,z,distance,yaw:-dir}}
    }
    if(hasVisible)break;
  }
  return best;
}

// Accelerate over the first 15% of a walk and brake over the final 15%.
// Integrating that speed profile makes paw travel independent of frame rate.
function groundProgress(t){
  if(t<.15)return t*t/.3/.85;
  if(t>.85)return 1-(1-t)**2/.3/.85;
  return (t-.075)/.85;
}

export function catMotion(portrait,random=Math.random){
  const state={x:0,z:0,y:0,yaw:0,pitch:0,stride:0,run:0,air:0,crouch:0,speed:0,jumpPhase:0};
  const chooseSpot=furnitureVisit(random);
  let leg,surface,again=0,untouched=true;
  function place(narrow){
    if(!untouched)return;
    // Portrait looks past the chair. Stand on its far side, just clear of
    // the backrest in projection, so even a short screen includes all paws.
    Object.assign(state,narrow?{x:1.25,z:.70,yaw:.81}:{x:1.46,z:3.07,yaw:.74});
  }
  place(portrait);
  function settle(){
    leg=null;
    surface=null;
    again=0;
    untouched=false;
    Object.assign(state,{y:0,pitch:0,run:0,air:0,crouch:0,speed:0,jumpPhase:0});
  }
  function begin(camera,level,reduced){
    const jump=level===3&&!reduced;
    const length=reduced ? .68 : jump ? 1.52+random()*.48 : level===2 ? 2.1 : level===1 ? 1.35 : .65+random()*.91;
    const goal=destination(state,camera,length,level,random);
    if(!goal)return false;
    return travel(goal,level,reduced);
  }
  function travel(goal,level,reduced=false){
    const jump=level===3&&!reduced;
    untouched=false;
    let rotation=turn(state.yaw,goal.yaw);
    // On the chair, turn towards its open edge rather than the backrest.
    if(state.y&&rotation< -Math.PI/2)rotation+=Math.PI*2;
    const speed=reduced ? .8 : level===0 ? .56 : level===2 ? 2.2 : 1.35;
    const windup=(jump ? .16 : .065)+Math.abs(rotation)*(surface ? .18 : level===0 ? .13 : .072);
    const height=jump ? surface?.arc??Math.min(.36+random()*.16,.1+goal.distance*.2) : 0;
    // Horizontal velocity is constant between takeoff and contact.
    const duration=jump ? Math.sqrt(8*height/9.81) : Math.max(.38,goal.distance/(speed*.85));
    leg={x:state.x,y:state.y,z:state.z,yaw:state.yaw,stride:state.stride,rotation,goal,windup,age:0,level,
      duration,height,settle:goal.turnOnArrival ? .85 : jump ? .15 : 0};
    return true;
  }
  function approach(camera,destination){
    if(surface||leg&&leg.level!==0)return;
    const spot=chooseSpot(state,camera,destination);
    if(!spot)return;
    const {x,z}=spot.floor[0],dx=x-state.x,dz=z-state.z;
    const distance=Math.hypot(dx,dz);
    travel({x,z,distance,yaw:distance<.08?state.yaw:Math.atan2(-dz,dx)},'approach');
    leg.spot=spot;
  }
  function leave(camera){
    if(!surface||leg)return false;
    const floor=returnSpot(surface,camera.position);
    travel({...floor,yaw:Math.atan2(surface.z-floor.z,floor.x-surface.x)},3);
    return true;
  }
  function pounce(camera){
    if(leg?.height){
      // Finish the current arc before changing direction. Further taps
      // can extend a chase, but never add an unbounded queue.
      again=Math.min(again+1,2);
    }else again=begin(camera,3,false)?1:0;
  }
  function step(dt,camera,reduced){
    if(!leg||dt<=0)return;
    const l=leg;
    if(l.spot&&(reduced||Math.hypot(camera.position.x-l.spot.x,camera.position.z-l.spot.z)>l.spot.range+.75||
      Math.hypot(camera.position.x-state.x,camera.position.z-state.z)<.45)){
      settle();
      return;
    }
    l.age+=dt;
    const t=MathUtils.clamp((l.age-l.windup)/l.duration,0,1);
    const u=l.height?t:groundProgress(t);
    const arc=4*t*(1-t);
    const x=MathUtils.lerp(l.x,l.goal.x,u),z=MathUtils.lerp(l.z,l.goal.z,u);
    const turning=surface?Math.max(.001,l.windup-.16):l.windup;
    state.yaw=l.yaw+l.rotation*ease(l.age/turning);
    const travelled=Math.hypot(x-state.x,z-state.z);
    state.speed=t===1?0:travelled/dt;
    if(!l.height)state.stride+=travelled*2*Math.PI/.42;
    state.run=l.height?0:Math.min(1,arc*2.55);
    state.air=l.height?ease(arc*2.4):0;
    state.jumpPhase=l.height?t:0;
    state.pitch=state.air*(.32-.64*t);
    // Keep legs gathered and the tail upright until clear of the screen
    // or armrest. Extend fully in the open part of the arc.
    if(surface)state.air*=Math.min(1,(l.y?t:1-t)/.2);
    // Gather onto the hind legs, spring, then absorb the landing.
    const elapsed=l.age-l.windup;
    const load=ease((elapsed+.16)/.10)*(1-ease((elapsed+.06)/.06));
    const land=elapsed-l.duration;
    const cushion=ease(land/.045)*(1-ease((land-.045)/.105));
    state.crouch=l.height?(l.y ? .4 : 1)*load+(l.goal.y ? .4 : .8)*cushion:0;
    state.y=MathUtils.lerp(l.y,l.goal.y||0,t)+l.height*arc;
    // Pivot in small steps to look back at the visitor from the mat.
    if(l.goal.turnOnArrival&&land>.23){
      const u=MathUtils.clamp((land-.23)/.62,0,1);
      state.yaw+=Math.PI*ease(u);
      state.stride=l.stride+ease(u)*4*Math.PI;
      state.run=u<1 ? .23*Math.sin(u*Math.PI) : 0;
    }
    if(l.y&&l.age<turning){
      state.run=.18*Math.abs(l.rotation)/Math.PI*Math.sin(Math.PI*l.age/turning);
      state.stride=l.stride+ease(l.age/turning)*4*Math.abs(l.rotation);
    }
    state.x=x;state.z=z;
    if(elapsed>=l.duration+l.settle){
      leg=null;
      state.crouch=state.jumpPhase=0;
      state.yaw=Math.atan2(Math.sin(state.yaw),Math.cos(state.yaw));
      if(l.spot){
        surface=l.spot;
        travel(surface,3);
        return;
      }
      if(l.y)surface=null;
      if(again&&!reduced){
        again--;
        if(begin(camera,3,false))return 'jump';
      }
      again=0;
    }
    // The short paw sound has a .1 s lead. Sync it with contact, after
    // the turn, even when the visitor chooses another landing spot.
    if(surface&&land>=-.1&&land-dt<-.1)return 'jump';
  }
  return {state,place,step,pounce,settle,approach,leave,surface:()=>surface,
    jumping:()=>!!leg?.height,active:()=>!!leg,strolling:()=>leg?.level===0,
    wander(camera,reduced){
      if(!surface&&!leg&&!reduced)begin(camera,0,false);
    },
    avoid(camera,reduced){
      const distance=Math.hypot(camera.position.x-state.x,camera.position.z-state.z);
      if(!surface&&(!leg||leg.level===0)&&!reduced&&distance<.85)begin(camera,distance<.45?2:1,false);
    }};
}
