import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {printTexture} from './prints.js';
import {keyAtlas} from './keycaps.js';
import {createPerson} from './person.js';

const version=new URL(import.meta.url).search;
const asset=name=>'assets/'+name+version;
const srgb=T.SRGBColorSpace;
const loader=new T.TextureLoader();
async function texture(file,color=false,tile=false) {
  const tex=await loader.loadAsync(asset(file));
  tex.flipY=false;
  if(color)tex.colorSpace=srgb;
  if(tile)tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.anisotropy=4;
  return tex;
}
async function loadGeometry(file='geometry.bin') {
  const response=await fetch(asset(file));
  if(!response.ok)throw new Error('GLB not found');
  let data=await response.arrayBuffer();
  if(new Uint8Array(data)[0]===31){
    const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    data=await new Response(stream).arrayBuffer();
  }
  return (await new GLTFLoader().parseAsync(data,'')).scene;
}
async function surface(name){
  const [map,roughnessMap,normalMap]=await Promise.all([texture(name+'-color.webp',true,true),texture(name+'-rough.webp',false,true),texture(name+'-normal.webp',false,true)]);
  return {map,normalMap,roughnessMap,roughness:.96,normalScale:new T.Vector2(1.15,1.15)};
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
export async function makeScene(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  const scene=new T.Scene();
  const [model,gi,coast,floor,oak,body]=await Promise.all([
    loadGeometry(),texture('bounce.webp',true),texture('coast.webp',true),surface('floor'),surface('oak'),loadGeometry('person.bin')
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
  const mats=new Map(),prints=[],jobs=[];
  for(const group of [model,letter])group.traverse(obj=>{
    if(!obj.isMesh)return;
    let p=obj;while(p&&!p.userData.spot)p=p.parent;
    obj.userData.spot=p?.userData.spot||'shell';
    const baked=!!obj.geometry.attributes.uv1;
    const name=obj.material.name, key=name+(baked?'_gi':'');
    obj.castShadow=true;obj.receiveShadow=true;
    if(mats.has(key)){obj.material=mats.get(key);return}
    let m=obj.material.clone();
    const picture=name==='keyAtlas'?keyAtlas():printTexture(name);
    if(picture||scenery[name]){
      const map=picture?new T.CanvasTexture(picture):new T.Texture();
      // The renderer sleeps between interactions, so finish the pictures
      // before drawing the first frame even with reduced motion enabled.
      if(!picture)jobs.push(loader.loadAsync(scenery[name]).then(tex=>{
        map.image=tex.image;map.needsUpdate=true;
      }).catch(()=>{m.map=null;m.needsUpdate=true}));
      map.flipY=false;map.colorSpace=srgb;map.anisotropy=4;
      if(name==='keyAtlas'||name==='spineAtlas'){
        m=new T.MeshStandardMaterial({map,roughness:.61});
        if(name==='keyAtlas')Object.assign(m,{alphaTest:.25,polygonOffset:true,polygonOffsetFactor:-1});
      }else{
        m=new T.MeshBasicMaterial({map,color:name==='monitor'||name==='terminal'?'#fff':'#dcd6c9'});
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
  });
  await Promise.all(jobs);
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
  return {renderer,scene,lighting,lift,letterCenter:letter.position,...createPerson(scene,body)};
}
