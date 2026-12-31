import * as T from 'three';
import {rigSleeve} from './sleeve.js';

// A small repeating satin weave on the sleeve's own cylindrical UVs.
function brocade(){
  const tile=document.createElement('canvas');
  tile.width=tile.height=128;
  const c=tile.getContext('2d');
  c.fillStyle='#afc4cd';c.fillRect(0,0,128,128);
  c.strokeStyle='#ffffff25';
  for(let i=-128;i<128;i+=4){
    c.beginPath();c.moveTo(i,0);c.lineTo(i+128,128);c.stroke();
  }
  c.translate(64,64);
  c.strokeStyle='#ffefd6da';c.lineWidth=3.5;
  for(let i=0;i<4;i++){
    c.rotate(Math.PI/2);
    c.beginPath();c.moveTo(0,-5);
    c.bezierCurveTo(28,-28,6,-39,0,-58);
    c.bezierCurveTo(-6,-39,-28,-28,0,-5);
    c.moveTo(4,-60);c.bezierCurveTo(8,-42,32,-36,32,-15);
    c.bezierCurveTo(32,-4,17,-4,23,-17);c.stroke();
  }
  const map=new T.CanvasTexture(tile);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.colorSpace=T.SRGBColorSpace;
  return map;
}

function finishGrip(mesh){
  if(!mesh.isMesh)return;
  const m=mesh.material;
  if(m.name==='pullover')m.map=brocade();
  if(m.name!=='hand_skin')return;
  // A little warmth at the joint and fingertip, soft occlusion by the cuff.
  const p=mesh.geometry.attributes.position,colors=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)*1000,y=p.getY(i)*1000,z=p.getZ(i)*1000;
    const blush=Math.exp(-((x-36)**2+(y-31)**2)/160)+.58*Math.exp(-((x-14)**2+(y-14)**2)/62);
    const wrist=(125*(x+65)+205*(y+85)-155*(z-65))/286;
    const shade=.77+.23*T.MathUtils.smoothstep(wrist,-7,19);
    colors.set([shade,shade*(1-.21*blush),shade*(1-.125*blush)],3*i);
  }
  mesh.geometry.setAttribute('color',new T.BufferAttribute(colors,3));
  m.vertexColors=true;
}

// The camera is the player's eye. The walking rig follows its ground position,
// while the hands follow the selected book in the shelf's own coordinates.
export function createPerson(scene,model){
  const part=name=>model.children.find(o=>o.userData.spot===name);
  const legs=new T.Group(),grip=new T.Group();
  const left=part('hand');
  left.traverse(finishGrip);
  const right=left.clone();
  right.scale.x=-1;
  const poseLeft=rigSleeve(left,-1),poseRight=rigSleeve(right,1);
  grip.add(left,right);grip.visible=false;
  const hips=[];
  legs.add(part('torso'));
  for(const side of [-1,1]){
    const hip=new T.Group(),leg=part('stride').clone();
    leg.position.y=-.916;
    hip.add(leg);legs.add(hip);
    hip.position.set(.106*side,.916,0);
    hip.rotation.y=-side*.08;
    hips.push(hip);
  }
  const shade=new T.Mesh(new T.PlaneGeometry(.7,.65),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 v;void main(){gl_FragColor=vec4(.04,.02,.01,.64*(1.-smoothstep(.08,.5,length(v-.5))));}'
  }));
  shade.position.set(0,.003,-.063);shade.rotation.x=-Math.PI/2;legs.add(shade);
  for(const group of [legs,grip]){
    group.traverse(o=>{if(o.isMesh){o.raycast=()=>{};o.receiveShadow=o!==shade}});
    scene.add(group);
  }
  let prev=null,stride=0,velocity=0;
  const dir=new T.Vector3();
  function walk(eye,aim,enabled,dt,reduced){
    legs.visible=enabled;
    if(!enabled){prev=null;velocity=0;return}
    dir.copy(aim).sub(eye);dir.y=0;dir.normalize();
    const lean=.095+.123*T.MathUtils.smootherstep((eye.y-aim.y)/eye.distanceTo(aim),.6,.98);
    legs.position.set(eye.x-dir.x*lean,0,eye.z-dir.z*lean);
    legs.rotation.y=Math.atan2(-dir.x,-dir.z);
    const dist=prev?Math.hypot(eye.x-prev.x,eye.z-prev.z):0;
    if(!prev)prev=new T.Vector3();
    prev.copy(eye);
    stride+=Math.min(dist,.15)*Math.PI/.64;
    velocity=T.MathUtils.damp(velocity,reduced?0:Math.min(1,dist/Math.max(.001,dt*1.85)),19,dt);
    for(const [i,hip] of hips.entries()){
      const phase=stride+Math.PI*i;
      hip.rotation.x=velocity*.225*Math.sin(phase);
      hip.position.y=.916+velocity*.04*Math.max(0,Math.cos(phase));
    }
  }
  const {lerp,smootherstep}=T.MathUtils;
  const turn=new T.Quaternion();
  const cameraToGrip=new T.Matrix4(),rest=new T.Vector3();
  const hands={
    hide(){grip.visible=false},
    hold(mesh,p,spine,piled,camera){
      grip.visible=p>0;
      if(!grip.visible)return;
      mesh.getWorldPosition(grip.position);
      // Reach with the right hand first. Keep both wrists upright while the
      // book turns from spine-out to face-up between them.
      mesh.parent.getWorldQuaternion(grip.quaternion);
      grip.quaternion.slerp(mesh.getWorldQuaternion(turn),smootherstep(p,.34,.61));
      grip.scale.copy(mesh.scale);
      if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
      const edge=mesh.geometry.boundingBox.max;
      const lift=smootherstep(p,.32,.71);
      const reach=smootherstep(p,0,.22),support=smootherstep(p,.25,.58);
      const z=lerp(spine?edge.x:edge.z,edge.z,lift)+.004;
      right.position.set(lerp(spine?(piled?edge.y:edge.z):edge.x,edge.x,lift),
        lerp(piled?-.015:-.067,-.076,lift),z);
      left.visible=support>0;
      left.position.set(-edge.x,-.067,z);
      if(support<1){
        // Enter through the bottom of the lens even when the chosen book
        // sits above eye level. The reverse animation uses the same path.
        grip.updateWorldMatrix(true,false);
        cameraToGrip.copy(grip.matrixWorld).invert().multiply(camera.matrixWorld);
        const below=-.39*Math.tan(camera.fov*Math.PI/360)-.17;
        if(reach<1)right.position.lerp(rest.set(.19,below,-.31).applyMatrix4(cameraToGrip),1-reach);
        if(left.visible)left.position.lerp(rest.set(-.19,below,-.31).applyMatrix4(cameraToGrip),1-support);
      }
      left.rotation.z=(1-support)*.16;
      right.rotation.z=(piled?.38:0)*(1-lift)-(1-reach)*.19;
      poseRight(camera);poseLeft(camera);
    }
  };
  return {walk,hands,handModel:left};
}
