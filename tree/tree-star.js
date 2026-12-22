import * as THREE from 'three';

export function createTreeTopStar(scene,texture,tip){
 texture.colorSpace=THREE.SRGBColorSpace;
 // The supplied PNG stores saturated RGB in fully transparent pixels.
 // Premultiplication prevents those hidden colours leaking into filtered edges.
 texture.premultiplyAlpha=true;texture.anisotropy=8;
 const strength={value:1/3};
 const position=tip.clone().add(new THREE.Vector3(0,.32,.075));
 const material=new THREE.ShaderMaterial({
  uniforms:{tStar:{value:texture},uStrength:strength},transparent:true,depthWrite:true,side:THREE.DoubleSide,toneMapped:true,
  vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform sampler2D tStar;uniform float uStrength;varying vec2 vUv;
   void main(){vec4 art=texture2D(tStar,vUv);if(art.a<.08)discard;
    vec3 gold=art.rgb/max(art.a,.001);
    gl_FragColor=vec4(gold*(3.3*uStrength),art.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
 const star=new THREE.Mesh(new THREE.PlaneGeometry(1.1,1.1*1208/1302),material);star.name='TREE • supplied luminous gold star';star.position.copy(position);scene.add(star);
 const haloMat=new THREE.ShaderMaterial({uniforms:{uStrength:strength,tStar:{value:texture}},transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,toneMapped:true,
  vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform float uStrength;uniform sampler2D tStar;varying vec2 vUv;
  void main(){
   vec2 p=(vUv-.5)*2.;float r=length(p);
   // Soft eight-ray field, original silhouette blur, and a restrained round core.
   float theta=atan(p.y,p.x);float radius=.43+.16*pow(.5+.5*cos(8.*theta),3.);
   float rays=exp(-3.2*pow(r/max(radius,.1),2.));
   float roundCore=exp(-11.*r*r);
   float silhouette=0.;vec2 sourceUV=(vUv-.5)*2.6+.5;
   for(int i=0;i<12;i++){
    float a=float(i)*.523598776;vec2 sampleUV=sourceUV+vec2(cos(a),sin(a))*.10;
    if(all(greaterThanEqual(sampleUV,vec2(0.)))&&all(lessThanEqual(sampleUV,vec2(1.))))silhouette+=texture2D(tStar,sampleUV).a/12.;
   }
   float alpha=(roundCore*.022+rays*.105+silhouette*.085)*(1.-smoothstep(.78,1.,r));
   gl_FragColor=vec4(vec3(1.35,.76,.28)*uStrength,alpha);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`
 });
 const halo=new THREE.Mesh(new THREE.PlaneGeometry(2.6,2.6),haloMat);halo.name='TREE • warm star halo';halo.position.copy(position);halo.position.z-=.015;scene.add(halo);
 return {position,update(tree){strength.value=1/3+tree*2/3;return strength.value;},setPose(center,rotation){
  position.copy(center);star.position.copy(center);star.quaternion.copy(rotation);
  halo.position.copy(center).add(new THREE.Vector3(0,0,-.015).applyQuaternion(rotation));halo.quaternion.copy(rotation);
 }};
}
