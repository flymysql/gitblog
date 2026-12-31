import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createWalker} from '../src/walker.js';
import {phoneHome} from '../src/phone-layout.js';
import {desktopHome,retreatAim} from '../src/camera-controls.js';

function camera(x=desktopHome.eye[0],z=desktopHome.eye[2]) {
  const eye=new Vector3(x,1.73,z);
  return {eye,aim:eye.clone().add(new Vector3(-2,-.15,-3)),walker:createWalker()};
}
function near(a,b,eps=1e-6) {
  assert.ok(Math.abs(a-b)<eps,`${a} is not within ${eps} of ${b}`);
}
function checkClearance({x,z}) {
  const r=.37999;
  assert.ok(x>=-4.70+r && x<=4.52-r && z>=-3.17+r && z<=5.54-r);
  assert.ok(Math.hypot(x-1.98,z-.08)>=.425+.44999,'chair');
  assert.ok(Math.hypot(x-3.79,z+2.17)>=.24+.42999,'ficus');
  for (const [x0,x1,z0,z1,gap] of [
    [-4.74,-4.16,-.19,4.43,1.03],[-4.66,-3.34,-3.4,-2.71,.65],[-3.16,-2.24,-3.4,-1.81,.65],
    [-2.22,-.34,-3.4,-2.60,.46],[-2.18,-.61,.56,1.32,.46],[-.575,2.575,-1.78,-.725,.43]
  ]) {
    assert.ok(Math.hypot(Math.max(0,x0-x,x-x1),Math.max(0,z0-z,z-z1))>=gap-.00001,'cabinet or desk');
  }
}

function arrive({eye,aim,walker},point,hz=60,reduced=false) {
  const height=eye.y;
  const end=walker.go(eye,point);
  assert.ok(end);
  let frame=0;
  while (walker.destination()) {
    assert.ok(++frame<15*hz,'route timed out');
    // Looking away while walking must never steer the path or force a pitch.
    if (frame===13) aim.set(eye.x+1,eye.y+.25,eye.z-1);
    const before=eye.clone(),look=aim.clone().sub(eye);
    const moving=walker.step(eye,aim,0,0,1/hz,reduced);
    assert.equal(moving,!!walker.destination());
    near(aim.clone().sub(eye).distanceTo(look),0);
    if (reduced) near(eye.y,height);
    assert.ok(Math.hypot(eye.x-before.x,eye.z-before.z)<=2.25/hz+.0001,'position jumped');
    checkClearance(eye);
  }
  near(eye.x,end.x); near(eye.z,end.z); near(eye.y,height);
  assert.equal(walker.step(eye,aim,0,0,1/hz,reduced),false);
  return end;
}

test('walk to the three library bays and around the desk, chair and plant',()=>{
  for (const hz of [24,60,120]) {
    const rig=camera();
    for (const [x,z] of [
      [-2.86,.60],[-2.86,2.12],[-2.86,3.64],[-1.35,2.06],[-2.70,-.9],
      [-1.25,-1.78],[.09,-.18],[.56,.49],[2.99,-.12],[1.97,-2.40],[4.05,4],
      [-4.08,-1.65]
    ]) assert.deepEqual(arrive(rig,{x,z},hz,hz===24),{x,z});
  }
});

test('reach the shelf from the window and project blocked targets',()=>{
  const rig=camera(3.25,-2.74);
  arrive(rig,{x:-2.86,z:.6});
  for (const [x,z] of [[-4.19,-.04],[-1.39,.94],[1.98,.08],[3.78,-2.17]]) {
    const goal=arrive(rig,{x,z});
    assert.notDeepEqual(goal,{x,z});
    assert.ok(Math.hypot(goal.x-x,goal.z-z)<1.2);
  }
  for (const point of [null,{x:1,z:Infinity},{x:100,z:60}]) {
    assert.equal(rig.walker.go(rig.eye,point),null);
    assert.equal(rig.walker.destination(),null);
  }
});

test('manual input, cancel and reset supersede click motion',()=>{
  const {eye,aim,walker}=camera();
  for (const action of ['manual','cancel','reset']) {
    walker.go(eye,{x:-2.86,z:.6});
    for(let i=0;i<17;i++) walker.step(eye,aim,0,0,1/60,false);
    if(action==='manual') walker.step(eye,aim,1,0,1/60,false);
    else walker[action]();
    assert.equal(walker.destination(),null);
    for(let i=0;i<16;i++) walker.step(eye,aim,0,0,1/60,false);
    assert.equal(walker.step(eye,aim,0,0,1/60,false),false);
    near(eye.y,1.73);
  }
});

test('shelf drag only changes Z and cannot tunnel through the console',()=>{
  const {eye,aim,walker}=camera(-1.35,2.12);
  const look=aim.clone().sub(eye);
  walker.go(eye,{x:-2.86,z:1.6});
  walker.slide(eye,aim,-6);
  assert.equal(walker.destination(),null);
  near(eye.z,1.32+.46,.00005);
  walker.slide(eye,aim,20);
  near(eye.z,5.54-.38); near(eye.x,-1.35); near(eye.y,1.73);
  near(aim.clone().sub(eye).distanceTo(look),0);
  const side=camera(-2.86,-.08);
  near(side.walker.slide(side.eye,side.aim,4.40),4.40);
  near(side.eye.z,4.32);
  near(side.walker.slide(side.eye,side.aim,-4.40),-4.40);
  near(side.eye.z,-.08);
});

test('only offer books while facing the shelves, not while passing them',()=>{
  const {eye,walker}=camera(-2.86,2.12);
  assert.equal(walker.nearest(eye,new Vector3(-4.2,1.6,2.12)),'books');
  assert.notEqual(walker.nearest(eye,new Vector3(-3.96,1.6,-1.95)),'books');
  assert.notEqual(walker.nearest(eye,new Vector3(.26,1.6,2.12)),'books');
});

test('hold forward against each shelf bay, then walk the entire aisle sideways',()=>{
  for (const z of [-.08,.6,1,2.12,3.64,4.32]) {
    const {walker,eye,aim}=camera(-2.86,z);
    aim.set(-4.16,eye.y,z);
    for (let i=0;i<180;i++) {
      walker.step(eye,aim,0,1,1/60,true);
      assert.ok(eye.x>=-3.13-1e-8);
      checkClearance(eye);
    }
    near(eye.x,-3.13);
    near(eye.z,z);
  }
  const rig=camera(-2.86,-.08);
  const {walker,eye,aim}=rig;
  aim.set(-4.16,eye.y,eye.z);
  for (let i=0;i<122;i++) {
    walker.step(eye,aim,-1,0,1/60,true);
    near(eye.x,-2.86);
    checkClearance(eye);
  }
  assert.ok(eye.z>4.32);
  assert.deepEqual(arrive(rig,{x:-2.86,z:-.08}),{x:-2.86,z:-.08});
});

test('keep desktop and mobile spawn points and navigate to each interaction',()=>{
  for (const start of [desktopHome,phoneHome]) {
    const rig={eye:new Vector3(...start.eye),aim:new Vector3(...start.aim),walker:createWalker()};
    const {eye,aim,walker}=rig;
    walker.step(eye,aim,0,0,1/60,true);
    assert.deepEqual(eye.toArray(),start.eye);
    assert.deepEqual(aim.toArray(),start.aim);
    for (const [key,x,z,tx,ty,tz] of [
      ['books',-2.86,.60,-4.16,1.6,.60],
      ['notes',-1.35,2.06,-1.24,.82,.97],
      ['rack',-2.47,-.48,-2.70,1.36,-1.92],
      ['about',-1.22,-1.38,-1.30,1.99,-3.26],
      ['light',.42,-.05,.08,1.50,-1.31],
      ['letters',.04,-.18,-.126,.82,-.98],
      ['desk',.56,.46,1.02,1.32,-1.45],
      ['tools',2.99,-.12,2.25,.96,-.98],
      ['window',1.97,-2.40,2.31,2,-3.34]
    ]) {
      assert.deepEqual(arrive(rig,{x,z}),{x,z});
      assert.equal(walker.nearest(eye,new Vector3(tx,ty,tz)),key);
    }
  }
});

test('interrupt a close-up inside a buffer and still walk back to the library',()=>{
  for (const [x,z] of [[.04,-.334],[1.97,-2.13],[2.78,-.12],[-3.34,-.1],[-1.29,.9]]) {
    const {walker,eye,aim}=camera(x,z);
    const target={x:-2.86,z:2.12};
    assert.deepEqual(walker.go(eye,target),target);
    let frames=0;
    do {
      walker.step(eye,aim,0,0,1/60,true);
      checkClearance(eye);
      assert.ok(++frames<750);
    } while(walker.destination());
    near(eye.x,target.x);
    near(eye.z,target.z);
  }
});

test('retreat from all three bays ends outside shelf interaction range',()=>{
  for (const [z,expected] of [[-.08,-.08],[.6,-.25],[1.22,2.12],[2.12,2.12],[3.64,3.64],[4.32,4.32]]) {
    const rig=camera(-2.86,z), {eye,aim,walker}=rig;
    aim.set(-4.16,1.6,z);
    const before=eye.clone(), look=aim.clone();
    const point=walker.retreatPoint(eye,aim,{shelf:true});
    assert.deepEqual(point,{x:-1.48,z:expected});
    assert.deepEqual(eye,before);
    assert.deepEqual(aim,look);
    assert.equal(walker.destination(),null);
    assert.deepEqual(arrive(rig,point),point);
    assert.notEqual(walker.nearest(eye,look),'books');
    assert.equal(walker.retreatPoint(eye,look,{shelf:true}),null);
  }
});

test('a clear retreat follows the horizontal view and leaves an existing route alone',()=>{
  const {eye,aim,walker}=camera(0,2.4);
  const old=walker.go(eye,{x:-2.86,z:.6});
  aim.set(0,-4,1);
  const point=walker.retreatPoint(eye,aim);
  near(point.x,0);
  near(point.z,3.85);
  assert.equal(walker.destination(),old);
});

test('retreat from the window passes the desk and planter all the way into the room',()=>{
  for(const [x,z] of [[1.97,-2.37],[.38,-2.45],[3.5359,-2.79]]){
    const rig=camera(x,z), {eye,aim,walker}=rig;
    aim.set(4.67,.37,-12);
    const point=walker.retreatPoint(eye,aim);
    const look=retreatAim(eye,aim,point,false);
    assert.deepEqual(arrive(rig,point),point);
    assert.ok(eye.z>0&&eye.x>3);
    assert.notEqual(walker.nearest(eye,look),'window');
  }
});

test('furniture and room corners allow local retreats without retracing a step',()=>{
  for (const [x,z,ax,az] of [
    [-2.36,.01,-2.69,-2.04],[-1.08,-1.11,-1.28,-3.26],[-1.1,2.28,-1.28,.9],
    [.51,.86,1.14,-1.38],[.18,.02,-.123,-1.033],[3.21,.34,2.21,-1.02],
    [4.1,5.11,0,0],[-3.25,5.11,0,0],
    [-4.29,-1.7,0,-.4],[4.10,-1.49,0,1]
  ]) {
    const rig=camera(x,z), {eye,aim,walker}=rig;
    aim.set(ax,1.4,az);
    const direction=aim.clone().sub(eye);
    const point=walker.retreatPoint(eye,aim);
    assert.ok(point,`blocked at ${x},${z}`);
    assert.ok(Math.hypot(point.x-x,point.z-z)<=1.451);
    assert.ok(!(point.x< -2.36 && point.z>-.1 && point.z<1.98));
    assert.deepEqual(arrive(rig,point),point);
    aim.copy(eye).add(direction);
    const next=walker.retreatPoint(eye,aim);
    if (next) assert.ok(Math.hypot(next.x-x,next.z-z)>.35,`backtrack at ${x},${z}`);
  }
});

test('escape the tightest recesses even when the direct step is obstructed',()=>{
  for (const [x,z] of [[-4.32,-2.06],[-4.31,-1.22]]) {
    const rig=camera(x,z), {eye,aim,walker}=rig;
    aim.set(0,1.6,1);
    const point=walker.retreatPoint(eye,aim);
    assert.ok(point);
    assert.ok(Math.hypot(point.x-x,point.z-z)<1.9);
    assert.deepEqual(arrive(rig,point),point);
  }
});
