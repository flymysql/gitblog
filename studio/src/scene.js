import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createDeskPrint,printTexture} from './prints.js';
import {keyAtlas} from './keycaps.js';
import {createPerson} from './person.js';
import {decodeGeometry} from './geometry-codec.js';
import {regions} from './preview-layout.js';

const versions=STUDIO_ASSETS;
const asset=name=>'assets/'+name+'?v='+versions[name];
const srgb=T.SRGBColorSpace;
const loader=new T.ImageLoader();

async function loadGeometry(file,onProgress) {
  const response=await fetch(asset(file));
  if(!response.ok)throw new Error('GLB not found');
  const size=Number(response.headers.get('content-length'));
  let bytes=0;
  const report=onProgress&&size>0&&response.body&&typeof TransformStream!=='undefined';
  const body=report?new Response(response.body.pipeThrough(new TransformStream({
    transform(chunk,controller){
      bytes+=chunk.byteLength;
      onProgress(Math.min(1,bytes/size));
      controller.enqueue(chunk);
    }
  }))):response;
  let data=await body.arrayBuffer();
  onProgress?.(1);
  if(new Uint8Array(data)[0]===31){
    const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    data=await new Response(stream).arrayBuffer();
  }
  return (await new GLTFLoader().parseAsync(decodeGeometry(data),'')).scene;
}

// Keep texture slots and shader variants stable when the full maps arrive.
async function materials(jobs){
  const atlas=await loader.loadAsync(asset('preview.webp')).catch(()=>null);
  async function texture(name,color=false,tile=false){
    const url=asset(name+'.webp');
    let image;
    if(atlas){
      const [x,y,w,h]=regions[name]||[0,0,1,1];
      image=document.createElement('canvas');
      image.width=w;image.height=h;
      const ctx=image.getContext('2d');
      if(regions[name])ctx.drawImage(atlas,x,y,w,h,0,0,w,h);
      else{ctx.fillStyle='#8080ff';ctx.fillRect(0,0,1,1)}
    }else image=await loader.loadAsync(url);
    const tex=new T.Texture(image);
    tex.flipY=false;
    if(color)tex.colorSpace=srgb;
    if(tile)tex.wrapS=tex.wrapT=T.RepeatWrapping;
    tex.anisotropy=4;tex.needsUpdate=true;
    if(atlas)jobs.set(name,async()=>{
      const full=await loader.loadAsync(url);
      tex.dispose();tex.image=full;tex.needsUpdate=true;
    });
    return tex;
  }
  async function surface(name){
    const [map,roughnessMap,normalMap]=await Promise.all([
      texture(name+'-color',true,true),texture(name+'-rough',false,true),texture(name+'-normal',false,true)
    ]);
    return {map,normalMap,roughnessMap,roughness:.96,normalScale:new T.Vector2(1.15,1.15)};
  }
  return Promise.all([texture('bounce',true),texture('coast',true),surface('floor'),surface('oak')]);
}
function withBakedLight(shader){
  // Cycles already includes the diffuse part of sky and sunlight. Retain glossy reflections.
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_maps>',`
    #include <lights_fragment_maps>
    irradiance=lightMapIrradiance + .065*irradiance;
    iblIrradiance*=.08;
    reflectedLight.directDiffuse*=.035;
  `);
}
const scenery={
  photo0:'../assets/uploads/2026/06/covers/海门回声-一个寂静的生日夜晚.thumb.webp',
  photo1:'../assets/uploads/2026/12/ultracache-architecture/figure-01.thumb.webp',
  photo2:'../assets/uploads/2026/09/dsh-desktop-cover.thumb.webp',
  shelfPhoto:'../assets/uploads/2026/06/covers/海门回声-一个寂静的生日夜晚.thumb.webp'
};
export async function makeScene(canvas,schedule,onProgress){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  const scene=new T.Scene();
  const jobs=new Map();
  let full=false;
  const [model,[gi,coast,floor,oak]]=await Promise.all([
    loadGeometry('entry.bin',onProgress).catch(()=>{
      full=true;
      return loadGeometry('geometry.bin',onProgress);
    }),materials(jobs)
  ]);
  gi.channel=1;
  const env=document.createElement('canvas');
  env.width=768;env.height=384;
  env.getContext('2d').drawImage(coast.image,0,0,768,384);
  const ambient=new T.CanvasTexture(env);
  ambient.mapping=T.EquirectangularReflectionMapping;ambient.colorSpace=srgb;
  scene.environment=ambient;scene.environmentIntensity=.58;
  // Anchor the view through the windows on the seaward side of the panorama.
  const sky=new T.Mesh(new T.SphereGeometry(72,48,28),new T.ShaderMaterial({
    uniforms:{image:{value:coast},day:{value:1}},side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 p;
      void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform sampler2D image;uniform float day;varying vec3 p;
      void main(){
        vec3 v=normalize(p-cameraPosition);
        vec2 uv=vec2(fract(.495+atan(v.x,-v.z)*.15915494),.526-asin(clamp(v.y,-1.,1.))*.31830989);
        vec3 c=texture2D(image,uv).rgb;
        gl_FragColor=vec4(mix(c*vec3(.09,.13,.26),c*vec3(1.3,1.31,1.32),day),1.);
        #include <colorspace_fragment>
      }`
  }));
  sky.userData.spot='window';
  const hemi=new T.HemisphereLight(0xfffaf0,0xebc6a1,1.36);
  const sun=new T.DirectionalLight(0xffe8c4,2.68);
  sun.position.set(5.56,5.65,-6.85);sun.target.position.set(-1.3,0,.13);
  sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);
  Object.assign(sun.shadow.camera,{left:-6,right:6,top:5,bottom:-5,near:.15,far:21});
  sun.shadow.bias=-.00015;sun.shadow.normalBias=.013;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  const lamp=new T.PointLight(0xffae58,.68,1.86,2);lamp.position.set(.08,1.352,-1.31);
  scene.add(sky,model,sun,sun.target,hemi,lamp);
  // Keep the sealed letter hinged at its own centre in world coordinates.
  const letter=new T.Group(),pivot=new T.Vector3(-.126,.803,-.981);
  letter.position.copy(pivot);scene.add(letter);
  for(const part of [...model.children]){
    if(part.userData.spot==='letters')letter.attach(part);
  }
  const mats=new Map(),prints=[];
  function dress(obj){
    if(!obj.isMesh)return;
    let p=obj;while(p&&!p.userData.spot)p=p.parent;
    obj.userData.spot=p?.userData.spot||'shell';
    const baked=!!obj.geometry.attributes.uv1;
    const name=obj.material.name, key=name+(baked?'_gi':'');
    obj.castShadow=true;obj.receiveShadow=true;
    if(mats.has(key)){
      obj.material=mats.get(key);
      obj.castShadow=!obj.material.isMeshBasicMaterial&&!['keyAtlas','spineAtlas'].includes(name);
      return;
    }
    let m=obj.material.clone();
    const picture=name==='keyAtlas'?keyAtlas():printTexture(name);
    if(picture||scenery[name]){
      const map=picture?new T.CanvasTexture(picture):new T.Texture();
      if(!picture)jobs.set(name,async()=>{
        map.image=await loader.loadAsync(scenery[name]);map.needsUpdate=true;
        m.visible=true;
      });
      map.flipY=false;map.colorSpace=srgb;map.anisotropy=4;
      if(name==='keyAtlas'||name==='spineAtlas'){
        m=new T.MeshStandardMaterial({map,roughness:.61});
        if(name==='keyAtlas')Object.assign(m,{alphaTest:.25,polygonOffset:true,polygonOffsetFactor:-1});
      }else{
        m=new T.MeshBasicMaterial({map,color:name==='monitor'||name==='terminal'?'#fff':'#dcd6c9'});
        // Keep the backing paper visible until each photograph arrives.
        m.visible=!!picture;
        prints.push(m);
      }
      obj.castShadow=false;
    }else{
      if(['oak','wood','walnut','floor'].includes(name)){
        Object.assign(m,name==='floor'?floor:oak);
        m.color.set({oak:'#fff6e9',wood:'#f2dbc2',floor:'#f3eadc',walnut:'#aa9383'}[name]);
      }
      if(baked){
        m.lightMap=gi;m.lightMapIntensity=4.5;
        m.onBeforeCompile=withBakedLight;
      }
    }
    m.name=name;
    obj.material=m;mats.set(key,m);
  }
  model.traverse(dress);
  letter.traverse(dress);

  async function detailRoom(){
    const detailed=await loadGeometry('geometry.bin');
    // The letter and all dynamic objects live outside the architecture. Keep
    // them and their transforms intact even if a reader is mid-gesture.
    for(const part of [...detailed.children]){
      if(part.userData.spot==='letters')detailed.remove(part);
    }
    detailed.traverse(dress);
    scene.add(detailed);scene.remove(model);
    model.traverse(part=>part.geometry?.dispose());
    model.clear();
    oldDim=-1;
    renderer.shadowMap.needsUpdate=true;
    schedule();
  }
  const monitor=mats.get('monitor')?.map, desktop=monitor?.image;
  let projects;
  function setDeskScreen(repos,selected){
    if(!monitor)return;
    if(repos){
      projects??=createDeskPrint();
      projects.draw(repos,selected);
      monitor.image=projects.canvas;
    }else{
      if(monitor.image===desktop)return;
      monitor.image=desktop;
    }
    monitor.needsUpdate=true;
  }
  function lift(t){
    letter.rotation.set(.54*t,-.11*t,-.08*t);
    letter.position.copy(pivot);
    letter.position.y+=.19*t;
    letter.position.z+=.11*t;
  }
  let oldDim=-1;
  function lighting(t){
    if(t===oldDim)return;
    oldDim=t;
    sky.material.uniforms.day.value=1-t;scene.environmentIntensity=.58-.44*t;
    hemi.intensity=1.36-1.01*t;sun.intensity=2.68-2.48*t;lamp.intensity=.7+2.8*t;
    for(const m of mats.values())if(m.lightMap)m.lightMapIntensity=4.5-3.95*t;
    for(const m of prints)if(!['monitor','terminal'].includes(m.name))m.color.setScalar(.68-.49*t);
  }
  let person;
  const hands={hide:()=>person?.hands.hide(),hold:(...args)=>person?.hands.hold(...args)};
  const walk=(...args)=>person?.walk(...args);
  function refine(onHand){
    const personReady=loadGeometry('person.bin').then(body=>{
      person=createPerson(scene,body);
      schedule();
      onHand(person.handModel);
    }).catch(error=>console.warn('Person unavailable',error));
    // Give hands and photos a head start without blocking other upgrades
    // indefinitely on an unreliable connection.
    const startFullMaps=Promise.race([personReady,new Promise(resolve=>setTimeout(resolve,1600))]);
    const detailReady=full?startFullMaps:startFullMaps.then(detailRoom)
      .catch(error=>console.warn('Full room unavailable',error));
    const textures=Promise.race([detailReady,new Promise(resolve=>setTimeout(resolve,3600))]);
    for(const [name,load] of jobs){
      const ready=regions[name]?textures:Promise.resolve();
      ready.then(load).then(schedule).catch(error=>console.warn('Detail unavailable',name,error));
    }
    jobs.clear();
  }
  return {renderer,scene,lighting,lift,setDeskScreen,letterCenter:letter.position,walk,hands,refine};
}
