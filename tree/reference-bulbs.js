import * as THREE from 'three';

// Preserve the clear tree diffusers and the original alternating tiers / world ignition order.
export function createReferenceBulbs(info,warm,reduced){
 const clock={value:0};
 const all=info.emitters??[];
 const tree=all.filter(s=>s.phase==='tree');
 const world=all.filter(s=>s.phase!=='tree').sort((a,b)=>{
  const key=s=>s.name.split(/warm[_ ]bulb/i)[0];
  return key(a).localeCompare(key(b),undefined,{numeric:true})||a.name.localeCompare(b.name,undefined,{numeric:true});
 });
 const tierNumbers=[...new Set(tree.map(s=>Number(s.name.match(/festoon (\d+)/)?.[1]??0)))].sort((a,b)=>a-b);
 const treeGroups=new Map(tierNumbers.map(tier=>[tier,tree.filter(s=>Number(s.name.match(/festoon (\d+)/)?.[1]??0)===tier).sort((a,b)=>a.position[0]-b.position[0])]));
 const lights=[];
 for(const [tier,items] of treeGroups)items.forEach((source,index)=>lights.push({name:source.name,phase:'tree',position:new THREE.Vector3().fromArray(source.position),index,tier,count:items.length,brightness:0}));
 world.forEach((source,index)=>lights.push({name:source.name,phase:'world',position:new THREE.Vector3().fromArray(source.position),index,brightness:0}));
 const smooth=value=>{const x=THREE.MathUtils.clamp(value,0,1);return x*x*(3-2*x);};
 return {
  lights,
  update(dt,value){
   if(value<.999||reduced.matches)clock.value=0;else clock.value+=dt;
   const swing=(1-Math.cos(clock.value*Math.PI/1.45))*.5,blinkMix=reduced.matches?0:smooth(clock.value/1.2);
   for(const source of lights){
    const sequence=source.phase==='tree'?(source.tier%2?source.count-1-source.index:source.index):source.index;
    const onAt=source.phase==='tree'?.025+sequence/Math.max(1,source.count-1)*.78:.04+sequence*.014;
    const cue=value*(source.phase==='tree'?1:.97);
    const ignition=reduced.matches?value:smooth((cue-onAt)/.12);
    const alternate=source.index%2?swing:1-swing;
    source.brightness=ignition*(source.phase==='tree'?THREE.MathUtils.lerp(1,alternate,blinkMix):1);
   }
  },
  material(mesh,isTree,tier=0){
   const list=isTree?treeGroups.get(tier):world;
   if(!list?.length)throw Error('Missing original bulb positions');
   const positions=list.map(s=>new THREE.Vector3().fromArray(s.position));
   for(const position of positions)mesh.worldToLocal(position);
   const material=new THREE.ShaderMaterial({
    uniforms:{uWarm:warm,uClock:clock,uReduced:{value:reduced.matches},uPositions:{value:positions}},
    defines:{SOURCE_COUNT:list.length,IS_TREE:isTree?1:0,TIER_REVERSE:tier%2},
    transparent:isTree,depthWrite:!isTree,side:THREE.DoubleSide,toneMapped:true,
    vertexShader:`uniform vec3 uPositions[SOURCE_COUNT];varying float vIndex;varying vec3 vNormal;
     void main(){float nearest=1.e20;float chosen=0.;
      for(int i=0;i<SOURCE_COUNT;i++){vec3 d=position-uPositions[i];float distanceSquared=dot(d,d);if(distanceSquared<nearest){nearest=distanceSquared;chosen=float(i);}}
      vIndex=chosen;vNormal=normalize(normalMatrix*normal);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
     }`,
    fragmentShader:`uniform float uWarm;uniform float uClock;uniform bool uReduced;varying float vIndex;varying vec3 vNormal;
     void main(){
      float index=floor(vIndex+.5);
      #if IS_TREE == 1
       float sequence=TIER_REVERSE==1?float(SOURCE_COUNT-1)-index:index;
       float onAt=.025+sequence/max(1.,float(SOURCE_COUNT-1))*.78;
       float ignition=uReduced?uWarm:smoothstep(onAt,onAt+.12,uWarm);
       float swing=(1.-cos(uClock*3.14159265/1.45))*.5;
       float blinkMix=uReduced?0.:smoothstep(0.,1.2,uClock);
       float alternate=mod(index,2.)>.5?swing:1.-swing;
       float brightness=ignition*mix(1.,alternate,blinkMix);
       float rim=pow(1.-abs(normalize(vNormal).z),3.);
       float alpha=clamp(.012+.12*rim+.90*sqrt(max(brightness,0.)),0.,.98);
       vec3 reflection=vec3(.82,.80,.72)*(.35+.65*uWarm);
       gl_FragColor=vec4(reflection+vec3(6.,3.42,.90)*brightness,alpha);
      #else
       float cue=.97*uWarm;
       float onAt=.04+index*.014;
       float ignition=uReduced?uWarm:smoothstep(onAt,onAt+.12,cue);
       float fill=uWarm*(.97/1.65);
       vec3 base=vec3(.018,.024,.032)+vec3(.702,.626,.458)*fill;
       gl_FragColor=vec4(base+vec3(6.,3.42,.90)*ignition,1.);
      #endif
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
     }`
   });
   material.name=isTree?'REFERENCE • clear alternating tree diffusers':'REFERENCE • ordered world diffusers';
   return material;
  }
 };
}
