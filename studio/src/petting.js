import * as T from 'three';
import {handContact} from './coat-contact.js';
import {makePettingHand} from './petting-hand.js';

const {lerp,clamp,smootherstep}=T.MathUtils;
const {PI,cos,sin}=Math;
const up=new T.Vector3(0,1,0);
const curve=(a,b,t)=>smootherstep(t,a,b);

// A temporary camera pose only. The walking camera (including its current
// zoom and heading) stays where the visitor stopped and can be resumed.
export function petting(scene,cat,s){
  const arm=makePettingHand();
  scene.add(arm.root);
  const eye=new T.Vector3(),aim=new T.Vector3(),point=new T.Vector3();
  const turn=new T.Quaternion(),matrix=new T.Matrix4();
  const downRay=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  let session=null,resolveContact;
  function start(camera,still){
    resolveContact??=handContact(arm.root,cat.root);
    const facing=Math.atan2(s.z-camera.position.z,camera.position.x-s.x);
    const delta=facing-1.03-s.yaw;
    session={time:0,still,yaw:s.yaw,angle:Math.atan2(sin(delta),cos(delta)),
      origin:camera.position.clone(),rotation:camera.quaternion.clone(),
      fov:camera.fov,release:0,stroke:0,rub:0,dragged:-2};
  }
  function stroke(value){
    if(!session)return;
    const p=session;
    p.stroke=clamp(value,0,1);
    p.dragged=p.time;
    if(p.time>2.25&&p.time-p.release<4.02)p.release=p.time-2.25;
  }
  function cancel(){
    arm.root.visible=false;session=null;
    cat.coat.touch(null);cat.coat.detail(false);
  }
  function animate(dt,camera){
    const p=session;
    p.time+=dt;
    const time=p.time;
    const t=time-p.release;
    const fixed=p.still;
    if(t>=(fixed?2.7:5.8)){cancel();return false}
    const zoom=fixed?1:curve(.16,1.14,t)*(1-curve(4.86,5.8,t));
    cat.coat.detail(zoom>.58,p.origin.distanceTo(cat.root.position));
    const down=fixed?1:curve(.57,1.38,t)*(1-curve(4.64,5.44,t));
    p.down=down;
    const rock=fixed?1:curve(1.17,2.23,t)*(1-curve(3.97,4.96,t));
    const reach=fixed?1:curve(1.26,2.04,t)*(1-curve(3.96,4.61,t));
    const shuffle=fixed?1:curve(.1,.93,t);
    s.yaw=p.yaw+p.angle*shuffle;
    const auto=.5-.5*cos((time-1.84)*4.37);
    const input=lerp(p.stroke,auto,curve(.21,.84,time-p.dragged));
    // A hand has finite speed even if a finger lands on the opposite end
    // of the screen. Never rewind the cat when a visitor takes over.
    p.rub+=clamp((input-p.rub)*(1-Math.exp(-dt*13)),-dt*2.7,dt*2.7);
    const rub=fixed ? .4 : p.rub;
    const roll=rock*(fixed?2.46:2.4+.35*sin(time*3.92-.82)+.09*(rub-.5));
    cat.root.position.set(s.x,0,s.z);
    cat.root.rotation.set(0,s.yaw,0);
    cat.pose({run:sin(shuffle*PI)*Math.min(1,Math.abs(p.angle)),stride:s.stride+shuffle*PI*2,
      down,roll,kick:fixed?0:sin(time*5.1),look:1.02+.24*rock,lift:.57+.28*rock,
      tilt:rock*(.55+.23*rub),content:reach*(fixed?1:curve(.09,.46,rub)),
      flick:fixed?0:.88*sin(time*3.4)});
    cat.root.updateMatrixWorld(true);

    // Aim just behind the chest. Leave space to the right for the wrist.
    const narrow=camera.aspect<.86;
    // Keep the sight line from the visitor to the cat fixed while it
    // pivots, instead of orbiting through the adjacent chair or desk.
    matrix.makeRotationY(p.yaw+p.angle).setPosition(s.x,0,s.z);
    aim.set(narrow ? .032 : .002,.142,-.018).applyMatrix4(matrix);
    eye.set(.27,.79,-.56).applyMatrix4(matrix);
    turn.setFromRotationMatrix(matrix.lookAt(eye,aim,up));
    camera.position.lerpVectors(p.origin,eye,zoom);
    camera.quaternion.slerpQuaternions(p.rotation,turn,zoom);
    const vertical=Math.max(.355,(narrow ? .465 : .5)/camera.aspect);
    camera.fov=lerp(p.fov,360/PI*Math.atan(vertical/eye.distanceTo(aim)),zoom);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    // Follow the actual curved coat through the roll, not a fixed height.
    if(reach>0){
      point.set(.015-.073*rub,.62,.002+.012*sin(PI*rub)).applyMatrix4(cat.root.matrixWorld);
      downRay.ray.origin.copy(point);
      const [hit]=downRay.intersectObject(cat.body,false);
      point.y=(hit?.point.y??.228)-.003;
      arm.pose(camera,point,reach,rub);
      resolveContact();
      arm.root.updateMatrixWorld();
    }else arm.root.visible=false;
    cat.coat.touch(arm.root.visible?arm.root:null);
    return true;
  }
  return {start,animate,cancel,stroke,active:()=>!!session,lying:()=>session?.down||0,approaching:()=>session?.time<.53};
}
