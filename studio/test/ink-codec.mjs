import test from 'node:test';
import assert from 'node:assert/strict';
import {INKS,encodeInk,decodeInk} from '../../assets/js/ink-codec.js';

const stroke=(points,overrides={})=>({color:INKS[0],width:4,eraser:false,points,...overrides});

test('dots, style changes, all delta sizes and erasers round-trip in a URL fragment',()=>{
  const points=[[0,0,.5],[3,2,1],[7,7,0],[23,15,.5],[87,16,1],[600,400,0],
    [596,398,.5],[580,384,.5],[516,320,.5],[0,0,.5]];
  const lines=[stroke([[1,2,.5]]),stroke(points),
    ...INKS.map((color,i)=>stroke(points,{color,width:[4,8,16,30,64][i],eraser:i===3}))];
  const token=encodeInk(lines);
  assert.match(token,/^[a-zA-Z0-9_-]+$/);
  assert.deepEqual(decodeInk(token),lines);
  assert.equal(encodeInk(lines,token.length),token);
  assert.equal(encodeInk(lines,4),null);
});

test('dense handwriting fits a comment budget while preserving stroke ends and the source',()=>{
  const lines=Array.from({length:18},(_,k)=>stroke(Array.from({length:301},(_,i)=>
    [25+i*.8+(k%6)*50,75+Math.floor(k/6)*90+Math.sin(i/60)*42,.25+i/600])));
  const original=structuredClone(lines);
  for(const budget of [440,320]){
    const token=encodeInk(lines,budget);
    assert.ok(token&&token.length<=budget);
    const decoded=decodeInk(token);
    assert.equal(decoded.length,lines.length);
    for(const [i,line] of decoded.entries()){
      assert.ok(line.points.length>=4);
      for(const end of [0,-1]){
        for(const j of [0,1])assert.ok(Math.abs(line.points.at(end)[j]-lines[i].points.at(end)[j])<=2);
      }
    }
  }
  assert.deepEqual(lines,original);
});

test('limits reject invalid samples and fail closed rather than dropping strokes',()=>{
  const dot=stroke([[0,0,.5]]);
  const long=stroke(Array.from({length:4096},(_,i)=>[i/10,3,.5]));
  for(const lines of [null,[],[null],[stroke([])],[{...dot,color:'#123456'}],
    [{...dot,width:0}],[{...dot,width:65}],[stroke([[NaN,0]])],[stroke([[600,401]])],
    [stroke([[-1,0]])],[stroke([[0,0,2]])],[stroke([[0,0,NaN]])],Array(257).fill(dot),
    [stroke([...long.points,[500,3,.5]])],Array(9).fill(long)]){
    assert.equal(encodeInk(lines),null);
  }
  assert.equal(encodeInk([dot],NaN),null);
  assert.equal(encodeInk(Array(256).fill(dot)),null);
  assert.equal(decodeInk(encodeInk(Array(256).fill(dot),4096)).length,256);
  assert.equal(decodeInk(encodeInk([long]))[0].points.length,2);
});

test('truncation, invalid alphabets, edits, oversized and unknown payloads are inert',()=>{
  const token=encodeInk([stroke([[40,40,.5],[240,40,.5]])]);
  for(const bad of [null,true,{},[],0,'','data:image/svg+xml,','A'.repeat(4097),
    'A'.repeat(4096),token+'=',token+'!',token.slice(2),token.slice(0,-1),
    (token[0]==='Z'?'A':'Z')+token.slice(1)])assert.equal(decodeInk(bad),null);
});
