import {MathUtils,Vector3} from 'three';
import {clearFloorRun} from './walker.js';

// World metres from model/desk.py and model/chair.py. Enter the mat
// between the pen and keyboard, or cross the left arm, clear of the back.
const desk={
  x:.56,y:.7865,z:-1,yaw:Math.PI/2,range:2.4,arc:.47,turnOnArrival:true,
  floor:[{x:.56,z:.03},{x:-.22,z:.25},{x:1.12,z:.54}]
};
const chair={
  x:1.9375,y:.498,z:.0064,yaw:Math.PI/6,range:1.9,arc:.56,
  floor:[{x:1.07,z:.507},{x:.64,z:-.20},{x:1.44,z:.92}]
};
const spots=[desk,chair];
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

// Include the space along the route, so a visitor standing between the
// cat and the seat doesn't have a kitten jump through their legs.
function clearance(a,b,eye){
  const x=b.x-a.x,z=b.z-a.z;
  const t=MathUtils.clamp(((eye.x-a.x)*x+(eye.z-a.z)*z)/(x*x+z*z||1),0,1);
  return Math.hypot(eye.x-a.x-x*t,eye.z-a.z-z*t);
}

export function returnSpot(spot,eye){
  // From the window aisle the chair back lies between the viewer and
  // the original launch point. Keep the petting camera on its open side.
  if(spot===chair&&eye.x>2.55&&eye.z>=0)return spot.floor[2];
  // The visitor may have moved onto the original takeoff point.
  const safe=spot.floor.find(p=>clearance(spot,p,eye)>.62);
  return safe||spot.floor.reduce((a,b)=>gap(a,eye)>gap(b,eye)?a:b);
}

export function furnitureVisit(random){
  const projected=new Vector3();
  let visited=false;
  return (cat,camera,destination)=>{
    const eye=camera.position;
    // Roll once per shared visit, including a decision to stay down.
    if(visited){
      if(spots.every(p=>gap(eye,p)>p.range+.25))visited=false;
      return;
    }
    if(gap(eye,cat)>2.85)return;
    let pick,score=Infinity;
    for(const spot of spots){
      const start=spot.floor[0];
      // A walk from the phone entrance to the mat passes the chair first.
      // Don't spend this visit on furniture we're only walking past.
      if(gap(eye,spot)>spot.range||gap(cat,start)>3.3||
          destination&&gap(destination,spot)>spot.range)continue;
      projected.set(spot.x,spot.y+.25,spot.z).project(camera);
      if(!destination&&(projected.z>1||Math.abs(projected.x)>1.12))continue;
      if(!clearFloorRun(cat,start)||clearance(cat,start,eye)<.53||
          clearance(start,spot,eye)<.53)continue;
      const offset=projected.z>1?2:Math.min(Math.abs(projected.x),2);
      const cost=offset+gap(destination||eye,spot)/spot.range;
      if(cost<score){pick=spot;score=cost}
    }
    if(!pick)return;
    visited=true;
    if(random()<.58)return pick;
  };
}
