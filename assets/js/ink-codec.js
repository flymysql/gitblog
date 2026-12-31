// A single 600 × 400 guestbook drawing travels in a Markdown link fragment.
// The only decoded values are numeric points and styles from a fixed palette.
export const INKS = Object.freeze(['#243e38','#315fad','#b34838','#c28423','#73548c']);
const MAX_CHARS=4096, MAX_STROKES=256, MAX_POINTS=32768, MAX_PER_STROKE=4096;
const inRange=(n,max)=>Number.isFinite(n)&&n>=0&&n<=max;

// Mark each point with the largest Ramer–Douglas–Peucker tolerance at which
// it survives. Reuse one traversal for every candidate size, without recursion.
function importance(points,budget){
  const last=points.length-1, scores=new Float64Array(points.length);
  scores[0]=scores[last]=Infinity;
  if(last<2)return scores;
  const stack=[[0,last,Infinity]];
  while(stack.length){
    const [a,b,limit]=stack.pop();
    const [x,y]=points[a],dx=points[b][0]-x,dy=points[b][1]-y;
    const len=dx*dx+dy*dy;
    let best=0,index;
    budget.left-=b-a-1;
    if(budget.left<0)return null;
    for(let i=a+1;i<b;i++){
      const u=points[i][0]-x,v=points[i][1]-y;
      const t=len?Math.max(0,Math.min(1,(u*dx+v*dy)/len)):0;
      const distance=(u-t*dx)**2+(v-t*dy)**2;
      if(distance>best){best=distance;index=i}
    }
    if(best<=.25**2)continue;
    const score=scores[index]=Math.min(limit,best);
    if(index>a+1)stack.push([a,index,score]);
    if(b>index+1)stack.push([index,b,score]);
  }
  return scores;
}

function toToken(bytes){
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}

// Small checksum for truncated, edited or mistyped fragments.
function checksum(bytes){
  let sum=0;
  for(const byte of bytes)sum=(sum*31+byte)&65535;
  return sum;
}

// Version 1. Header holds the coordinate shift and stroke count. Each stroke
// reuses the previous style if possible and carries a point count, pressure
// mode, absolute start, then short (3/5/7-bit) deltas or absolute positions.
function pack(strokes,maxBytes,shift,tolerance,varyPressure){
  const bytes=[0x10+shift,strokes.length-1];
  let buffer=0,bits=0,previous=-1;
  function put(value,size){
    buffer=(buffer<<size)|value;
    bits+=size;
    while(bits>=8){bits-=8;bytes.push((buffer>>>bits)&255)}
  }
  const grid=1<<shift;
  for(const {style,points,scores} of strokes){
    const samples=tolerance?points.filter((_,i)=>scores[i]>tolerance*tolerance):points;
    put(+(style===previous),1);
    if(style!==previous)put(style,10);
    previous=style;
    const count=samples.length;
    put(count<8?count:0,3);
    if(count>=8)put(count-1,12);
    const pressure=samples.map(p=>Math.round((p[2]??.5)*14));
    const varied=varyPressure&&pressure.some(p=>p!==pressure[0]);
    put(varied?15:Math.round(pressure.reduce((a,b)=>a+b,0)/count),4);
    let x=0,y=0;
    for(let i=0;i<count;i++){
      if(bytes.length+2>maxBytes)return null;
      const nx=Math.round(samples[i][0]/grid),ny=Math.round(samples[i][1]/grid);
      const dx=nx-x,dy=ny-y;
      const range=Math.max(dx,dy,-1-dx,-1-dy);
      const mode=i===0?3:range<4?0:range<16?1:range<64?2:3;
      if(i)put(mode,2);
      if(mode===3){put(nx,10-shift);put(ny,9-shift)}
      else{
        const size=3+2*mode,half=1<<(size-1);
        put(dx+half,size);put(dy+half,size);
      }
      if(varied)put(pressure[i],4);
      x=nx;y=ny;
    }
  }
  if(bits)put(0,8-bits);
  if(bytes.length+2>maxBytes)return null;
  const sum=checksum(bytes);
  bytes.push(sum>>8,sum&255);
  return toToken(bytes);
}

export function encodeInk(strokes,maxChars=440){
  if(!Array.isArray(strokes)||!strokes.length||strokes.length>MAX_STROKES||
    !Number.isFinite(maxChars)||maxChars<1)return null;
  const maxBytes=Math.floor(Math.min(MAX_CHARS,Math.floor(maxChars))*3/4);
  const lines=[];
  let count=0;
  for(const s of strokes){
    const color=INKS.indexOf(s?.color),points=s?.points;
    if(color<0||!inRange(s.width,64)||s.width<1||!Array.isArray(points)||
      !points.length||points.length>MAX_PER_STROKE||(count+=points.length)>MAX_POINTS)return null;
    for(const p of points){
      if(!Array.isArray(p)||!inRange(p[0],600)||!inRange(p[1],400)||
        (p[2]!==undefined&&!inRange(p[2],1)))return null;
    }
    const style=(color<<7)|(s.eraser?64:0)|(Math.round(s.width)-1);
    lines.push({style,points});
  }
  const raw=pack(lines,maxBytes,0,0,true);
  if(raw)return raw;
  // Bound pathological zig-zags. Never silently drop a whole stroke.
  const budget={left:2000000};
  for(const line of lines){
    line.scores=importance(line.points,budget);
    if(!line.scores)return null;
  }
  for(const error of [.3,.6,1,1.5,2,2.75,3.5,4.5,6]){
    const shift=error<1.5?0:error<3.5?1:2;
    const token=pack(lines,maxBytes,shift,error,true)||pack(lines,maxBytes,shift,error,false);
    if(token)return token;
  }
  return null;
}

export function decodeInk(token){
  if(typeof token!=='string'||token.length>MAX_CHARS||token.length<11||
    !/^[a-zA-Z0-9_-]+$/.test(token))return null;
  try{
    const bytes=Uint8Array.from(atob(token.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    const end=bytes.length-2;
    if(toToken(bytes)!==token||checksum(bytes.subarray(0,end))!==bytes[end]*256+bytes[end+1])return null;
    const shift=bytes[0]-0x10;
    if(shift<0||shift>2)return null;
    const grid=1<<shift,strokes=[];
    let offset=2,bits=0,buffer=0,style=-1,total=0;
    function read(size){
      while(bits<size){
        if(offset>=end)throw new Error('Incomplete stroke');
        buffer=(buffer<<8)|bytes[offset++];bits+=8;
      }
      bits-=size;
      return (buffer>>>bits)&((1<<size)-1);
    }
    for(let k=0;k<=bytes[1];k++){
      if(!read(1))style=read(10);
      const color=INKS[style>>7];
      if(!color)return null;
      const shortCount=read(3),count=shortCount||(read(12)+1),pressure=read(4);
      if(!shortCount&&count<8)return null;
      if((total+=count)>MAX_POINTS)return null;
      const points=[];
      let x=0,y=0;
      for(let i=0;i<count;i++){
        const mode=i?read(2):3;
        if(mode===3){x=read(10-shift);y=read(9-shift)}
        else{
          const size=3+2*mode,half=1<<(size-1);
          x+=read(size)-half;y+=read(size)-half;
        }
        const p=pressure===15?read(4):pressure;
        if(x<0||x*grid>600||y<0||y*grid>400||p>14)return null;
        points.push([x*grid,y*grid,p/14]);
      }
      strokes.push({color,width:(style&63)+1,eraser:!!(style&64),points});
    }
    return offset===end&&(!bits||read(bits)===0)?strokes:null;
  }catch{return null}
}
