import * as THREE from './vendor/three/build/three.module.js';
import { EffectComposer } from './vendor/three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GLTFLoader } from './vendor/three/examples/jsm/loaders/GLTFLoader.js';

const TAU=Math.PI*2;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const follow=(a,b,rate,dt)=>mix(a,b,1-Math.exp(-rate*dt));
const rand=(a,b)=>a+Math.random()*(b-a);
const pick=a=>a[Math.floor(Math.random()*a.length)];
const colorSet={
  space:[0x8fe9ff,0x577eff,0xf970b8,0xffb66f],
  runner:[0x70f2ed,0xfe77cd,0x9c80ff,0xffca75],
  memory:[0x6df3d7,0x85c9ff,0xffa8e1,0xf9ce78],
  drift:[0xffad68,0x78f4ea,0xff67c9,0x9e91ff]
};
function makeMaterial(world,type,props){
  const material=new THREE[type](props);world.resources.add(material);return material;
}
function makeGeometry(world,type,...args){
  const cacheable=type!=='ExtrudeGeometry'&&type!=='BufferGeometry',key=cacheable?type+':'+JSON.stringify(args):null;
  if(key&&world.geometryCache.has(key))return world.geometryCache.get(key);
  const geometry=new THREE[type](...args);world.resources.add(geometry);if(key)world.geometryCache.set(key,geometry);return geometry;
}
function keep(world,resource){if(resource)world.resources.add(resource);return resource;}
const QUALITY={
  low:{ratio:.64,min:.48,max:.78,bloom:false,shadows:false,environment:false},
  medium:{ratio:.9,min:.68,max:1.08,bloom:true,shadows:false,environment:true},
  high:{ratio:1.25,min:.88,max:1.5,bloom:true,shadows:true,environment:true},
  ultra:{ratio:1.65,min:1.12,max:1.9,bloom:true,shadows:true,environment:true}
};
function loadGLB(world,url){
  const loader=new GLTFLoader();
  return fetch(url).then(response=>{if(!response.ok)throw new Error('3B model varlığı yüklenemedi: '+url);return response.arrayBuffer();}).then(binary=>loader.parseAsync(binary,new URL('.',new URL(url,document.baseURI)).href)).then(gltf=>{
    const root=gltf.scene;
    root.traverse(node=>{
      if(!node.isMesh)return;
      keep(world,node.geometry);node.castShadow=world.renderer.shadowMap.enabled;node.receiveShadow=true;
      for(const material of (Array.isArray(node.material)?node.material:[node.material]))if(material){
        keep(world,material);
        for(const key of ['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap','bumpMap','lightMap'])keep(world,material[key]);
      }
    });
    for(const clip of gltf.animations)keep(world,clip);
    return {scene:root,animations:gltf.animations};
  });
}
function normalizeModel(root,size,faceForward=true){
  root.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(root),extent=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  const target=Math.min(size[0]/Math.max(extent.x,.001),size[1]/Math.max(extent.y,.001),size[2]/Math.max(extent.z,.001));
  root.scale.multiplyScalar(target);root.position.sub(center.multiplyScalar(target));
  if(faceForward)root.rotation.y=Math.PI;
  root.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
  return root;
}
function tuneSpaceModel(world,root,bodyTint,accent){
  const base=new THREE.Color(bodyTint),glowColor=new THREE.Color(accent);
  root.traverse(node=>{
    if(!node.isMesh)return;
    const source=Array.isArray(node.material)?node.material:[node.material];
    const tuned=source.map(original=>{
      const material=keep(world,original.clone());
      material.color?.lerp(base,.46);material.color?.multiplyScalar(.84);material.emissive?.copy(glowColor).multiplyScalar(.022);
      if('emissiveIntensity'in material)material.emissiveIntensity=.075;
      if('roughness'in material)material.roughness=Math.max(.3,material.roughness||0);
      if('metalness'in material)material.metalness=Math.min(.82,Math.max(.48,material.metalness||0));
      if('envMapIntensity'in material)material.envMapIntensity=.72;
      material.needsUpdate=true;return material;
    });
    node.material=Array.isArray(node.material)?tuned:tuned[0];
  });
  return root;
}

function makeCanvasTexture(world,canvas){
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=THREE.RepeatWrapping;texture.wrapT=THREE.RepeatWrapping;keep(world,texture);return texture;
}
function skyCanvas(world,kind){
  const c=document.createElement('canvas');c.width=1024;c.height=512;const g=c.getContext('2d');
  const grad=g.createLinearGradient(0,0,0,512);
  if(kind==='space'){grad.addColorStop(0,'#050817');grad.addColorStop(.5,'#101736');grad.addColorStop(1,'#160e31');}
  else if(kind==='runner'){grad.addColorStop(0,'#100b24');grad.addColorStop(.45,'#362657');grad.addColorStop(.76,'#a24c79');grad.addColorStop(1,'#17142b');}
  else if(kind==='memory'){grad.addColorStop(0,'#071b22');grad.addColorStop(.55,'#0a2638');grad.addColorStop(1,'#141630');}
  else{grad.addColorStop(0,'#090b24');grad.addColorStop(.48,'#442149');grad.addColorStop(.72,'#bd556e');grad.addColorStop(1,'#141328');}
  g.fillStyle=grad;g.fillRect(0,0,c.width,c.height);
  const seed=kind==='space'?18:kind==='runner'?39:kind==='memory'?61:84;
  let s=seed;const random=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};
  const glows=kind==='space'?18:36;
  for(let i=0;i<glows;i++){
    const x=random()*c.width,y=random()*c.height*.82,r=kind==='space'?45+random()*120:38+random()*95;
    const colors=kind==='space'?['#1768b2','#9a367a','#416bba']:kind==='runner'?['#f0359b','#45c6e4','#824bdb']:kind==='memory'?['#13cdb7','#386cbd','#773bbb']:['#ff458d','#49dfe0','#774bcb'];
    const rad=g.createRadialGradient(x,y,0,x,y,r);rad.addColorStop(0,colors[i%colors.length]+'65');rad.addColorStop(1,colors[i%colors.length]+'00');g.fillStyle=rad;g.fillRect(x-r,y-r,r*2,r*2);
  }
  if(kind==='space'||kind==='memory'){
    for(let i=0;i<520;i++){const x=random()*c.width,y=random()*c.height,r=.25+random()*1.35;g.globalAlpha=.22+random()*.65;g.fillStyle=i%5===0?'#b4f7ff':'#edf4ff';g.beginPath();g.arc(x,y,r,0,TAU);g.fill();}
  }else{
    const baseline=388;
    for(let i=0;i<78;i++){
      const w=6+random()*20,h=26+random()*160,x=i*14-10;
      g.fillStyle=i%4===0?'#17152f':'#17132a';g.fillRect(x,baseline-h,w,h);
      for(let y=baseline-h+6;y<baseline-4;y+=9)for(let xx=x+3;xx<x+w-2;xx+=6){if(random()>.38){g.globalAlpha=.25+random()*.4;g.fillStyle=i%3===0?'#80dff0':'#ff73c5';g.fillRect(xx,y,2,3);}}
    }
    g.globalAlpha=.5;g.fillStyle=kind==='runner'?'#ff83ca':'#ffd38d';g.fillRect(0,baseline,c.width,1);
  }
  g.globalAlpha=1;
  const texture=makeCanvasTexture(world,c);texture.mapping=THREE.EquirectangularReflectionMapping;return texture;
}
function createWorld(container,kind,camera,quality,mobile,bloomStrength,autoQuality=false){
  const scene=new THREE.Scene(),resources=new Set(),geometryCache=new Map();
  const initialQuality=QUALITY[quality]?quality:'medium';let tier=QUALITY[initialQuality];
  const performanceSensitive=kind==='space'||kind==='drift';
  const ratioFor=(q,t)=>performanceSensitive?Math.min(t.ratio,q==='ultra'?1.35:q==='high'?1:.9):t.ratio;
  let pixelRatio=Math.min(window.devicePixelRatio||1,ratioFor(initialQuality,tier)*(mobile?.86:1));
  const renderer=new THREE.WebGLRenderer({antialias:!performanceSensitive&&(initialQuality==='high'||initialQuality==='ultra'),alpha:false,powerPreference:'high-performance',stencil:false,depth:true});
  let diagnostics=null,gpuExtension=null,gpuQuery=null,diagnosticDraws=0,sampleCursor=0,sampleCount=0;
  if(window.__PV_DIAGNOSTICS__){
    const gl=renderer.getContext();gpuExtension=gl.getExtension('EXT_disjoint_timer_query_webgl2');renderer.info.autoReset=false;
    const cpuRenderSamples=new Float32Array(12000),gpuMs=[];
    diagnostics={gpuTimerSupported:Boolean(gpuExtension),cpuRenderSamples,gpuMs,drawCalls:0,triangles:0,geometries:0,textures:0,snapshot:()=>{
      const cpu=[];for(let i=0;i<sampleCount;i++)cpu.push(cpuRenderSamples[(sampleCursor-sampleCount+i+cpuRenderSamples.length)%cpuRenderSamples.length]);
      return {gpuTimerSupported:Boolean(gpuExtension),gpuMs:gpuMs.slice(),cpuRenderMs:cpu,drawCalls:diagnostics.drawCalls,triangles:diagnostics.triangles,geometries:diagnostics.geometries,textures:diagnostics.textures};
    }};window.__pvRenderDiagnostics=diagnostics;window.__pvRenderDiagnosticsList??=[];window.__pvRenderDiagnosticsList.push(diagnostics);
  }
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.98;
  const shadowsAllowed=()=>tier.shadows&&!mobile&&kind!=='drift'&&kind!=='space';
  renderer.shadowMap.enabled=shadowsAllowed();renderer.shadowMap.type=THREE.PCFShadowMap;renderer.setPixelRatio(pixelRatio);
  container.dataset.renderer='webgl2';
  renderer.domElement.setAttribute('aria-label','Gerçek zamanlı 3B '+kind+' oyun sahnesi');
  renderer.domElement.tabIndex=0;container.replaceChildren(renderer.domElement);
  const renderPass=new RenderPass(scene,camera);
  const bloom=new UnrealBloomPass(new THREE.Vector2(1,1),bloomStrength*.62,.5,.82);
  const composer=new EffectComposer(renderer);composer.addPass(renderPass);composer.addPass(bloom);
  let alive=true,currentQuality=initialQuality,postProcessingEnabled=tier.bloom,autoQualityActive=Boolean(autoQuality&&kind==='drift'),steadyWindows=0,slowWindows=0;
  container.dataset.graphicsProfile=currentQuality;
  const pointLights=[];
  let perfElapsed=0,perfFrames=0,dynamicScale=pixelRatio,lastAdaptive=performance.now();
  function resize(){
    if(!alive)return;const w=Math.max(1,container.clientWidth),h=Math.max(1,container.clientHeight);
    renderer.setPixelRatio(pixelRatio);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
    composer.setPixelRatio(pixelRatio);composer.setSize(w,h);
  }
  const observer=new ResizeObserver(resize);observer.observe(container);resize();
  function addAmbient(){
    scene.add(new THREE.HemisphereLight(0xb9d6ff,0x111527,.7));
    const key=new THREE.DirectionalLight(0xe9f2ff,2.2);key.position.set(-8,12,7);key.castShadow=renderer.shadowMap.enabled;
    key.shadow.mapSize.set(1024,1024);key.shadow.camera.near=.5;key.shadow.camera.far=90;scene.add(key);
  }
  addAmbient();
  const sky=skyCanvas({resources},kind);scene.background=sky;scene.environment=tier.environment&&kind!=='drift'?sky:null;
  bloom.enabled=tier.bloom;
  function draw(){
    if(!alive)return;
    const renderStart=diagnostics?performance.now():0;let startedGpuQuery=false;
    const gl=diagnostics?renderer.getContext():null;
    if(gpuExtension&&diagnosticDraws%15===0&&!gpuQuery){gpuQuery=gl.createQuery();gl.beginQuery(gpuExtension.TIME_ELAPSED_EXT,gpuQuery);startedGpuQuery=true;}
    if(postProcessingEnabled)composer.render();else renderer.render(scene,camera);
    if(startedGpuQuery)gl.endQuery(gpuExtension.TIME_ELAPSED_EXT);
    diagnosticDraws++;
    if(diagnostics){
      if(gpuQuery&&gl.getQueryParameter(gpuQuery,gl.QUERY_RESULT_AVAILABLE)){
        if(!gl.getParameter(gpuExtension.GPU_DISJOINT_EXT)){diagnostics.gpuMs.push(gl.getQueryParameter(gpuQuery,gl.QUERY_RESULT)/1e6);if(diagnostics.gpuMs.length>1024)diagnostics.gpuMs.shift();}
        gl.deleteQuery(gpuQuery);gpuQuery=null;
      }
      diagnostics.cpuRenderSamples[sampleCursor]=performance.now()-renderStart;sampleCursor=(sampleCursor+1)%diagnostics.cpuRenderSamples.length;sampleCount=Math.min(diagnostics.cpuRenderSamples.length,sampleCount+1);
      diagnostics.drawCalls=renderer.info.render.calls;diagnostics.triangles=renderer.info.render.triangles;diagnostics.geometries=renderer.info.memory.geometries;diagnostics.textures=renderer.info.memory.textures;
      renderer.info.reset();
    }
    perfFrames++;const now=performance.now();perfElapsed+=now-lastAdaptive;lastAdaptive=now;
    if(perfElapsed>=2400){
      const measured=perfFrames*1000/perfElapsed;perfFrames=0;perfElapsed=0;
      if(measured<(performanceSensitive?40:28)&&postProcessingEnabled){postProcessingEnabled=false;bloom.enabled=false;}
      else if(measured>54&&tier.bloom&&!postProcessingEnabled){postProcessingEnabled=true;bloom.enabled=true;}
      if(autoQualityActive){
        steadyWindows=measured>=55?steadyWindows+1:0;slowWindows=measured<36?slowWindows+1:0;
        if(steadyWindows>=4&&currentQuality==='low'){setQuality('medium',true);steadyWindows=0;slowWindows=0;}
        else if(steadyWindows>=4&&currentQuality==='medium'){setQuality('high',true);steadyWindows=0;slowWindows=0;}
        if(slowWindows>=2&&currentQuality!=='low'){
          const tiers=['low','medium','high','ultra'];setQuality(tiers[Math.max(0,tiers.indexOf(currentQuality)-1)],true);steadyWindows=0;slowWindows=0;
        }
      }
      const ceiling=Math.min(window.devicePixelRatio||1,ratioFor(currentQuality,tier)*(mobile?.86:1));
      // Keep geometry/material quality, but let severely constrained GPUs drop
      // render resolution below the named profile's normal floor.
      const floor=Math.min(ceiling,Math.min(tier.min,performanceSensitive ? .42 : .58)*(mobile?.86:1));
      if(measured<48)dynamicScale=Math.max(floor,dynamicScale-(measured<24 ? .18 : .09));
      else if(measured>59)dynamicScale=Math.min(ceiling,dynamicScale+.035);
      if(Math.abs(pixelRatio-dynamicScale)>.025){pixelRatio=dynamicScale;resize();}
    }
  }
  async function prepare(){
    if(!alive)return;
    try{
      if(renderer.compileAsync)await renderer.compileAsync(scene,camera);else renderer.compile(scene,camera);
      if(!alive)return;
      // Compile the post-processing pipeline before live play, even when the
      // light profile starts with bloom disabled. This avoids first-use hitches.
      if(performanceSensitive){const restoreBloom=bloom.enabled;bloom.enabled=true;composer.render();bloom.enabled=restoreBloom;}
      if(postProcessingEnabled)composer.render();else renderer.render(scene,camera);
      renderer.info.reset();
    }catch(error){console.warn('PIXELVERSE shader warmup:',kind,error);}
  }
  function setQuality(next,automatic=false){
    if(!automatic)autoQualityActive=false;
    const q=QUALITY[next]?next:initialQuality;currentQuality=q;container.dataset.graphicsProfile=q;tier=QUALITY[q];postProcessingEnabled=tier.bloom;
    scene.environment=tier.environment&&kind!=='drift'?sky:null;bloom.enabled=tier.bloom;
    renderer.shadowMap.enabled=shadowsAllowed();
    scene.traverse(node=>{
      if(node.isDirectionalLight)node.castShadow=renderer.shadowMap.enabled;
      if(node.isMesh)node.castShadow=renderer.shadowMap.enabled;
      if(node.isLOD&&node.userData.qualityDistances&&node.levels[1])node.levels[1].distance=node.userData.qualityDistances[q];
    });
    for(const light of pointLights)light.visible=q!=='low';
    bloom.strength=bloomStrength*(q==='ultra'?1.05:q==='high'?.85:q==='medium'?.64:.45);
    pixelRatio=dynamicScale=Math.min(window.devicePixelRatio||1,ratioFor(q,tier)*(mobile?.86:1));resize();
  }
  function dispose(){
    if(!alive)return;alive=false;observer.disconnect();
    try{composer.dispose();bloom.dispose();}catch{}
    const geometries=new Set(),materials=new Set(),textures=new Set();
    for(const r of resources){if(r.isBufferGeometry)geometries.add(r);else if(r.isMaterial)materials.add(r);else if(r.isTexture)textures.add(r);}
    for(const m of materials)m.dispose();for(const g of geometries)g.dispose();for(const t of textures)t.dispose();
    scene.clear();renderer.dispose();try{renderer.forceContextLoss();}catch{}renderer.domElement.remove();container.replaceChildren();
  }
  return {scene,camera,renderer,composer,resources,geometryCache,pointLights,get quality(){return currentQuality;},draw,dispose,setQuality,prepare};
}
function mesh(world,geometry,material,parent=world.scene){
  const m=new THREE.Mesh(geometry,material);parent.add(m);return m;
}
const instanceDummy=new THREE.Object3D();
function instanceBatch(world,geometry,material,count){
  const batch=new THREE.InstancedMesh(geometry,material,count);batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);batch.frustumCulled=false;world.scene.add(batch);return batch;
}
function setInstance(batch,index,x,y,z,rotationY=0,scaleX=1,scaleY=1,scaleZ=1,rotationX=0){
  instanceDummy.position.set(x,y,z);instanceDummy.rotation.set(rotationX,rotationY,0,'XYZ');instanceDummy.scale.set(scaleX,scaleY,scaleZ);instanceDummy.updateMatrix();batch.setMatrixAt(index,instanceDummy.matrix);
}
function pointLight(world,color,intensity,distance,position,parent=world.scene){
  const l=new THREE.PointLight(color,intensity,distance,2);l.position.set(position[0],position[1],position[2]);l.visible=world.quality!=='performance';parent.add(l);world.pointLights?.push(l);return l;
}
function glow(world,color,size,parent=world.scene){
  const c=document.createElement('canvas');c.width=64;c.height=64;const x=c.getContext('2d');
  const g=x.createRadialGradient(32,32,2,32,32,31);g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(.12,'#'+new THREE.Color(color).getHexString()+'e8');g.addColorStop(.42,'#'+new THREE.Color(color).getHexString()+'55');g.addColorStop(1,'#'+new THREE.Color(color).getHexString()+'00');x.fillStyle=g;x.fillRect(0,0,64,64);
  const tex=makeCanvasTexture(world,c);const mat=makeMaterial(world,'SpriteMaterial',{map:tex,color:0xffffff,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false});
  const sp=new THREE.Sprite(mat);sp.scale.set(size,size,1);parent.add(sp);return sp;
}
function cloneGlow(world,template,parent=template.parent){
  const sprite=template.clone();sprite.material=keep(world,template.material.clone());parent.add(sprite);return sprite;
}
function nebulaPlane(world,color,seed){
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=640;const g=canvas.getContext('2d');
  let state=seed;const random=()=>{state=(state*1664525+1013904223)>>>0;return state/4294967296;};
  const rgb=value=>{const r=(value>>16)&255,gr=(value>>8)&255,b=value&255;return(a)=>'rgba('+r+','+gr+','+b+','+a+')';};
  const palettes=[rgb(color),rgb(0x559cfa),rgb(0xd15bbf),rgb(0xb1d9ff)];g.globalCompositeOperation='screen';
  for(let i=0;i<64;i++){
    const x=random()*canvas.width,y=random()*canvas.height,rx=48+random()*190,ry=15+random()*82,p=palettes[i%palettes.length],grad=g.createRadialGradient(x,y,0,x,y,rx);
    grad.addColorStop(0,p(.16+random()*.12));grad.addColorStop(.34,p(.075));grad.addColorStop(1,p(0));
    g.save();g.translate(x,y);g.rotate((random()-.5)*.55);g.scale(1,ry/rx);g.fillStyle=grad;g.fillRect(-rx,-rx,rx*2,rx*2);g.restore();
  }
  for(let i=0;i<42;i++){const x=random()*canvas.width,y=random()*canvas.height;g.beginPath();g.moveTo(x-90,y+25);g.bezierCurveTo(x-20,y-50,x+15,y+48,x+112,y-18);g.strokeStyle=palettes[i%palettes.length](.12+random()*.1);g.lineWidth=.7+random()*2.1;g.shadowColor=palettes[i%palettes.length](.55);g.shadowBlur=8;g.stroke();}
  g.shadowBlur=0;for(let i=0;i<700;i++){const x=random()*canvas.width,y=random()*canvas.height,r=.25+random()*1.25;g.globalAlpha=.08+random()*.28;g.fillStyle=i%5?'#a8d7ff':'#ffe5ff';g.beginPath();g.arc(x,y,r,0,TAU);g.fill();}
  g.globalAlpha=1;const texture=makeCanvasTexture(world,canvas),material=makeMaterial(world,'MeshBasicMaterial',{map:texture,transparent:true,opacity:.6,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,toneMapped:false});
  const plane=mesh(world,makeGeometry(world,'PlaneGeometry',104,64),material);plane.renderOrder=1;return plane;
}

function starField(world,count=950,span=210,color=0xd8e7ff){
  const p=new Float32Array(count*3),sizes=new Float32Array(count);
  for(let i=0;i<count;i++){p[i*3]=rand(-90,90);p[i*3+1]=rand(-45,45);p[i*3+2]=rand(-span,20);sizes[i]=rand(.6,2.5);}
  const g=makeGeometry(world,'BufferGeometry');g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('size',new THREE.BufferAttribute(sizes,1));
  const m=makeMaterial(world,'PointsMaterial',{color,size:.12,sizeAttenuation:true,transparent:true,opacity:.84,depthWrite:false});
  const points=new THREE.Points(g,m);world.scene.add(points);return points;
}
function roundedPlate(world,width,height,r=.16){
  const sh=new THREE.Shape();sh.moveTo(-width/2+r,-height/2);sh.lineTo(width/2-r,-height/2);sh.quadraticCurveTo(width/2,-height/2,width/2,-height/2+r);sh.lineTo(width/2,height/2-r);sh.quadraticCurveTo(width/2,height/2,width/2-r,height/2);sh.lineTo(-width/2+r,height/2);sh.quadraticCurveTo(-width/2,height/2,-width/2,height/2-r);sh.lineTo(-width/2,-height/2+r);sh.quadraticCurveTo(-width/2,-height/2,-width/2+r,-height/2);
  return makeGeometry(world,'ExtrudeGeometry',sh,{depth:.14,bevelEnabled:true,bevelSegments:4,steps:1,bevelSize:.09,bevelThickness:.08});
}
function fighterFuselage(world){
  const stations=[[-2.62,.035,.09,.13],[-2.08,.19,.17,.11],[-1.3,.37,.255,.07],[-.35,.49,.31,.035],[.72,.59,.28,0],[1.48,.43,.23,0],[2.08,.17,.16,.02]],segments=24,positions=[],uvs=[],indices=[];
  for(let i=0;i<stations.length;i++){
    const [z,width,height,centerY]=stations[i];
    for(let j=0;j<segments;j++){const a=j/segments*TAU;positions.push(Math.cos(a)*width,centerY+Math.sin(a)*height,z);uvs.push(j/segments,i/(stations.length-1));}
  }
  for(let i=0;i<stations.length-1;i++)for(let j=0;j<segments;j++){
    const a=i*segments+j,b=i*segments+(j+1)%segments,c=(i+1)*segments+j,d=(i+1)*segments+(j+1)%segments;indices.push(a,b,c,b,d,c);
  }
  const nose=positions.length/3;positions.push(0,stations[0][3],stations[0][0]);uvs.push(.5,0);
  const tail=positions.length/3;positions.push(0,stations.at(-1)[3],stations.at(-1)[0]);uvs.push(.5,1);
  for(let j=0;j<segments;j++){const next=(j+1)%segments;indices.push(nose,next,j);const a=(stations.length-1)*segments+j,b=(stations.length-1)*segments+next;indices.push(tail,a,b);}
  const geo=makeGeometry(world,'BufferGeometry');geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();return geo;
}
function makeShip(world,team='player',scale=1){
  const palette=team==='player'?{main:0x6487b5,trim:0x263d68,glow:0x4be9e5,glass:0x1a526e}:{main:0xb04f89,trim:0x552654,glow:0xff63c7,glass:0x471d4b};
  const group=new THREE.Group();
  const hull=fighterFuselage(world);
  const body=mesh(world,hull,makeMaterial(world,'MeshPhysicalMaterial',{color:palette.main,metalness:.76,roughness:.24,clearcoat:1,clearcoatRoughness:.12}),group);
  const wing=makeMaterial(world,'MeshPhysicalMaterial',{color:palette.trim,metalness:.72,roughness:.26,clearcoat:1,clearcoatRoughness:.18});
  const edge=makeMaterial(world,'MeshStandardMaterial',{color:palette.glow,emissive:palette.glow,emissiveIntensity:.85,metalness:.42,roughness:.25});
  for(const side of [-1,1]){
    const plan=new THREE.Shape();plan.moveTo(side*.34,.7);plan.lineTo(side*1.55,-.12);plan.lineTo(side*1.38,-.83);plan.lineTo(side*.62,-.96);plan.lineTo(side*.35,-.44);plan.closePath();
    const wingGeo=makeGeometry(world,'ExtrudeGeometry',plan,{depth:.12,bevelEnabled:true,bevelSegments:3,bevelSize:.055,bevelThickness:.035});wingGeo.rotateX(-Math.PI/2);
    const blade=mesh(world,wingGeo,wing,group);blade.position.y=.12;
    const stripe=mesh(world,makeGeometry(world,'BoxGeometry',.045,.022,1.05),edge,group);stripe.position.set(side*.94,.205,-.05);
    const tip=mesh(world,makeGeometry(world,'SphereGeometry',.13,16,10),makeMaterial(world,'MeshPhysicalMaterial',{color:palette.main,metalness:.58,roughness:.22,emissive:palette.glow,emissiveIntensity:.25}),group);tip.scale.set(1,.5,1.8);tip.position.set(side*1.34,.18,.7);
    const cannon=mesh(world,makeGeometry(world,'CylinderGeometry',.055,.075,1.12,12,1),wing,group);cannon.rotation.x=Math.PI/2;cannon.position.set(side*.78,.11,-1.18);
    const muzzle=mesh(world,makeGeometry(world,'TorusGeometry',.075,.025,8,20),edge,group);muzzle.rotation.x=Math.PI/2;muzzle.position.set(side*.78,.11,-1.74);
  }
  const canopy=mesh(world,makeGeometry(world,'SphereGeometry',.43,40,28),makeMaterial(world,'MeshPhysicalMaterial',{color:palette.glass,metalness:.42,roughness:.065,clearcoat:1,clearcoatRoughness:.045,emissive:palette.glow,emissiveIntensity:.08}),group);canopy.scale.set(.64,.39,1.42);canopy.position.set(0,.31,-.51);
  const canopyRim=mesh(world,makeGeometry(world,'TorusGeometry',.39,.028,12,48),edge,group);canopyRim.rotation.x=Math.PI/2;canopyRim.scale.set(.76,.62,1);canopyRim.position.set(0,.27,-.51);
  const panelMat=makeMaterial(world,'MeshStandardMaterial',{color:0x182941,metalness:.74,roughness:.3});
  for(const side of [-1,1]){const panel=mesh(world,makeGeometry(world,'BoxGeometry',.11,.026,.92),panelMat,group);panel.position.set(side*.28,.292,.77);panel.rotation.y=side*.11;const serviceLine=mesh(world,makeGeometry(world,'BoxGeometry',.028,.015,.78),edge,group);serviceLine.position.set(side*.31,.31,.77);serviceLine.rotation.y=side*.11;}
  const armor=mesh(world,makeGeometry(world,'CapsuleGeometry',.18,.92,5,12),wing,group);armor.rotation.x=Math.PI/2;armor.position.set(0,.22,.38);
  for(const side of [-1,1]){
    const pod=mesh(world,makeGeometry(world,'CapsuleGeometry',.17,.98,5,12),wing,group);pod.rotation.x=Math.PI/2;pod.position.set(side*.59,-.035,.28);
    const nozzle=mesh(world,makeGeometry(world,'CylinderGeometry',.2,.16,.26,20),makeMaterial(world,'MeshPhysicalMaterial',{color:palette.glow,emissive:palette.glow,emissiveIntensity:1.25,metalness:.36,roughness:.24}),group);nozzle.rotation.x=Math.PI/2;nozzle.position.set(side*.59,-.035,.83);
    const ring=mesh(world,makeGeometry(world,'TorusGeometry',.18,.035,10,24),edge,group);ring.rotation.x=Math.PI/2;ring.position.set(side*.59,-.035,.96);
    const flare=glow(world,palette.glow,.56,group);flare.position.set(side*.59,-.035,1.14);
  }
  const spine=mesh(world,makeGeometry(world,'BoxGeometry',.075,.025,1.52),edge,group);spine.position.set(0,.25,-.15);
  const radome=mesh(world,makeGeometry(world,'SphereGeometry',.12,24,18),makeMaterial(world,'MeshPhysicalMaterial',{color:palette.glow,metalness:.58,roughness:.15,clearcoat:1,emissive:palette.glow,emissiveIntensity:.22}),group);radome.scale.set(.78,.62,1.8);radome.position.set(0,.08,-2.48);
  group.scale.multiplyScalar(scale);
  return group;
}
function createSpace(ctx){
  const {container,level,mobile,quality,keys,hud,finish,beep,setAudioMood}=ctx;
  const camera=new THREE.PerspectiveCamera(54,1,.1,230);camera.position.set(0,6,14);camera.lookAt(0,.25,-5);
  const world=createWorld(container,'space',camera,quality,mobile,.72),scene=world.scene;
  scene.fog=new THREE.FogExp2(0x10132c,.0024);
  const stars=starField(world,1450,200,0xd6e8ff);
  const planet=mesh(world,makeGeometry(world,'SphereGeometry',8,48,36),makeMaterial(world,'MeshStandardMaterial',{color:0x5d4c9b,roughness:.8,metalness:.16,emissive:0x190e38,emissiveIntensity:.35}),scene);
  planet.position.set(38,12,-102);planet.scale.set(1.35,1,.58);
  const ring=mesh(world,makeGeometry(world,'TorusGeometry',11,.12,8,100),makeMaterial(world,'MeshStandardMaterial',{color:0x85a4ff,emissive:0x675bff,emissiveIntensity:1.15,metalness:.52,roughness:.36}),scene);ring.position.copy(planet.position);ring.rotation.x=.92;ring.rotation.y=-.24;
  const nebula=nebulaPlane(world,0x903bca,241);nebula.position.set(-30,-5,-90);nebula.rotation.y=.12;
  const nebulaRim=nebulaPlane(world,0x237fd6,412);nebulaRim.position.set(31,17,-112);nebulaRim.rotation.y=-.14;
  pointLight(world,0x6650d8,38,115,[-28,7,-62]);pointLight(world,0x38bde9,22,95,[17,-5,-48]);
  const ship=makeShip(world,'player',1.14);scene.add(ship);ship.position.set(0,0,3.5);
  const shipModelSlot=new THREE.Group();shipModelSlot.name='ship-model-slot';ship.add(shipModelSlot);
  const playerLight=pointLight(world,0x58eaf2,1.3,10,[0,0,0],ship);
  const shieldShell=mesh(world,makeGeometry(world,'SphereGeometry',1.85,32,24),makeMaterial(world,'MeshPhysicalMaterial',{color:0x6ceaff,transparent:true,opacity:.008,metalness:.18,roughness:.2,emissive:0x1e9fcb,emissiveIntensity:.36,side:THREE.DoubleSide}),ship);shieldShell.scale.set(.88,.25,.98);
  const enemyProjectiles=[],bullets=[],rocks=[],drops=[],enemies=[],sparks=[],enemyPoolEntries=[],enemyPools=new Map(),enemyEntryByMesh=new WeakMap();
  const boltGeo=makeGeometry(world,'CylinderGeometry',.07,.105,2.25,10),boltMat=makeMaterial(world,'MeshStandardMaterial',{color:0xb8f6ff,emissive:0x219fc8,emissiveIntensity:1.8,metalness:.28,roughness:.2});
  const enemyBoltGeo=makeGeometry(world,'CapsuleGeometry',.13,.42,4,10),enemyBoltMat=makeMaterial(world,'MeshStandardMaterial',{color:0xff8ecb,emissive:0xd91c73,emissiveIntensity:1.55,roughness:.3});
  const missileGeo=makeGeometry(world,'ConeGeometry',.16,.7,10),missileMat=makeMaterial(world,'MeshPhysicalMaterial',{color:0xff8d60,emissive:0xff3d1f,emissiveIntensity:1.25,metalness:.45,roughness:.28,clearcoat:1});
  const upAxis=new THREE.Vector3(0,1,0),shotOrigin=new THREE.Vector3(),shotAim=new THREE.Vector3(),shotDirection=new THREE.Vector3(),missileDirection=new THREE.Vector3();
  const projectileXAxis=new THREE.Vector3(1,0,0),projectileDummy=new THREE.Object3D();
  const missileTrailPrototype=glow(world,0xff6e50,.78,scene);missileTrailPrototype.visible=false;
  const missileTrailMaterial=makeMaterial(world,'MeshBasicMaterial',{map:missileTrailPrototype.material.map,color:0xffffff,transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,side:THREE.DoubleSide});
  const missileTrailBatch=instanceBatch(world,makeGeometry(world,'PlaneGeometry',1,1),missileTrailMaterial,24);missileTrailBatch.count=0;
  function projectilePool(geometry,material,enemy,missile,count){
    const batch=instanceBatch(world,geometry,material,count);batch.count=0;
    const baseRotation=new THREE.Quaternion().setFromAxisAngle(projectileXAxis,missile?-.5*Math.PI:enemy?0:Math.PI/2);
    const entries=Array.from({length:count},()=>{
      const trail=missile?{visible:false}:null;
      return {position:new THREE.Vector3(),quaternion:baseRotation.clone(),visible:false,userData:{velocity:new THREE.Vector3(),enemy,missile,life:enemy?0:Infinity,dead:false,trail}};
    });
    return {batch,entries,cursor:0};
  }
  const bulletBatch=projectilePool(boltGeo,boltMat,false,false,40),enemyBoltBatch=projectilePool(enemyBoltGeo,enemyBoltMat,true,false,112),missileBatch=projectilePool(missileGeo,missileMat,true,true,24);
  const bulletPool=bulletBatch.entries,enemyBoltPool=enemyBoltBatch.entries,missilePool=missileBatch.entries;
  const projectileBatches=[bulletBatch,enemyBoltBatch,missileBatch];
  function syncProjectileBatches(){
    let trailCount=0;
    for(const group of projectileBatches){let count=0;const {batch,entries}=group;
      for(const item of entries){if(!item.visible)continue;
        projectileDummy.position.copy(item.position);projectileDummy.quaternion.copy(item.quaternion);projectileDummy.scale.setScalar(1);projectileDummy.updateMatrix();batch.setMatrixAt(count++,projectileDummy.matrix);
        if(item.userData.trail?.visible){missileDirection.copy(item.userData.velocity).normalize();projectileDummy.position.copy(item.position).addScaledVector(missileDirection,-.46);projectileDummy.quaternion.copy(camera.quaternion);projectileDummy.scale.set(.8,1.1,1);projectileDummy.updateMatrix();missileTrailBatch.setMatrixAt(trailCount++,projectileDummy.matrix);}
      }
      batch.count=count;batch.instanceMatrix.needsUpdate=true;
    }
    missileTrailBatch.count=trailCount;missileTrailBatch.instanceMatrix.needsUpdate=trailCount>0;
  }
  function acquire(pool){
    const length=pool.length,start=pool.cursor||0;
    for(let offset=0;offset<length;offset++){
      const index=(start+offset)%length,item=pool[index];
      if(!item.visible){pool.cursor=(index+1)%length;return item;}
    }
    return null;
  }
  const sparkGeo=makeGeometry(world,'IcosahedronGeometry',.085,0),sparkMat=makeMaterial(world,'MeshBasicMaterial',{color:0xffffff,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
  const sparkCapacity=quality==='low'?192:384;
  const sparkBatch=instanceBatch(world,sparkGeo,sparkMat,sparkCapacity),sparkPool=Array.from({length:sparkCapacity},()=>({active:false,index:-1,position:new THREE.Vector3(),velocity:new THREE.Vector3(),color:new THREE.Color(),life:0,max:0,size:0,spin:0})),sparkFreePool=[...sparkPool],sparkColor=new THREE.Color();
  for(let i=0;i<sparkCapacity;i++){sparkBatch.setColorAt(i,sparkColor.setHex(0xffffff));setInstance(sparkBatch,i,0,-1000,0,0,0,0,0);}
  sparkBatch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);sparkBatch.instanceMatrix.needsUpdate=true;sparkBatch.count=0;
  const pickupGeo=makeGeometry(world,'DodecahedronGeometry',.52,1),pickupMats=new Map();
  const pickupRingGeo=makeGeometry(world,'TorusGeometry',.7,.035,8,26),pickupRingMat=makeMaterial(world,'MeshStandardMaterial',{color:0xe5faff,emissive:0x89f5ee,emissiveIntensity:.72,metalness:.62,roughness:.22});
  const pickupColors={shield:0x42e8ca,rapid:0xffd76b,spread:0x71a8ff,repair:0xff6e91};
  for(const [type,color] of Object.entries(pickupColors))pickupMats.set(type,makeMaterial(world,'MeshPhysicalMaterial',{color,emissive:color,emissiveIntensity:.8,metalness:.58,roughness:.22,clearcoat:1}));
  const pickupPool=Array.from({length:18},()=>{const m=mesh(world,pickupGeo,pickupMats.get('shield'));const halo=mesh(world,pickupRingGeo,pickupRingMat,m);halo.rotation.x=Math.PI/2;halo.position.z=.12;m.visible=false;m.userData={vel:14,phase:0,type:'shield',dead:false};return m;});
  const flashLights=Array.from({length:4},()=>{const light=pointLight(world,0xffffff,0,12,[0,0,0]);light.visible=false;light.userData.life=0;return light;});let flashCursor=0;
  const rockBase=makeGeometry(world,'SphereGeometry',1,24,18);
  const rockCanvas=document.createElement('canvas');rockCanvas.width=rockCanvas.height=256;const rockBrush=rockCanvas.getContext('2d');
  const rockGradient=rockBrush.createLinearGradient(0,0,256,256);rockGradient.addColorStop(0,'#9b98ad');rockGradient.addColorStop(.5,'#66687e');rockGradient.addColorStop(1,'#34384e');rockBrush.fillStyle=rockGradient;rockBrush.fillRect(0,0,256,256);
  let rockSeed=9321;for(let i=0;i<170;i++){rockSeed=(rockSeed*16807)%2147483647;const x=rockSeed%256;rockSeed=(rockSeed*16807)%2147483647;const y=rockSeed%256;const r=2+rockSeed%10;rockBrush.globalAlpha=.08+(rockSeed%24)/100;rockBrush.fillStyle=rockSeed%2?'#d8d4e2':'#151a2a';rockBrush.beginPath();rockBrush.ellipse(x,y,r,r*.52,rockSeed%3,0,TAU);rockBrush.fill();}
  rockBrush.globalAlpha=1;const rockTexture=makeCanvasTexture(world,rockCanvas);
  const rockMat=makeMaterial(world,'MeshStandardMaterial',{color:0xb5b0c5,map:rockTexture,metalness:.34,roughness:.82});
  function asteroid(radius,x,y,z){
    const g=rockBase.clone(),a=g.attributes.position;
    for(let i=0;i<a.count;i++){const v=new THREE.Vector3().fromBufferAttribute(a,i),wav=Math.sin(v.x*13.7+v.y*7.1+v.z*9.4)*.105+Math.cos(v.y*17-v.z*8)*.075+Math.sin(v.x*27-v.z*15)*.025;a.setXYZ(i,v.x*(.9+wav),v.y*(.9+wav),v.z*(.9+wav));}
    g.computeVertexNormals();world.resources.add(g);
    const group=new THREE.Group(),m=mesh(world,g,rockMat,group);m.scale.set(.92,1,.92);group.scale.set(radius*rand(.7,1.3),radius*rand(.65,1.25),radius*rand(.7,1.35));group.position.set(x,y,z);scene.add(group);
    group.userData={spin:new THREE.Vector3(rand(-.5,.5),rand(-.6,.6),rand(-.5,.6)),collisionRadius:radius*.86};return group;
  }
  for(let i=0;i<18;i++)rocks.push(asteroid(rand(1.2,2.2),rand(-15,15),rand(-8,9),-rand(36,150)));
  const enemyTemplate=makeShip(world,'enemy',.72);enemyTemplate.visible=false;scene.add(enemyTemplate);
  const enemyModelSlot=new THREE.Group();enemyModelSlot.name='enemy-model-slot';enemyTemplate.add(enemyModelSlot);
  const ready=Promise.all([loadGLB(world,'./models/sci-fi-spaceship.glb'),loadGLB(world,'./models/asteroid.glb')]).then(async([shipAsset,rockAsset])=>{
    for(const child of ship.children)if(child!==shipModelSlot&&child!==playerLight&&child!==shieldShell)child.visible=false;
    const playerModel=tuneSpaceModel(world,normalizeModel(shipAsset.scene.clone(true),[4.35,1.28,4.9],true),0x6687a8,0x39cce3);shipModelSlot.add(playerModel);
    const enemyLow=enemyTemplate.clone(true);enemyLow.getObjectByName('enemy-model-slot')?.parent?.remove(enemyLow.getObjectByName('enemy-model-slot'));enemyLow.scale.setScalar(1);
    const enemyModel=tuneSpaceModel(world,normalizeModel(shipAsset.scene.clone(true),[3.25,1.05,3.9],true),0x71486f,0xff4b9d);
    enemyTemplate.clear();const enemyLod=new THREE.LOD();enemyLod.addLevel(enemyModel,0);enemyLod.addLevel(enemyLow,88);enemyLod.userData.qualityDistances={low:18,medium:52,high:88,ultra:120};enemyTemplate.add(enemyLod);
    const normalizedRock=normalizeModel(rockAsset.scene.clone(true),[2,2,2],false);
    for(const rock of rocks){
      const low=rock.children[0];rock.remove(low);const lod=new THREE.LOD();lod.addLevel(normalizedRock.clone(true),0);lod.addLevel(low,64);lod.userData.qualityDistances={low:14,medium:38,high:64,ultra:96};rock.add(lod);
    }
    for(const [type,count] of [['scout',14],['gunner',14],['hunter',14],['dreadnought',2]]){
      const prototype=enemyTemplate.clone(true),tint=new THREE.Color(enemyTint[type]);prototype.visible=true;
      prototype.traverse(node=>{if(!node.isMesh)return;const source=Array.isArray(node.material)?node.material:[node.material],mats=source.map(old=>{const m=keep(world,old.clone());m.color?.lerp(tint,.28);m.emissive?.copy(tint).multiplyScalar(.045);if('emissiveIntensity'in m)m.emissiveIntensity=.12;return m;});node.material=Array.isArray(node.material)?mats:mats[0];});
      const pool=[];for(let i=0;i<count;i++){const e=prototype.clone(true);e.visible=false;const entry={mesh:e,type,active:false};scene.add(e);enemyPoolEntries.push(entry);enemyEntryByMesh.set(e,entry);pool.push(entry);}enemyPools.set(type,pool);
    }
    container.dataset.modelAssets='pbr-player-spaceship,differentiated-enemy-fleet,asteroid';
    world.setQuality(quality);
    const warmupEnemies=[];
    for(const [index,type] of ['scout','gunner','hunter','dreadnought'].entries()){
      const warmup=enemyPools.get(type)?.[0]?.mesh;if(!warmup)continue;
      warmup.position.set((index-1.5)*2.1,6.8,-22);warmup.visible=true;warmupEnemies.push(warmup);
    }
    // Force the pooled one-off shader variants (enemy bolts, missiles, trails,
    // sparks and pickups) through the compiler while the launch overlay is up.
    const batchCounts=[];
    for(const {batch} of [...projectileBatches,{batch:missileTrailBatch},{batch:sparkBatch}]){
      batchCounts.push([batch,batch.count]);
      if(batch.count===0){setInstance(batch,0,0,7,-22,0,.22,.22,.22);batch.count=1;batch.instanceMatrix.needsUpdate=true;}
    }
    const warmupPickup=pickupPool[0];warmupPickup.position.set(0,8,-21);warmupPickup.visible=true;
    await world.prepare();
    for(const warmup of warmupEnemies)warmup.visible=false;
    for(const [batch,count] of batchCounts){batch.count=count;batch.instanceMatrix.needsUpdate=true;}
    warmupPickup.visible=false;
  });
  const difficulty=level==='hard'?1.32:level==='easy'?.78:1,missionSeconds=level==='hard'?84:level==='easy'?72:78;
  let elapsed=0,score=0,kills=0,wave=1,health=5,shield=3,rapid=0,spread=0,repair=0,invulnerable=0,shotClock=0,spawnClock=.45,boss=null,bossesBeaten=0,formationIndex=0,ended=false,hudClock=0,shake=0,combo=0,comboTime=0,dashClock=0,dashTime=0,dashDirection=1,lastMove=1;
  const enemyTint={scout:0x57dff0,gunner:0xffbd63,hunter:0xff58c1,dreadnought:0x9d75ff};
  function spawnEnemy(options={}){
    const isBoss=Boolean(options.boss),type=isBoss?'dreadnought':options.type||'scout',entry=enemyPools.get(type)?.find(item=>!item.active);if(!entry)return;
    const e=entry.mesh;entry.active=true;e.visible=true;e.scale.setScalar(.72*(isBoss?3.4:1));e.position.set(options.x??rand(-10,10),options.y??rand(-5,5),-rand(72,105));e.rotation.y=Math.PI;
    Object.assign(e.userData,{hp:isBoss?15:type==='hunter'?2:1,vel:(type==='gunner'?11:type==='hunter'?17:15)*difficulty,phase:rand(0,TAU),formation:formationIndex,fire:rand(.62,1.2),type,isBoss,aimX:0,dead:false});
    enemies.push(e);container.dataset.enemyType=type;
    if(isBoss){boss=e;container.dataset.bossEncounters=String(Number(container.dataset.bossEncounters||0)+1);}
  }
  function spawnFormation(){
    const pattern=formationIndex++%3;
    const lanes=pattern===0?[-7.2,0,7.2]:pattern===1?[-8,-3,3,8]:[-8,0,8];
    const types=['scout','gunner','hunter'];
    lanes.forEach((x,index)=>spawnEnemy({x,y:pattern===1?(index%2?2.8:-2.8):rand(-3.2,3.2),type:types[(pattern+index)%types.length]}));
    container.dataset.formations=String(Number(container.dataset.formations||0)+1);
  }
  function spawnBolt(position,direction,kind='bolt'){
    const missile=kind==='missile',b=acquire(missile?missilePool:enemyBoltPool);if(!b)return;
    b.visible=true;b.position.copy(position);b.userData.velocity.copy(direction).normalize().multiplyScalar(missile?20:rand(19,25)*difficulty);b.userData.dead=false;b.userData.life=7;
    if(missile){b.userData.trail.visible=true;b.quaternion.setFromUnitVectors(upAxis,missileDirection.copy(b.userData.velocity).normalize());}
    enemyProjectiles.push(b);
    container.dataset.enemyShots=String(Number(container.dataset.enemyShots||0)+1);if(missile)container.dataset.homingMissiles=String(Number(container.dataset.homingMissiles||0)+1);
  }
  function shoot(){
    const count=spread>0?3:1;
    for(let i=0;i<count;i++){
      const bolt=acquire(bulletPool);if(!bolt)continue;const angle=count===1?0:(i-1)*.09;
      bolt.visible=true;bolt.position.set(ship.position.x+(count===1?0:(i-1)*.23),ship.position.y,ship.position.z-1.3);bolt.userData.velocity.set(Math.sin(angle)*10,0,-68);bolt.userData.dead=false;bolt.userData.life=Infinity;bullets.push(bolt);
    }
  }
  function enemyShot(e,pattern='aim'){
    shotOrigin.set(e.position.x,e.position.y,e.position.z+1.6);shotAim.set(ship.position.x-shotOrigin.x,ship.position.y-shotOrigin.y,ship.position.z-shotOrigin.z).normalize();
    if(pattern==='fan')for(const angle of [-.5,-.25,0,.25,.5])spawnBolt(shotOrigin,shotDirection.copy(shotAim).applyAxisAngle(upAxis,angle));
    else if(pattern==='missile')spawnBolt(shotOrigin,shotAim,'missile');
    else spawnBolt(shotOrigin,shotAim);
  }
  function burst(position,color,count=22){
    for(let i=0;i<count;i++){
      const p=sparkFreePool.pop();if(!p)break;p.active=true;p.index=sparks.length;p.position.copy(position);p.velocity.set(rand(-1,1),rand(-1,1),rand(-1,1)).normalize().multiplyScalar(rand(5,21));p.life=p.max=rand(.28,.88);p.size=rand(.55,1.25);p.spin=rand(-4,4);p.color.setHex(color);sparks.push(p);sparkBatch.count=sparks.length;sparkBatch.setColorAt(p.index,p.color);
    }
    const flash=flashLights[flashCursor++%flashLights.length];flash.position.copy(position);flash.color.setHex(color);flash.intensity=8;flash.distance=12;flash.userData.life=.24;flash.visible=world.quality!=='low';
  }
  function pickup(position,type=pick(['shield','rapid','spread','repair'])){
    const m=acquire(pickupPool);if(!m)return;m.visible=true;m.material=pickupMats.get(type);m.position.copy(position);Object.assign(m.userData,{vel:14,phase:rand(0,TAU),type,dead:false});drops.push(m);
    container.dataset.powerupsSpawned=String(Number(container.dataset.powerupsSpawned||0)+1);
  }
  function end(won,outcome=won?'Filo dağıtıldı':'Gemi kaybedildi'){
    if(ended)return;ended=true;finish(score+Math.floor(elapsed*4),outcome,{wave,kills,bosses:bossesBeaten,distance:Math.floor(elapsed)});beep(won?780:130,.32,'triangle');
  }
  return {
    ready,
    press(key){
      if(key==='fire')beep(420,.025,'square');
      if(key==='dash'&&dashClock<=0){dashDirection=keys.has('left')?-1:keys.has('right')?1:lastMove;dashTime=.27;dashClock=2.6;invulnerable=Math.max(invulnerable,.42);shake=.16;score+=35;container.dataset.evasiveDashes=String(Number(container.dataset.evasiveDashes||0)+1);beep(760,.08,'triangle');}
    },
    release(){},
    tick(dt){
      if(ended)return;elapsed+=dt;shotClock-=dt;spawnClock-=dt;dashClock=Math.max(0,dashClock-dt);dashTime=Math.max(0,dashTime-dt);rapid=Math.max(0,rapid-dt);spread=Math.max(0,spread-dt);repair=Math.max(0,repair-dt);invulnerable=Math.max(0,invulnerable-dt);comboTime=Math.max(0,comboTime-dt);if(comboTime<=0)combo=0;shake=Math.max(0,shake-dt*2.5);
      const speed=23+wave*1.5;
      const xInput=Number(keys.has('right'))-Number(keys.has('left')),yInput=Number(keys.has('up'))-Number(keys.has('down'));
      if(xInput)lastMove=xInput;
      ship.position.x=clamp(ship.position.x+xInput*13*dt+(dashTime>0?dashDirection*34*dt:0),-13,13);ship.position.y=clamp(ship.position.y+yInput*10*dt,-7,7);
      ship.rotation.z=mix(ship.rotation.z,-xInput*.2,.09);ship.rotation.x=mix(ship.rotation.x,yInput*.1,.06);
      ship.position.y+=Math.sin(elapsed*2.7)*.014;
      shieldShell.visible=shield>0;shieldShell.material.opacity=invulnerable>0?.18:.008;
      if(keys.has('fire')&&shotClock<=0){shoot();shotClock=rapid>0?.11:.22;beep(360,.03,'square');}
      stars.position.z+=speed*dt*.55;if(stars.position.z>10)stars.position.z=-50;
      for(const rock of rocks){
        rock.position.z+=speed*dt*.42;rock.rotation.x+=rock.userData.spin.x*dt;rock.rotation.y+=rock.userData.spin.y*dt;
        if(rock.position.z>ship.position.z-1.25&&Math.abs(rock.position.x-ship.position.x)<rock.userData.collisionRadius+1.08&&Math.abs(rock.position.y-ship.position.y)<rock.userData.collisionRadius+.66&&invulnerable<=0){
          invulnerable=1.05;shake=.52;if(shield>0)shield--;else health--;burst(ship.position,0xffa36e,20);beep(128,.18,'sawtooth');
          rock.position.set(rand(-15,15),rand(-8,9),-rand(85,150));
        }
        if(rock.position.z>ship.position.z)rock.position.set(rand(-15,15),rand(-8,9),-rand(85,150));
      }
      const timedWave=Math.min(6,1+Math.floor(elapsed/(missionSeconds/6)));
      if(wave<6&&(kills>=wave*4||timedWave>wave)){wave=Math.min(6,Math.max(wave+1,timedWave));spawnClock=.22;beep(650,.12);}
  const nextBossWave=bossesBeaten===0?2:5;
      if(!boss&&bossesBeaten<2&&wave>=nextBossWave)spawnEnemy({boss:true});
      if(spawnClock<=0&&wave<6){spawnFormation();spawnClock=Math.max(.48,(1.58-wave*.15)/difficulty);}
      if(boss&&boss.parent&&boss.userData.hp>0){boss.position.x=Math.sin(elapsed*.72)*7.8;boss.position.y=Math.sin(elapsed*1.3)*3;boss.userData.fire-=dt;if(boss.userData.fire<=0){enemyShot(boss,'fan');boss.userData.fire=.78/difficulty;}}
      for(const e of enemies){
        if(e===boss&&e.userData.hp>0){e.position.z=Math.min(-23,e.position.z+e.userData.vel*dt*.18);continue;}
        e.position.z+=e.userData.vel*dt;
        if(e.userData.type==='hunter')e.position.x=mix(e.position.x,clamp(ship.position.x*.55+Math.sin(elapsed*1.6+e.userData.phase)*4,-10,10),.012);
        else e.position.x+=Math.sin(elapsed*(e.userData.type==='gunner'?1.35:2.2)+e.userData.phase)*dt*(e.userData.type==='gunner'?1.45:2.2);
        e.userData.fire-=dt;if(wave>=2&&e.userData.fire<=0){enemyShot(e,e.userData.type==='hunter'?'missile':e.userData.type==='gunner'?'fan':'aim');e.userData.fire=rand(1.35,2.35)/difficulty;}
        if(e.position.z>ship.position.z-1.4&&Math.abs(e.position.x-ship.position.x)<1.6&&Math.abs(e.position.y-ship.position.y)<1.5&&invulnerable<=0){
          e.userData.hp=0;invulnerable=1.05;shake=.5;if(shield>0)shield--;else health--;burst(ship.position,0x68dcff,18);beep(120,.18,'sawtooth');
        }
      }
      for(const b of bullets){
        b.position.addScaledVector(b.userData.velocity,dt);
        const hit=enemies.find(e=>e.userData.hp>0&&Math.abs(e.position.z-b.position.z)<1.9&&Math.hypot(e.position.x-b.position.x,e.position.y-b.position.y)<(e.userData.isBoss?5:1.7));
        if(hit){b.userData.dead=true;hit.userData.hp--;burst(b.position,hit.userData.isBoss?0xff64cd:0x83eaff,hit.userData.isBoss?9:12);if(hit.userData.hp<=0){hit.userData.dead=true;kills++;combo++;comboTime=3.2;score+=hit.userData.isBoss?2200:110*wave+combo*9;beep(hit.userData.isBoss?940:720,.1);if(hit.userData.isBoss){boss=null;bossesBeaten++;container.dataset.bossesBeaten=String(bossesBeaten);score+=650;if(bossesBeaten>=2)end(true,'Sektör amiral gemileri imha edildi');else wave=Math.max(wave,4);}else if(Math.random()<.24)pickup(hit.position);}}
      }
      for(const b of enemyProjectiles){
        if(b.userData.missile&&b.userData.life<5){shotAim.set(ship.position.x-b.position.x,ship.position.y-b.position.y,ship.position.z-b.position.z).normalize();b.userData.velocity.lerp(missileDirection.copy(shotAim).multiplyScalar(20),1-Math.exp(-1.8*dt));b.quaternion.setFromUnitVectors(upAxis,missileDirection.copy(b.userData.velocity).normalize());}
        b.position.addScaledVector(b.userData.velocity,dt);b.userData.life-=dt;
        if(b.position.distanceTo(ship.position)<1.35&&invulnerable<=0){b.userData.dead=true;invulnerable=.8;shake=.45;if(shield>0)shield--;else health--;container.dataset.damageHits=String(Number(container.dataset.damageHits||0)+1);burst(ship.position,b.userData.missile?0xff804f:0xff6ba6,b.userData.missile?22:14);beep(115,.17,'sawtooth');}
      }
      for(const d of drops){d.position.z+=d.userData.vel*dt;d.rotation.y+=dt*1.8;d.position.y+=Math.sin(elapsed*3+d.userData.phase)*dt*.8;if(d.position.distanceTo(ship.position)<2.2){d.userData.dead=true;const type=d.userData.type;if(type==='shield')shield=Math.min(3,shield+1);else if(type==='rapid')rapid=7;else if(type==='spread')spread=9;else if(type==='repair')health=Math.min(5,health+1);score+=160;container.dataset.powerupsCollected=String(Number(container.dataset.powerupsCollected||0)+1);beep(890,.14);}}
      for(let i=0;i<sparks.length;){const p=sparks[i];p.position.addScaledVector(p.velocity,dt);p.life-=dt;if(p.life<=0){p.active=false;sparkFreePool.push(p);const last=sparks.pop();if(last!==p){sparks[i]=last;last.index=i;sparkColor.copy(last.color).multiplyScalar(clamp(last.life/last.max,0,1));sparkBatch.setColorAt(i,sparkColor);setInstance(sparkBatch,i,last.position.x,last.position.y,last.position.z,(last.max-last.life)*last.spin,last.size,last.size,last.size);}sparkBatch.count=sparks.length;continue;}const fade=clamp(p.life/p.max,0,1);setInstance(sparkBatch,p.index,p.position.x,p.position.y,p.position.z,(p.max-p.life)*p.spin,p.size*fade,p.size*fade,p.size*fade);sparkColor.copy(p.color).multiplyScalar(fade);sparkBatch.setColorAt(p.index,sparkColor);i++;}
      sparkBatch.instanceMatrix.needsUpdate=true;if(sparkBatch.instanceColor)sparkBatch.instanceColor.needsUpdate=true;
      for(const light of flashLights)if(light.userData.life>0){light.userData.life-=dt;if(light.userData.life<=0){light.intensity=0;light.visible=false;}}
      const cleanup=(items,projectiles=false)=>{for(let i=items.length-1;i>=0;i--){const item=items[i];if(item.userData.dead||item.position.z>20||(item.userData.life!==Infinity&&item.userData.life<=0)){item.visible=false;item.userData.dead=false;if(projectiles&&item.userData.trail)item.userData.trail.visible=false;items.splice(i,1);}}};
      cleanup(bullets,true);cleanup(enemyProjectiles,true);cleanup(drops);syncProjectileBatches();
      for(let i=enemies.length-1;i>=0;i--){const e=enemies[i];if(e.userData.dead||e.position.z>16){const entry=enemyEntryByMesh.get(e);if(entry)entry.active=false;e.visible=false;e.userData.dead=false;enemies.splice(i,1);}}
      camera.position.x=mix(camera.position.x,ship.position.x*.68,.07);camera.position.y=mix(camera.position.y,7.2+ship.position.y*.12,.07);camera.rotation.z=(Math.random()-.5)*shake*.05;
      const scoreNow=score+Math.floor(elapsed*4);
      if(--hudClock<=0){hudClock=.12;hud({Skor:scoreNow,Gövde:health,Kalkan:shield,Dalga:wave+' / 6',Tehdit:boss?'BOSS':enemyProjectiles.some(x=>x.userData.missile)?'Füze':'Filo',Silah:spread>0?'Saçılma':rapid>0?'Hızlı':'Darbe',Süre:Math.max(0,missionSeconds-Math.floor(elapsed))+' sn',Kombo:combo+'x'});setAudioMood(Math.min(1,elapsed/70));}
      if(health<=0)end(false);else if(elapsed>=missionSeconds)end(bossesBeaten>=2,bossesBeaten>=2?'Sektör savunuldu':'Sektör süresi doldu');
    },
    draw(){world.draw();},
    setQuality:q=>world.setQuality(q),
    destroy(){world.dispose();}
  };
}
function facadeMaterial(world,accent,seed=1){
  const c=document.createElement('canvas');c.width=512;c.height=1024;const g=c.getContext('2d');
  const base=g.createLinearGradient(0,0,512,1024);base.addColorStop(0,'#20283b');base.addColorStop(.42,'#111a2c');base.addColorStop(1,'#0a1122');g.fillStyle=base;g.fillRect(0,0,c.width,c.height);
  let n=seed*92821+17;const random=()=>{n=(n*1664525+1013904223)>>>0;return n/4294967296;};
  const tint=new THREE.Color(accent).getStyle();
  for(let col=0;col<12;col++){
    const x=12+col*42,w=32+random()*7;
    g.fillStyle=col%3===0?'rgba(104,143,185,.12)':'rgba(2,8,19,.28)';g.fillRect(x,0,w,c.height);
    g.fillStyle='rgba(184,208,235,.16)';g.fillRect(x-2,0,1,c.height);g.fillStyle=tint;g.globalAlpha=.18;g.fillRect(x+w,0,1,c.height);g.globalAlpha=1;
  }
  for(let row=0;row<26;row++)for(let col=0;col<11;col++){
    if(random()<.18)continue;
    const x=18+col*45+random()*5,y=12+row*38,w=18+random()*17,h=17+random()*16;
    g.fillStyle='rgba(3,8,18,.92)';g.fillRect(x-3,y-3,w+6,h+6);
    const lit=random()>.38,shade=random();
    if(lit){
      const glow=g.createLinearGradient(x,y,x+w,y+h);glow.addColorStop(0,shade>.62?'rgba(235,249,255,.96)':tint);glow.addColorStop(.46,shade>.62?'rgba(112,210,235,.74)':'rgba(100,172,221,.78)');glow.addColorStop(1,'rgba(30,51,85,.7)');
      g.fillStyle=glow;g.shadowColor=shade>.5?'#74dcff':'#ff7bc8';g.shadowBlur=shade>.76?12:5;g.fillRect(x,y,w,h);g.shadowBlur=0;
      g.fillStyle='rgba(241,251,255,.25)';g.fillRect(x+2,y+2,Math.max(2,w-4),1);
      if(random()>.55){g.fillStyle='rgba(8,16,32,.72)';for(let yy=y+6;yy<y+h;yy+=6)g.fillRect(x,yy,w,1);}
    }else{g.fillStyle='rgba(28,43,67,.82)';g.fillRect(x,y,w,h);g.fillStyle='rgba(155,190,219,.2)';g.fillRect(x,y,w,1);}
  }
  for(let row=0;row<25;row++){const y=row*41+random()*7;g.fillStyle='rgba(143,164,195,.12)';g.fillRect(0,y,512,1);}
  for(let i=0;i<9;i++){const x=random()*512,y=random()*950,w=18+random()*34,h=4+random()*9;g.globalAlpha=.35+random()*.3;g.fillStyle=i%2?tint:'#8de8ed';g.fillRect(x,y,w,h);g.fillStyle='rgba(245,250,255,.72)';g.fillRect(x,y,w,1);g.globalAlpha=1;}
  const tex=makeCanvasTexture(world,c);tex.wrapS=THREE.RepeatWrapping;tex.wrapT=THREE.RepeatWrapping;
  return makeMaterial(world,'MeshStandardMaterial',{color:0xb5c3d5,map:tex,emissive:0xffffff,emissiveMap:tex,emissiveIntensity:.56,metalness:.58,roughness:.48});
}

function createRunner(ctx){
  const {container,level,mobile,quality,keys,hud,finish,beep}=ctx;
  const camera=new THREE.PerspectiveCamera(55,1,.1,180);camera.position.set(0,3.55,5.8);camera.lookAt(0,1.2,-7.2);
  const world=createWorld(container,'runner',camera,quality,mobile,.92),scene=world.scene;scene.fog=new THREE.FogExp2(0x251636,.012);
  const cityLight=pointLight(world,0xe94fb2,24,76,[-13,15,-38]);pointLight(world,0x3ad8e8,19,82,[14,12,-57]);
  const asphaltTexture=asphalt(world,0x26314c);asphaltTexture.repeat.set(1,9);asphaltTexture.userData.normalMap.repeat.set(1,9);asphaltTexture.userData.roughnessMap.repeat.set(1,9);
  const road=mesh(world,makeGeometry(world,'PlaneGeometry',12,170),makeMaterial(world,'MeshPhysicalMaterial',{color:0xffffff,map:asphaltTexture,normalMap:asphaltTexture.userData.normalMap,normalScale:new THREE.Vector2(.18,.18),roughnessMap:asphaltTexture.userData.roughnessMap,metalness:.2,roughness:.68,clearcoat:.22,clearcoatRoughness:.3}),scene);road.rotation.x=-Math.PI/2;road.position.set(0,-.15,-67);
  const trackMat=makeMaterial(world,'MeshStandardMaterial',{color:0x8293e8,emissive:0x624bca,emissiveIntensity:.7,metalness:.5,roughness:.35});
  const laneMotion=new THREE.Group();scene.add(laneMotion);
  const laneMarkerBatch=instanceBatch(world,makeGeometry(world,'BoxGeometry',.035,.012,2.8),trackMat,48);laneMotion.add(laneMarkerBatch);
  let laneMarkerIndex=0;for(const x of [-1.75,1.75])for(let i=0;i<24;i++)setInstance(laneMarkerBatch,laneMarkerIndex++,x,-.06,-i*7);
  const railMat=makeMaterial(world,'MeshStandardMaterial',{color:0x6de7e4,emissive:0x1dd0ca,emissiveIntensity:1.55,metalness:.3,roughness:.35});
  for(const side of [-1,1]){
    const rail=mesh(world,makeGeometry(world,'BoxGeometry',.18,.46,170),makeMaterial(world,'MeshStandardMaterial',{color:0x292c57,metalness:.7,roughness:.26}),scene);rail.position.set(side*5.85,.15,-65);
    const neon=mesh(world,makeGeometry(world,'BoxGeometry',.055,.065,170),railMat,scene);neon.position.set(side*5.75,.39,-65);
  }
  const buildingMotion=new THREE.Group();scene.add(buildingMotion);
  const buildingMat=facadeMaterial(world,0xffffff,3);buildingMat.color.setHex(0xffffff);
  const buildingBodyBatch=instanceBatch(world,makeGeometry(world,'BoxGeometry',1,1,1),buildingMat,22);
  const buildingTrimBatch=instanceBatch(world,makeGeometry(world,'BoxGeometry',1,.13,1),railMat,22);
  const buildingSpineBatch=instanceBatch(world,makeGeometry(world,'BoxGeometry',.045,1,.06),railMat,22);
  buildingMotion.add(buildingBodyBatch,buildingTrimBatch,buildingSpineBatch);
  const buildingTints=[0x67d9e6,0xef73c4,0x9a8cff,0x74c9ab];let buildingIndex=0;
  for(const side of [-1,1])for(let i=0;i<11;i++){
    const w=rand(2.8,5.2),h=rand(9,30),depth=rand(4.5,9),index=buildingIndex++,x=side*(8.1+w/2),z=-i*15-6;
    buildingBodyBatch.setColorAt(index,new THREE.Color(buildingTints[index%buildingTints.length]));
    setInstance(buildingBodyBatch,index,x,h/2-1,z,0,w,h,depth);
    setInstance(buildingTrimBatch,index,x,h-1,z,0,w+.12,1,depth+.12);
    setInstance(buildingSpineBatch,index,x+side*.28*w,h*.48,z+(side<0?depth/2+.06:-depth/2-.06),0,1,h*.72,1);
  }
  for(const batch of [buildingBodyBatch,buildingTrimBatch,buildingSpineBatch])batch.instanceMatrix.needsUpdate=true;
  if(buildingBodyBatch.instanceColor)buildingBodyBatch.instanceColor.needsUpdate=true;
  const lampMat=makeMaterial(world,'MeshStandardMaterial',{color:0xafd8fa,emissive:0x8e78ff,emissiveIntensity:1.7,metalness:.5});
  const lampMotion=new THREE.Group();scene.add(lampMotion);const lampLights=[];
  const lampPostBatch=instanceBatch(world,makeGeometry(world,'CylinderGeometry',.045,.075,5,9),railMat,24);
  const lampArmBatch=instanceBatch(world,makeGeometry(world,'BoxGeometry',1.25,.07,.08),railMat,24);
  const lampBulbBatch=instanceBatch(world,makeGeometry(world,'SphereGeometry',.2,10,8),lampMat,24);
  lampMotion.add(lampPostBatch,lampArmBatch,lampBulbBatch);
  for(let i=0;i<12;i++)for(const side of [-1,1]){
    const index=i*2+(side>0?1:0),z=-i*15-2;
    setInstance(lampPostBatch,index,side*5.6,2.5,z);
    setInstance(lampArmBatch,index,side*5.6-side*.52,4.9,z);
    setInstance(lampBulbBatch,index,side*5.6-side*1.05,4.78,z);
    if(i%3===0)lampLights.push(pointLight(world,0x9c8cff,3,13,[side*4.55,4.7,z],lampMotion));
  }
  for(const batch of [lampPostBatch,lampArmBatch,lampBulbBatch])batch.instanceMatrix.needsUpdate=true;
  const hum=new THREE.Group();scene.add(hum);hum.position.set(0,0,1.5);hum.scale.set(1.32,1.32,1.32);
  const suit=makeMaterial(world,'MeshPhysicalMaterial',{color:0x314875,metalness:.48,roughness:.3,clearcoat:.85,clearcoatRoughness:.2});
  const dark=makeMaterial(world,'MeshPhysicalMaterial',{color:0x10172c,metalness:.62,roughness:.29,clearcoat:.8});
  const armor=makeMaterial(world,'MeshPhysicalMaterial',{color:0x7588b5,metalness:.72,roughness:.22,clearcoat:1,clearcoatRoughness:.14});
  const neon=makeMaterial(world,'MeshStandardMaterial',{color:0x75f4e7,emissive:0x36decf,emissiveIntensity:.88,metalness:.28,roughness:.25});
  const visorMat=makeMaterial(world,'MeshPhysicalMaterial',{color:0x123247,emissive:0x168da5,emissiveIntensity:.24,metalness:.4,roughness:.12,clearcoat:1});
  function capsule(parent,r,len,mat,pos){
    const m=mesh(world,makeGeometry(world,'CapsuleGeometry',r,len,8,14),mat,parent);m.position.set(pos[0],pos[1],pos[2]);return m;
  }
  const torso=capsule(hum,.37,.72,suit,[0,1.12,0]);torso.scale.set(1.05,1,.72);
  const chest=mesh(world,makeGeometry(world,'SphereGeometry',.4,24,18),armor,hum);chest.scale.set(.94,.72,.38);chest.position.set(0,1.25,-.16);
  const chestCore=mesh(world,makeGeometry(world,'CapsuleGeometry',.095,.27,5,12),neon,hum);chestCore.position.set(0,1.25,-.32);
  const belt=mesh(world,makeGeometry(world,'TorusGeometry',.32,.055,10,32),armor,hum);belt.position.set(0,.86,0);belt.rotation.x=Math.PI/2;belt.scale.set(1,.7,1);
  const backpack=mesh(world,makeGeometry(world,'CapsuleGeometry',.29,.62,6,14),dark,hum);backpack.scale.set(1.06,1.13,.78);backpack.position.set(0,1.26,.29);
  const backShell=mesh(world,makeGeometry(world,'SphereGeometry',.34,24,16),armor,hum);backShell.scale.set(1.06,1.02,.4);backShell.position.set(0,1.36,.48);
  const spine=mesh(world,makeGeometry(world,'CapsuleGeometry',.055,.5,5,10),neon,hum);spine.position.set(0,1.36,.69);
  for(const side of [-1,1]){
    const pod=mesh(world,makeGeometry(world,'CapsuleGeometry',.12,.42,5,12),armor,hum);pod.scale.set(.9,1.12,1);pod.position.set(side*.23,1.22,.47);
    const nozzle=mesh(world,makeGeometry(world,'TorusGeometry',.115,.025,8,20),neon,hum);nozzle.position.set(side*.23,1.02,.51);
    const exhaust=glow(world,0x50e8f4,.4,hum);exhaust.position.set(side*.23,.91,.55);
  }
  const helmet=mesh(world,makeGeometry(world,'SphereGeometry',.38,32,22),makeMaterial(world,'MeshPhysicalMaterial',{color:0x172844,metalness:.66,roughness:.14,clearcoat:1}),hum);helmet.scale.set(.9,1.04,.94);helmet.position.set(0,1.94,-.03);
  const crown=mesh(world,makeGeometry(world,'SphereGeometry',.31,24,16,0,TAU,0,Math.PI*.5),armor,hum);crown.scale.set(1,.48,.9);crown.position.set(0,2.18,.01);
  const visor=mesh(world,makeGeometry(world,'SphereGeometry',.265,28,18,0,TAU,.12,1.2),visorMat,hum);visor.position.set(0,1.99,-.31);visor.scale.set(1.12,.49,.34);
  const rearCollar=mesh(world,makeGeometry(world,'TorusGeometry',.31,.045,10,34),neon,hum);rearCollar.position.set(0,1.86,.12);rearCollar.scale.set(1,.72,1);
  const arms=[],legs=[];
  for(const side of [-1,1]){
    const shoulder=new THREE.Group();shoulder.position.set(side*.47,1.42,0);hum.add(shoulder);
    const pad=mesh(world,makeGeometry(world,'SphereGeometry',.25,20,14),armor,shoulder);pad.scale.set(1.22,.72,1.08);pad.position.set(0,.01,.02);
    capsule(shoulder,.15,.5,suit,[0,-.3,0]);capsule(shoulder,.135,.34,armor,[0,-.62,-.015]);
    const wrist=mesh(world,makeGeometry(world,'CapsuleGeometry',.12,.18,5,10),dark,shoulder);wrist.position.set(0,-.88,-.025);
    const glowBand=mesh(world,makeGeometry(world,'TorusGeometry',.155,.026,8,20),neon,shoulder);glowBand.position.set(0,-.62,-.02);glowBand.rotation.x=Math.PI/2;arms.push(shoulder);
    const hip=new THREE.Group();hip.position.set(side*.2,.78,0);hum.add(hip);
    capsule(hip,.19,.55,suit,[0,-.28,0]);const knee=mesh(world,makeGeometry(world,'SphereGeometry',.17,18,12),armor,hip);knee.scale.set(1,.75,.7);knee.position.set(0,-.59,-.07);
    capsule(hip,.14,.5,dark,[0,-.84,-.04]);const boot=mesh(world,makeGeometry(world,'CapsuleGeometry',.145,.31,5,10),armor,hip);boot.scale.set(1.12,.72,1.28);boot.position.set(0,-1.12,-.12);
    const sole=mesh(world,makeGeometry(world,'CapsuleGeometry',.105,.18,5,10),neon,hip);sole.scale.set(1.3,.34,1.2);sole.position.set(0,-1.27,-.12);legs.push(hip);
  }
  const runnerLight=pointLight(world,0x60e9e4,4,12,[0,1.5,-1],hum),runnerModelSlot=new THREE.Group();hum.add(runnerModelSlot);
  let runnerMixer=null,runnerCurrentAction=null,runnerRunAction=null,runnerJumpAction=null,runnerWasJumping=false;
  const ready=loadGLB(world,'./models/neon-runner.glb').then(({scene:model,animations})=>{
    for(const child of hum.children)if(child!==runnerModelSlot&&child!==runnerLight)child.visible=false;
    normalizeModel(model,[1.58,2.9,1.32],false);tuneSpaceModel(world,model,0x526f99,0x3fe7dc);model.position.y+=1.44;model.rotation.y=Math.PI;runnerModelSlot.add(model);
    runnerMixer=new THREE.AnimationMixer(model);
    const running=animations.find(clip=>/running/i.test(clip.name))||animations.find(clip=>/walk/i.test(clip.name));
    const jumping=animations.find(clip=>/jump/i.test(clip.name));
    if(running){runnerRunAction=runnerMixer.clipAction(running);runnerCurrentAction=runnerRunAction;runnerCurrentAction.play();}
    if(jumping){runnerJumpAction=runnerMixer.clipAction(jumping);runnerJumpAction.setLoop(THREE.LoopOnce,1);runnerJumpAction.clampWhenFinished=true;}
    container.dataset.modelAssets='skeleton-runner:'+animations.map(clip=>clip.name).join(',');
  });
  const crystals=[],obstacles=[],difficulty=level==='extreme'?1.58:level==='hard'?1.22:1;
  const gemGeo=makeGeometry(world,'OctahedronGeometry',.43,1),gemMat=makeMaterial(world,'MeshPhysicalMaterial',{color:0x82fff1,emissive:0x16ccb8,emissiveIntensity:1.65,metalness:.36,roughness:.14,clearcoat:1});
  const hazardMat=makeMaterial(world,'MeshStandardMaterial',{color:0xff7bcb,emissive:0xe5228b,emissiveIntensity:1.3,metalness:.35,roughness:.25});
  const pitMat=makeMaterial(world,'MeshStandardMaterial',{color:0x080b18,metalness:.15,roughness:.95,emissive:0x18102d,emissiveIntensity:.5,side:THREE.DoubleSide});
  let lane=0,playerX=0,distance=0,speed=21,crystalCount=0,lives=3,height=0,vertical=0,slide=0,spawn=.9,ended=false,hudClock=0,time=0,invuln=0,cluster=Number(container.dataset.generatedClusters||0),passed=Number(container.dataset.obstaclesPassed||0),zone=-1;
  const hazardKinds=['barrier','beam','spinner','gap','mover','platform','drone'];
  function spawnObject(){
    const thisCluster=cluster++,safeLane=((thisCluster*2+1)%3)-1,kind=hazardKinds[thisCluster%hazardKinds.length];
    const blocked=[-1,0,1].filter(x=>x!==safeLane);
    container.dataset.safeLane=String(safeLane);container.dataset.runnerCluster=String(thisCluster+1);
    container.dataset.obstacleKinds=[...(container.dataset.obstacleKinds||'').split(',').filter(Boolean),kind].slice(-18).join(',');
    for(const slot of blocked){
      const group=new THREE.Group();scene.add(group);group.position.set(slot*3.25,0,-96);
      if(kind==='beam'){
        const beam=mesh(world,makeGeometry(world,'BoxGeometry',2.65,.22,.25),hazardMat,group);beam.position.set(0,1.67,0);beam.name='slide-under-beam';
        for(const side of [-1,1]){const pole=mesh(world,makeGeometry(world,'CylinderGeometry',.08,.12,1.7,8),dark,group);pole.position.set(side*1.15,.83,0);}
      }else if(kind==='drone'){
        const drone=mesh(world,makeGeometry(world,'TorusKnotGeometry',.6,.16,44,8,2,3),hazardMat,group);drone.position.y=.95;drone.name='sentry-drone';
        const light=glow(world,0xff4dba,1.5,group);light.position.y=1;
      }else if(kind==='gap'){
        const pit=mesh(world,makeGeometry(world,'PlaneGeometry',2.75,2.8),pitMat,group);pit.rotation.x=-Math.PI/2;pit.position.set(0,.015,0);pit.name='jump-gap';
        for(const side of [-1,1]){const rim=mesh(world,makeGeometry(world,'BoxGeometry',.055,.04,2.8),railMat,group);rim.position.set(side*1.32,.04,0);}
      }else if(kind==='spinner'){
        const pivot=new THREE.Group();pivot.position.y=1.15;group.add(pivot);
        const rotor=mesh(world,makeGeometry(world,'BoxGeometry',2.55,.18,.28),hazardMat,pivot);rotor.name='rotating-barrier';
        for(const side of [-1,1]){const joint=mesh(world,makeGeometry(world,'SphereGeometry',.21,16,12),dark,pivot);joint.position.x=side*1.18;}
        group.userData.spinner=pivot;
      }else if(kind==='mover'){
        const mover=mesh(world,makeGeometry(world,'DodecahedronGeometry',.86,1),hazardMat,group);mover.position.y=.94;mover.name='moving-obstacle';
        const ring=mesh(world,makeGeometry(world,'TorusGeometry',1.06,.055,8,28),railMat,group);ring.position.y=.94;
      }else if(kind==='platform'){
        const pad=mesh(world,makeGeometry(world,'BoxGeometry',2.5,.34,.9),hazardMat,group);pad.position.y=1.32;pad.name='moving-platform';
        const base=mesh(world,makeGeometry(world,'CylinderGeometry',.12,.22,.9,10),dark,group);base.position.y=.52;
        group.userData.platform=pad;
      }else{
        const arch=mesh(world,makeGeometry(world,'TorusGeometry',1.06,.19,8,28,Math.PI),hazardMat,group);arch.rotation.z=Math.PI;arch.position.y=.59;
        const foot=mesh(world,makeGeometry(world,'BoxGeometry',2.45,.12,.65),dark,group);foot.position.y=.08;
      }
      obstacles.push({group,kind,lane:slot,z:group.position.z,hit:false,cluster:thisCluster});
    }
    if(thisCluster%2===0){
      const slot=safeLane,group=new THREE.Group();scene.add(group);group.position.set(slot*3.25,0,-96-rand(6,13));
      const g=mesh(world,gemGeo,gemMat,group);g.position.y=1.25;const ring=mesh(world,makeGeometry(world,'TorusGeometry',.67,.035,8,26),railMat,group);ring.position.y=1.25;ring.rotation.x=Math.PI/2;
      crystals.push({group,kind:'crystal',lane:slot,z:group.position.z,collected:false});
    }
    container.dataset.generatedClusters=String(cluster);container.dataset.guaranteedSafeLane='true';
  }
  const sparkMat=makeMaterial(world,'MeshBasicMaterial',{color:0x8affed,transparent:true,opacity:.9});
  let jumpCooldown=0;
  function hit(){
    if(invuln>0)return;lives--;invuln=1.15;beep(130,.18,'sawtooth');if(lives<=0){ended=true;const score=Math.floor(distance)+crystalCount*48;finish(score,'Parkur bitti',{distance:Math.floor(distance),crystals:crystalCount});}
  }
  return {
    ready,
    press(key){
      if(key==='left')lane=Math.max(-1,lane-1);
      if(key==='right')lane=Math.min(1,lane+1);
      if((key==='jump'||key==='up')&&height<=.02&&jumpCooldown<=0){vertical=9.8;jumpCooldown=.24;beep(440,.05);}
      if(key==='slide')slide=.95;
      if(key==='down')slide=.95;
    },
    release(key){if(key==='slide'||key==='down')slide=Math.min(slide,.45);},
    tick(dt){
      if(ended)return;time+=dt;speed=Math.min(46,21+distance/110)*difficulty;distance+=speed*dt;jumpCooldown=Math.max(0,jumpCooldown-dt);invuln=Math.max(0,invuln-dt);slide=Math.max(0,slide-dt);
      playerX=mix(playerX,lane*3.25,1-Math.exp(-11*dt));hum.position.x=playerX;hum.position.y=.08+height;hum.rotation.z=mix(hum.rotation.z,-(lane*3.25-playerX)*.055-.035*Math.sin(time*9),.18);hum.scale.y=slide>0?.86:1.1;
       container.dataset.playerLane=String(lane);
      if(height>0||vertical>0){height=Math.max(0,height+vertical*dt);vertical-=24*dt;if(height===0)vertical=0;}
      const jumping=height>.12||vertical>0;if(runnerMixer&&jumping!==runnerWasJumping){const next=jumping?runnerJumpAction:runnerRunAction;if(next&&next!==runnerCurrentAction){next.reset();next.play();runnerCurrentAction?.crossFadeTo(next,.14,false);runnerCurrentAction=next;}runnerWasJumping=jumping;}runnerMixer?.update(dt);
      legs[0].rotation.x=Math.sin(time*13)*.78;legs[1].rotation.x=-Math.sin(time*13)*.78;arms[0].rotation.x=-Math.sin(time*13)*.58;arms[1].rotation.x=Math.sin(time*13)*.58;torso.rotation.x=.04+Math.sin(time*13)*.018;
      laneMotion.position.z+=speed*dt;if(laneMotion.position.z>168)laneMotion.position.z-=168;
      buildingMotion.position.z+=speed*dt;if(buildingMotion.position.z>165)buildingMotion.position.z-=165;
      lampMotion.position.z+=speed*dt;if(lampMotion.position.z>180)lampMotion.position.z-=180;
       if((spawn-=dt)<=0){spawnObject();spawn=Math.max(level==='extreme'?.53:.68,(1.22-distance/4600)/difficulty);}
      for(const o of [...crystals,...obstacles]){
        o.group.position.z+=speed*dt;o.z=o.group.position.z;
        if(o.kind==='crystal'){
          o.group.rotation.y+=dt*1.35;o.group.position.y=.08+Math.sin(time*3+o.lane)*.12;
          if(!o.collected&&Math.abs(o.group.position.z-1.5)<1.5&&Math.abs(o.lane*3.25-playerX)<1.55&&height<2.5){o.collected=true;crystalCount++;o.group.visible=false;beep(820,.09);}
        }else{
          if(o.kind==='spinner')o.group.userData.spinner.rotation.z+=dt*2.65;
          if(o.kind==='mover')o.group.position.x=o.lane*3.25+Math.sin(time*2.4+o.cluster)*.72;
          if(o.kind==='platform'&&o.group.userData.platform)o.group.userData.platform.position.y=1.32+.14*Math.sin(time*2.5+o.cluster);
          if(!o.hit&&Math.abs(o.group.position.z-1.5)<1.15&&Math.abs(o.group.position.x-playerX)<1.65){
            const safe=o.kind==='barrier'||o.kind==='gap'||o.kind==='spinner'||o.kind==='platform'?height>1.2:o.kind==='beam'?slide>0:o.kind==='mover'?height>1.55||slide>0:height>1.45||slide>0;
            if(!safe){o.hit=true;o.group.visible=false;container.dataset.runnerHits=String(Number(container.dataset.runnerHits||0)+1);hit();}
          }
          if(!o.hit&&o.group.position.z>2.8){o.hit=true;passed++;container.dataset.obstaclesPassed=String(passed);}
        }
      }
      for(let i=crystals.length-1;i>=0;i--)if(crystals[i].collected||crystals[i].group.position.z>13){crystals[i].group.parent?.remove(crystals[i].group);crystals.splice(i,1);}
      for(let i=obstacles.length-1;i>=0;i--)if(obstacles[i].hit||obstacles[i].group.position.z>13){obstacles[i].group.parent?.remove(obstacles[i].group);obstacles.splice(i,1);}
       const nextZone=Math.floor(distance/720)%3;if(nextZone!==zone){zone=nextZone;const zoneColors=[0x251636,0x10263a,0x291d31];scene.fog.color.setHex(zoneColors[zone]);container.dataset.runnerZone=['Neon District','Skybridge','Rift Tunnel'][zone];}
       camera.position.x=mix(camera.position.x,playerX*.34,.075);camera.position.y=3.55+height*.03;camera.position.z=5.8;camera.lookAt(playerX*.14,1.1,-7.8);
      const score=Math.floor(distance)+crystalCount*48;
       if(--hudClock<=0){hudClock=.12;hud({Skor:score,Mesafe:Math.floor(distance)+' m',Kristal:crystalCount,Can:lives,Hız:Math.round(speed*3.6)+' km/sa',Parkur:level==='extreme'?'EXTREME':level==='hard'?'ZOR':'NORMAL'});}
    },
    draw(){world.draw();},
    setQuality:q=>world.setQuality(q),
    destroy(){world.dispose();}
  };
}
function memoryGlyph(world,index,color){
  const g=new THREE.Group(),mat=makeMaterial(world,'MeshPhysicalMaterial',{color,emissive:color,emissiveIntensity:.18,metalness:.56,roughness:.22,clearcoat:1,clearcoatRoughness:.12});
  if(index===0){
    const s=new THREE.Shape();for(let i=0;i<10;i++){const r=i%2?.23:.58,a=-Math.PI/2+i*Math.PI/5,x=Math.cos(a)*r,y=Math.sin(a)*r;if(i===0)s.moveTo(x,y);else s.lineTo(x,y);}s.closePath();g.add(mesh(world,makeGeometry(world,'ExtrudeGeometry',s,{depth:.12,bevelEnabled:true,bevelSize:.06,bevelThickness:.05,bevelSegments:3}),mat,g));
  }else if(index===1){
    const ring=mesh(world,makeGeometry(world,'TorusGeometry',.46,.1,12,40),mat,g);ring.rotation.x=.28;const orb=mesh(world,makeGeometry(world,'SphereGeometry',.16,16,12),mat,g);orb.position.set(.36,.33,.02);
  }else if(index===2){
    const obj=mesh(world,makeGeometry(world,'OctahedronGeometry',.56,1),mat,g);obj.rotation.set(.3,.4,.18);
  }else if(index===3){
    const obj=mesh(world,makeGeometry(world,'TorusKnotGeometry',.39,.095,88,12,2,3),mat,g);obj.rotation.x=.4;
  }else if(index===4){
    const obj=mesh(world,makeGeometry(world,'DodecahedronGeometry',.53,1),mat,g);obj.rotation.set(.2,.45,.3);
  }else if(index===5){
    const base=mesh(world,makeGeometry(world,'CylinderGeometry',.45,.45,.14,6),mat,g);base.rotation.x=Math.PI/2;
    const orb=mesh(world,makeGeometry(world,'SphereGeometry',.2,22,16),makeMaterial(world,'MeshPhysicalMaterial',{color:0xffffff,emissive:color,emissiveIntensity:.48,roughness:.18,clearcoat:1}),g);orb.position.z=.2;
  }else if(index===6){
    const obj=mesh(world,makeGeometry(world,'IcosahedronGeometry',.5,1),mat,g);obj.rotation.set(.28,.62,.1);
    const orbit=mesh(world,makeGeometry(world,'TorusGeometry',.67,.035,8,42),makeMaterial(world,'MeshStandardMaterial',{color:0xffffff,emissive:color,emissiveIntensity:.8}),g);orbit.rotation.x=.55;orbit.rotation.y=.35;
  }else if(index===7){
    const s=new THREE.Shape();s.moveTo(0,.6);s.lineTo(.55,-.36);s.lineTo(-.55,-.36);s.closePath();const obj=mesh(world,makeGeometry(world,'ExtrudeGeometry',s,{depth:.16,bevelEnabled:true,bevelSize:.08,bevelThickness:.05,bevelSegments:3}),mat,g);obj.rotation.z=.1;
  }else if(index===8){
    const obj=mesh(world,makeGeometry(world,'TorusGeometry',.48,.12,10,32),mat,g);obj.rotation.y=.58;const small=mesh(world,makeGeometry(world,'TorusGeometry',.26,.055,8,28),mat,g);small.rotation.x=1.15;
  }else if(index===9){
    const core=mesh(world,makeGeometry(world,'SphereGeometry',.26,20,14),mat,g);
    for(let i=0;i<3;i++){const orbit=mesh(world,makeGeometry(world,'TorusGeometry',.62,.045,7,32),makeMaterial(world,'MeshStandardMaterial',{color:0xffffff,emissive:color,emissiveIntensity:.68}),g);orbit.rotation.set(i*.7,i*1.1,.4);}
  }else if(index===10){
    const obj=mesh(world,makeGeometry(world,'CylinderGeometry',.42,.5,.18,7,1),mat,g);obj.rotation.x=Math.PI/2;
    const top=mesh(world,makeGeometry(world,'ConeGeometry',.31,.45,7),mat,g);top.position.y=.33;
  }else{
    const obj=mesh(world,makeGeometry(world,'TetrahedronGeometry',.58,1),mat,g);obj.rotation.set(.5,.65,.3);
    const orbit=mesh(world,makeGeometry(world,'TorusGeometry',.72,.035,8,40),makeMaterial(world,'MeshStandardMaterial',{color:0xffffff,emissive:color,emissiveIntensity:1.4}),g);orbit.rotation.x=Math.PI/2;
  }
  return g;
}
function memoryGlyphTexture(world,index,color){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const g=canvas.getContext('2d');
  const ink=new THREE.Color(color).getStyle(),light='#eaffff',glow=g.createRadialGradient(128,128,8,128,128,124);
  glow.addColorStop(0,'rgba(100,255,244,.18)');glow.addColorStop(1,'rgba(30,80,130,0)');g.fillStyle=glow;g.fillRect(0,0,256,256);
  g.save();g.translate(128,128);g.lineCap='round';g.lineJoin='round';g.shadowColor=ink;g.shadowBlur=24;
  const stroke=(width=8)=>{g.strokeStyle=ink;g.lineWidth=width;g.stroke();};
  const fill=()=>{const grad=g.createLinearGradient(-70,-76,72,78);grad.addColorStop(0,light);grad.addColorStop(.35,ink);grad.addColorStop(1,'#314baf');g.fillStyle=grad;g.fill();};
  if(index===0){g.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?36:82;const x=Math.cos(a)*r,y=Math.sin(a)*r;i?g.lineTo(x,y):g.moveTo(x,y);}g.closePath();fill();stroke(4);}
  else if(index===1){g.beginPath();g.arc(0,0,47,0,Math.PI*2);fill();g.beginPath();g.ellipse(0,0,97,34,-.42,0,Math.PI*2);stroke(9);g.beginPath();g.arc(-15,-17,12,0,Math.PI*2);g.fillStyle=light;g.fill();}
  else if(index===2){g.beginPath();g.moveTo(0,-91);g.lineTo(65,-38);g.lineTo(48,54);g.lineTo(0,88);g.lineTo(-48,54);g.lineTo(-65,-38);g.closePath();fill();stroke(5);g.beginPath();g.moveTo(0,-91);g.lineTo(0,88);g.moveTo(-65,-38);g.lineTo(0,-8);g.lineTo(65,-38);g.moveTo(-48,54);g.lineTo(0,-8);g.lineTo(48,54);stroke(3);}
  else if(index===3){for(const s of [-1,1]){g.beginPath();g.moveTo(-74,s*38);g.bezierCurveTo(-34,-s*94,34,-s*94,74,s*38);stroke(11);}g.beginPath();g.arc(0,0,18,0,Math.PI*2);fill();}
  else if(index===4){g.beginPath();g.moveTo(0,-91);g.lineTo(73,-58);g.lineTo(62,30);g.quadraticCurveTo(50,70,0,94);g.quadraticCurveTo(-50,70,-62,30);g.lineTo(-73,-58);g.closePath();fill();stroke(5);g.shadowBlur=0;g.beginPath();g.moveTo(-34,2);g.lineTo(-9,29);g.lineTo(42,-31);stroke(10);}
  else if(index===5){g.beginPath();g.arc(-12,0,73,-1.2,1.28);g.quadraticCurveTo(8,53,57,49);g.arc(20,-18,65,1.32,-1.42,true);g.closePath();fill();g.beginPath();g.arc(48,-49,7,0,Math.PI*2);g.fillStyle=light;g.fill();}
  else if(index===6){g.beginPath();g.arc(0,0,44,0,Math.PI*2);fill();for(const [x,y,r] of [[0,-88],[-72,26],[73,28]]){g.beginPath();g.moveTo(0,0);g.lineTo(x,y);stroke(5);g.beginPath();g.arc(x,y,r===0?12:14,0,Math.PI*2);fill();}}
  else if(index===7){g.beginPath();g.moveTo(78,-58);g.lineTo(13,11);g.lineTo(-25,54);g.lineTo(-3,-2);g.closePath();fill();g.beginPath();g.arc(20,-12,17,0,Math.PI*2);g.fillStyle=light;g.fill();g.shadowBlur=0;for(let i=0;i<4;i++){g.beginPath();g.moveTo(-45+i*7,32+i*9);g.lineTo(-103+i*5,67+i*7);stroke(4);}}
  else if(index===8){for(const dir of [-1,1]){g.beginPath();g.moveTo(dir*50,-86);g.bezierCurveTo(-dir*82,-32,dir*82,30,-dir*50,86);stroke(9);}for(let y=-56;y<=56;y+=28){g.beginPath();g.moveTo(-35,y);g.lineTo(35,y);stroke(5);}}
  else if(index===9){g.beginPath();g.arc(0,0,17,0,Math.PI*2);fill();for(let i=0;i<3;i++){g.beginPath();g.ellipse(0,0,91,35,i*Math.PI/3,0,Math.PI*2);stroke(7);}}
  else if(index===10){for(let r=87;r>=35;r-=26){g.beginPath();for(let i=0;i<6;i++){const a=-Math.PI/2+i*Math.PI/3,x=Math.cos(a)*r,y=Math.sin(a)*r;i?g.lineTo(x,y):g.moveTo(x,y);}g.closePath();if(r===87)fill();stroke(r===87?5:4);}g.beginPath();g.arc(0,0,10,0,Math.PI*2);g.fillStyle=light;g.fill();}
  else{for(let i=0;i<8;i++){g.save();g.rotate(i*Math.PI/4);g.beginPath();g.ellipse(0,-43,18,53,0,0,Math.PI*2);fill();g.restore();}g.beginPath();g.arc(0,0,19,0,Math.PI*2);g.fillStyle=light;g.fill();}
  g.restore();
  const texture=makeCanvasTexture(world,canvas);texture.colorSpace=THREE.SRGBColorSpace;return texture;
}
function createMemory(ctx){
  const {container,level,mobile,quality,hud,finish,beep}=ctx;
  const pairs={easy:6,medium:8,hard:12,timeattack:10}[level]||8,cols=pairs===12?6:pairs===10?5:4,rows=pairs===6?3:4,timeLimit=level==='timeattack'?90:180;
  const camera=new THREE.PerspectiveCamera(46,1,.1,100);camera.position.set(0,5.75,11.6);camera.lookAt(0,.1,0);
  const arenas={easy:{name:'Aqua Archive',fog:0x0c2232,primary:0x54efde,secondary:0x7b68ff,card:0x152b46},medium:{name:'Violet Vault',fog:0x191637,primary:0x9b7dff,secondary:0x53d8ee,card:0x231b4e},hard:{name:'Prism Core',fog:0x25132d,primary:0xff68bd,secondary:0x64e5f0,card:0x351a42},timeattack:{name:'Chrono Chamber',fog:0x101a27,primary:0xffd275,secondary:0x60e6d4,card:0x152a3d}};
  const arena=arenas[level]||arenas.medium;container.dataset.arena=arena.name;container.dataset.symbols3d='12-original-mesh-glyphs';container.dataset.timeLimit=String(timeLimit);
  const world=createWorld(container,'memory',camera,quality,mobile,.84),scene=world.scene;scene.fog=new THREE.FogExp2(arena.fog,.035);scene.background=new THREE.Color(arena.fog);
  const floor=mesh(world,makeGeometry(world,'PlaneGeometry',24,22),makeMaterial(world,'MeshPhysicalMaterial',{color:arena.card,metalness:.56,roughness:.34,clearcoat:.9,clearcoatRoughness:.22}),scene);floor.rotation.x=-Math.PI/2;floor.position.y=-3.08;
  const gridPositions=[];for(let x=-10;x<=10;x+=1)for(let z=-9;z<=9;z+=1)if((x+z)%2===0)gridPositions.push(x,-3.02,z);
  const gridGeo=makeGeometry(world,'BufferGeometry');gridGeo.setAttribute('position',new THREE.Float32BufferAttribute(gridPositions,3));
  const gridMat=makeMaterial(world,'PointsMaterial',{color:arena.primary,size:.055,transparent:true,opacity:.62,depthWrite:false});scene.add(new THREE.Points(gridGeo,gridMat));
  const ring=mesh(world,makeGeometry(world,'TorusGeometry',7.1,.035,8,110),makeMaterial(world,'MeshStandardMaterial',{color:arena.primary,emissive:arena.primary,emissiveIntensity:1.3}),scene);ring.rotation.x=Math.PI/2;ring.position.y=-2.94;
  const orbit=mesh(world,makeGeometry(world,'TorusGeometry',9.8,.024,7,110),makeMaterial(world,'MeshStandardMaterial',{color:arena.secondary,emissive:arena.secondary,emissiveIntensity:1.05}),scene);orbit.rotation.x=Math.PI/2;orbit.position.y=-2.9;
  pointLight(world,arena.primary,17,24,[-5,5,7]);pointLight(world,arena.secondary,19,24,[6,4,-6]);pointLight(world,0xff77ce,10,19,[0,6,-2]);
  const star=starField(world,380,50,0x95f8f0);star.position.y=-.5;
  const iconColors=[arena.primary,arena.secondary,0x77c6ff,0xa6ffdf,0xff8eb8,0xffcf76,0x9b9cff,0x73e6ee,0xf298ff,0xc7f579,0xffaa70,0xc2adff];
  const glyphs=Array.from({length:12},(_,index)=>memoryGlyph(world,index,iconColors[index]));
  const ids=Array.from({length:pairs},(_,i)=>i%12),deck=[...ids,...ids].sort(()=>Math.random()-.5);
  const cardGeo=roundedPlate(world,1.65,1.35,.18);
  const backMat=makeMaterial(world,'MeshPhysicalMaterial',{color:arena.card,metalness:.72,roughness:.2,clearcoat:1,clearcoatRoughness:.12,emissive:arena.primary,emissiveIntensity:.075});
  const faceMat=makeMaterial(world,'MeshPhysicalMaterial',{color:arena.secondary,metalness:.48,roughness:.2,clearcoat:1,side:THREE.DoubleSide,emissive:arena.primary,emissiveIntensity:.065});
  const frameMat=makeMaterial(world,'MeshStandardMaterial',{color:arena.primary,emissive:arena.primary,emissiveIntensity:.34,metalness:.72,roughness:.22});
  const art=document.createElement('canvas');art.width=512;art.height=420;const brush=art.getContext('2d');
  const artGrad=brush.createLinearGradient(0,0,512,420);artGrad.addColorStop(0,'#13223b');artGrad.addColorStop(.5,'#102f43');artGrad.addColorStop(1,'#201c43');brush.fillStyle=artGrad;brush.fillRect(0,0,512,420);
  const aura=brush.createRadialGradient(256,208,12,256,208,250);aura.addColorStop(0,'rgba(84,236,226,.18)');aura.addColorStop(1,'rgba(84,236,226,0)');brush.fillStyle=aura;brush.fillRect(0,0,512,420);
  brush.strokeStyle='rgba(145,224,244,.26)';brush.lineWidth=2;brush.strokeRect(20,20,472,380);
  brush.strokeStyle='rgba(145,224,244,.19)';brush.lineWidth=1;for(let x=52;x<512;x+=28){brush.beginPath();brush.moveTo(x,34);brush.lineTo(x,386);brush.stroke();}
  for(let y=50;y<420;y+=28){brush.beginPath();brush.moveTo(32,y);brush.lineTo(480,y);brush.stroke();}
  brush.strokeStyle='rgba(112,245,233,.72)';for(const radius of [52,78,112]){brush.lineWidth=radius===78?3:1.5;brush.beginPath();brush.arc(256,210,radius,Math.PI*.12,Math.PI*1.88);brush.stroke();}
  brush.fillStyle='rgba(216,255,255,.8)';for(const [x,y] of [[42,42],[470,42],[42,378],[470,378]]){brush.beginPath();brush.arc(x,y,5,0,TAU);brush.fill();}
  const artTexture=makeCanvasTexture(world,art);
  const artMat=makeMaterial(world,'MeshPhysicalMaterial',{color:0xd5f5ff,map:artTexture,metalness:.62,roughness:.2,clearcoat:1,clearcoatRoughness:.08,iridescence:.5,iridescenceIOR:1.3,iridescenceThicknessMinimum:180,iridescenceThicknessMaximum:460,emissive:0x112f45,emissiveIntensity:.13,side:THREE.DoubleSide});
  const artGeo=makeGeometry(world,'PlaneGeometry',1.28,1.0);
  const cards=[],colsX=(cols-1)/2,rowsY=(rows-1)/2;
  const spacingX=1.86,spacingY=1.62,raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
  let cursor=0,open=[],time=0,moves=0,found=0,wait=0,ended=false,completionPending=false,completionScore=0,combo=0,hudClock=0,flash=0;
  function flip(index){
    const card=cards[index];if(!card||ended||completionPending||wait>0||card.open||card.matched)return;
    card.open=true;card.target=Math.PI;card.revealed=true;card.group.userData.open=true;open.push(card);beep(520,.055,'triangle');
    if(open.length===2){
      moves++;
      if(open[0].symbol===open[1].symbol){
        found++;combo++;open.forEach(x=>{x.matched=true;x.target=Math.PI;});open=[];score+=120+combo*22+Math.max(0,150-Math.floor(time))*2;beep(840,.11);
        hud({Skor:score,Çift:found+' / '+pairs,Hamle:moves,Seri:combo+'x',Süre:Math.max(0,timeLimit-Math.floor(time))+' sn'});
        if(found===pairs){completionPending=true;completionScore=score+Math.max(0,240-Math.floor(time))*3;}
      }else{combo=0;wait=.86;open.forEach(x=>x.target=Math.PI);}
    }
  }
  for(let i=0;i<deck.length;i++){
    const group=new THREE.Group();scene.add(group);group.position.set((i%cols-colsX)*spacingX,(rowsY-Math.floor(i/cols))*spacingY,0);
    const frame=mesh(world,cardGeo,frameMat,group);frame.position.z=-.08;frame.scale.set(1.055,1.06,1);
    const back=mesh(world,cardGeo,backMat,group);back.position.z=-.02;
    const face=mesh(world,cardGeo,faceMat,group);face.position.z=.035;
    const display=mesh(world,artGeo,artMat,group);display.position.z=.205;
    const left=mesh(world,makeGeometry(world,'BoxGeometry',.025,.92,.025),frameMat,group);left.position.set(-.67,0,.12);
    const right=left.clone();group.add(right);right.position.x=.67;
    const top=mesh(world,makeGeometry(world,'BoxGeometry',1.05,.025,.025),frameMat,group);top.position.set(0,.53,.12);
    const bottom=top.clone();group.add(bottom);bottom.position.y=-.53;
    const label=mesh(world,makeGeometry(world,'TorusGeometry',.12,.018,8,28),frameMat,group);label.position.set(0,0,.22);
    const icon=glyphs[deck[i]].clone(true);group.add(icon);icon.position.set(0,0,.27);icon.scale.setScalar(.72);icon.visible=false;
    const iconBack=glyphs[deck[i]].clone(true);group.add(iconBack);iconBack.position.set(0,0,-.27);iconBack.rotation.y=Math.PI;iconBack.scale.setScalar(.72);iconBack.visible=false;
    cards.push({group,icon,iconBack,symbol:deck[i],open:false,matched:false,target:0,scale:1});
  }
  container.dataset.modelAssets='original-3d-holographic-cards';
  function pointerDown(ev){
    if(ended||completionPending||wait>0)return;const rect=world.renderer.domElement.getBoundingClientRect();
    pointer.x=((ev.clientX-rect.left)/rect.width)*2-1;pointer.y=-((ev.clientY-rect.top)/rect.height)*2+1;
    raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObjects(cards.map(c=>c.group.children[0]),false)[0];
    if(hit){const card=cards.find(c=>c.group===hit.object.parent);if(card)flip(cards.indexOf(card));}
  }
  world.renderer.domElement.addEventListener('pointerdown',pointerDown);
  function moveCursor(key){
    let col=cursor%cols,row=Math.floor(cursor/cols);
    if(key==='left')col=(col+cols-1)%cols;if(key==='right')col=(col+1)%cols;if(key==='up')row=(row+rows-1)%rows;if(key==='down')row=(row+1)%rows;
    cursor=row*cols+col;
  }
  let score=0;
  return {
    press(key){if(['left','right','up','down'].includes(key)){moveCursor(key);}else if(key==='select'||key==='fire')flip(cursor);},
    tick(dt){
      if(ended)return;time+=dt;flash=Math.max(0,flash-dt);
      if(wait>0&&(wait-=dt)<=0){for(const c of open){c.open=false;c.target=0;}open=[];}
      for(let i=0;i<cards.length;i++){
        const card=cards[i];card.group.rotation.y=mix(card.group.rotation.y,card.target,1-Math.exp(-14*dt));card.group.position.z=card.matched?.18:0;
        card.icon.visible=card.open||card.matched;card.iconBack.visible=card.open||card.matched;card.icon.rotation.z+=dt*.18;card.iconBack.rotation.z-=dt*.18;
        const isCursor=i===cursor&&!card.matched;const targetScale=isCursor?1.045:1;card.group.scale.setScalar(mix(card.group.scale.x,targetScale,1-Math.exp(-10*dt)));
        if(isCursor)card.group.position.y=(rowsY-Math.floor(i/cols))*spacingY+.045*Math.sin(time*4);
        else card.group.position.y=mix(card.group.position.y,(rowsY-Math.floor(i/cols))*spacingY,1-Math.exp(-8*dt));
      }
      if(completionPending&&cards.every(card=>card.matched&&Math.abs(card.group.rotation.y-Math.PI)<.03)){
        completionPending=false;ended=true;finish(completionScore,'Hologram dizilimi çözüldü',{moves,pairs,combo});
      }
      orbit.rotation.z+=dt*.035;ring.rotation.z-=dt*.06;star.rotation.y+=dt*.006;
      const remain=Math.max(0,timeLimit-Math.floor(time));
      if(--hudClock<=0){hudClock=.16;hud({Skor:score,Çift:found+' / '+pairs,Hamle:moves,Seri:combo+'x',Süre:remain+' sn'});}
      if(remain===0){ended=true;finish(score,'Süre doldu · '+found+' çift',{moves,pairs,combo});}
    },
    draw(){world.draw();},
    setQuality:q=>world.setQuality(q),
    destroy(){world.renderer.domElement.removeEventListener('pointerdown',pointerDown);world.dispose();}
  };
}
function asphalt(world,base){
  const size=world.quality==='low'?256:512,scale=size/512,areaScale=scale*scale,c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d');
  g.fillStyle=new THREE.Color(base).getStyle();g.fillRect(0,0,size,size);
  const surf=g.createLinearGradient(0,0,size,size);surf.addColorStop(0,'rgba(164,190,217,.12)');surf.addColorStop(.5,'rgba(20,29,46,.02)');surf.addColorStop(1,'rgba(8,13,24,.24)');g.fillStyle=surf;g.fillRect(0,0,size,size);
  let seed=117;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
  for(let i=0;i<Math.round(15000*areaScale);i++){const x=rnd()*size,y=rnd()*size,r=(.35+rnd()*1.15)*scale;g.globalAlpha=.035+rnd()*.12;g.fillStyle=rnd()>.46?'#c6d5e6':'#030813';g.fillRect(x,y,r,r);}
  for(let i=0;i<Math.round(68*areaScale);i++){
    const x=rnd()*size,y=rnd()*size,w=(22+rnd()*124)*scale,h=(3+rnd()*16)*scale,wet=g.createRadialGradient(x,y,scale,x,y,w);
    wet.addColorStop(0,'rgba(104,188,210,.22)');wet.addColorStop(.36,'rgba(79,135,173,.12)');wet.addColorStop(1,'rgba(23,34,53,0)');
    g.save();g.translate(x,y);g.rotate((rnd()-.5)*.42);g.scale(1,.3+rnd()*.4);g.fillStyle=wet;g.fillRect(-w,-h,w*2,h*2);g.restore();
  }
  for(let i=0;i<Math.round(96*areaScale);i++){const x=rnd()*size,y=rnd()*size,len=(12+rnd()*110)*scale;g.globalAlpha=.055+rnd()*.09;g.strokeStyle=rnd()>.5?'#b3c9db':'#101827';g.lineWidth=(.45+rnd()*.8)*scale;g.beginPath();g.moveTo(x,y);g.lineTo(x+(rnd()-.5)*7*scale,y+len);g.stroke();}
  g.globalAlpha=1;const t=makeCanvasTexture(world,c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;
  const rough=document.createElement('canvas');rough.width=rough.height=size;const rg=rough.getContext('2d');rg.fillStyle='#d4d4d4';rg.fillRect(0,0,size,size);
  let rs=2917;for(let i=0;i<Math.round(4300*areaScale);i++){rs=(rs*16807)%2147483647;const x=rs%size;rs=(rs*16807)%2147483647;const y=rs%size;rg.globalAlpha=.09+(rs%24)/100;rg.fillStyle=rs%4?'#ffffff':'#242424';rg.fillRect(x,y,1+(rs%2),1+(rs%2));}
  for(let i=0;i<Math.round(42*areaScale);i++){const x=rnd()*size,y=rnd()*size,r=(12+rnd()*48)*scale,puddle=rg.createRadialGradient(x,y,2*scale,x,y,r);puddle.addColorStop(0,'rgba(20,20,20,.72)');puddle.addColorStop(1,'rgba(20,20,20,0)');rg.fillStyle=puddle;rg.fillRect(x-r,y-r,r*2,r*2);}
  rg.globalAlpha=1;const roughMap=makeCanvasTexture(world,rough);roughMap.colorSpace=THREE.NoColorSpace;roughMap.wrapS=roughMap.wrapT=THREE.RepeatWrapping;
  const detail=document.createElement('canvas');detail.width=detail.height=size;const dg=detail.getContext('2d'),pixels=g.getImageData(0,0,size,size),normal=dg.createImageData(size,size),data=pixels.data,out=normal.data;
  const lum=(x,y)=>{const i=(((y+size)%size)*size+(x+size)%size)*4;return(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722)/255;};
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4,dx=(lum(x+1,y)-lum(x-1,y))*2.2,dy=(lum(x,y+1)-lum(x,y-1))*2.2,nx=-dx,ny=-dy,nz=1,len=Math.hypot(nx,ny,nz);
    out[i]=Math.round((nx/len*.5+.5)*255);out[i+1]=Math.round((ny/len*.5+.5)*255);out[i+2]=Math.round((nz/len*.5+.5)*255);out[i+3]=255;
  }
  dg.putImageData(normal,0,0);const normalMap=makeCanvasTexture(world,detail);normalMap.colorSpace=THREE.NoColorSpace;normalMap.wrapS=normalMap.wrapT=THREE.RepeatWrapping;t.userData.normalMap=normalMap;t.userData.roughnessMap=roughMap;return t;
}
function automotivePaint(world){
  if(world.automotivePaint)return world.automotivePaint;
  const size=world.quality==='low'?256:512,scale=size/512,areaScale=scale*scale,c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d'),base=g.createLinearGradient(0,0,size,size);
  base.addColorStop(0,'#eef5ff');base.addColorStop(.48,'#aabbd2');base.addColorStop(1,'#dfe8f7');g.fillStyle=base;g.fillRect(0,0,size,size);
  let seed=8391;for(let i=0;i<Math.round(7600*areaScale);i++){seed=(seed*16807)%2147483647;const x=seed%size;seed=(seed*16807)%2147483647;const y=seed%size,r=(seed%13===0?1.1:.55)*scale;g.globalAlpha=.08+(seed%22)/100;g.fillStyle=seed%3?'#ffffff':'#718cae';g.beginPath();g.arc(x,y,r,0,TAU);g.fill();}
  g.globalAlpha=.18;g.strokeStyle='#ffffff';g.lineWidth=scale;for(let y=24*scale;y<size;y+=48*scale){g.beginPath();g.moveTo(0,y);g.bezierCurveTo(size*.3125,y-8*scale,size*.6836,y+7*scale,size,y-3*scale);g.stroke();}
  g.globalAlpha=1;world.automotivePaint=makeCanvasTexture(world,c);return world.automotivePaint;
}

function createCar(world,color,accent,scale=1,detailLevel='full'){
  const car=new THREE.Group(),modelSlot=new THREE.Group();car.add(modelSlot);
  const paintType=world.quality==='low'?'MeshStandardMaterial':'MeshPhysicalMaterial';
  const shape=new THREE.Shape();shape.moveTo(-.86,-1.7);shape.quadraticCurveTo(-.98,-1.4,-.91,-.9);shape.lineTo(-.82,.78);shape.quadraticCurveTo(-.75,1.43,-.4,1.63);shape.lineTo(.4,1.63);shape.quadraticCurveTo(.75,1.43,.82,.78);shape.lineTo(.91,-.9);shape.quadraticCurveTo(.98,-1.4,.86,-1.7);shape.quadraticCurveTo(0,-2.02,-.86,-1.7);
  const bodyGeo=makeGeometry(world,'ExtrudeGeometry',shape,{depth:.56,bevelEnabled:true,bevelSegments:6,steps:1,bevelSize:.18,bevelThickness:.14});bodyGeo.rotateX(-Math.PI/2);
  const bodyMat=makeMaterial(world,paintType,{color,map:automotivePaint(world),metalness:world.quality==='low'?.34:.78,roughness:world.quality==='low'?.42:.24,clearcoat:1,clearcoatRoughness:.065,emissive:color,emissiveIntensity:.05});
  const body=mesh(world,bodyGeo,bodyMat,car);body.position.y=.45;
  const chassis=mesh(world,makeGeometry(world,'CapsuleGeometry',.52,2.55,6,16),makeMaterial(world,paintType,{color:0x101829,metalness:.4,roughness:.52}),car);chassis.rotation.x=Math.PI/2;chassis.position.set(0,.29,0);chassis.scale.set(1,.94,.72);
  const glass=makeMaterial(world,paintType,{color:0x55b9d8,emissive:0x12627c,emissiveIntensity:.42,metalness:.12,roughness:.28,clearcoat:1,clearcoatRoughness:.035,transparent:true,opacity:.98});
  const cabin=mesh(world,makeGeometry(world,'SphereGeometry',1,36,24),glass,car);cabin.scale.set(.63,.39,.84);cabin.position.set(0,.86,-.12);
  if(detailLevel!=='full'){
    const roof=mesh(world,makeGeometry(world,'CapsuleGeometry',.28,.42,5,12),bodyMat,car);roof.rotation.x=Math.PI/2;roof.scale.set(.92,.66,.42);roof.position.set(0,1.06,-.12);
    const tireMat=makeMaterial(world,'MeshStandardMaterial',{color:0x10131c,metalness:.14,roughness:.78}),rimMat=makeMaterial(world,'MeshStandardMaterial',{color:0x9aafc5,metalness:.82,roughness:.22});
    const tireGeo=makeGeometry(world,'CylinderGeometry',.34,.34,.24,16,1),rimGeo=makeGeometry(world,'CylinderGeometry',.21,.21,.255,16,1),wheelGroups=[];
    for(const side of [-1,1])for(const axle of [-1,1]){const wheel=new THREE.Group();wheel.position.set(side*.87,.36,axle*.99);car.add(wheel);wheelGroups.push(wheel);const tire=mesh(world,tireGeo,tireMat,wheel);tire.rotation.z=Math.PI/2;const rim=mesh(world,rimGeo,rimMat,wheel);rim.rotation.z=Math.PI/2;}
    const lampsMat=makeMaterial(world,'MeshBasicMaterial',{color:0xff668c}),headMat=makeMaterial(world,'MeshBasicMaterial',{color:0xffe6b1});
    for(const side of [-1,1]){const tail=mesh(world,makeGeometry(world,'BoxGeometry',.36,.08,.045),lampsMat,car);tail.name='generic-rear-lamp';tail.position.set(side*.48,.61,1.68);const head=mesh(world,makeGeometry(world,'BoxGeometry',.3,.06,.05),headMat,car);head.name='generic-headlamp';head.position.set(side*.48,.62,-1.69);}
    const wing=mesh(world,makeGeometry(world,'CapsuleGeometry',.09,.9,5,12),bodyMat,car);wing.rotation.z=Math.PI/2;wing.position.set(0,.98,1.48);
    car.scale.setScalar(scale);return {group:car,wheels:wheelGroups,lowWheels:[],lights:[],modelSlot};
  }
  const roof=mesh(world,makeGeometry(world,'CapsuleGeometry',.28,.42,6,16),makeMaterial(world,'MeshPhysicalMaterial',{color,metalness:.75,roughness:.2,clearcoat:1}),car);roof.rotation.x=Math.PI/2;roof.scale.set(1,.72,.44);roof.position.set(0,1.06,-.12);
  const trim=makeMaterial(world,'MeshStandardMaterial',{color:accent,emissive:accent,emissiveIntensity:.72,metalness:.38,roughness:.24});
  const detail=makeMaterial(world,'MeshPhysicalMaterial',{color:0x0d1724,metalness:.7,roughness:.26,clearcoat:.8});
  const hood=mesh(world,makeGeometry(world,'SphereGeometry',.5,24,14),bodyMat,car);hood.scale.set(.84,.13,.72);hood.position.set(0,.72,-1.06);
  const hoodStripe=mesh(world,makeGeometry(world,'CapsuleGeometry',.035,.64,5,10),trim,car);hoodStripe.position.set(0,.84,-1.12);hoodStripe.rotation.x=Math.PI/2;
  const rearGlass=mesh(world,makeGeometry(world,'SphereGeometry',.48,32,20),glass,car);rearGlass.scale.set(.82,.29,.5);rearGlass.position.set(0,1.01,.64);
  const rearFrame=mesh(world,makeGeometry(world,'TorusGeometry',.42,.035,8,36),trim,car);rearFrame.rotation.x=Math.PI/2;rearFrame.scale.set(1.5,.9,1);rearFrame.position.set(0,.96,.76);
  const rearBumper=mesh(world,makeGeometry(world,'BoxGeometry',1.52,.22,.24),detail,car);rearBumper.position.set(0,.39,2.08);
  const rearLightMat=makeMaterial(world,'MeshStandardMaterial',{color:0xff718e,emissive:0xff315c,emissiveIntensity:2.15,metalness:.18,roughness:.2});
  const plateMat=makeMaterial(world,'MeshStandardMaterial',{color:0x1b3045,emissive:0x0a1827,metalness:.54,roughness:.3});
  for(const side of [-1,1]){
    const tailLamp=mesh(world,makeGeometry(world,'BoxGeometry',.52,.11,.075),rearLightMat,car);tailLamp.name='generic-rear-lamp';tailLamp.position.set(side*.61,.71,2.13);
    const diffuserFin=mesh(world,makeGeometry(world,'BoxGeometry',.055,.22,.24),detail,car);diffuserFin.position.set(side*.38,.28,1.98);
    const rearVent=mesh(world,makeGeometry(world,'BoxGeometry',.24,.055,.06),trim,car);rearVent.position.set(side*.53,.49,2.1);
  }
  const plate=mesh(world,makeGeometry(world,'BoxGeometry',.43,.15,.055),plateMat,car);plate.position.set(0,.51,2.12);
  const plateGlow=mesh(world,makeGeometry(world,'BoxGeometry',.31,.018,.025),trim,car);plateGlow.position.set(0,.55,2.16);
  for(const side of [-1,1]){
    const window=mesh(world,makeGeometry(world,'PlaneGeometry',.58,.3),glass,car);window.rotation.y=side*Math.PI/2;window.position.set(side*.62,.82,.02);
    const skirt=mesh(world,makeGeometry(world,'CapsuleGeometry',.07,.92,5,10),detail,car);skirt.rotation.x=Math.PI/2;skirt.position.set(side*.82,.31,.06);
    const sill=mesh(world,makeGeometry(world,'CapsuleGeometry',.038,.9,5,10),trim,car);sill.rotation.x=Math.PI/2;sill.position.set(side*.89,.32,.08);
  }
  const wheels=[];
  for(const side of [-1,1])for(const axle of [-1,1]){
    const wheelGroup=new THREE.Group();wheelGroup.position.set(side*1.15,.36,axle*.99);car.add(wheelGroup);wheels.push(wheelGroup);
    const tire=mesh(world,makeGeometry(world,'CylinderGeometry',.39,.39,.27,28,1),makeMaterial(world,'MeshPhysicalMaterial',{color:0x10131c,metalness:.24,roughness:.72}),wheelGroup);tire.rotation.z=Math.PI/2;
    const rim=mesh(world,makeGeometry(world,'CylinderGeometry',.265,.265,.285,24,1),makeMaterial(world,'MeshPhysicalMaterial',{color:0x9aafc5,metalness:.88,roughness:.18,clearcoat:1}),wheelGroup);rim.rotation.z=Math.PI/2;
    const ring=mesh(world,makeGeometry(world,'TorusGeometry',.24,.026,8,28),trim,wheelGroup);ring.rotation.y=Math.PI/2;ring.position.x=side*.15;
    const hub=mesh(world,makeGeometry(world,'CylinderGeometry',.075,.075,.27,16,1),detail,wheelGroup);hub.rotation.z=Math.PI/2;
    for(let spoke=0;spoke<6;spoke++){const bar=mesh(world,makeGeometry(world,'CapsuleGeometry',.018,.12,4,8),trim,wheelGroup);bar.rotation.x=Math.PI/2;bar.rotation.z=Math.PI/2;bar.rotation.y=spoke*TAU/6;bar.position.set(side*.132,Math.sin(spoke*TAU/6)*.12,Math.cos(spoke*TAU/6)*.12);}
    const arch=mesh(world,makeGeometry(world,'TorusGeometry',.41,.038,8,28),detail,car);arch.rotation.y=Math.PI/2;arch.position.set(side*1.15,.36,axle*.99);
  }
  const spoilerPosts=[];for(const side of [-1,1]){const post=mesh(world,makeGeometry(world,'CapsuleGeometry',.035,.36,5,8),trim,car);post.position.set(side*.49,1.16,1.42);spoilerPosts.push(post);}
  const spoiler=mesh(world,makeGeometry(world,'CapsuleGeometry',.095,1.02,6,14),bodyMat,car);spoiler.rotation.z=Math.PI/2;spoiler.position.set(0,1.36,1.48);
  const diffuser=mesh(world,makeGeometry(world,'CapsuleGeometry',.3,.72,5,10),detail,car);diffuser.rotation.x=Math.PI/2;diffuser.position.set(0,.28,1.65);
  for(const side of [-1,1]){
    const head=mesh(world,makeGeometry(world,'SphereGeometry',.16,20,12),makeMaterial(world,'MeshStandardMaterial',{color:0xffe7b3,emissive:0xffbc63,emissiveIntensity:1.35}),car);head.name='generic-headlamp';head.scale.set(1.45,.42,.35);head.position.set(side*.53,.61,-1.69);
    const exhaust=mesh(world,makeGeometry(world,'TorusGeometry',.095,.025,8,20),trim,car);exhaust.rotation.x=Math.PI/2;exhaust.position.set(side*.3,.33,1.77);
  }
  for(const side of [-1,1]){
    const intake=mesh(world,makeGeometry(world,'CapsuleGeometry',.04,.32,5,10),detail,car);intake.position.set(side*.28,.72,-1.48);intake.rotation.x=Math.PI/2;
  }
  const under=mesh(world,makeGeometry(world,'PlaneGeometry',2.6,3.8),makeMaterial(world,'MeshBasicMaterial',{color:accent,transparent:true,opacity:.075,side:THREE.DoubleSide}),car);under.rotation.x=-Math.PI/2;under.position.y=.13;
  const lamps=[];for(const side of [-1,1])lamps.push(pointLight(world,0xffd58d,2.2,10,[side*.5,.48,-1.9],car));
  car.scale.setScalar(scale);return {group:car,wheels,lowWheels:[],lights:lamps,modelSlot};
}
function createPlayerConcept(world,scale=1.42,detail='mid'){
  const kit=createCar(world,0x1764c9,0x42dfff,scale,detail);
  kit.group.name='Original Bayside-blue sports concept';
  kit.group.userData.modelIdentity='original-fictional-bayside-blue-sports-coupe';
  return kit;
}
function roadCurve(s){return Math.sin(s*.0048)*7.5+Math.sin(s*.0013+1.2)*4.5;}
function createDrift(ctx){
  const {container,level,mobile,quality,autoQuality,keys,hud,finish,beep,setAudioMood}=ctx;
  const camera=new THREE.PerspectiveCamera(60,1,.1,230);camera.position.set(1.2,3.55,9.2);camera.lookAt(0,.82,-5.2);
  const world=createWorld(container,'drift',camera,quality,mobile,1.18,autoQuality),scene=world.scene;scene.fog=new THREE.FogExp2(0x20102b,.0076);
  const skyLight=pointLight(world,0xff5b9a,22,96,[-24,18,-56]);pointLight(world,0x30d8df,24,94,[23,13,-78]);
  const roadTex=asphalt(world,0x27314a);roadTex.repeat.set(1,2.8);roadTex.userData.normalMap.repeat.set(1,2.8);roadTex.userData.roughnessMap.repeat.set(1,2.8);
  const roadMat=quality==='low'?makeMaterial(world,'MeshStandardMaterial',{color:0xc8d1df,map:roadTex,normalMap:roadTex.userData.normalMap,normalScale:new THREE.Vector2(.16,.16),metalness:.08,roughness:.78}):makeMaterial(world,'MeshPhysicalMaterial',{color:0xc8d1df,map:roadTex,normalMap:roadTex.userData.normalMap,normalScale:new THREE.Vector2(.24,.24),roughnessMap:roadTex.userData.roughnessMap,metalness:.42,roughness:.31,clearcoat:.96,clearcoatRoughness:.12});
  const edgeMat=makeMaterial(world,'MeshStandardMaterial',{color:0xff79d0,emissive:0xc92886,emissiveIntensity:1.8,metalness:.38,roughness:.25});
  const laneMat=makeMaterial(world,'MeshStandardMaterial',{color:0x9cebe9,emissive:0x4cbdbc,emissiveIntensity:.85,metalness:.3,roughness:.4});
  const roadSegmentCount=30,roadSides=[-1,1],laneOffsets=[-2.5,2.5];
  const roadSlabs=instanceBatch(world,makeGeometry(world,'PlaneGeometry',15,8),roadMat,roadSegmentCount);
  const edgeBatch=instanceBatch(world,makeGeometry(world,'BoxGeometry',.095,.11,8.1),edgeMat,roadSegmentCount*2);
  const railMaterial=makeMaterial(world,'MeshStandardMaterial',{color:0x252341,metalness:.72,roughness:.25});
  const roadRails=instanceBatch(world,makeGeometry(world,'BoxGeometry',.12,.42,8.1),railMaterial,roadSegmentCount*2);
  const laneMarkers=instanceBatch(world,makeGeometry(world,'BoxGeometry',.055,.015,2.8),laneMat,roadSegmentCount*2);
  const cityTint=[0xff87c9,0x65e5ed,0xa596ff,0xffcb7b];
  const cityMat=facadeMaterial(world,0xffffff,23);cityMat.color.setHex(0xffffff);
  const cityBodies=instanceBatch(world,makeGeometry(world,'BoxGeometry',1,1,1),cityMat,26);
  const cityRoofs=instanceBatch(world,makeGeometry(world,'BoxGeometry',1,.23,1),edgeMat,26);
  const citySpires=instanceBatch(world,makeGeometry(world,'BoxGeometry',.07,1,.09),edgeMat,26);
  const skyline=[];
  for(const side of [-1,1])for(let i=0;i<13;i++){
    const w=rand(3.5,8),h=rand(13,46),d=rand(6,15),index=skyline.length,z=-i*18-5,spireH=rand(2,8),spireX=rand(-w/3,w/3),tint=cityTint[index%cityTint.length],x=side*(24+w/2);
    skyline.push({side,w,h,d,index,z,spireH,spireX});cityBodies.setColorAt(index,new THREE.Color(tint));
    setInstance(cityBodies,index,x,h/2-1,z,0,w,h,d);setInstance(cityRoofs,index,x,h-1,z,0,w+.16,1,d+.16);setInstance(citySpires,index,x+spireX,h+2,z,0,1,spireH,1);
  }
  for(const batch of [cityBodies,cityRoofs,citySpires])batch.instanceMatrix.needsUpdate=true;if(cityBodies.instanceColor)cityBodies.instanceColor.needsUpdate=true;
  const lamps=[];
  const lampPostBatch=instanceBatch(world,makeGeometry(world,'CylinderGeometry',.055,.09,6,9),laneMat,32);
  const lampArmBatch=instanceBatch(world,makeGeometry(world,'BoxGeometry',1.7,.08,.1),edgeMat,32);
  const lampBulbMat=makeMaterial(world,'MeshStandardMaterial',{color:0xffd7a0,emissive:0xff9c5d,emissiveIntensity:2.2});
  const lampBulbBatch=instanceBatch(world,makeGeometry(world,'SphereGeometry',.19,12,10),lampBulbMat,32);
  for(let i=0;i<16;i++)for(const side of [-1,1]){
    const entry={side,z:-i*20,index:lamps.length};lamps.push(entry);setInstance(lampPostBatch,entry.index,side*8,3,entry.z);setInstance(lampArmBatch,entry.index,side*8-side*.74,5.85,entry.z);setInstance(lampBulbBatch,entry.index,side*8-side*1.5,5.73,entry.z);
  }
  for(const batch of [lampPostBatch,lampArmBatch,lampBulbBatch])batch.instanceMatrix.needsUpdate=true;
  const playerKit=createPlayerConcept(world,1.42,quality==='low'?'low':'mid'),player=playerKit.group;scene.add(player);player.position.set(0,-.21,1.5);
  for(const light of playerKit.lights)light.visible=false;
  container.dataset.driftVehicle='fictional-bayside-blue-concept';container.dataset.r34ModelStatus='no-redistributable-r34-asset-verified';
  const smokePrototype=glow(world,0xb8c5d1,.52,scene);
  const smokePuffs=Array.from({length:18},(_,i)=>{const puff=i===0?smokePrototype:cloneGlow(world,smokePrototype,scene);puff.material.blending=THREE.NormalBlending;puff.material.opacity=0;puff.visible=false;return{sprite:puff,life:0};});
  const nitroPrototype=glow(world,0xff7f43,.72,player);
  const nitroFlames=[-.34,.34].map((x,i)=>{const flame=i===0?nitroPrototype:cloneGlow(world,nitroPrototype,player);flame.position.set(x,.31,2.04);flame.visible=false;return flame;});
  container.dataset.visualEffects='rear-tire-smoke;nitro-exhaust-flames;curve-follow-camera';
  const rivals=[];
  for(let i=0;i<3;i++){const k=createCar(world,[0xd44895,0x7b71d9,0xe3a85f][i],[0xff80c9,0x928aff,0xffd07e][i],.87,'mid');scene.add(k.group);rivals.push({kit:k,group:k.group,lane:i-1,z:-rand(50,110),speed:rand(35,49),passed:false,wheelParts:[...k.wheels,...k.lowWheels]});k.group.position.y=-.21;}
  const trafficPool=[],gateGeo=makeGeometry(world,'TorusGeometry',1.45,.1,9,30);
  for(let i=0;i<6;i++){
    const group=new THREE.Group();scene.add(group);
    const vehicle=createCar(world,[0x856a98,0x85784f,0x447a88][i%3],[0xbba5ce,0x83dfe5,0xe5b7a4][i%3],.77,'low');group.add(vehicle.group);vehicle.group.position.y=-.19;vehicle.group.rotation.y=Math.PI;
    const gate=mesh(world,gateGeo,edgeMat,group);gate.position.y=1.9;gate.rotation.y=Math.PI/2;gate.visible=false;
    group.visible=false;trafficPool.push({group,vehicle,gate,used:false});
  }
  const hazards=[];
  // Keep detailed GLB bodies for the three visible opponents. Traffic uses the
  // lighter local car mesh so six pooled hazards do not multiply GLB draw calls.
  const allCarKits=rivals.map(r=>r.kit);
  const ready=loadGLB(world,'./models/sports-car.glb').then(async({scene:model})=>{
    for(const kit of allCarKits){
      const low=new THREE.Group(),lowWheels=kit.wheels;
      for(const child of [...kit.group.children])if(child!==kit.modelSlot){kit.group.remove(child);low.add(child);child.visible=true;}
      const body=model.clone(true);normalizeModel(body,[2.05,1.15,4.15],true);body.position.y+=.75;
      const wheels=[];body.traverse(node=>{if(/sports-car_wheel_(fl|fr|rl|rr)/i.test(node.name))wheels.push(node);});
      const lod=new THREE.LOD();lod.addLevel(body,0);lod.addLevel(low,76);lod.userData.qualityDistances={low:16,medium:42,high:76,ultra:100};kit.modelSlot.add(lod);
      if(wheels.length===4){kit.lowWheels=lowWheels;kit.wheels=wheels;}
    }
    for(const rival of rivals)rival.wheelParts=[...rival.kit.wheels,...rival.kit.lowWheels];
    container.dataset.modelAssets='fictional-bayside-blue-player;sports-car-pbr-rivals-only';
    world.setQuality(quality,true);
    await world.prepare();
  });
  let distance=0,steer=0,velocity=42,health=3,nitro=100,driftPoints=0,combo=0,comboTimer=0,lap=1,spawn=2.2,ended=false,hudClock=0,hits=0,drifting=false,elapsed=0,scoreN=0,smokeClock=0,smokeCursor=0,previousGear=0,lastBoost=false;
  const difficulty=level==='hard'?1.17:level==='easy'?.84:1;
  function makeTraffic(){
    const pool=trafficPool.find(x=>!x.used);if(!pool)return;
    const lane=pick([-1,0,1]),isGate=Math.random()<.24;pool.used=true;pool.group.visible=true;pool.vehicle.group.visible=!isGate;pool.gate.visible=isGate;
    pool.group.position.set(0,0,-rand(95,145));hazards.push({group:pool.group,lane,z:pool.group.position.z,hit:false,isGate,pool});
  }
  function end(won){
    if(ended)return;ended=true;
    const score=Math.floor(distance+driftPoints+combo*55+Math.max(0,health)*170+scoreN);
    finish(score,won?'Gece yarışı tamamlandı':'Araç yarış dışı',{distance:Math.floor(distance),laps:Math.min(3,Math.floor(distance/560)),drift:Math.floor(driftPoints),hits});
  }
  function crash(){
    if(health<=0||ended)return;health--;hits++;velocity*=.64;beep(125,.22,'sawtooth');
    if(health<=0)end(false);
  }
  let lastRoadMatrixDistance=-Infinity,lastSceneryMatrixDistance=-Infinity;
  function updateRoad(){
    const refreshRoad=distance-lastRoadMatrixDistance>=1.25;
    if(refreshRoad){
      for(let i=0;i<roadSegmentCount;i++){
        const s=distance+i*8,x=roadCurve(s),z=-i*8,yaw=Math.atan((roadCurve(s+2)-roadCurve(s-2))/4),c=Math.cos(yaw),sn=Math.sin(yaw);
        setInstance(roadSlabs,i,x,-.23,z,yaw,1,1,1,-Math.PI/2);
        for(let j=0;j<roadSides.length;j++){const side=roadSides[j];
          const k=i*2+j,edgeX=x+c*side*7.35,edgeZ=z-sn*side*7.35,railX=x+c*side*7.55,railZ=z-sn*side*7.55;
          setInstance(edgeBatch,k,edgeX,-.13,edgeZ,yaw);setInstance(roadRails,k,railX,.03,railZ,yaw);
        }
        for(let j=0;j<laneOffsets.length;j++){const lane=laneOffsets[j],k=i*2+j;setInstance(laneMarkers,k,x+c*lane,-.1,z-sn*lane,yaw);}
      }
      lastRoadMatrixDistance=distance;
      roadSlabs.instanceMatrix.needsUpdate=true;edgeBatch.instanceMatrix.needsUpdate=true;roadRails.instanceMatrix.needsUpdate=true;laneMarkers.instanceMatrix.needsUpdate=true;
    }
    const refreshScenery=distance-lastSceneryMatrixDistance>=2.1;
    for(const b of skyline){
      const forward=-b.z,x=roadCurve(distance+forward)+b.side*(24+b.w/2);
      if(refreshScenery){setInstance(cityBodies,b.index,x,b.h/2-1,b.z,0,b.w,b.h,b.d);setInstance(cityRoofs,b.index,x,b.h-1,b.z,0,b.w+.16,1,b.d+.16);setInstance(citySpires,b.index,x+b.spireX,b.h+2,b.z,0,1,b.spireH,1);}
      b.z+=velocity*dtCurrent;if(b.z>18)b.z-=400;
    }
    for(const l of lamps){
      const x=l.side*8+roadCurve(distance+(-l.z))*.85;l.z+=velocity*dtCurrent;if(l.z>10)l.z-=320;
      if(refreshScenery){setInstance(lampPostBatch,l.index,x,3,l.z);setInstance(lampArmBatch,l.index,x-l.side*.74,5.85,l.z);setInstance(lampBulbBatch,l.index,x-l.side*1.5,5.73,l.z);}
    }
    if(refreshScenery){lastSceneryMatrixDistance=distance;cityBodies.instanceMatrix.needsUpdate=true;cityRoofs.instanceMatrix.needsUpdate=true;citySpires.instanceMatrix.needsUpdate=true;
      lampPostBatch.instanceMatrix.needsUpdate=true;lampArmBatch.instanceMatrix.needsUpdate=true;lampBulbBatch.instanceMatrix.needsUpdate=true;}
  }
  let dtCurrent=0;
  updateRoad();
  return {
    ready,
    press(key){if(key==='drift')drifting=true;if(key==='boost'&&nitro>5)beep(670,.08);},
    release(key){if(key==='drift')drifting=false;},
    tick(dt){
      if(ended)return;dtCurrent=dt;elapsed+=dt;
      const gas=keys.has('up'),brake=keys.has('down'),boost=keys.has('boost')&&nitro>0;
      if(gas)velocity=Math.min(76,velocity+18*dt);else velocity=Math.max(30,velocity-7*dt);
      if(brake)velocity=Math.max(18,velocity-36*dt);
      if(boost){velocity=Math.min(88,velocity+22*dt);nitro=Math.max(0,nitro-23*dt);if(!lastBoost){container.dataset.nitroActivations=String(Number(container.dataset.nitroActivations||0)+1);beep(680,.09,'triangle');}lastBoost=true;}
      else{nitro=Math.min(100,nitro+2.2*dt);lastBoost=false;}
      const steerInput=Number(keys.has('right'))-Number(keys.has('left'));
      steer=clamp(steer+steerInput*dt*(drifting?8.2:5.7),-5.2,5.2);if(!steerInput)steer*=Math.exp(-.48*dt);
      const curve=roadCurve(distance),playerX=curve+steer;player.position.x=follow(player.position.x,playerX,14.9,dt);
      drifting=drifting||Boolean(keys.has('drift'));
      const driftLoad=drifting&&Math.abs(steer)>.42?Math.min(1,(Math.abs(steer)-.35)/3):0;
      if(driftLoad>.08){driftPoints+=dt*(52+Math.abs(steer)*20)*driftLoad;comboTimer=2.1;combo=Math.min(9,combo+dt*.5);player.rotation.y=follow(player.rotation.y,steer*.095,9.1,dt);player.rotation.z=follow(player.rotation.z,-steer*.075,11.9,dt);smokeClock-=dt;if(smokeClock<=0){smokeClock=.075;for(const side of [-1,1]){const puff=smokePuffs[smokeCursor++%smokePuffs.length];player.localToWorld(puff.sprite.position.set(side*.83,.43,1.15));puff.life=.78;puff.sprite.material.opacity=.58;puff.sprite.scale.set(.24,.24,1);puff.sprite.visible=true;container.dataset.tireSmokePuffs=String(Number(container.dataset.tireSmokePuffs||0)+1);}}if(Math.random()<dt*10)beep(190+Math.abs(steer)*30,.025,'sawtooth');}
      else{comboTimer=Math.max(0,comboTimer-dt);if(comboTimer===0)combo=0;player.rotation.y=follow(player.rotation.y,0,5,dt);player.rotation.z=follow(player.rotation.z,-steer*.018,8.5,dt);}
      for(const puff of smokePuffs)if(puff.life>0){puff.life-=dt;const age=1-Math.max(0,puff.life)/.78;puff.sprite.material.opacity=Math.max(0,puff.life/.78)*.58;puff.sprite.scale.setScalar(.24+age*.82);if(puff.life<=0)puff.sprite.visible=false;}
      const gear=velocity<37?1:velocity<48?2:velocity<59?3:velocity<70?4:5;
      if(previousGear&&gear!==previousGear){beep(gear>previousGear?560:390,.055,'triangle');container.dataset.gearShifts=String(Number(container.dataset.gearShifts||0)+1);}previousGear=gear;container.dataset.gear=String(gear);
      for(let i=0;i<nitroFlames.length;i++){const flame=nitroFlames[i];flame.visible=boost;flame.scale.set(.45+Math.random()*.18,.72+Math.random()*.34,1);flame.material.opacity=boost?.8:0;}
      for(const w of playerKit.wheels)w.rotation.x+=velocity*dt*.12;
      for(const w of playerKit.lowWheels)w.rotation.x+=velocity*dt*.12;
      setAudioMood((velocity-30)/58);
      distance+=velocity*dt;
      if((spawn-=dt)<=0){makeTraffic();spawn=Math.max(.72,1.25-(distance/18000))/difficulty;}
      for(const h of hazards){
        h.z+=velocity*dt;
        const s=distance+Math.max(0,-h.z),targetX=roadCurve(s)+h.lane*3.7;h.group.position.set(targetX,-.02,h.z);
        if(!h.hit&&h.isGate&&Math.abs(h.z-1.5)<3.2&&Math.abs(player.position.x-targetX)<3.8){h.hit=true;h.group.visible=false;nitro=Math.min(100,nitro+26);driftPoints+=125;beep(880,.11);}
        else if(!h.hit&&!h.isGate&&Math.abs(h.z-1.5)<2.4&&Math.abs(player.position.x-targetX)<2.2){h.hit=true;h.group.visible=false;crash();}
      }
      for(let i=hazards.length-1;i>=0;i--)if(hazards[i].hit||hazards[i].z>18){hazards[i].pool.used=false;hazards[i].group.visible=false;hazards.splice(i,1);}
      for(const r of rivals){
        r.z+=(velocity-r.speed)*dt;r.group.position.set(roadCurve(distance+Math.max(0,-r.z))+r.lane*3.4,-.21,r.z);
        r.group.rotation.y=Math.PI+(r.z<-3?.0:.3);for(const w of r.wheelParts)w.rotation.x+=r.speed*dt*.11;
        if(!r.passed&&r.z>4){r.passed=true;scoreN+=250;nitro=Math.min(100,nitro+12);beep(735,.08);}
        if(r.z>18){r.z=-rand(100,155);r.speed=rand(35,55);r.passed=false;}
      }
      scoreN=Math.max(0,scoreN);
      updateRoad();
      camera.position.x=follow(camera.position.x,curve+steer*.38+1.2,5,dt);camera.position.y=3.55+Math.sin(elapsed*8)*.035;camera.position.z=9.2;camera.lookAt(roadCurve(distance+12),.82,-5.2);
      const newLap=Math.floor(distance/560)+1;if(newLap!==lap){lap=newLap;beep(560,.14);if(lap>3){end(true);}}
      if(--hudClock<=0){hudClock=.12;hud({Skor:Math.floor(distance+driftPoints+scoreN),Hız:Math.round(velocity*3.6)+' km/sa',Vites:gear,Tur:Math.min(lap,3)+' / 3',Gövde:health,Nitro:Math.round(nitro)+'%',Drift:Math.floor(driftPoints),Kombo:combo.toFixed(1)+'x'});}
    },
    draw(){world.draw();},
    setQuality:q=>world.setQuality(q),
    destroy(){world.dispose();}
  };
}
export function createGame3D(ctx){
  const factories={space:createSpace,runner:createRunner,memory:createMemory,drift:createDrift};
  const factory=factories[ctx.id];if(!factory)throw new Error('Unknown PIXELVERSE game '+ctx.id);
  try{return factory(ctx);}catch(error){console.error('3D scene construction failed',ctx.id,error);throw error;}
}


