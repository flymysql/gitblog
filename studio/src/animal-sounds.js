// Short, non-musical calls. The same envelope drives the beak and the sound.
export function birdCalls(random=Math.random){
  const calls=[];
  for(let i=0,t=0,n=random()>.5?4:5;i<n;i++){
    const duration=.079+random()*.07;
    calls.push({t,duration,low:1820+random()*710,high:3500+random()*1130});
    t+=duration+.028+random()*.06+(i===1 ? .105 : 0);
  }
  return calls;
}

export function beakAt(calls,time){
  for(const {t,duration} of calls){
    const u=(time-t)/duration;
    if(u>=0&&u<=1)return Math.sin(Math.PI*u)**.6;
  }
  return 0;
}

export function animalSounds(){
  let context,noise,output;
  let lastBird=-1,lastVoice=-1,lastPaws=-1;
  function envelope(source,start,duration,peak){
    const gain=context.createGain();
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(peak,start+duration*.18);
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
    source.connect(gain).connect(output);
  }
  function chirp(time,duration,low,high){
    const osc=context.createOscillator();
    const hz=osc.frequency;
    hz.setValueAtTime(low,time);
    hz.exponentialRampToValueAtTime(high,time+duration*.25);
    hz.exponentialRampToValueAtTime(low*.89,time+duration*.76);
    hz.exponentialRampToValueAtTime(low*1.27,time+duration);
    envelope(osc,time,duration,.056);
    osc.start(time);osc.stop(time+duration);
  }
  function meow(time){
    // A rising and falling voice with moving resonances as the mouth opens
    // and closes. Keep a single source for all three bands.
    const voice=context.createOscillator(),level=context.createGain();
    const duration=.45+Math.random()*.12,pitch=.95+Math.random()*.1;
    voice.type='sawtooth';
    function contour(param,points,scale=1){
      param.setValueAtTime(points[0]*scale,time);
      for(let i=1;i<points.length;i+=2){
        param.linearRampToValueAtTime(points[i+1]*scale,time+points[i]*duration);
      }
    }
    contour(voice.frequency,[370,.14,535,.26,655,.34,633,.42,646,.62,581,.82,407,1,313],pitch);
    contour(level.gain,[0,.08,.32,.22,1,.52,.9,.76,.56,.94,.09,1,0]);
    level.connect(output);
    for(const [volume,bands] of [
      [.115,[410,.29,805,.55,905,.9,430,1,370]],
      [.095,[1590,.21,2050,.43,1830,.84,980,1,910]],
      [.045,[2750,.26,3330,.72,2420,1,2010]]
    ]){
      const filter=context.createBiquadFilter(),mix=context.createGain();
      filter.type='bandpass';filter.Q.value=2.8;
      contour(filter.frequency,bands);
      mix.gain.value=volume;
      voice.connect(filter).connect(mix).connect(level);
    }
    voice.start(time);voice.stop(time+duration);
  }
  function paw(time,frequency,volume){
    if(!noise){
      noise=context.createBuffer(1,Math.round(context.sampleRate*.085),context.sampleRate);
      const samples=noise.getChannelData(0);
      for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    }
    const grain=context.createBufferSource(),filter=context.createBiquadFilter();
    grain.buffer=noise;filter.type='lowpass';filter.frequency.value=frequency;
    grain.connect(filter);
    envelope(filter,time,.08,volume);
    grain.start(time);grain.stop(time+.085);
  }
  return (effect,calls=[])=>{
    try{
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)return;
      if(!context){
        context=new Audio();
        output=context.createGain();
        output.gain.value=.84;output.connect(context.destination);
      }
      if(context.state==='suspended')context.resume().catch(()=>{});
      const now=context.currentTime;
      if(effect==='bird'&&now-lastBird>=.72){
        lastBird=now;
        for(const c of calls)chirp(now+c.t,c.duration,c.low,c.high);
      }else if(effect==='meow'&&now-lastVoice>=.7){
        lastVoice=now;
        meow(now);
      }else if(effect==='jump'&&now-lastPaws>=.36){
        lastPaws=now;
        paw(now+.1,490,.22);
      }
    }catch{ /* Audio permission is optional. The animals can always move. */ }
  };
}
