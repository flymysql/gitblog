import {MathUtils} from 'three';

const {clamp, smootherstep}=MathUtils;
export const phoneHome={eye:[4.08,1.63,.54],aim:[-3.13,.84,-1.53],fov:61};

// Frame the shelf beyond the chair from the east aisle. Ease into the normal
// first-person lens as the visitor walks up to the worktop or the library.
export function portraitFov(aspect,eye,aim){
  const distance=Math.hypot(eye.x-phoneHome.eye[0],eye.z-phoneHome.eye[2]);
  const opening=clamp(360*Math.atan(.585/aspect)/Math.PI,76,112);
  const room=phoneHome.fov+(opening-phoneHome.fov)*(1-smootherstep(distance,.1,3.65));
  if(!aim||aim.z<=eye.z)return room;
  // Widen the view smoothly as the visitor turns to the long note wall.
  const facing=(aim.z-eye.z)/Math.hypot(aim.x-eye.x,aim.z-eye.z);
  return room+(opening-room)*smootherstep(facing,.48,.95);
}

// Label stems keep the touch targets off the objects and out of each
// other's way. The dot stays anchored to the actual 3D position.
const offsets={books:-72,desk:86,notes:-38,tools:90,window:-94,about:-98,rack:-62,light:-86,wall:-53};
const shifts={desk:-34,rack:-46,about:-34,tools:15};
export function placeLabels(points,w,h){
  const placed=new Map();
  for(const [key,offset] of Object.entries(offsets)){
    const point=points.get(key);
    if(!point)continue;
    const {x,y,z,label}=point;
    if(z<0||z>1||x<4||x>w-4||y<76||y>h-17)continue;
    const half=label.length*6+13;
    const mid=clamp(x+(shifts[key]||0),half+10,w-half-10);
    let best,cost=Infinity;
    const preferred=h<500?offset*.6:offset;
    for(const side of [1,-1]){
      for(let rise=38;rise<=Math.min(184,h*.33);rise+=12){
        const dy=rise*side;
        if(y+dy<94||y+dy>h-40)continue;
        for(const delta of [0,-24,24,-48,48]){
          const cx=clamp(mid+delta,half+10,w-half-10),cy=y+dy;
          const score=Math.abs(dy-preferred)+Math.abs(cx-mid)*1.4;
          if(score>=cost)continue;
          let blocked=false;
          for(const p of placed.values()){
            if(Math.abs(p.cx-cx)<p.half+half+6&&Math.abs(p.cy-cy)<45){blocked=true;break}
          }
          if(blocked)continue;
          for(const p of points.values()){
            if(p.z>0&&p.z<1&&Math.abs(p.x-cx)<half+6&&Math.abs(p.y-cy)<25){blocked=true;break}
          }
          if(blocked)continue;
          cost=score;
          best={cx,cy,half,x,y};
        }
      }
    }
    if(best)placed.set(key,best);
  }
  return placed;
}
