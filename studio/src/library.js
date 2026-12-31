import * as T from 'three';
import {shelve,capacity} from './volumes.js';

const q=sel=>document.querySelector(sel);
const {clamp,smootherstep}=T.MathUtils;
const panel=q('#library'),title=q('#book-title'),search=q('#search-books');
const offset=new T.Vector3(),end=new T.Vector3(),face=new T.Quaternion();

export function createLibrary({scene,posts,schedule,onFind,onTake,reduced,hands}){
  let focus=null,taken=null,flight=null,found=posts,chapter=-1,query='',shelf;
  const byMesh=new Map(),moving=new Set();
  const show=()=>!panel.hidden;
  function bind(page){
    if(page===chapter)return;
    chapter=page;
    if(shelf){
      scene.remove(shelf.root);
      shelf.map.dispose();
      for(const {mesh} of shelf.books){mesh.geometry.dispose();mesh.material.dispose()}
    }
    moving.clear();byMesh.clear();focus=taken=flight=null;
    shelf=shelve(posts.slice(page*capacity,page*capacity+capacity));
    scene.add(shelf.root);
    for(const b of shelf.books){
      byMesh.set(b.mesh,b);
      // Simulate the warm strip of light under each board and the local
      // shadow at the recessed edge, including on the dark cloth jackets.
      b.mesh.material.emissiveMap=shelf.map;
      b.mesh.material.emissive.set(0xffe2bd);
    }
    paint();schedule();
  }
  function paint(){
    if(!shelf)return;
    for(const b of shelf.books){
      b.match=found.includes(b.post);
      const m=b.mesh.material;
      m.color.setScalar(!b.match?.17:1);
      m.emissiveIntensity=!b.match?.01:b===focus?.94:query?.67:.38;
    }
    schedule();
  }
  function caption(){
    q('#matches').textContent=found.length+' 本';
    title.disabled=!focus;
    title.textContent=focus?focus.post.title:found.length?'拖动选书 · 点击取阅':'没有匹配的书';
    if(focus){
      const info=document.createElement('small');
      info.textContent=focus.post.date.slice(0,10)+(matchMedia('(pointer:coarse)').matches?'　·　点击取书':'　·　取书  E');
      title.append(info);
    }else if(found.length){
      const hint=document.createElement('small');
      hint.className='gesture-hint';
      title.append(hint);
    }
    q('#prev-book').disabled=q('#next-book').disabled=!found.length;
  }
  function select(b){
    if(focus===b)return;
    if(focus)moving.add(focus);
    focus=b;if(b)moving.add(b);
    paint();caption();
  }
  function find(post){
    if(post)bind(Math.floor(posts.indexOf(post)/capacity));
    const b=post?shelf.books.find(book=>book.post===post):null;
    select(b);caption();paint();
    if(b)onFind(b);
  }
  function step(n){
    const old=found.indexOf(focus?.post);
    if(found.length)find(found[old<0?(n>0?0:found.length-1):(old+n+found.length)%found.length]);
  }
  function filter(){
    query=search.value.trim().toLowerCase();
    found=!query?posts:posts.filter(p=>[p.title,p.date,...p.tags].join(' ').toLowerCase().includes(query));
    find(query?found[0]:null);
  }
  search.addEventListener('input',filter);
  q('#prev-book').onclick=()=>step(-1);
  q('#next-book').onclick=()=>step(1);
  title.onclick=()=>{if(focus)onTake(focus)};
  function keyboard(e){
    if(!show()||e.target!==search)return false;
    if(e.isComposing)return true;
    if(e.key==='Escape'){
      search.value='';filter();search.blur();
    }else if(e.key==='Enter'&&focus)onTake(focus);
    else if(e.key==='ArrowDown')step(1);
    else if(e.key==='ArrowUp')step(-1);
    else return true;
    e.preventDefault();
    return true;
  }

  // The shelf is always part of the room. Only the search and title appear
  // when the player is in reach. No camera pose or navigation state lives here.
  function hud(visible){
    if(show()===visible)return;
    panel.hidden=!visible;
    if(!visible&&!taken){
      if(query){search.value='';filter()}
      select(null);
    }
    caption();
  }
  function bookFor(mesh){
    return byMesh.get(mesh);
  }
  function target(book){
    const p=book?book.home.clone():new T.Vector3(0,1.59,0);
    p.z=-.04;
    return shelf.root.localToWorld(p);
  }
  function nearest(ray){
    let choice=null,best=Infinity;
    for(const b of shelf.books){
      if(!b.match)continue;
      const p=target(b);
      const d=ray.distanceSqToPoint(p);
      if(d<best){best=d;choice=b}
    }
    return choice;
  }
  function highlight(b){
    if(show()&&!taken&&(b?.match||!query))select(b??null);
  }
  function pull(book,done){
    clearTimeout(fold);
    if(!book.match){search.value='';filter()}
    select(book);taken=book;panel.hidden=true;moving.delete(book);
    book.mesh.visible=true;
    flight={start:performance.now(),from:book.amount,done};
    schedule();
  }
  let fold;
  function putBack(done){
    if(!taken)return done();
    clearTimeout(fold);
    const from=flight?.from??0,progress=flight?.progress??1;
    flight={start:performance.now(),from,progress,reverse:progress,done};
    taken.mesh.visible=true;
    schedule();
  }
  function clear(){
    clearTimeout(fold);
    if(taken){
      settle(taken,0);
      taken.mesh.visible=true;
      taken.mesh.scale.setScalar(1);
      taken.mesh.position.copy(taken.home);taken.mesh.quaternion.copy(taken.rot);
      taken.amount=0;taken=flight=null;
      hands.hide();
    }
    search.value='';filter();hud(false);
  }
  function settle(book,progress){
    if(book.stack===null)return;
    for(const other of shelf.books){
      if(other.stack===book.stack&&other.index>book.index){
        other.mesh.position.y=other.home.y-book.thickness*smootherstep(progress,.33,.48);
      }
    }
  }
  function animate(t,dt,camera){
    for(const b of moving){
      if(b===taken)continue;
      const target=show()&&focus===b?1:0;
      b.amount=T.MathUtils.damp(b.amount,target,17,dt);
      if(Math.abs(b.amount-target)<.002||reduced.matches){b.amount=target;moving.delete(b)}
      b.mesh.position.copy(b.home);b.mesh.position.z+=.047*b.amount;b.mesh.quaternion.copy(b.rot);
    }
    if(flight){
      const {start,reverse,from,done}=flight;
      const u=reduced.matches?1:clamp((t-start)/(reverse==null?1370:Math.max(1,reverse*970)),0,1);
      const p=flight.progress=reverse==null?u:reverse*(1-u);
      const b=taken,m=b.mesh;
      settle(b,p);
      // Slide straight out until the cover clears the shelf, then turn it
      // towards the reader. Keep the book in front even very close to the wood.
      const faceTime=smootherstep(p,.35,.74);
      const fit=.182/(Math.tan(camera.fov*Math.PI/360)*Math.min(.67,camera.aspect*.96));
      const distance=Math.min(fit,Math.max(.216,(camera.position.x+4.19)*.76));
      end.set(0,-.018,-distance).applyMatrix4(camera.matrixWorld);
      shelf.root.worldToLocal(end);
      shelf.root.getWorldQuaternion(face).invert().multiply(camera.quaternion);
      offset.copy(b.home);
      const slack=clamp((camera.position.x+4.21)*.42,.1,.33);
      offset.z+=T.MathUtils.lerp(from*.047,slack,smootherstep(p,.17,.48));
      m.position.lerpVectors(offset,end,smootherstep(p,.32,.74));
      m.quaternion.slerpQuaternions(b.rot,face,faceTime);
      m.scale.setScalar(T.MathUtils.lerp(1,distance/fit,faceTime));
      hands.hold(m,p,Math.abs(b.rot.y)>.25,b.stack!==null,camera);
      if(u===1){
        flight=null;
        if(reverse!=null){
          b.amount=from;moving.add(b);taken=null;
          if(!query)select(null);
          done();
        }else{
          done();
          // The folded letter takes over the grip while the book is open.
          const release=()=>{hands.hide();m.visible=false;schedule()};
          if(reduced.matches)release();
          else fold=setTimeout(release,320);
        }
      }
    }
    if(flight||moving.size)schedule();
  }
  bind(0);
  return {forPost:post=>shelf.books.find(b=>b.post===post),hud,show,keyboard,bookFor,target,nearest,highlight,pull,putBack,clear,animate,focused:()=>focus,holding:()=>!!taken};
}
