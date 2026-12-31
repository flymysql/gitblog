import * as T from 'three';
import {makeCat} from './cat.js';
import {makeSongbird} from './songbird.js';
import {makePerch,perches} from './perch.js';
import {petting} from './petting.js';
import {catMotion} from './cat-motion.js';
import {animalSounds,birdCalls,beakAt} from './animal-sounds.js';

const {clamp,lerp,smoothstep}=T.MathUtils;
const {sin,PI}=Math;
const wave=t=>sin(PI*clamp(t,0,1));
const branchYaw=[-2.64,-.44];

// Sunlight on the floor is baked. Two translucent patches give moving
// contact and cast shadows without re-rendering the room's shadow atlas.
function shadow(scene){
  const n=48,data=new Uint8Array(n*n*4);
  for(let i=0;i<n*n;i++){
    const d=((i%n+.5)*2/n-1)**2+((Math.floor(i/n)+.5)*2/n-1)**2;
    data.set([255,255,255,255*Math.max(0,1-d)**2],i*4);
  }
  const map=new T.DataTexture(data,n,n);
  map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;
  const plane=new T.PlaneGeometry(1,1);
  function patch(){
    const mesh=new T.Mesh(plane,new T.MeshBasicMaterial({map,color:0x20120c,transparent:true,depthWrite:false}));
    mesh.rotation.x=-PI/2;mesh.raycast=()=>{};
    scene.add(mesh);
    return mesh;
  }
  const contact=patch(),cast=patch(),head=patch();
  return ({x,z,y,yaw},lying=0,surface)=>{
    const top=surface?1-smoothstep(Math.hypot(surface.x-x,surface.z-z),.02,.24):0;
    head.visible=lying>0||top>0;
    if(lying){
      head.position.set(x+.244*Math.cos(yaw),.005,z-.244*sin(yaw));
      head.rotation.z=0;
      head.scale.set(.44,.36,1);
      head.material.opacity=.59*lying;
    }else if(top){
      head.position.set(surface.x,surface.y+.004,surface.z);
      head.rotation.z=yaw;
      head.scale.set(.46,.26,1);
      head.material.opacity=.65*top/(1+7*Math.max(0,y-surface.y));
    }
    contact.position.set(x,.004,z);
    contact.rotation.z=yaw;
    contact.scale.set(.74+y*.19+lying*.17,.34+y*.26+.19*lying,1);
    contact.material.opacity=(.58+.23*lying)*(1-top)/(1+7*y);
    cast.visible=contact.visible=top<1;
    cast.position.set(x-.105-y*.22,.003,z+.11+y*.23);
    cast.rotation.z=.78;
    cast.scale.set(.96+y*.33,.51+y*.24,1);
    cast.material.opacity=.4*(1-top)/(1+3*y);
  };
}

function character(scene,model,name){
  model.root.traverse(obj=>{
    if(obj.isMesh){
      obj.userData.animal=name;
      obj.receiveShadow=true;
    }
  });
  scene.add(model.root);
  return model;
}

export function createAnimals(scene,schedule,reduced,portrait,clock=()=>performance.now()/1000,random=Math.random){
  const cat=character(scene,makeCat(),'cat');
  const bird=character(scene,makeSongbird(),'bird');
  scene.add(makePerch());
  const motion=catMotion(portrait,random),s=motion.state;
  const shade=shadow(scene),sound=animalSounds();
  const pet=petting(scene,cat,s);
  let taps=0,petOnLanding=false;
  function startPet(camera){
    motion.settle();taps=1;petOnLanding=false;
    pet.start(camera,reduced.matches);
    sound('meow');
  }
  function endPet(){
    if(petOnLanding)schedule();
    petOnLanding=false;
    if(!pet.active())return;
    pet.cancel();
    rest=clock();nextWalk=rest+4;
    gaze=null;lastStep=departed=0;
    cat.pose();
    schedule();
  }
  let nextWalk=clock()+4.5,rest=clock()-.55,curious=-10,chirps=[],sing=-10;
  let gaze,departed=0;
  let perch=0,hop=-10,nextLook=clock()+2.6,look=-10;
  let timer=0,wakeAt=Infinity,previousClick=null,lastStep=0;
  const head=new T.Vector3();
  function place(narrow){
    motion.place(narrow);
    cat.root.position.set(s.x,s.y,s.z);
    cat.root.rotation.set(0,s.yaw,s.pitch,'YXZ');
    shade(s,0,motion.surface());
    gaze=null;
  }
  place(portrait);
  function visible(root,offset,camera){
    head.copy(root.position);head.y+=offset;head.project(camera);
    return head.z>=-1&&head.z<1&&Math.abs(head.x)<1.16&&Math.abs(head.y)<1.2;
  }
  // This scene renders on demand. Leave it asleep between idle gestures.
  function wake(at,now){
    if(timer&&wakeAt<=at)return;
    clearTimeout(timer);wakeAt=at;
    timer=setTimeout(()=>{timer=0;wakeAt=Infinity;schedule()},Math.max(0,at-now)*1000);
  }
  function bearing(point){
    const delta=Math.atan2(s.z-point.z,point.x-s.x)-s.yaw;
    return clamp(Math.atan2(sin(delta),Math.cos(delta)),-1.03,1.03);
  }
  function poseCat(now,camera,still){
    const p=now-rest;
    const moving=motion.active();
    // Look up at the visitor on arrival and briefly turn towards the bird
    // when it calls. Ease back to facing forward before the first stride.
    if(!gaze){
      const eye=camera.position;
      gaze={turn:bearing(eye),lift:clamp(Math.atan2(eye.y-s.y-.33,Math.hypot(s.x-eye.x,s.z-eye.z)),0,.61)};
    }
    if(moving&&!departed)departed=now;
    const watch=smoothstep(p,0,.48)*(moving?1-smoothstep(now-departed,0,.21):1);
    const listen=still?0:wave((now-curious)/1.52);
    const swish=still?0:wave(p/1.85);
    cat.root.position.set(s.x,s.y,s.z);
    cat.coat.detail(false,camera.position.distanceTo(cat.root.position));
    cat.root.rotation.set(0,s.yaw,s.pitch,'YXZ');
    cat.pose({...s,look:lerp(gaze.turn*watch,bearing(bird.root.position),listen),
      lift:lerp(gaze.lift*watch,.38,listen),tilt:.2*listen,
      flick:.82*swish*sin(p*4.6)-.45*listen,blink:still?0:wave((p-1.1)/.13)});
    shade(s,0,motion.surface());
  }
  function poseBird(now){
    const a=perches[perch],b=perches[1-perch];
    const t=clamp((now-hop)/.72,0,1),arc=4*t*(1-t);
    const u=smoothstep(t,0,1);
    bird.root.position.set(lerp(b[0],a[0],u),lerp(b[1],a[1],u)+.39*arc,lerp(b[2],a[2],u)-.21*arc);
    bird.root.rotation.y=lerp(branchYaw[1-perch],branchYaw[perch],u);
    const gaze=wave((now-look)/.92);
    bird.pose({air:clamp(arc*1.65,0,1),flap:t*PI*10,chirp:beakAt(chirps,now-sing),
      look:.38*gaze,tilt:-.21*gaze,blink:wave((now-look-.5)/.1)});
  }
  poseBird(clock());
  function animate(dt,camera,live,destination){
    const now=clock(),still=reduced.matches;
    if(!live){
      endPet();
      clearTimeout(timer);timer=0;wakeAt=Infinity;lastStep=0;
      // Finish an airborne arc even when the visitor opens the desk.
      // The room is still visible behind the project panel.
      if(!motion.surface()||!motion.active())return;
    }
    if(pet.active()){
      if(pet.animate(dt,camera)){
        shade(s,pet.lying());
        schedule();
        return;
      }
      rest=now-.55;nextWalk=now+4;
      gaze=null;lastStep=departed=0;
      schedule();
    }
    const wasMoving=motion.active();
    if(motion.surface()){
      if(petOnLanding||now>=nextWalk||still)motion.leave(camera);
    }else if(!still){
      motion.approach(camera,destination);
      motion.avoid(camera,still);
      if(!motion.active()&&now>=nextWalk){
        motion.wander(camera,still);
        nextWalk=now+5;
      }
    }
    if(motion.active()){
      const delta=lastStep&&motion.strolling()?Math.min(.22,now-lastStep):dt;
      if(motion.step(delta,camera,still)==='jump'&&live)sound('jump');
    }
    lastStep=motion.active()?now:0;
    const arrived=wasMoving&&!motion.active();
    if(arrived){rest=now;departed=0;gaze=null}
    poseBird(now);
    poseCat(now,camera,still);
    const seeCat=visible(cat.root,.25,camera);
    if(arrived){
      nextWalk=now+(motion.surface()?3+random()*3:seeCat?3.5+random()*4.5:1.3);
      if(petOnLanding&&!motion.surface())startPet(camera);
      if(petOnLanding||pet.active()||still&&motion.surface())schedule();
    }
    if(!live){
      if(motion.active())schedule();
      return;
    }
    const seeBird=visible(bird.root,.15,camera);
    if(seeBird&&!still&&now>=nextLook){
      look=now;nextLook=now+5+Math.random()*6;
    }
    if((motion.active()&&!motion.strolling())||now-hop<.72||now-sing<1.16){
      schedule();
    }else if(motion.strolling()){
      // A wandering cat needn't drive the entire WebGL room at 120 Hz.
      wake(now+(seeCat ? .026 : .17),now);
    }else if(!still){
      const moving=(seeCat&&(now-rest<1.9||now-curious<1.55))||(seeBird&&now-look<.95);
      const next=Math.min(nextWalk,seeBird?nextLook:Infinity);
      if(moving)wake(now+.032,now);
      else if(Number.isFinite(next))wake(next,now);
    }
  }
  function touch(name,camera,x,y){
    const now=clock();
    clearTimeout(timer);timer=0;wakeAt=Infinity;
    previousClick={name,x,y,at:now};
    if(name==='bird'){
      if(!reduced.matches&&now-sing<2.5&&now-hop>.85){perch=1-perch;hop=now}
      if(now-sing>.72){
        chirps=birdCalls();sing=now;
        sound('bird',chirps);
      }
      if(!reduced.matches){curious=now;look=now}
    }else{
      curious=-10;
      if(motion.surface()){
        // A roll and the close-up hand need clear floor on both sides.
        petOnLanding=true;
      }else if(!pet.active()&&!motion.jumping()){
        startPet(camera);
      }else if(!reduced.matches&&(motion.jumping()||pet.approaching()&&++taps>=3)){
        endPet();
        motion.pounce(camera);
        sound('jump');
      }else pet.stroke(.3);
    }
    schedule();
  }
  function pick(hit,x,y,camera,w,h){
    const obj=hit?.object;
    if(obj?.userData.animal)return obj.userData.animal;
    // A near miss may use a fingertip-sized target only against empty sky
    // or floor. Never steal a nearer book, monitor or other interactive prop.
    const floor=obj?.material?.name==='floor';
    if(!floor&&obj?.userData.spot!=='window')return;
    const root=floor?cat.root:bird.root,name=floor?'cat':'bird';
    if(!visible(root,floor ? .25 : .15,camera))return;
    const dx=x-(head.x+1)*w/2,dy=y-(1-head.y)*h/2;
    if(Math.hypot(dx,dy)<(floor?24:22))return name;
    if(previousClick?.name===name&&clock()-previousClick.at<.45&&
        Math.hypot(previousClick.x-x,previousClick.y-y)<22&&Math.hypot(dx,dy)<86)return name;
  }
  return {animate,touch,pick,place,petting:()=>petOnLanding||pet.active(),stroke:pet.stroke,endPet};
}
