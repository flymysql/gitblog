// Only the build's local playlist can enable playback. No audio fetch on entry.
export function setupMusic(button,tracks,makeAudio=()=>new Audio()){
  button.hidden=!tracks.length;
  if(button.hidden)return;
  let audio,index=0,attempt=0;
  function show(playing,failed=false){
    button.setAttribute('aria-pressed',String(playing));
    button.title=failed?'播放失败，点击重试':playing?'暂停背景音乐':'播放背景音乐';
    button.setAttribute('aria-label',button.title);
  }
  async function play(){
    const token=++attempt;
    show(true);
    try{
      await audio.play();
    }catch{
      if(token!==attempt)return;
      audio.removeAttribute('src');
      show(false,true);
    }
  }
  show(false);
  button.onclick=()=>{
    if(!audio){
      audio=makeAudio();
      audio.preload='none';
      audio.volume=.22;
      audio.loop=tracks.length===1;
      audio.onpause=()=>{if(audio.paused)show(false)};
      audio.onplay=()=>{if(!audio.paused)show(true)};
      audio.onended=()=>{
        index=(index+1)%tracks.length;
        audio.src=tracks[index];
        play();
      };
    }
    if(!audio.paused){
      ++attempt;
      audio.pause();
      show(false);
      return;
    }
    if(!audio.src)audio.src=tracks[index];
    play();
  };
}
