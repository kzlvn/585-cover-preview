import * as THREE from 'three';

// One draw call; the GPU moves every flake through a gently drifting 3D volume.
export function createSnowfall(scene, renderer, stage, lights, starPosition) {
 const count=innerWidth<700?480:760;
 const positions=new Float32Array(count*3),flakes=new Float32Array(count*4),motion=new Float32Array(count*3);
 let seed=734921;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed+.5)/4294967296;};
 const normal=()=>Math.sqrt(-2*Math.log(random()))*Math.cos(2*Math.PI*random());
 for(let i=0;i<count;i++) {
  const central=random()<.8,foreground=random()<.09;
  positions[i*3]=central?THREE.MathUtils.clamp(normal()*2.4,-7.3,7.3):(random()-.5)*14.6;
  positions[i*3+1]=random()*(foreground?15.8:11.5);
  positions[i*3+2]=foreground?6+random()*4:central?THREE.MathUtils.clamp(normal()*2.1+.4,-4.3,5):(random()-.5)*9;
  flakes.set([random()*Math.PI*2,(foreground?.45:.29)+random()*(foreground?.4:.32),(foreground?.09:.055)+random()*(foreground?.07:.05),random()],i*4);
  motion.set([.75+random()*.65,.6+random()*.8,foreground?1:0],i*3);
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
 geometry.setAttribute('aFlake',new THREE.BufferAttribute(flakes,4));
 geometry.setAttribute('aMotion',new THREE.BufferAttribute(motion,3));
 const samples=Array.from({length:Math.min(64,lights.length)},(_,i)=>lights[Math.floor(i*lights.length/Math.min(64,lights.length))]);
 const sources=Array.from({length:64},(_,i)=>{const l=samples[i];return l?new THREE.Vector4(l.position.x,l.position.y,l.position.z,l.phase==='tree'?1:0):new THREE.Vector4();});
 const uniforms={uStarPosition:{value:starPosition},uStarPower:{value:1/3},uTime:{value:0},uPixelScale:{value:1},uTree:{value:0},uWorld:{value:0},uSources:{value:sources},uSourceCount:{value:samples.length},uSourceWeight:{value:lights.length/Math.max(1,samples.length)},uSourceLevel:{value:new Float32Array(64)}};
 const material=new THREE.ShaderMaterial({
  uniforms,transparent:true,depthWrite:false,depthTest:true,toneMapped:true,
  vertexShader:`
   attribute vec4 aFlake;attribute vec3 aMotion;
   uniform float uTime;uniform float uPixelScale;
   uniform vec3 uStarPosition;uniform float uStarPower;uniform float uTree;uniform float uWorld;uniform vec4 uSources[64];uniform int uSourceCount;uniform float uSourceWeight;uniform float uSourceLevel[64];
   varying float vAlpha;varying vec3 vLitColor;varying vec2 vDirection;varying vec3 vShape;
   vec3 fallPosition(float t){
    float span=mix(11.5,15.8,aMotion.z),bottom=mix(-1.,-1.8,aMotion.z);
    vec3 p=position;
    p.y=bottom+mod(position.y-t*aFlake.y+.10*sin(t*.9+aFlake.x),span);
    // Multiple wind scales: slow shared gusts, drifting eddies and individual flutter.
    p.x+=aMotion.x*(.48*sin(t*.47+aFlake.x)+.19*sin(t*1.31+aFlake.x*2.7));
    p.x+=.26*sin(t*.33+p.y*.28)+.12*sin(t*.87+p.z*.3);
    p.z+=.30*cos(t*.39+aFlake.x)+.12*sin(t*1.17+aFlake.x*.7);
    return p;
   }
   void main(){
    vec3 p=fallPosition(uTime);
    vec3 velocity=(fallPosition(uTime+.035)-p)/.035;
    vec2 viewVelocity=(modelViewMatrix*vec4(velocity,0.)).xy;
    float flutter=.18*sin(uTime*aMotion.y+aFlake.x);
    float c=cos(flutter),s=sin(flutter);
    vDirection=mat2(c,-s,s,c)*normalize(viewVelocity+vec2(.0001));
    vShape=vec3(1.45+.6*aMotion.y,aFlake.x,aMotion.z);
    vec4 clip=projectionMatrix*modelViewMatrix*vec4(p,1.);
    vec2 screen=clip.xy/clip.w;
    float central=exp(-dot(screen*vec2(.85,.7),screen*vec2(.85,.7))*1.8);
    float bottom=mix(-1.,-1.8,aMotion.z),top=bottom+mix(11.5,15.8,aMotion.z);
    // A speed-scaled fade lasts 3.8 seconds, including below the page plane.
    float fadeOut=aFlake.y*3.8;
    float edge=smoothstep(bottom,bottom+fadeOut,p.y)*(1.-smoothstep(top-aFlake.y*1.5,top,p.y));
    float chance=mix(.45+.55*central,.75+.25*central,aMotion.z);
    float densityFade=smoothstep(aFlake.w-.12,aFlake.w+.12,chance);
    // Barely visible in the upper sky; gradually revealed near the tree.
    float heightApproach=1.-smoothstep(3.2,8.8,p.y);
    float treeProximity=exp(-p.x*p.x/18.);
    float reveal=.18+.82*heightApproach*mix(.65,1.,treeProximity);
    vAlpha=edge*(.4+.5*central)*densityFade*reveal;
    // Diffuse illumination from the actual exported garland positions.
    // Snow reflects a broad environment, as well as the nearby small bulbs.
    // The old near-zero fill made alpha-blended flakes darken the ivory paper.
    float sceneLight=max(uTree*.85,uWorld);
    float nearPaper=max(1.-smoothstep(5.4,8.8,p.y),aMotion.z);
    vec3 litFill=mix(vec3(.28,.34,.42),vec3(.82,.85,.90),nearPaper);
    vec3 irradiance=mix(vec3(.095,.12,.16),litFill,sceneLight);
    for(int i=0;i<64;i++){
     if(i>=uSourceCount)break;
     vec3 d=uSources[i].xyz-p;float d2=dot(d,d);
     float on=uSourceLevel[i];
     float falloff=(1.-smoothstep(1.,4.,sqrt(d2)))/(.18+d2);
     irradiance+=vec3(1.,.64,.30)*(.03*uSourceWeight*on*falloff);
    }
    vec3 treeDelta=p-vec3(0.,2.65,1.55);
    irradiance+=uTree*vec3(.22,.14,.065)/(1.+dot(treeDelta,treeDelta)*.5);
    vec3 starDelta=p-uStarPosition;
    irradiance+=vec3(.4,.25,.1)*uStarPower/(.25+dot(starDelta,starDelta)*1.8);
    vLitColor=min(irradiance*vec3(.96,.97,.98),vec3(1.15));
    gl_Position=clip;gl_PointSize=clamp(aFlake.z*uPixelScale*mix(1.,1.45,aMotion.z),2.6,34.);
   }`,
  fragmentShader:`
   varying float vAlpha;varying vec3 vLitColor;varying vec2 vDirection;varying vec3 vShape;
   void main(){
    vec2 screenUV=(gl_PointCoord-.5)*vec2(2.,-2.);
    vec2 across=vec2(-vDirection.y,vDirection.x);
    vec2 uv=vec2(dot(screenUV,across)*vShape.x,dot(screenUV,vDirection));
    // Slightly uneven, elongated flakes rather than round discs or uniform rain lines.
    uv.x*=1.+.12*sin(uv.y*5.+vShape.y);
    uv.y+=.06*sin(uv.x*4.+vShape.y*1.7);
    float r=length(uv);
    float soft=exp(-mix(2.1,1.6,vShape.z)*r*r)*(1.-smoothstep(.6,1.,r));
    float alpha=soft*vAlpha*mix(.58,.46,vShape.z);
    if(alpha<.0007)discard;
    gl_FragColor=vec4(vLitColor,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
 const points=new THREE.Points(geometry,material);points.name='Snowfall • denser near the centre';points.frustumCulled=false;scene.add(points);
 stage.dataset.snowCount=String(count);
 return {update(dt,camera,tree,world,starPower){for(let i=0;i<samples.length;i++)uniforms.uSourceLevel.value[i]=samples[i].brightness;uniforms.uStarPower.value=starPower;uniforms.uTime.value+=dt;uniforms.uPixelScale.value=stage.clientHeight*renderer.getPixelRatio()*camera.zoom/(camera.top-camera.bottom);uniforms.uTree.value=tree;uniforms.uWorld.value=world;}};
}
