// Only the build's local playlist can enable playback. No audio fetch on entry.
export function setupMusic(button,tracks,makeAudio=()=>new Audio()){
  button.hidden=!tracks.length;
  if(button.hidden)return;
  let audio,index=0,attempt=0,loading=false;
  const labels={idle:'播放背景音乐',loading:'背景音乐加载中，点击取消',playing:'暂停背景音乐',failed:'播放失败，点击重试'};
  function show(state){
    loading=state==='loading';
    button.setAttribute('aria-busy',String(loading));
    button.setAttribute('aria-pressed',String(loading||state==='playing'));
    button.title=labels[state];
    button.setAttribute('aria-label',button.title);
  }
  async function play(){
    const token=++attempt;
    show('loading');
    try{
      // Let the browser stream and decode the track, independent of the 3D
      // renderer. Start inside the click to retain mobile user activation.
      await audio.play();
      if(token===attempt&&!audio.paused)show('playing');
    }catch{
      if(token!==attempt)return;
      audio.removeAttribute('src');
      show('failed');
    }
  }
  show('idle');
  button.onclick=()=>{
    if(!audio){
      audio=makeAudio();
      audio.preload='none';
      audio.volume=.22;
      audio.loop=tracks.length===1;
      audio.onpause=()=>{if(audio.src&&audio.paused)show('idle')};
      audio.onplaying=()=>{if(!audio.paused)show('playing')};
      audio.onerror=()=>{if(audio.src){audio.removeAttribute('src');show('failed')}};
      audio.onended=()=>{
        index=(index+1)%tracks.length;
        audio.src=tracks[index];
        play();
      };
    }
    if(loading||!audio.paused){
      const cancel=loading;
      ++attempt;
      audio.pause();
      if(cancel){
        audio.removeAttribute('src');
        audio.load(); // Abort a pending network request, even on a slow link.
      }
      show('idle');
      return;
    }
    if(!audio.src)audio.src=tracks[index];
    play();
  };
}
