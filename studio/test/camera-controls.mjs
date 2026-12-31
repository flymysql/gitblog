import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {createWalker} from '../src/walker.js';
import {aisleX,desktopHome,fieldOfView,landscapeFov,retreatAim,shelfScale,shelfWalk,zoomControl,zoomLens} from '../src/camera-controls.js';
import {width as wallWidth,wallZ,wallY} from '../src/wall-layout.js';

test('desktop opening frames the note wall, bookcase and desk from left to right',()=>{
  for(const [w,h] of [[1920,838],[1366,768],[1280,800],[1024,768]]){
    const lens=fieldOfView(landscapeFov(w/h),desktopHome.lens);
    const camera=new PerspectiveCamera(lens,w/h,.041,150);
    camera.position.set(...desktopHome.eye);
    camera.lookAt(...desktopHome.aim);
    camera.updateMatrixWorld();
    function project(x,y,z){
      const p=new Vector3(x,y,z).project(camera);
      assert.ok(p.z>0&&p.z<1);
      return [(1+p.x)*w/2,(1-p.y)*h/2];
    }
    const [edge]=project(-wallWidth/2,wallY,wallZ-.08);
    assert.ok(edge>.20*w&&edge<.26*w);
    // Anchor positions in the 1920 × 838 reference, relative to the optical centre.
    for(const [x,y,z,u,v] of [
      [-4.16,1.69,1.83,860,292],[-1.22,.827,1.01,1095,404],[-2.73,1.32,-1.90,1232,326],
      [-1.67,2.33,-3.27,1413,229],[.08,1.6,-1.31,1454,304],[1.09,1.34,-1.38,1608,346],
      [2.26,1.01,-.92,1814,426]
    ]){
      const [px,py]=project(x,y,z);
      assert.ok(Math.abs(px-u*w/1920)<2);
      assert.ok(Math.abs(py-h/2-(v-419)*w/1920)<2);
    }
  }
});

function rig(x=aisleX){
  const walker=createWalker(),motion=shelfWalk(walker);
  const eye=new Vector3(x,1.63,2.12),aim=new Vector3(-4.2,1.54,2.12);
  function drag(width,height,dx,fov=60){
    const start={z:motion.origin(eye),...shelfScale(eye.x,width,height,fov)};
    motion.drag(eye,start,dx);
    for(let i=0;motion.active();i++){
      assert.ok(i<300,'side step did not finish');
      walker.step(eye,aim,0,0,1/60,false);
      motion.step(eye,aim,1/60,false);
    }
  }
  return {eye,aim,drag};
}

test('drag right moves the books to the right, exposing the left bay without rotating',()=>{
  for(const [w,h] of [[1280,720],[390,844]]){
    const {eye,aim,drag}=rig(),facing=aim.clone().sub(eye);
    // The center book should follow the pointer across either viewport.
    const book=aim.clone();
    drag(w,h,.42*w);
    const camera=new PerspectiveCamera(60,w/h);
    camera.position.copy(eye);
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    assert.ok(Math.abs(book.project(camera).x/2-.42)<.025);
    assert.equal(eye.x,aisleX);
    assert.ok(aim.clone().sub(eye).distanceTo(facing)<1e-7);
    drag(w,h,3*w);
    const left=eye.clone();
    drag(w,h,w);
    assert.ok(eye.distanceTo(left)<1e-7);
    drag(w,h,-6*w);
    assert.ok(eye.z<1.36&&eye.z>-.16);
    assert.ok(aim.clone().sub(eye).distanceTo(facing)<1e-7);
  }
});

test('portrait retreat clears the shelf and leaves tappable floor above the controls',()=>{
  for(const [w,h] of [[320,568],[375,667],[390,844]]){
    for(const z of [.6,1.2,2.12,3.64]){
      const walker=createWalker();
      const eye=new Vector3(aisleX,1.63,z),aim=new Vector3(-4.2,1.54,z);
      const end=walker.retreatPoint(eye,aim,{shelf:true,portrait:true});
      assert.ok(end);
      const target=retreatAim(eye,aim,end,true,h);
      const camera=new PerspectiveCamera(fieldOfView(61,.9),w/h);
      camera.position.set(end.x,eye.y,end.z);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      assert.notEqual(walker.nearest(camera.position,target),'books');
      const edge=new Vector3(-4.16,0,target.z).project(camera);
      const floorHeight=(1+edge.y)*h/2-158;
      assert.ok(floorHeight>=44,`${floorHeight} px at ${w}x${h}, bay ${z}`);
    }
  }
});

test('start farther from the shelf, pass beside the writing desk and stop in the right bay',()=>{
  const {eye,drag}=rig(-2.24);
  drag(1280,720,-780);
  assert.equal(eye.x,aisleX);
  assert.ok(eye.z<1.36);
});

test('camera zoom clamps at both ends and can immediately reverse direction',()=>{
  const near=zoomLens(1,100),far=zoomLens(near,.0001);
  assert.equal(zoomLens(near,2),near);
  assert.equal(zoomLens(far,.5),far);
  assert.ok(zoomLens(far,1.05)>far);
  assert.ok(zoomLens(near,.95)<near);
  for(const base of [40,60,74,86]){
    assert.ok(fieldOfView(base,near)>=39);
    assert.ok(fieldOfView(base,far)<=94);
    assert.ok(fieldOfView(base,near)<fieldOfView(base,far));
  }
});

test('portrait overview zoom reverses immediately without walking into the room',()=>{
  const control=zoomControl();
  for(let i=0;i<2;i++){
    assert.equal(control.atHome(),true);
    const out=control.apply(1,.48,true);
    assert.deepEqual(out,{lens:1,retreat:false});
    const inward=control.apply(out.lens,1.05,true);
    assert.equal(inward.lens,1.05);
    assert.deepEqual(control.apply(inward.lens,.58,true),out);
    control.arm();
    assert.equal(control.atHome(),false);
    assert.equal(control.apply(1,.82,true).retreat,true);
    control.reset();
    assert.equal(control.atHome(),false);
    control.home();
  }
  assert.deepEqual(control.apply(1,.8,false),{lens:.8,retreat:false});
});

test('pull back once on zoom-out, with no repeated exits from wheel inertia',()=>{
  const control=zoomControl();
  assert.equal(control.apply(1,.7).retreat,false);
  control.arm();
  assert.equal(control.apply(1.5,.8).retreat,false);
  assert.equal(control.apply(1,.95).retreat,false);
  assert.equal(control.apply(.95,.87).retreat,true);
  control.reset();
  assert.equal(control.apply(.9,.7).retreat,false);
  assert.equal(control.apply(.74,1.5).retreat,false);
  assert.equal(control.apply(1.11,.67).retreat,true);
});

test('pulling back from an angled or vertical gaze levels the view and releases shelf panning',()=>{
  for(const z of [.6,2.12,3.64]){
    const eye=new Vector3(aisleX,1.63,z);
    const aim=new Vector3(-4,5,z-1);
    const walker=createWalker();
    const end=walker.retreatPoint(eye,aim,{shelf:true});
    const target=retreatAim(eye,aim,end,true);
    const position=new Vector3(end.x,eye.y,end.z);
    assert.ok(target.x<end.x);
    assert.ok(Math.abs(target.clone().sub(position).normalize().y)<.17);
    assert.notEqual(walker.nearest(position,target),'books');
  }
  const eye=new Vector3(0,1.63,0);
  for(const y of [-10,10]){
    const end=new Vector3(.4,1.63,1.24);
    const target=retreatAim(eye,new Vector3(0,y,0),end,false);
    assert.ok(Math.abs(target.clone().sub(end).normalize().y)<.17);
  }
});
