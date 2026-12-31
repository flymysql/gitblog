import * as T from 'three';
import {createBoard} from './wall-board.js';
import {createWallEditor} from './wall-editor.js';
import {listNotes,postNote,parseWallHash} from './wall-store.js';
import {wallSlot,wallY,wallZ,width,height} from './wall-layout.js';

export function createWall(schedule){
  const bounds=new T.Box3(new T.Vector3(-width/2,wallY-height/2,wallZ-.15),
    new T.Vector3(width/2,wallY+height/2,wallZ));
  const frustum=new T.Frustum(),matrix=new T.Matrix4();
  const status=document.createElement('div');
  status.id='wall-status';status.hidden=true;status.setAttribute('role','status');
  document.getElementById('studio').append(status);
  let board,editor,timer,active=false,slot=12,request=0,nextCheck=0;
  let notes=[],pending=[];
  function notify(message){
    clearTimeout(timer);
    status.textContent=message;status.hidden=false;
    timer=setTimeout(()=>{status.hidden=true},4600);
  }
  function render(){
    board?.show([...pending,...notes]);
    schedule();
  }
  async function refresh(){
    const ticket=++request;
    nextCheck=Date.now()+60000;
    try{
      const latest=await listNotes();
      if(request!==ticket)return;
      if(!latest.length&&!notes.length&&!pending.length)return;
      notes=latest;
      pending=pending.filter(note=>!notes.some(item=>item.id===note.id));
      render();
    }catch{
      if(request!==ticket)return;
      nextCheck=Date.now()+20000;
      notify('暂时读不到墙上的便签，仍然可以写草稿。');
    }
  }
  // Defer the cork texture and public read until the board comes into view.
  function update(scene,camera){
    if(board&&Date.now()<nextCheck)return;
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(!frustum.setFromProjectionMatrix(matrix).intersectsBox(bounds))return;
    if(!board){
      board=createBoard(scene);
      if(notes.length||pending.length)render();
    }
    refresh();
  }
  async function publish({shape,ink}){
    const note={shape,ink,slot};
    const receipt=await postNote(note);
    note.id=receipt.id;
    if(receipt.pending)pending=[{...note,pending:true},...pending].slice(0,24);
    else notes=[note,...notes].slice(0,24);
    close();
    render();
    notify(receipt.pending?'便签已提交，公开状态待确认。':'便签已贴到墙上');
    // The initial paginated read may still be in flight on a slow connection.
    refresh();
  }
  function open(hit,note=null){
    editor??=createWallEditor({onPost:publish,onClose:close});
    if(hit?.object.userData.note){
      // The mesh is rectangular, but cut-out corners should expose the wall.
      // Read just one pixel on tap, never while hovering.
      const canvas=hit.object.material.map?.image;
      const x=canvas&&Math.floor(hit.uv.x*canvas.width);
      const y=canvas&&Math.floor((1-hit.uv.y)*canvas.height);
      if(!canvas||canvas.getContext('2d').getImageData(x,y,1,1).data[3]>200)note=hit.object.userData.note;
    }
    slot=hit?wallSlot(hit.point):note?.slot??12;
    active=true;editor.open(note);
  }
  function close(){
    if(!active)return;
    active=false;editor.close();schedule();
  }
  function fromLink(hash){
    const note=parseWallHash(hash);
    if(note)open(null,note);
  }
  return {update,open,close,fromLink,isOpen:()=>active};
}
