import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene,Vector3} from 'three';
import {createAnimals} from '../src/animals.js';
import {furnitureVisit,returnSpot} from '../src/cat-furniture.js';
import {desktopHome,landscapeFov} from '../src/camera-controls.js';
import {phoneHome,portraitFov} from '../src/phone-layout.js';
import {clearFloorRun,createWalker} from '../src/walker.js';

const desk={surface:new Vector3(.56,.7865,-1),path:[[0,3.1],[0,1.1]]};
const chair={surface:new Vector3(1.9375,.498,.0064),path:[[3.25,.48]]};
const fps=30,dt=1/fps;

function approach(t,target,{reduced=false,chance=0,portrait=target===chair}={}){
  const aspect=portrait?390/844:1280/720;
  const home=portrait?phoneHome:desktopHome;
  const scene=new Scene(),camera=new PerspectiveCamera(60,aspect,.041,150);
  const walker=createWalker(),eye=new Vector3(...home.eye),aim=new Vector3(...home.aim);
  let now=0;
  const animals=createAnimals(scene,()=>{},{matches:reduced},portrait,()=>now,()=>chance);
  const cat=scene.getObjectByName('StudioCat').position;
  t.after(()=>animals.animate(0,camera,false));
  function frame(live=true){
    now+=dt;
    camera.position.copy(eye);
    camera.lookAt(aim);
    camera.fov=portrait?portraitFov(aspect,eye,aim):landscapeFov(aspect);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const previous=cat.clone();
    animals.animate(dt,camera,live,walker.destination());
    assert.ok(previous.distanceTo(cat)<.25,'movement must not snap between floor and furniture');
  }
  frame();
  const path=portrait&&target===desk?target.path.slice(-1):target.path;
  for(const [x,z] of path){
    assert.ok(walker.go(eye,{x,z}));
    for(let i=0;walker.destination()&&i<fps*5;i++){
      walker.step(eye,aim,0,0,dt,reduced);
      aim.copy(target.surface);aim.y+=.2;
      frame();
    }
    assert.equal(walker.destination(),null);
  }
  function land(){
    for(let i=0;i<fps*6;i++){
      frame();
      if(Math.abs(cat.y-target.surface.y)<.008&&cat.distanceTo(target.surface)<.08)return;
    }
    assert.fail('expected the kitten to land on the selected surface');
  }
  return {animals,camera,eye,cat,frame,land};
}

for(const [name,target] of [['desk',desk],['chair',chair]]){
  test('a shared approach to the '+name+' prompts a brief visit and a safe return',t=>{
    const {cat,frame,land}=approach(t,target);
    land();
    for(let i=0;i<fps;i++){
      frame();
      assert.ok(cat.distanceTo(target.surface)<.08);
    }
    for(let i=0;i<fps*12&&cat.y>0;i++)frame();
    assert.equal(cat.y,0);
    assert.ok(clearFloorRun(cat,cat));
    for(let i=0;i<fps*5;i++){
      frame();
      assert.equal(cat.y,0,'no repeated jump while the visitor stays put');
    }
  });
}

test('tapping a perched cat brings it to the floor before petting begins',t=>{
  const {animals,camera,eye,cat,frame,land}=approach(t,chair);
  land();
  for(let i=0;i<fps/2;i++)frame();
  animals.touch('cat',camera,0,0);
  assert.ok(cat.y>.4);
  for(let i=0;i<fps*3&&cat.y>0;i++){
    frame();
    assert.ok(camera.position.equals(eye),'wait for the landing before moving the camera');
  }
  for(let i=0;i<fps;i++)frame();
  assert.ok(animals.petting());
  assert.ok(camera.position.distanceTo(eye)>.2);
  assert.equal(cat.y,0);
  assert.ok(clearFloorRun(cat,cat));
});

test('reduced motion and a skipped opportunity both keep the cat on the floor',t=>{
  for(const options of [{reduced:true},{chance:.98}]){
    const {cat,frame}=approach(t,chair,options);
    for(let i=0;i<fps*6;i++){
      frame();
      assert.equal(cat.y,0);
    }
  }
});

test('walking past the chair on a phone still allows the kitten to reach the desk',t=>{
  const {cat,frame,land}=approach(t,desk,{portrait:true});
  land();
  for(let i=0;i<fps;i++)frame();
  assert.ok(cat.distanceTo(desk.surface)<.01);
});

test('opening a panel in midair completes the jump and cancels the pending pet',t=>{
  const {cat,frame,animals,camera}=approach(t,chair);
  for(let i=0;i<fps*3&&cat.y<.14;i++)frame();
  assert.ok(cat.y>.1&&cat.y<.42);
  animals.touch('cat',camera,0,0);
  for(let i=0;i<fps*2;i++)frame(false);
  assert.ok(cat.distanceTo(chair.surface)<.01);
  assert.equal(animals.petting(),false);
  for(let i=0;i<fps*7;i++)frame();
  assert.equal(cat.y,0);
  assert.equal(animals.petting(),false);
});

test('a visit needs both companions, rolls once and rearms at the phone entrance',()=>{
  const camera=new PerspectiveCamera(60,1,.041,150);
  const cat={x:1.25,z:.70};
  let rolls=0;
  const visit=furnitureVisit(()=>++rolls===1 ? .95 : 0);
  function near(){
    camera.position.set(3.25,1.63,.48);
    camera.lookAt(chair.surface);
    camera.updateMatrixWorld();
  }
  near();
  assert.equal(visit({x:-2,z:3},camera),undefined);
  assert.equal(rolls,0);
  for(let i=0;i<120;i++)assert.equal(visit(cat,camera),undefined);
  assert.equal(rolls,1);
  camera.position.set(...phoneHome.eye);
  assert.equal(visit(cat,camera),undefined);
  near();
  const seat=visit(cat,camera);
  assert.ok(seat);
  assert.equal(rolls,2);
  const takeoff=seat.floor[0];
  const exit=returnSpot(seat,takeoff);
  assert.ok(Math.hypot(takeoff.x-exit.x,takeoff.z-exit.z)>.6);
  for(const point of seat.floor)assert.ok(clearFloorRun(point,point));
});
