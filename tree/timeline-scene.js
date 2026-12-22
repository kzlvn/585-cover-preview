import * as THREE from 'three';
import {createCoverIntro} from './cover/intro.js?v=14';
import {GLTFLoader} from './vendor/585_GLTFLoader.js';
import {DRACOLoader} from './vendor/585_DRACOLoader.js';
import {OrbitControls} from './vendor/OrbitControls.js';
import {EffectComposer} from './vendor/585_EffectComposer.js';
import {RenderPass} from './vendor/585_RenderPass.js';
import {UnrealBloomPass} from './vendor/585_UnrealBloomPass.js';
import {OutputPass} from './vendor/585_OutputPass.js';
import {createSnowfall} from './snowfall.js?v=9';
import {createTreeTopStar} from './tree-star.js?v=80';
import {loadReferenceLighting} from './reference-lighting.js?v=80';
import {createReferenceBulbs} from './reference-bulbs.js?v=80';
import {createBookFold,splitSpine} from './timeline-fold.js?v=128';

const $=id=>document.getElementById(id),stage=$('stage'),play=$('play-scene'),light=$('light');
const paperComposition=window.postcardComposition;
let paperScene,coverIntro;
const villageOpacity={value:1};
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const embeddedPreview=new URLSearchParams(location.search).get('preview')==='1';
if(embeddedPreview)document.body.classList.add('embedded-preview');
const recipientView=new URLSearchParams(location.search).get('recipient')==='1';
if(recipientView)document.body.classList.add('recipient-view');
const recipientRoll=new THREE.Matrix4();
const asset='./assets/popup-ref80/';
const ASSET_VERSION='reference-80';
const state={motion:0,fall:0,warm:0,dark:0,open:0,yaw:Math.PI/2,pitch:-.3,roll:0};
// All paper is visible from the start; a click starts the complete Blender motion immediately.
const RISE_SECONDS=2,BOOK_START=0,BOOK_SECONDS=2.4;
const MOTION_START=.85,MOTION_SECONDS=2.75;
const LIGHT_DELAY=2.17,LIGHT_SECONDS=1.675;
const FALL_START_SECONDS=1.81;
const OPEN_SECONDS=Math.max(BOOK_START+BOOK_SECONDS,MOTION_START+MOTION_SECONDS,LIGHT_DELAY+LIGHT_SECONDS,FALL_START_SECONDS+RISE_SECONDS);
let renderer,composer,camera,controls,scene,model,snowfall,timeline,warmTween,bookFold,snowVisibility;
let motionInfo,motionData,motionNodes=[],cords=[],fallingNodeIds=new Set(),introFadeMaterials=[];
const mobileViewport=matchMedia('(max-width:700px)');
const hover={open:0,roll:0};let hoverTween;
let ready=false,raf=0,lastFrame=0,poseTime=-1,pausedForVisibility=false,contextLost=false;
let topNode,topStar,referenceLighting,referenceBulbs,starStrength=1/3,snowSources=[];
const starPosition=new THREE.Vector3(0,6.775,0);
const starLocalCenter=new THREE.Vector3(),starRotation=new THREE.Quaternion();
const pa=new THREE.Vector3(),pb=new THREE.Vector3(),qa=new THREE.Quaternion(),qb=new THREE.Quaternion();
const scrub=document.getElementById('scrub'),transport=document.getElementById('transport'),timeReadout=document.getElementById('time-readout');
function syncTransport(){if(!scrub)return;const t=timeline?timeline.time():0;scrub.value=String(t);timeReadout.textContent=t.toFixed(2)+' / '+(Math.round((OPEN_SECONDS+1e-9)*100)/100).toFixed(2)+' с';transport.textContent=timeline?.isActive()?'Пауза':'Пуск';}
const diagnostics={loaded:false,phase:'loading',progress:0,duration:OPEN_SECONDS,motionDuration:2};
window.__lantern=diagnostics;
function requestDraw(){if(!raf&&!document.hidden&&!contextLost)raf=requestAnimationFrame(draw);}
function prepareMaterials(){
 model.traverse(o=>{
  if(!o.isMesh)return;
  let ancestor=o;while(ancestor&&!ancestor.name.startsWith('Paper_static'))ancestor=ancestor.parent;
  o.userData.bookTerrain=!!ancestor;
  const original=Array.isArray(o.material)?o.material:[o.material];
  if(ancestor&&original.some(m=>/midnight blue paper|ivory cut paper|warm cotton paper|ochre foil ink/.test(m.name))){o.visible=false;o.userData.removedBookBase=true;return;}
  if(!o.geometry.getAttribute('uv1'))throw Error('Missing reference UV: '+o.name);
  o.userData.referenceDiffuser=(Array.isArray(o.material)?o.material:[o.material]).some(m=>/warm paper light diffuser/.test(m.name));
  let motionRoot=o;while(motionRoot&&motionRoot.userData.motionId===undefined)motionRoot=motionRoot.parent;
  const isUpperMobileDetail=motionRoot&&motionInfo.nodes[motionRoot.userData.motionId]?.name.match(/^(SKY DROP|GIFT DROP|ENVELOPE DROP)/)&&!motionInfo.nodes[motionRoot.userData.motionId]?.name.includes('Tree crown star');
  const prepareMaterial=source=>{
   const material=referenceLighting.material(source);
   if(!isUpperMobileDetail)return material;
   const faded=material.clone();faded.transparent=true;faded.depthWrite=false;
   faded.uniforms.uIntroOpacity={value:0};
   faded.fragmentShader=faded.fragmentShader
    .replace('uniform bool uDetail;uniform bool uAlpha;uniform float uWarm;','uniform bool uDetail;uniform bool uAlpha;uniform float uWarm;uniform float uIntroOpacity;')
    .replace('gl_FragColor=vec4(lit,uAlpha?original.a:1.);','gl_FragColor=vec4(lit,(uAlpha?original.a:1.)*uIntroOpacity);');
   introFadeMaterials.push(faded);return faded;
  };
  o.material=Array.isArray(o.material)?o.material.map(prepareMaterial):prepareMaterial(o.material);
  o.castShadow=false;o.receiveShadow=false;o.frustumCulled=false;
 });
}
function restoreBulbMaterials(){
 referenceBulbs=createReferenceBulbs(referenceLighting.info,referenceLighting.warmUniform,reduced);
 model.traverse(mesh=>{
  if(!mesh.isMesh||mesh.userData.removedBookBase||!mesh.userData.referenceDiffuser)return;
  let owner=mesh;while(owner&&!owner.userData.sourceName)owner=owner.parent;
  const name=owner?.userData.sourceName??'';
  const isTree=name.startsWith('GARLAND SWAY');
  const tier=Number(name.match(/row (\d+)/)?.[1]??0);
  if(!mesh.geometry.getAttribute('normal'))mesh.geometry.computeVertexNormals();
  mesh.material=referenceBulbs.material(mesh,isTree,tier);
 });
}

function applyPose(seconds){
 if(!motionData)return;
 poseTime=seconds;
 const frame=THREE.MathUtils.clamp(seconds*24,0,motionInfo.frames-1);
 const a=Math.floor(frame),b=Math.min(a+1,motionInfo.frames-1),f=frame-a,n=motionInfo.nodes.length;
 const fallingSeconds=ready?state.fall:seconds;
 for(let id=0;id<n;id++){
  const node=motionNodes[id];if(!node)continue;
  // Delay only falling assemblies; preserve every bounce and the common final pose.
  const nodeFrame=fallingNodeIds.has(id)?fallingSeconds*24:frame;
  const nodeA=Math.floor(nodeFrame),nodeB=Math.min(nodeA+1,motionInfo.frames-1),blend=nodeFrame-nodeA;
  const x=(nodeA*n+id)*10,y=(nodeB*n+id)*10;
  pa.fromArray(motionData,x);pb.fromArray(motionData,y);node.position.lerpVectors(pa,pb,blend);
  qa.fromArray(motionData,x+3);qb.fromArray(motionData,y+3);node.quaternion.slerpQuaternions(qa,qb,blend);
  pa.fromArray(motionData,x+7);pb.fromArray(motionData,y+7);node.scale.lerpVectors(pa,pb,blend);
 }
 for(const mesh of cords){const weights=mesh.morphTargetInfluences;weights.fill(0);weights[a]=1-f;if(b!==a)weights[b]=f;}
 model.updateMatrixWorld(true);
 if(topNode){
  starPosition.copy(starLocalCenter);topNode.localToWorld(starPosition);
  if(topStar){topNode.getWorldQuaternion(starRotation);topStar.setPose(starPosition,starRotation);}
 }
 diagnostics.motionTime=seconds;stage.dataset.motion=seconds.toFixed(3);stage.dataset.fallingMotion=fallingSeconds.toFixed(3);
}

function mobileTree(width,height){
 return coverIntro && width<height && (width<=720 || width/height<=.8);
}

function frameRecipient(width,height){
 if(!recipientView||!width||!height)return;
 if(mobileTree(width,height)){
  camera.zoom=1;
  camera.clearViewOffset();
  return;
 }
 const framing=THREE.MathUtils.smoothstep(state.warm,0,1);
 const cover=coverIntro?0:1-state.dark;
 const angle=cover*THREE.MathUtils.degToRad(93);
 camera.zoom=1+.6*framing+.63*cover;
 camera.setViewOffset(width,height,0,height*.13*framing,width,height);
 const aspect=width/height, sin=Math.sin(angle), cos=Math.cos(angle);
 recipientRoll.set(cos,-sin/aspect,0,cover*.14,sin*aspect,cos,0,cover*.06,0,0,1,0,0,0,0,1);
 camera.projectionMatrix.premultiply(recipientRoll);
 camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

function frameScene(width,height){
 const aspect=width/height;
 const fullSpan=Math.max(12.5,16.1/aspect);
 // Keep the turning cover in frame, then follow the tree as it rises.
 const focus=mobileTree(width,height)?THREE.MathUtils.smoothstep(state.open,.24,1):0;
 const span=THREE.MathUtils.lerp(fullSpan,9.6,focus);
 camera.left=-span*aspect/2;
 camera.right=span*aspect/2;
 // Leave space below the presents for the light switch.
 const centerY=-.95*focus;
 camera.top=centerY+span/2;
 camera.bottom=centerY-span/2;
 camera.updateProjectionMatrix();
 frameRecipient(width,height);
 if(coverIntro && state.open<1 && diagnostics.phase!=='waiting' && diagnostics.phase!=='loading'){
  coverIntro.transition(camera,state.open);
 }
}

function updateScene(){
 syncTransport();
 frameScene(stage.clientWidth,stage.clientHeight);
 applyPose(state.motion);
 paperScene?.update(state);
 const upperDetailReveal=(mobileViewport.matches||coverIntro)?THREE.MathUtils.smoothstep(state.open,0,.5):1;
 for(const material of introFadeMaterials)material.uniforms.uIntroOpacity.value=upperDetailReveal;
 bookFold?.update(diagnostics.phase==='waiting'?Math.max(state.open,hover.open):state.open,state.yaw,state.pitch,state.motion>0||diagnostics.phase==='complete',state.warm,state.dark,diagnostics.phase==='waiting'?hover.roll:state.roll);
 if(snowVisibility)snowVisibility.value=THREE.MathUtils.smoothstep(state.motion,0,.3);
 stage.dataset.hover=hover.open.toFixed(3);stage.dataset.hoverRoll=hover.roll.toFixed(3);stage.dataset.itemsStarted=String(state.motion>0);stage.dataset.bookOpen=state.open.toFixed(3);stage.dataset.bookYaw=state.yaw.toFixed(3);
 controls.enabled=!embeddedPreview&&diagnostics.phase==='complete';
 renderer.domElement.setAttribute('aria-label',diagnostics.phase==='waiting'?'Закрытая поп-ап открытка. Нажмите, чтобы раскрыть.':diagnostics.phase==='complete'?'Раскрытая бумажная сцена. Потяните, чтобы рассмотреть.':'Открытка раскрывается.');
 light.disabled=!ready||state.open<.99;
 referenceLighting?.setWarm(state.warm);
 starStrength=topStar?topStar.update(state.warm):1/3;
 light.setAttribute('aria-checked',String(state.warm>.5));
 light.setAttribute('aria-label',state.warm>.5?'Выключить тёплый свет':'Включить тёплый свет');
 stage.dataset.decorationsVisible='true';stage.dataset.warm=state.warm.toFixed(3);
 requestDraw();
}

function resetOpening(){
 if(!ready)return;hoverTween?.kill();hover.open=0;hover.roll=0;hover.target=null;
 timeline?.kill();warmTween?.kill();timeline=null;warmTween=null;
 pausedForVisibility=false;
 Object.assign(state,{motion:0,fall:0,warm:0,dark:0,open:0,yaw:Math.PI/2,pitch:-.3,roll:0});poseTime=-1;
 diagnostics.phase='waiting';diagnostics.progress=0;
 stage.dataset.phase='waiting';stage.dataset.elapsed='0.000';
 if(play)play.textContent='Открыть открытку';controls.reset();updateScene();
}

function toggleOpening(){
 if(!ready)return;
 if(diagnostics.phase==='waiting')playOpening();else resetOpening();
}

function showOpenedScene(){
 Object.assign(state,{motion:2,fall:2,warm:1,dark:1,open:1,yaw:0,pitch:0,roll:0});
 diagnostics.phase='complete';diagnostics.progress=1;stage.dataset.phase='complete';updateScene();
}

function playOpening(){
 if(!ready)return;const previewOpen=hover.open,previewRoll=hover.roll;hoverTween?.kill();hover.open=0;hover.roll=0;hover.target=null;
 timeline?.kill();warmTween?.kill();
 Object.assign(state,{motion:0,fall:0,warm:0,dark:0,open:previewOpen,yaw:Math.PI/2,pitch:-.3,roll:previewRoll});poseTime=-1;
 coverIntro?.begin(bookFold.coverFace,camera);
 diagnostics.phase='rise';diagnostics.progress=0;
 stage.dataset.phase='rise';stage.dataset.elapsed='0.000';updateScene();
 if(play)play.textContent='В начало';
 if(reduced.matches){
  showOpenedScene();return;
 }
 timeline=gsap.timeline({
  onUpdate(){
   const t=timeline.time();diagnostics.phase=t<BOOK_START?'turn':t<LIGHT_DELAY?'unfold':'lighting';diagnostics.progress=t/OPEN_SECONDS;
   stage.dataset.phase=diagnostics.phase;stage.dataset.elapsed=t.toFixed(3);updateScene();
  },
  onComplete(){diagnostics.phase='complete';diagnostics.progress=1;stage.dataset.phase='complete';updateScene();}
 });
 timeline.addLabel('turn',0).addLabel('unfold',BOOK_START).addLabel('paper',MOTION_START)
  .to(state,{dark:1,duration:.7,ease:'power1.out'},0)
  .to(state,{yaw:0,pitch:0,roll:0,duration:BOOK_SECONDS,ease:'sine.inOut'},'unfold')
  .to(state,{open:1,duration:BOOK_SECONDS,ease:'sine.inOut'},'unfold')
  .to(state,{motion:RISE_SECONDS,duration:MOTION_SECONDS,ease:'none'},'paper')
  .to(state,{warm:1,duration:LIGHT_SECONDS,ease:'sine.inOut'},LIGHT_DELAY)
  .to(state,{fall:RISE_SECONDS,duration:RISE_SECONDS,ease:'none'},FALL_START_SECONDS);
 requestDraw();
}

function setWarm(on){
 if(!ready||state.open<.99||timeline?.isActive())return;
 warmTween?.kill();warmTween=gsap.to(state,{warm:on?1:0,duration:reduced.matches?0:.8,ease:'sine.inOut',onUpdate:updateScene});
}

function resize(){
 const w=stage.clientWidth,h=stage.clientHeight;
 bookFold.setCornerExtent(coverIntro?.resize(w,h));
 frameScene(w,h);
 const ratio=Math.min(Math.max(devicePixelRatio,1),1.75,Math.sqrt(4000000/Math.max(1,w*h)));
 renderer.setPixelRatio(ratio);composer?.setPixelRatio(ratio);renderer.setSize(w,h);composer?.setSize(w,h);bookFold?.update(diagnostics.phase==='waiting'?Math.max(state.open,hover.open):state.open,state.yaw,state.pitch,state.motion>0||diagnostics.phase==='complete',state.warm,state.dark,diagnostics.phase==='waiting'?hover.roll:state.roll);requestDraw();
}

function setup(){
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
 renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.AgXToneMapping;renderer.toneMappingExposure=1.0;
 renderer.shadowMap.enabled=false;
 renderer.domElement.setAttribute('aria-label','Открыть бумажную открытку. Нажмите на обложку.');renderer.domElement.tabIndex=0;stage.append(renderer.domElement);
 scene=new THREE.Scene();camera=new THREE.OrthographicCamera(-8,8,6,-6,.1,90);camera.position.set(0,12.1,18.4);
 if(embeddedPreview)camera.zoom=paperComposition?1.12:1.65;
 controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,3.25,-.4);
 controls.enableDamping=!embeddedPreview;controls.dampingFactor=.085;controls.enablePan=false;controls.minZoom=.8;controls.maxZoom=3;
 controls.minAzimuthAngle=-.55;controls.maxAzimuthAngle=.55;controls.minPolarAngle=.7;controls.maxPolarAngle=1.4;
 controls.update();controls.saveState();controls.enabled=false;controls.addEventListener('change',requestDraw);
 bookFold=createBookFold(scene,renderer,camera,recipientView);
 if(!paperComposition&&!embeddedPreview)coverIntro=createCoverIntro(renderer,reduced);
 const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();let pointerStart;
 const preview=on=>{if(coverIntro||!ready||diagnostics.phase!=='waiting'||reduced.matches)return;const target=on?.1:0;if(hover.target===target)return;hover.target=target;hoverTween?.kill();hoverTween=gsap.to(hover,{open:0,roll:target,duration:.6,ease:'sine.inOut',onUpdate:updateScene});};
 renderer.domElement.addEventListener('pointermove',e=>{
  if(coverIntro){
   if(diagnostics.phase!=='waiting'||reduced.matches)return;
   const box=renderer.domElement.getBoundingClientRect();
   coverIntro.pointer.set(((e.clientX-box.left)/box.width-.5)*.49,((e.clientY-box.top)/box.height-.5)*.4);
   return;
  }
  if(e.pointerType==='touch')return;const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);raycaster.setFromCamera(pointer,camera);preview(bookFold.hit(raycaster));});
 renderer.domElement.addEventListener('pointerleave',()=>coverIntro?coverIntro.pointer.set(0,0):preview(false));
 play?.addEventListener('focus',()=>preview(true));play?.addEventListener('blur',()=>preview(false));play?.addEventListener('mouseenter',()=>preview(true));play?.addEventListener('mouseleave',()=>preview(false));

 renderer.domElement.addEventListener('pointerdown',e=>{pointerStart={x:e.clientX,y:e.clientY};});
 renderer.domElement.addEventListener('pointerup',e=>{
  if(!ready||diagnostics.phase!=='waiting'||!pointerStart||Math.hypot(e.clientX-pointerStart.x,e.clientY-pointerStart.y)>6)return;
  const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);
  if(coverIntro){
   if(coverIntro.hit(pointer))playOpening();
   return;
  }
  raycaster.setFromCamera(pointer,camera);if(bookFold.hit(raycaster))playOpening();
 });
 renderer.domElement.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&diagnostics.phase==='waiting'){e.preventDefault();playOpening();}});
 // Every paper surface receives the preserved Cycles lighting, including its original shadows.
 if(!paperComposition){
  const sceneTarget=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType});sceneTarget.samples=Math.min(2,renderer.capabilities.maxSamples);
  composer=new EffectComposer(renderer,sceneTarget);composer.addPass(new RenderPass(scene,camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(800,650),.14,.3,1.3));const output=new OutputPass();
  if(coverIntro){
   output.uniforms.villageOpacity=villageOpacity;
   output.material.fragmentShader=output.material.fragmentShader
    .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse; uniform float villageOpacity;')
    .replace(/}\s*$/, 'gl_FragColor=vec4(gl_FragColor.rgb*villageOpacity,villageOpacity);}');
  }
  composer.addPass(output);
 }
 play?.addEventListener('click',toggleOpening);light.addEventListener('click',()=>setWarm(state.warm<.5));window.addEventListener('resize',resize);
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){pausedForVisibility=!!timeline?.isActive();timeline?.pause();}
  else{if(pausedForVisibility)timeline.resume();pausedForVisibility=false;lastFrame=0;requestDraw();}
 });
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;cancelAnimationFrame(raf);raf=0;timeline?.pause();});
 renderer.domElement.addEventListener('webglcontextrestored',()=>{contextLost=false;lastFrame=0;if(timeline&&diagnostics.phase!=='complete')timeline.resume();requestDraw();});
 resize();
}

function draw(now){
 raf=0;if(document.hidden||contextLost)return;
 if(!timeline?.isActive()&&lastFrame&&now-lastFrame<1000/45){requestDraw();return;}
 const dt=lastFrame?Math.min(.05,(now-lastFrame)/1000):0;lastFrame=now;controls.update();

 if(coverIntro && diagnostics.phase==='waiting'){
  coverIntro.draw(now);
  if(!reduced.matches)requestDraw();
  return;
 }
 paperScene?.animate(dt,reduced.matches);
 syncTransport();referenceBulbs?.update(dt,state.warm,state.dark,diagnostics.phase==='waiting'?hover.roll:state.roll);
 snowfall?.update(reduced.matches?0:dt,camera,state.warm,state.warm*(referenceLighting?.info.worldMix??.6099731789),starStrength);
 if(composer){
  villageOpacity.value=coverIntro?THREE.MathUtils.smoothstep(state.dark,0,1):1;
  composer.render();
  if(coverIntro && timeline)coverIntro.drawOpening(bookFold.coverFace,camera,state.open,state.dark);
 }else renderer.render(scene,camera);
 diagnostics.drawCalls=renderer.info.render.calls;diagnostics.triangles=renderer.info.render.triangles;
 if(diagnostics.phase!=='loading'&&diagnostics.phase!=='waiting'&&(!reduced.matches||timeline?.isActive()||controls.enableDamping||paperScene))requestDraw();
}

async function start(){
 try{
  setup();
  if(paperComposition){
   gsap.ticker.lagSmoothing(0);
   const {createPaperComposition}=await import('./cake/paper.js');
   paperScene=await createPaperComposition(scene,bookFold,renderer,paperComposition);
   const params=new URLSearchParams(location.search);
   const chooseTheme=index=>{
    const value=Number(index);
    const selected=paperComposition.themes[value]?value:0;
    paperScene.setTheme(selected).then(requestDraw);
    stage.dataset.theme=String(selected);
    document.querySelectorAll('[data-palette]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.palette)===selected)));
    requestDraw();
   };
   const palette=document.querySelector('#palettes');
   paperComposition.themes.forEach((theme,index)=>{
    const button=document.createElement('button');
    button.type='button';button.textContent=theme.name;button.dataset.palette=index;
    button.addEventListener('click',()=>chooseTheme(index));palette.append(button);
   });
   chooseTheme(params.get('theme'));
   window.addEventListener('message',e=>{
    if(e.source!==parent||e.data?.type!=='popup-theme')return;
    chooseTheme(e.data.index);
   });
   if(parent!==window){
    document.body.classList.add('framed');
    const announce=()=>parent.postMessage({type:'popup-phase',phase:stage.dataset.phase},'*');
    new MutationObserver(announce).observe(stage,{attributes:true,attributeFilter:['data-phase']});
   }
   ready=true;diagnostics.loaded=true;if(play)play.disabled=false;stage.classList.add('loaded');
   resetOpening();
   if(embeddedPreview)showOpenedScene();
   $('loading').remove();
   return;
  }
  const decoder=new DRACOLoader();decoder.setDecoderPath('./vendor/draco/');decoder.setWorkerLimit(2);
  const loader=new GLTFLoader();loader.setDRACOLoader(decoder);
  const [gltf,info,buffer,lighting,starTexture]=await Promise.all([
   loader.loadAsync(asset+'village.glb?v='+ASSET_VERSION,e=>{if(e.total)$('load-bar').style.width=(100*e.loaded/e.total)+'%';}),
   fetch(asset+'motion.json?v='+ASSET_VERSION).then(r=>{if(!r.ok)throw Error('Motion metadata '+r.status);return r.json();}),
   fetch(asset+'motion.bin?v='+ASSET_VERSION).then(r=>{if(!r.ok)throw Error('Motion data '+r.status);return r.arrayBuffer();}),
   loadReferenceLighting(renderer),new THREE.TextureLoader().loadAsync('./assets/lantern/tree-top-star.png')
  ]);
  referenceLighting=lighting;renderer.toneMappingExposure=2**lighting.info.exposure;
  decoder.dispose();motionInfo=info;motionData=new Float32Array(buffer);
  fallingNodeIds=new Set(info.nodes.filter(n=>/^(SKY DROP |GIFT DROP |ENVELOPE DROP )/.test(n.name)).map(n=>n.id));
  if(motionData.length!==info.frames*info.nodes.length*10)throw Error('Incomplete animation data');
  model=gltf.scene;scene.add(model);
  model.traverse(o=>{if(o.userData.motionId!==undefined)motionNodes[o.userData.motionId]=o;if(o.isMesh&&o.userData.motionCord!==undefined)cords.push(o);});
  if(info.nodes.some(n=>!motionNodes[n.id]))throw Error('A motion node is missing');
  topNode=motionNodes[info.nodes.find(n=>n.name.includes('Tree crown star'))?.id];
  model.traverse(mesh=>{
   if(!mesh.isMesh)return;
   let owner=mesh;while(owner&&!owner.userData.sourceName)owner=owner.parent;
   if(!owner?.userData.sourceName.includes('CLOUD')||!mesh.material.name.includes('dusty blue'))return;
   mesh.geometry=mesh.geometry.clone();mesh.geometry.computeBoundingBox();
   const join=mesh.geometry.boundingBox.max.y,positions=mesh.geometry.attributes.position;
   for(let i=0;i<positions.count;i++)positions.setY(i,join-positions.getY(i));
   positions.needsUpdate=true;mesh.geometry.computeBoundingBox();mesh.geometry.computeBoundingSphere();
  });
  prepareMaterials();applyPose(2);model.traverse(o=>{if(o.isMesh&&o.userData.bookTerrain&&!o.userData.removedBookBase)splitSpine(o);});restoreBulbMaterials();bookFold.surface(model);
  if(topNode){
   const center=new THREE.Box3().setFromObject(topNode).getCenter(new THREE.Vector3());
   starLocalCenter.copy(center);topNode.worldToLocal(starLocalCenter);
   topStar=createTreeTopStar(scene,starTexture,center.clone().sub(new THREE.Vector3(0,.32,.075)));
   topNode.traverse(o=>{if(o.isMesh)o.visible=false;});
  }
  scene.traverse(o=>{if(o.isMesh&&o.name.startsWith('TREE • '))bookFold.surface(o);});
  poseTime=-1;applyPose(0);
  snowSources=referenceBulbs.lights;
  snowfall=createSnowfall(scene,renderer,stage,snowSources,starPosition);
  const snow=scene.children.find(o=>o.isPoints);
  if(snow){snowVisibility={value:0};snow.material.uniforms.uBookSnow=snowVisibility;snow.material.fragmentShader='uniform float uBookSnow;\n'+snow.material.fragmentShader.replace('soft*vAlpha*','soft*vAlpha*uBookSnow*');snow.material.needsUpdate=true;}
  stage.dataset.lightingReference='2.02';stage.dataset.worldMix=String(lighting.info.worldMix);
  ready=true;if(scrub){scrub.max=String(OPEN_SECONDS);scrub.disabled=false;}if(transport)transport.disabled=false;
  transport?.addEventListener('click',()=>{if(!timeline||timeline.time()>=OPEN_SECONDS){playOpening();}else if(timeline.isActive()){timeline.pause();}else{timeline.resume();}syncTransport();requestDraw();});
  scrub?.addEventListener('input',()=>{const target=Number(scrub.value);if(!timeline)playOpening();timeline.pause();timeline.time(target,false);diagnostics.phase=target>=OPEN_SECONDS?'complete':'unfold';stage.dataset.phase=diagnostics.phase;updateScene();syncTransport();});
  // Compile the village and bloom shaders behind the loading screen so
  // the first press can start with the same timing as subsequent openings.
  if(coverIntro){
   villageOpacity.value=0;
   composer.render();
  }
  diagnostics.loaded=true;diagnostics.phase='waiting';diagnostics.nodes=info.nodes.length;diagnostics.morphCords=cords.length;
  stage.dataset.phase='waiting';if(play)play.disabled=false;light.disabled=false;stage.classList.add('loaded');
  if(embeddedPreview)showOpenedScene();else updateScene();
  $('loading').classList.add('done');setTimeout(()=>$('loading')?.remove(),700);
 }catch(error){console.error('Lantern popup:',error);diagnostics.error=String(error);if(parent!==window&&paperComposition)parent.postMessage({type:'popup-phase',phase:'error'},'*');$('loading')?.remove();$('error').hidden=false;}
}
start();
