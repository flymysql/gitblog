import test from 'node:test';
import assert from 'node:assert/strict';
import {wallY,wallSlot,slotCenter,arrange} from '../src/wall-layout.js';
import {shapes,inkBox} from '../src/wall-paper.js';

test('the wall faces the player, positions round trip and edge clicks stay on the board',()=>{
  for(let i=0;i<24;i++){
    const {x,y}=slotCenter(i);
    assert.equal(wallSlot({x:-x,y:wallY+y}),i);
  }
  assert.equal(wallSlot({x:4.7,y:3.6}),0);
  assert.equal(wallSlot({x:-4.7,y:0}),23);
});
test('reserve distinct wall positions, resolve collisions and cap the wall at 24',()=>{
  const notes=Array.from({length:28},(_,id)=>({id,slot:id===2?13:12}));
  const wall=arrange(notes);
  assert.equal(wall.size,24);
  assert.equal(wall.get(12).id,0);
  assert.equal(wall.get(13).id,2);
  assert.deepEqual([...wall.values()].map(n=>n.id).sort((a,b)=>a-b),Array.from({length:24},(_,i)=>i));
});
test('all four hand-drawn papers fit the same 3:2 pad on a 9:8 sheet',()=>{
  assert.equal(Object.keys(shapes).length,4);
  for(const shape of Object.keys(shapes)){
    const {left,top,width}=inkBox(shape);
    assert.ok(parseFloat(left)+parseFloat(width)<100);
    assert.ok(parseFloat(top)+parseFloat(width)*.75<100);
  }
});
