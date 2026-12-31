import test from 'node:test';
import assert from 'node:assert/strict';
import {setupMusic} from '../src/music.js';

function player(tracks){
  const handlers=new Map(),icon={};
  const ownerDocument={
    addEventListener(type,fn){handlers.set(type,fn)},
    removeEventListener(type,fn){if(handlers.get(type)===fn)handlers.delete(type)}
  };
  const button={ownerDocument,contains:node=>node===button||node===icon,setAttribute(k,v){this[k]=v}};
  function send(type,opts={}){handlers.get(type)?.({type,isTrusted:true,button:0,...opts})}
  let instances=0;
  const fake={
    paused:true,history:[],
    play(){this.history.push(this.src);this.paused=false;this.onplaying();return Promise.resolve()},
    pause(){this.paused=true;this.onpause()},
    removeAttribute(k){delete this[k]}
  };
  setupMusic(button,tracks,()=>{instances++;return fake});
  assert.equal(instances,0);
  return {button,fake,send,icon,handlers};
}

test('empty playlist leaves no music control or audio request',()=>{
  const {button,handlers}=player([]);
  assert.equal(button.hidden,true);
  assert.equal(button.onclick,undefined);
  assert.equal(handlers.size,0);
});

test('first mouse drag, tap, or touch swipe starts once, then only the control can resume',()=>{
  for(const [type,pointerType] of [['pointerdown','mouse'],['pointerup','touch'],['pointerup','pen'],['touchend'],['click']]){
    const {fake,button,send,handlers}=player(['a']);
    send('pointerdown',{pointerType:'touch'});
    send('pointermove',{pointerType:'touch'});
    send('pointerdown',{pointerType:'mouse',button:2});
    send('click',{isTrusted:false});
    send('touchend',{touches:[{}]});
    assert.equal(fake.src,undefined);
    send(type,{pointerType});
    assert.deepEqual(fake.history,['a']);
    assert.equal(handlers.size,0);
    send('touchend');send('click');
    assert.equal(button.title,'暂停背景音乐');
    fake.currentTime=21;
    button.onclick();
    send('pointerdown',{pointerType:'mouse'});send('pointerup',{pointerType:'touch'});send('click');
    assert.equal(button.title,'继续播放背景音乐');
    assert.equal(fake.paused,true);
    button.onclick();
    assert.equal(fake.currentTime,21);
    assert.deepEqual(fake.history,['a','a']);
  }
});

test('a first press on the note icon is handled only by its button',()=>{
  const {button,send,icon,fake,handlers}=player(['a']);
  for(const type of ['pointerdown','pointerup','touchend','click'])send(type,{target:icon,pointerType:'mouse'});
  assert.equal(fake.src,undefined);
  button.onclick();
  assert.deepEqual(fake.history,['a']);
  assert.equal(handlers.size,0);
});

test('if the browser rejects a swipe, the next trusted tap can start playback',async()=>{
  const {button,fake,send}=player(['a']);
  const play=fake.play;
  fake.play=()=>Promise.reject(new DOMException('tap required','NotAllowedError'));
  send('pointerup',{pointerType:'touch'});
  await Promise.resolve();
  assert.equal(button.title,'播放背景音乐');
  fake.play=play;
  send('click');
  assert.equal(button.title,'暂停背景音乐');
  assert.deepEqual(fake.history,['a']);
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

test('a slow first gesture request can be cancelled without a late rejection breaking the next click',async()=>{
  const {button,fake,send}=player(['a']);
  let rejectFirst,aborted=false;
  const play=fake.play;
  fake.play=()=>new Promise((_,reject)=>{rejectFirst=reject});
  fake.load=()=>{aborted=true};
  send('pointerup',{pointerType:'touch'});
  assert.equal(button['aria-busy'],'true');
  assert.match(button.title,/取消/);
  button.onclick();
  assert.ok(aborted);
  assert.equal(fake.src,undefined);
  assert.equal(button['aria-busy'],'false');
  send('click');
  assert.equal(fake.src,undefined);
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
