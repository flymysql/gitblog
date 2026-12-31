// Only the build's local playlist can enable playback. No audio fetch on entry.
export function setupMusic(button,tracks,makeAudio=()=>new Audio()){
  button.hidden=!tracks.length;
  if(button.hidden)return;
  const doc=button.ownerDocument;
  let audio,index=0,attempt=0,loading=false;
  const labels={idle:'播放背景音乐',loading:'背景音乐加载中，点击取消',playing:'暂停背景音乐',paused:'继续播放背景音乐',failed:'播放失败，点击重试'};
  function show(state){
    loading=state==='loading';
    button.setAttribute('aria-busy',String(loading));
    button.setAttribute('aria-pressed',String(loading||state==='playing'));
    button.title=labels[state];
    button.setAttribute('aria-label',button.title);
  }
  // A touch swipe may never produce a click. Use its release, and start
  // mouse drags on press. Ignore the music button's own pointer sequence.
  const gestures=['pointerdown','pointerup','touchend','click'];
  function listen(){
    for(const type of gestures)doc.addEventListener(type,firstGesture,{capture:true,passive:true});
  }
  function stopListening(){
    for(const type of gestures)doc.removeEventListener(type,firstGesture,true);
  }
  function firstGesture(e){
    if(!e.isTrusted||e.isPrimary===false||e.button>0||e.touches?.length||button.contains(e.target))return;
    if(e.type==='pointerdown'&&e.pointerType!=='mouse')return;
    stopListening();
    start(true);
  }
  async function play(automatic=false){
    const token=++attempt;
    show('loading');
    try{
      // Let the browser stream and decode the track, independent of the 3D
      // renderer. Start inside the gesture to retain mobile user activation.
      await audio.play();
      if(token===attempt&&!audio.paused)show('playing');
    }catch(error){
      if(token!==attempt)return;
      audio.removeAttribute('src');
      // Some browsers only grant permission on a subsequent tap.
      if(automatic&&error?.name==='NotAllowedError'){
        show('idle');
        listen();
        return;
      }
      show('failed');
    }
  }
  show('idle');
  listen();
  function start(automatic){
    if(!audio){
      audio=makeAudio();
      audio.preload='none';
      audio.volume=.22;
      audio.loop=tracks.length===1;
      audio.onpause=()=>{if(audio.src&&audio.paused)show('paused')};
      audio.onplaying=()=>{if(!audio.paused)show('playing')};
      audio.onerror=()=>{if(audio.src){audio.removeAttribute('src');show('failed')}};
      audio.onended=()=>{
        index=(index+1)%tracks.length;
        audio.src=tracks[index];
        play();
      };
    }
    if(!audio.src)audio.src=tracks[index];
    play(automatic);
  }
  button.onclick=()=>{
    stopListening();
    if(loading||(audio&&!audio.paused)){
      const cancel=loading;
      ++attempt;
      audio.pause();
      if(cancel){
        audio.removeAttribute('src');
        audio.load(); // Abort a pending network request, even on a slow link.
      }
      show(cancel?'idle':'paused');
      return;
    }
    start(false);
  };
}
