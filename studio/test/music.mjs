import test from 'node:test';
import assert from 'node:assert/strict';
import {setupMusic} from '../src/music.js';

function player(tracks){
  const button={setAttribute(k,v){this[k]=v}};
  let instances=0;
  const fake={
    paused:true,history:[],
    play(){this.history.push(this.src);this.paused=false;this.onplaying();return Promise.resolve()},
    pause(){this.paused=true;this.onpause()},
    removeAttribute(k){delete this[k]}
  };
  setupMusic(button,tracks,()=>{instances++;return fake});
  assert.equal(instances,0);
  return {button,fake};
}

test('empty playlist leaves no music control or audio request',()=>{
  const {button}=player([]);
  assert.equal(button.hidden,true);
  assert.equal(button.onclick,undefined);
});

test('a click starts quiet music, another pauses and the playlist wraps',()=>{
  const {button,fake}=player(['a','b']);
  assert.equal(button.hidden,false);
  assert.equal(button['aria-pressed'],'false');
  assert.equal(fake.src,undefined);
  button.onclick();
  assert.equal(fake.preload,'none');
  assert.equal(button['aria-pressed'],'true');
  assert.ok(fake.volume>0&&fake.volume<.3);
  button.onclick();
  assert.equal(fake.paused,true);
  assert.equal(button['aria-pressed'],'false');
  button.onclick();
  fake.onended();
  fake.onended();
  assert.deepEqual(fake.history,['a','a','b','a']);
  fake.pause();
  assert.equal(button['aria-pressed'],'false');
});

test('a slow audio request can be cancelled without a late rejection breaking the next click',async()=>{
  const {button,fake}=player(['a']);
  let rejectFirst,aborted=false;
  const play=fake.play;
  fake.play=()=>new Promise((_,reject)=>{rejectFirst=reject});
  fake.load=()=>{aborted=true};
  button.onclick();
  assert.equal(button['aria-busy'],'true');
  assert.match(button.title,/取消/);
  button.onclick();
  assert.ok(aborted);
  assert.equal(fake.src,undefined);
  assert.equal(button['aria-busy'],'false');
  fake.play=play;
  button.onclick();
  rejectFirst(new Error('cancelled'));
  await Promise.resolve();
  assert.equal(button.title,'暂停背景音乐');
  assert.equal(fake.src,'a');
});

test('a single track loops and rejected playback can be retried by hand',async()=>{
  const {button,fake}=player(['a']);
  const play=fake.play;
  fake.play=()=>Promise.reject(new Error('blocked'));
  button.onclick();
  await Promise.resolve();
  assert.equal(button['aria-pressed'],'false');
  assert.match(button.title,/重试/);
  fake.play=play;
  button.onclick();
  assert.equal(fake.loop,true);
  assert.deepEqual(fake.history,['a']);
});
