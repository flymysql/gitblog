import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {PerspectiveCamera,Vector3,Scene,Box3,Raycaster} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {decodeGeometry} from '../src/geometry-codec.js';
import {desktopHome,landscapeFov,fieldOfView} from '../src/camera-controls.js';
import {phoneHome,portraitFov} from '../src/phone-layout.js';
import {clearFloorRun} from '../src/walker.js';
import {catMotion} from '../src/cat-motion.js';
import {createAnimals} from '../src/animals.js';
import {birdCalls,beakAt} from '../src/animal-sounds.js';
import {makeCat} from '../src/cat.js';
import {handContact} from '../src/coat-contact.js';
import {makeSongbird} from '../src/songbird.js';
import {perches} from '../src/perch.js';

function startCamera(width,height){
  const aspect=width/height,portrait=aspect<.86,home=portrait?phoneHome:desktopHome;
  const eye=new Vector3(...home.eye),aim=new Vector3(...home.aim);
  const base=portrait?portraitFov(aspect,eye,aim):landscapeFov(aspect);
  const camera=new PerspectiveCamera(fieldOfView(base,home.lens||1,Math.max(94,base)),aspect,.041,150);
  camera.position.copy(eye);camera.lookAt(aim);camera.updateMatrixWorld();
  return camera;
}
const seeded=seed=>()=>((seed=(1664525*seed+1013904223)>>>0)/2**32);
function finish(motion,camera,reduced=false){
  let frames=0,peak=0,jumps=0;
  while(motion.active()){
    assert.ok(++frames<600,'must come to rest');
    const before={...motion.state};
    if(motion.step(1/60,camera,reduced)==='jump')jumps++;
    const s=motion.state;
    assert.ok(Math.hypot(before.x-s.x,before.z-s.z)<.08);
    assert.ok(s.y>=0&&s.y<.53);
    assert.ok(s.crouch>=0&&s.crouch<=1);
    assert.ok(s.jumpPhase>=0&&s.jumpPhase<=1);
    peak=Math.max(peak,s.y);
  }
  assert.equal(motion.state.air,0);
  assert.equal(motion.state.y,0);
  assert.equal(motion.state.speed,0);
  assert.equal(motion.state.crouch,0);
  return {peak,jumps};
}

test('roaming begins without input, yields to a visitor and stops under reduced motion',()=>{
  const camera=startCamera(1280,720);
  const motion=catMotion(false,seeded(6));
  motion.wander(camera,true);
  assert.equal(motion.active(),false);
  const before={...motion.state};
  motion.wander(camera,false);
  assert.ok(motion.strolling());
  camera.position.set(before.x+.48,1.63,before.z);
  motion.avoid(camera,false);
  assert.equal(motion.strolling(),false);
  assert.equal(finish(motion,camera).peak,0);
  assert.ok(Math.hypot(camera.position.x-motion.state.x,camera.position.z-motion.state.z)>.74);
});

test('the cat takes a consistent stride and moves faster to avoid a closer visitor',()=>{
  const camera=startCamera(1280,720);
  let peakSpeed=0;
  for(const gap of [.65,.32]){
    const m=catMotion(false,seeded(211));
    const start={...m.state};
    camera.position.set(start.x+gap,1.63,start.z);
    camera.lookAt(start.x,.23,start.z);
    camera.updateMatrixWorld();
    m.avoid(camera,false);
    let frames=0,top=0;
    while(m.active()){
      assert.ok(++frames<300);
      m.step(1/60,camera,false);
      top=Math.max(top,m.state.speed);
    }
    const distance=Math.hypot(m.state.x-start.x,m.state.z-start.z);
    assert.ok(Math.abs(distance-(m.state.stride-start.stride)*.42/(2*Math.PI))<1e-6);
    assert.ok(top>peakSpeed);
    peakSpeed=top;
  }
});

test('each pounce gathers the hind legs and cushions both landings',()=>{
  const camera=startCamera(1280,720);
  const m=catMotion(false,seeded(211));
  m.pounce(camera);
  let frames=0,loads=0,landings=0;
  while(m.active()){
    assert.ok(++frames<300);
    const prev={...m.state};
    m.step(1/60,camera,false);
    const s=m.state;
    if(prev.crouch===0&&s.crouch>0){
      if(s.jumpPhase===0)loads++;
      else if(s.jumpPhase===1)landings++;
    }
    if(s.y>0){
      assert.equal(s.stride,prev.stride);
      assert.equal(s.crouch,0);
    }
  }
  assert.equal(loads,2);
  assert.equal(landings,2);
});

test('rapid taps extend the chase without resetting a leap or queuing endless jumps',()=>{
  for(const [w,h] of [[390,844],[1280,720]]){
    const camera=startCamera(w,h);
    const m=catMotion(w<h,seeded(628));
    m.pounce(camera);
    for(let i=0;i<45&&m.state.y<.12;i++)m.step(1/60,camera,false);
    const air={...m.state};
    assert.ok(air.y>.1&&air.air>0);
    for(let i=0;i<20;i++)m.pounce(camera);
    assert.deepEqual(m.state,air);
    assert.equal(finish(m,camera).jumps,2);
    assert.equal(m.jumping(),false);
  }
});

test('walks avoid furniture and normally stay visible through the actual room geometry',async()=>{
  const file=gunzipSync(readFileSync(new URL('../assets/geometry.bin',import.meta.url)));
  const data=decodeGeometry(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength));
  const {scene}=await new GLTFLoader().parseAsync(data,'');
  scene.updateMatrixWorld();
  for(const [w,h] of [[390,844],[1920,839]]){
    const c=startCamera(w,h);
    let seen=0;
    for(let seed=1;seed<=7;seed++){
      const m=catMotion(w<h,seeded(seed*33191));
      for(let i=0;i<10;i++){
        const before={...m.state};
        m.wander(c,false);
        assert.ok(m.active());
        finish(m,c);
        assert.ok(clearFloorRun(before,m.state));
        const target=new Vector3(m.state.x,.28,m.state.z);
        const projected=target.clone().project(c);
        const dir=target.sub(c.position);
        const ray=new Raycaster(c.position,dir.clone().normalize(),.001,dir.length());
        if(Math.abs(projected.x)<.95&&Math.abs(projected.y)<.95&&projected.z<1&&
          !ray.intersectObjects(scene.children,true).length)seen++;
      }
    }
    assert.ok(seen>=60,w+'px visible landings: '+seen+'/70');
  }
});

test('the cat rests on the floor and can change pose without displacing its root',()=>{
  const {root,pose}=makeCat();
  assert.equal(root.name,'StudioCat');
  const resting=new Box3().setFromObject(root,true);
  assert.ok(Math.abs(resting.min.y)<.003);
  pose({air:1,jumpPhase:.5});
  const jumping=new Box3().setFromObject(root,true);
  assert.ok(jumping.max.x>jumping.min.x&&jumping.max.y>jumping.min.y);
  assert.equal(jumping.equals(resting),false);
  assert.equal(root.position.length(),0);
});

test('the songbird opens its wings and chirps with the beak',()=>{
  const {root,pose}=makeSongbird();
  const resting=new Box3().setFromObject(root,true);
  assert.ok(Math.abs(resting.min.y)<.003);
  pose({air:1,flap:1.5});
  const wings=new Box3().setFromObject(root,true);
  assert.ok(wings.max.z-wings.min.z>resting.max.z-resting.min.z);
  assert.equal(root.position.length(),0);
  const calls=birdCalls(seeded(55));
  assert.ok(calls.length>=4);
  for(const {t,duration} of calls)assert.ok(beakAt(calls,t+duration/2)>.99);
  assert.equal(beakAt(calls,1.25),0);
});

function visit(t,w,h,reduced=false){
  const scene=new Scene(),room=startCamera(w,h),camera=room.clone();
  let now=5;
  const animals=createAnimals(scene,()=>{},{matches:reduced},w<h,()=>now);
  t.after(()=>animals.animate(0,camera,false));
  const cat=scene.getObjectByName('StudioCat');
  const hand=scene.children.find(obj=>obj.isGroup&&!obj.visible);
  function frame(){
    now+=1/30;
    // app.js restores the walking camera before the temporary petting pose.
    camera.copy(room);camera.updateMatrixWorld();
    animals.animate(1/30,camera,true);
    scene.updateMatrixWorld();
  }
  frame();
  function tap(){
    const point=cat.position.clone();
    point.y+=.18;
    const ray=new Raycaster(camera.position,point.clone().sub(camera.position).normalize());
    const [hit]=ray.intersectObject(cat,true);
    assert.ok(hit);
    point.project(camera);
    assert.ok(Math.abs(point.x)<1&&Math.abs(point.y)<1);
    const x=(point.x+1)*w/2,y=(1-point.y)*h/2;
    const target=animals.pick(hit,x,y,camera,w,h);
    assert.equal(target,'cat');
    assert.equal(animals.pick({object:{userData:{spot:'desk'}}},x,y,camera,w,h),undefined);
    animals.touch(target,camera,x,y);
  }
  function checkExit(){
    frame();
    assert.equal(animals.petting(),false);
    assert.equal(hand.visible,false);
    assert.ok(camera.position.equals(room.position));
    assert.ok(camera.quaternion.equals(room.quaternion));
    assert.equal(camera.fov,room.fov);
  }
  return {animals,cat,hand,camera,frame,tap,checkExit};
}

test('one tap rolls the cat over, brings the camera close and lets the visitor stroke it',t=>{
  for(const [w,h] of [[1280,720],[390,844]]){
    const {animals,cat,hand,camera,frame,tap,checkExit}=visit(t,w,h);
    const spot=cat.position.clone(),distance=camera.position.distanceTo(spot);
    const standing=new Box3().setFromObject(cat,true).max.y;
    assert.equal(animals.petting(),false);
    tap();
    assert.equal(animals.petting(),true);
    for(let i=0;i<75;i++)frame();
    assert.ok(camera.position.distanceTo(spot)<distance*.6);
    assert.ok(cat.position.equals(spot));
    assert.ok(cat.children.some(joint=>Math.abs(joint.rotation.x)>Math.PI/2));
    assert.ok(new Box3().setFromObject(cat,true).max.y<standing);
    assert.ok(hand.visible);
    function drag(value){
      for(let i=0;i<12;i++){
        animals.stroke(value);
        const previous=hand.position.clone(),angle=cat.children[0].rotation.x;
        frame();
        assert.ok(previous.distanceTo(hand.position)<.017,'drag cannot teleport the hand');
        assert.ok(Math.abs(angle-cat.children[0].rotation.x)<.09,'drag cannot restart the roll');
      }
      assert.ok(hand.position.distanceTo(spot)<.45);
      const p=hand.position.clone().project(camera);
      assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1&&Math.abs(p.z)<1);
      return p.x;
    }
    const left=drag(0),right=drag(1);
    assert.ok(right-left>.048,'the visible hand should follow a rightward drag');
    assert.ok(drag(0)<right-.048);
    animals.endPet();
    checkExit();
    assert.ok(cat.position.equals(spot));
  }
});

test('petting ends automatically and cannot leave a hand in a different view',t=>{
  const {animals,frame,tap,camera,hand,checkExit}=visit(t,1280,720);
  tap();
  for(let i=0;i<360&&animals.petting();i++)frame();
  checkExit();
  tap();
  for(let i=0;i<75;i++)frame();
  assert.ok(hand.visible);
  animals.animate(0,camera,false);
  checkExit();
});

test('three quick taps interrupt petting and start two jumps on desktop and phone',t=>{
  for(const [w,h] of [[1280,720],[390,844]]){
    const {animals,cat,hand,frame,tap,checkExit}=visit(t,w,h);
    for(let i=0;i<3;i++){
      tap();
      assert.equal(animals.petting(),i<2);
      for(let j=0;j<3;j++)frame();
    }
    let leaps=0;
    for(let i=0;i<110;i++){
      const previous=cat.position.y;
      frame();
      if(previous===0&&cat.position.y>0)leaps++;
      assert.equal(hand.visible,false);
    }
    assert.equal(leaps,2);
    assert.equal(cat.position.y,0);
    checkExit();
  }
});

test('reduced motion keeps the camera still through the pet and skips jumps',t=>{
  const {animals,cat,camera,frame,tap,checkExit}=visit(t,390,844,true);
  const spot=cat.position.clone();
  tap();frame();
  const close=camera.position.clone();
  tap();tap();
  assert.ok(animals.petting());
  for(let i=0;i<240&&animals.petting();i++){
    frame();
    assert.ok(cat.position.equals(spot));
    if(animals.petting())assert.ok(camera.position.equals(close));
  }
  checkExit();
});

test('scene ticks drive unprompted walking; tapping the bird twice changes perches',()=>{
  const scene=new Scene(),camera=startCamera(1280,720);
  let now=5;
  const animals=createAnimals(scene,()=>{},{matches:false},false,()=>now);
  const [cat,bird]=scene.children;
  const frame=()=>{now+=1/60;animals.animate(1/60,camera,true)};
  const origin=cat.position.clone();
  try{
    for(let i=0;i<400;i++)frame();
    assert.ok(origin.distanceTo(cat.position)>.1);
    assert.deepEqual(bird.position.toArray(),perches[0]);
    const pos=bird.position.clone();pos.y+=.15;pos.project(camera);
    const target=[(pos.x+1)*640,(1-pos.y)*360,camera,1280,720];
    assert.equal(animals.pick({object:{userData:{spot:'window'}}},...target),'bird');
    assert.equal(animals.pick({object:{userData:{spot:'desk'}}},...target),undefined);
    animals.touch('bird',camera,0,0);
    for(let i=0;i<24;i++)frame();
    animals.touch('bird',camera,0,0);
    for(let i=0;i<24;i++)frame();
    assert.ok(bird.position.y>perches[0][1]);
    for(let i=0;i<28;i++)frame();
    assert.deepEqual(bird.position.toArray(),perches[1]);
  }finally{
    animals.animate(0,camera,false);
  }
});

test('the cat stays on the floor and the hand clears the paws through the roll',t=>{
  const {animals,cat,hand,frame,tap}=visit(t,1280,720);
  const gap=handContact(hand,cat);
  tap();
  let contactFrames=0;
  for(let i=0;i<180&&animals.petting();i++){
    frame();
    const floor=new Box3().setFromObject(cat,true).min.y;
    assert.ok(floor>=-.001&&floor<.003,'frame '+i+' floor '+floor);
    if(!hand.visible)continue;
    const depth=gap();
    assert.ok(depth<=.00001,'hand clips the coat in frame '+i);
    if(depth>-.003)contactFrames++;
  }
  assert.ok(contactFrames>45);
});

test('close views add strands while every moving fur layer binds the full joint array',()=>{
  const {root,coat}=makeCat();
  const layers=[];
  root.traverse(obj=>{
    if(!obj.geometry?.isInstancedBufferGeometry)return;
    layers.push(obj.geometry);
    const shader={uniforms:{},vertexShader:'',fragmentShader:''};
    obj.material.onBeforeCompile(shader);
    const {rings}=shader.uniforms;
    if(rings)assert.equal(rings.value.length,29);
  });
  assert.equal(layers.length,7);
  const count=()=>layers.reduce((n,g)=>n+g.instanceCount,0);
  const far=count();
  coat.detail(true);
  assert.ok(far>0&&count()>far*3);
  for(const g of layers){
    assert.ok(g.instanceCount<=g.attributes.follicle.count);
    assert.ok(g.attributes.comb.array.every(Number.isFinite));
  }
  coat.detail(false);
  assert.equal(count(),far);
});
