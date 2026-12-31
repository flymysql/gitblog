import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {phoneHome,portraitFov,placeLabels} from '../src/phone-layout.js';

// Room anchors in Three.js metres. Use a real perspective projection to
// catch a portrait lens that crops the left wall or squeezes out a label.
const anchors=[
  ['desk','开源项目',1.09,1.34,-1.38],['rack','机柜',-2.73,1.32,-1.90],
  ['window','海门回声',2.34,2.31,-3.34],['books','文章书架',-4.16,1.69,1.83],
  ['light','旧文',.08,1.6,-1.31],['about','关于我',-1.67,2.33,-3.27],
  ['tools','工具箱',2.26,1.01,-.92],['notes','留言板',-1.22,.827,1.01]
];

test('a portrait turn to the corkboard widens the view and preserves the desk lens on return',()=>{
  const eye={x:0,z:1.57};
  for(const aspect of [320/568,390/844,430/932]){
    const opening=portraitFov(aspect,eye,{x:0,z:5.47});
    const span=2*Math.tan(opening*Math.PI/360)*aspect*(5.47-eye.z);
    assert.ok(span>4.2&&opening<=112);
    assert.equal(portraitFov(aspect,eye,{x:0,z:-1}),portraitFov(aspect,eye));
  }
});

test('portrait overview keeps the library, desk and eight separate touch labels visible',()=>{
  for(const [w,h] of [[320,568],[360,740],[375,667],[375,812],[390,844],[414,896],[430,932]]){
    const eye=new Vector3(...phoneHome.eye);
    const camera=new PerspectiveCamera(portraitFov(w/h,eye),w/h,.041,150);
    camera.position.copy(eye);
    camera.lookAt(...phoneHome.aim);
    camera.updateMatrixWorld();
    function project(x,y,z){
      const p=new Vector3(x,y,z).project(camera);
      return {x:Math.round((1+p.x)*w/2),y:Math.round((1-p.y)*h/2),z:p.z};
    }
    const points=new Map(anchors.map(([key,label,...pos])=>[key,{...project(...pos),label}]));
    const pane=points.get('window');
    if(pane.x>w-4||pane.x<4||pane.z>1)Object.assign(pane,project(-.09,2.29,-3.34));
    assert.ok(points.get('books').x<w/2&&points.get('desk').x>w/2);
    const labels=placeLabels(points,w,h);
    assert.equal(labels.size,8,`missing label at ${w}×${h}`);
    for(const [key,p] of labels){
      assert.ok(p.cx-p.half>=0&&p.cx+p.half<=w&&p.cy>=22&&p.cy+22<=h);
      for(const [other,q] of labels){
        if(key===other)continue;
        assert.ok(Math.abs(p.cx-q.cx)>=p.half+q.half||Math.abs(p.cy-q.cy)>=44,
          `${key} overlaps ${other} at ${w}×${h}`);
      }
    }
  }
});
