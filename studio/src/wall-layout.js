// Coordinates on the plaster wall opposite the windows. Facing +Z, right is -X.
export const wallZ=5.55, wallY=1.78;
export const columns=8,rows=3,width=7.52,height=2.68;
const clamp=(x,n)=>Math.min(n-1,Math.max(0,x));
export function wallSlot({x,y}){
  const col=clamp(Math.floor((.5-x/width)*columns),columns);
  const row=clamp(Math.floor((.5-(y-wallY)/height)*rows),rows);
  return row*columns+col;
}
export function slotCenter(slot){
  return {x:((slot%columns+.5)/columns-.5)*width,
    y:(.5-(Math.floor(slot/columns)+.5)/rows)*height};
}

// Most recent notes get first pick. Displace collisions to the nearest
// available place without overwriting notes that were posted elsewhere.
export function arrange(notes){
  const free=new Set(Array.from({length:columns*rows},(_,i)=>i));
  const placed=new Map(),displaced=[];
  for(const note of notes.slice(0,free.size)){
    if(free.delete(note.slot))placed.set(note.slot,note);
    else displaced.push(note);
  }
  for(const note of displaced){
    const {x,y}=slotCenter(note.slot);
    let best,distance=Infinity;
    for(const slot of free){
      const center=slotCenter(slot);
      const d=(center.x-x)**2+(center.y-y)**2;
      if(d<distance){best=slot;distance=d}
    }
    free.delete(best);placed.set(best,note);
  }
  return placed;
}
