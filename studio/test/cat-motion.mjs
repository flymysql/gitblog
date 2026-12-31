import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3,PerspectiveCamera,Scene,Vector3} from 'three';
import {createAnimals} from '../src/animals.js';
import {catMotion} from '../src/cat-motion.js';
import {makeCat} from '../src/cat.js';
import {phoneHome,portraitFov} from '../src/phone-layout.js';
import {clearFloorRun,visibleFloor} from '../src/walker.js';

function phoneCamera(aspect){
  const eye=new Vector3(...phoneHome.eye),aim=new Vector3(...phoneHome.aim);
  const camera=new PerspectiveCamera(portraitFov(aspect,eye,aim),aspect,.041,150);
  camera.position.copy(eye);
  camera.lookAt(aim);
  camera.updateMatrixWorld();
  return camera;
}

test('the crown keeps long strands at room distance and fills in up close',()=>{
  const {root,coat}=makeCat();
  const head=root.children[1].children[0];
  const layer=head.children.find(o=>o.geometry?.isInstancedBufferGeometry).geometry;
  const {follicle,comb}=layer.attributes;
  function longHairs(){
    let total=0;
    for(let i=0;i<layer.instanceCount;i++){
      if(follicle.getY(i)>.082&&Math.abs(follicle.getZ(i))<.05&&comb.getW(i)>.016)total++;
    }
    return total;
  }
  const far=longHairs();
  assert.ok(far>500);
  coat.detail(false,1.4);
  const near=longHairs();
  assert.ok(near>2*far);
  coat.detail(true);
  assert.ok(longHairs()>near);
  coat.detail(false);
  assert.equal(longHairs(),far);
});

test('portrait opening keeps the whole kitten in frame, clear of the chair',()=>{
  const scene=new Scene();
  const animals=createAnimals(scene,()=>{},{matches:true},true,()=>5);
  const cat=scene.getObjectByName('StudioCat');
  try{
    for(const [w,h] of [[320,568],[375,667],[390,844],[360,960],[720,900],[768,1024]]){
      const camera=phoneCamera(w/h);
      animals.animate(1/60,camera,true);
      assert.ok(clearFloorRun(cat.position,cat.position));
      assert.ok(visibleFloor(camera.position,cat.position));
      const box=new Box3(),point=new Vector3();
      cat.updateMatrixWorld();
      cat.traverse(mesh=>{
        if(!mesh.isMesh)return;
        const attr=mesh.geometry.attributes.position;
        for(let i=0;i<attr.count;i++){
          point.fromBufferAttribute(attr,i).applyMatrix4(mesh.matrixWorld);
          box.expandByPoint(point.project(camera));
        }
      });
      assert.ok(!box.isEmpty()&&box.min.x>-.94&&box.max.x<.94&&
        box.min.y>-.94&&box.max.y<.94&&box.max.z<1,`cropped at ${w}×${h}`);
    }
  }finally{
    animals.animate(0,phoneCamera(.5),false);
  }
});

test('settling cancels the chase and preserves the current spot on resize',()=>{
  const camera=phoneCamera(.5),motion=catMotion(true,()=>.4);
  motion.pounce(camera);
  assert.equal(motion.jumping(),true);
  for(let i=0;i<30;i++)motion.step(1/60,camera,false);
  const {x,z,yaw,stride,air}=motion.state;
  assert.ok(air>0);
  motion.settle();
  motion.place(false);
  motion.step(1,camera,false);
  assert.equal(motion.active(),false);
  assert.equal(motion.jumping(),false);
  assert.deepEqual(motion.state,{x,z,yaw,stride,y:0,pitch:0,air:0,run:0,speed:0,crouch:0,jumpPhase:0});
  motion.wander(camera,false);
  assert.equal(motion.strolling(),true);
});
