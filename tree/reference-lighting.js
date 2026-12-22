import * as THREE from 'three';

// Cycles maps from the preserved 2.02-second scene: original lights, links and shadows.
export async function loadReferenceLighting(renderer){
 const root='./assets/reference-lighting/';
 const info=await fetch(root+'lighting.json?v=80').then(r=>{if(!r.ok)throw Error('Reference lighting '+r.status);return r.json();});
 const loader=new THREE.TextureLoader();
 const suffix=innerWidth<700?'-mobile':'';
 const textures=await Promise.all(['night','full','albedo'].map(async name=>{
  const map=await loader.loadAsync(root+name+suffix+'.png?v=80');
  map.flipY=false;map.colorSpace=THREE.NoColorSpace;map.generateMipmaps=false;
  map.minFilter=THREE.LinearFilter;map.magFilter=THREE.LinearFilter;
  map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return map;
 }));
 const warm={value:0};
 const cache=new Map();
 return {
  info,
  warmUniform:warm,
  setWarm(value){warm.value=value;},
  material(source){
   if(cache.has(source.uuid))return cache.get(source.uuid);
   const config=info.materials[source.name];
   if(!config)throw Error('Missing reference material: '+source.name);
   const material=new THREE.ShaderMaterial({
    defines:{USE_UV1:1},
    uniforms:{tNight:{value:textures[0]},tFull:{value:textures[1]},tAlbedo:{value:textures[2]},tDetail:{value:source.map},uDetail:{value:config.detail},uAlpha:{value:config.alpha},uWarm:warm},
    vertexShader:`varying vec2 vLightUV;varying vec2 vOriginalUV;
     #include <morphtarget_pars_vertex>
     void main(){
      #include <begin_vertex>
      #include <morphtarget_vertex>
      vLightUV=uv1;vOriginalUV=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(transformed,1.);
     }`,
    fragmentShader:`uniform sampler2D tNight;uniform sampler2D tFull;uniform sampler2D tAlbedo;uniform sampler2D tDetail;
     uniform bool uDetail;uniform bool uAlpha;uniform float uWarm;
     varying vec2 vLightUV;varying vec2 vOriginalUV;
     vec3 decodeMap(vec4 sampleValue){return sampleValue.rgb*sampleValue.a*8.;}
     void main(){
      vec4 original=texture2D(tDetail,vOriginalUV);
      if(uAlpha&&original.a<.08)discard;
      vec3 night=decodeMap(texture2D(tNight,vLightUV));
      vec3 full=decodeMap(texture2D(tFull,vLightUV));
      vec3 lit=mix(night,full,uWarm);
      if(uDetail){
       vec3 albedo=decodeMap(texture2D(tAlbedo,vLightUV));
       lit*=original.rgb/max(albedo,vec3(.005));
      }
      gl_FragColor=vec4(lit,uAlpha?original.a:1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
     }`,
    side:THREE.DoubleSide,transparent:config.alpha,depthWrite:!config.alpha,toneMapped:true
   });
   material.name='REFERENCE 2.02 • '+source.name;
   cache.set(source.uuid,material);return material;
  }
 };
}
