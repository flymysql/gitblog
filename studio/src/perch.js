import * as T from 'three';

// Feet touch the upper surface of the two level runs of the bough.
export const perches=[[.64,2.048,-3.87],[.09,1.88,-3.78]];

export function makePerch(){
  const positions=[],colors=[],indices=[];
  const V=T.Vector3, bark=new T.Color(0x735542);
  const foliage=[0x637441,0x718e50,0x445f3f,0x879b54,0x496d4a].map(c=>new T.Color(c));
  function vertex(p,c,light=1){
    positions.push(p.x,p.y,p.z);
    colors.push(c.r*light,c.g*light,c.b*light);
    return positions.length/3-1;
  }

  // Sweep tapered rings, keeping the ridges and grain aligned along each limb.
  function branch(path,sides=6){
    const points=path.map(([x,y,z])=>new V(x,y,z));
    const start=positions.length/3;
    points.forEach((p,i)=>{
      const axis=points[Math.min(i+1,points.length-1)].clone().sub(points[Math.max(i-1,0)]).normalize();
      const up=new V(-axis.y,axis.x,0).normalize(),across=axis.clone().cross(up);
      for(let j=0;j<sides;j++){
        const a=j*2*Math.PI/sides;
        const grain=Math.sin(j*14.3+i*.65);
        const r=path[i][3]*(j===0?1:1+.075*grain);
        const q=p.clone().addScaledVector(up,r*Math.cos(a)).addScaledVector(across,r*Math.sin(a));
        const k=vertex(q,bark,.88+.26*Math.cos(a)+.22*grain);
        if(!i)continue;
        const next=start+i*sides+(j+1)%sides;
        indices.push(k-sides,next-sides,k, k,next-sides,next);
      }
    });
    return points.at(-1);
  }

  // Long, folded leaves in a spray, with a raised rib and lighter new tips.
  function spray(path,angle){
    const tip=branch(path),joint=new V(...path.at(-2));
    for(let n=0;n<6;n++){
      const base=tip.clone().lerp(joint,n*n*.024);
      const a=angle+[0,.71,-.82,1.62,-1.87,2.56][n];
      const length=.075+.022*Math.sin(5*n+angle);
      const axis=new V(Math.cos(a),Math.sin(a),.63*Math.sin(n*4+angle)).setLength(length);
      const side=new V(-axis.y,axis.x,0).setLength(.19*length).applyAxisAngle(axis.clone().normalize(),Math.sin(2*n+angle));
      const c=foliage[(n+path.length)%foliage.length];
      const stem=vertex(base,c,.54);
      let prev=stem;
      for(const t of [.24,.55,.81]){
        const center=base.clone().addScaledVector(axis,t);
        center.y+=.012*Math.sin(Math.PI*t);
        const width=Math.sin(t*Math.PI);
        const k=vertex(center.clone().addScaledVector(side,-width),c,.7+t*.51);
        vertex(center.clone().add(new V(0,.003,.004)),c,1+t*.6);
        vertex(center.clone().addScaledVector(side,width),c,.54+t*.6);
        if(prev===stem)indices.push(prev,k,k+1,prev,k+1,k+2);
        else indices.push(prev,k,k+1,prev,k+1,prev+1, prev+1,k+1,k+2,prev+1,k+2,prev+2);
        prev=k;
      }
      const end=vertex(base.add(axis),c,1.55);
      indices.push(prev,end,prev+1,prev+1,end,prev+2);
    }
  }

  branch([
    [-.96,1.39,-4.02,.074],[-.57,1.57,-3.94,.056],[-.36,1.712,-3.88,.046],
    [-.15,1.768,-3.81,.036],[-.073,1.826,-3.79,.03],
    [.005,1.856,-3.78,.024],[.09,1.857,-3.78,.023],[.166,1.858,-3.78,.022],
    [.245,1.917,-3.8,.021],[.367,1.949,-3.82,.022],[.44,1.99,-3.85,.018],
    [.55,2.031,-3.87,.017],[.64,2.032,-3.87,.016],[.718,2.033,-3.87,.015],
    [.825,2.08,-3.9,.014],[.925,2.091,-3.95,.011],[1.04,2.17,-4.01,.01]
  ],14);
  spray([[-.15,1.768,-3.81,.014],[-.081,1.718,-3.85,.009],[.017,1.693,-3.86,.005],[.086,1.624,-3.9,.002]],-.7);
  spray([[.367,1.949,-3.82,.011],[.454,1.906,-3.86,.008],[.51,1.847,-3.88,.005],[.618,1.826,-3.9,.002]],-.45);
  spray([[.454,1.906,-3.86,.005],[.468,1.822,-3.8,.004],[.446,1.779,-3.76,.002]],-1.8);
  spray([[.925,2.091,-3.95,.008],[1.061,2.073,-3.92,.006],[1.164,2.102,-3.89,.002]],.31);
  spray([[1.04,2.17,-4.01,.01],[1.119,2.231,-4,.008],[1.178,2.296,-3.99,.005],[1.276,2.332,-4.04,.002]],.4);
  spray([[1.119,2.231,-4,.006],[1.088,2.322,-4.03,.004],[1.091,2.391,-4.04,.002]],1.4);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const perch=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.85}));
  perch.raycast=()=>{};
  return perch;
}
