import test from 'node:test';
import assert from 'node:assert/strict';
import { bindInkSend, loadInkDraft, saveInkDraft } from '../../assets/js/ink-guestbook.js';
import { INKS, encodeInk } from '../../assets/js/ink-codec.js';

const mark = (points,eraser=false) => ({color:INKS[0],width:eraser?30:4,eraser,points});

function form() {
  const listeners={}, send={disabled:false}, input={value:'手绘留言'};
  const host={
    isConnected:true,
    addEventListener(name,fn,capture){ assert.equal(capture,true); listeners[name]=fn; },
    querySelector:() => send
  };
  const attachment={current:[mark([[11,20,.5]])]};
  const verify=bindInkSend(host,()=>input,()=>attachment.current);
  const click=()=>listeners.click({target:{closest:selector=>selector.endsWith('.tk-send')?send:null}});
  function enter(extra={}) {
    let blocked=false;
    listeners.keyup({key:'Enter',ctrlKey:true,target:input,stopPropagation(){blocked=true},...extra});
    return blocked;
  }
  return {input,host,attachment,verify,click,enter,send};
}

test('touch-generated clicks and keyboard shortcuts match exactly one top-level submission',()=>{
  for(const method of ['click','ctrl','meta']) {
    const {verify,click,enter,input}=form();
    if(method==='click')click();
    else assert.equal(enter({ctrlKey:method==='ctrl',metaKey:method==='meta'}),false);
    const payload={markdown:input.value,href:'https://example.org/notes.html#ink-private'};
    assert.equal(verify(payload),true);
    assert.equal(payload.href,'https://example.org/notes.html');
    assert.throws(()=>verify(payload),/已变化/);
  }
});

test('attachment changes during CAPTCHA stop sending even if the text stays the same',()=>{
  for(const change of ['add','replace','remove','caption','unmounted']) {
    const {host,input,send,attachment,click,enter,verify}=form();
    const payload={markdown:input.value};
    if(change==='add')attachment.current=null;
    click();
    if(change==='remove')attachment.current=null;
    if(change==='replace'||change==='add')attachment.current=[mark([[22,40,.5]])];
    if(change==='caption')input.value='改过的文字';
    if(change==='unmounted')host.isConnected=false;
    send.disabled=true;
    assert.equal(enter(),true);
    assert.throws(()=>verify(payload),/已变化/);
    assert.equal(payload.markdown,'手绘留言');
    if(host.isConnected) {
      send.disabled=false;
      click();
      assert.equal(verify({markdown:input.value}),!!attachment.current);
    }
  }
});

test('replies and ordinary text never inherit the drawing or the current drawing URL',()=>{
  const {input,attachment,verify,click,enter}=form();
  assert.equal(enter({isComposing:true}),true);
  click();
  for(const ids of [{pid:'abc'},{rid:'def'}]) {
    const reply={...ids,markdown:'回复',href:'https://example.org/notes.html#ink-secret'};
    assert.equal(verify(reply),false);
    assert.equal(reply.href,'https://example.org/notes.html');
  }
  assert.equal(verify({markdown:input.value}),true);
  attachment.current=null;
  input.value='普通留言';
  click();
  const text={markdown:input.value,href:'https://example.org/notes.html#other'};
  assert.equal(verify(text),false);
  assert.equal(text.href,'https://example.org/notes.html#other');
});

test('tab-local drafts retain pressure, fine details and erasers without lossy compression',()=>{
  let raw;
  const storage={getItem:()=>raw,setItem:(_,v)=>{raw=v},removeItem:()=>{raw=null}};
  const lines=[
    mark(Array.from({length:2500}, (_,i)=>[10+i%550,50+i%300,.17])),
    mark([[40,25,.2],[42,26,.87]],true)
  ];
  saveInkDraft(storage,lines);
  assert.ok(raw.length>4096);
  assert.deepEqual(loadInkDraft(storage),lines);
  const old=raw;
  assert.throws(()=>saveInkDraft(storage,[mark(Array(32769).fill([10,20,.5]))]));
  assert.equal(raw,old);
  assert.throws(()=>saveInkDraft({setItem:()=>{throw Error('quota')}},lines),/quota/);
  saveInkDraft(storage,[]);
  assert.equal(raw,null);
  assert.deepEqual(loadInkDraft(storage),[]);
  raw=encodeInk([mark([[55,80,.5]])]);
  assert.deepEqual(loadInkDraft(storage),[mark([[55,80,.5]])]);
});

test('draft restoration rejects malformed, out-of-bounds or oversized records',()=>{
  const valid=mark([[22,33,.5]]);
  for(const v of ['{','!','A'.repeat(512*1024+1), '[null]',
    ...[mark([]),mark([[601,10,.5]]),mark([[1,1,2]]),mark([[1,null,.2]]),
      {...valid,width:100},{...valid,color:'url(unknown)'},{...valid,eraser:'false'}].map(s=>JSON.stringify([s]))]) {
    assert.throws(()=>loadInkDraft({getItem:()=>v}));
  }
});
