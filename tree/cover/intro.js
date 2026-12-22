import * as THREE from 'three';
import {createWhiteCard,createStudio,coverScale} from './card.js?v=6';

export function createCoverIntro(renderer, reduced) {
  const {scene,camera}=createStudio();
  const mobile=matchMedia('(max-width: 720px) and (orientation: portrait), (max-aspect-ratio: 4/5)');
  const pointer=new THREE.Vector2();
  const tilt=new THREE.Vector2();
  const ray=new THREE.Raycaster();
  const startProjection=new THREE.Matrix4();
  const rollMatrix=new THREE.Matrix4();
  let startRoll=0;

  // Rotate in screen pixels so portrait and landscape preserve the same scale.
  function screenRoll(angle) {
    const c=Math.cos(angle),s=Math.sin(angle);
    return rollMatrix.set(c,-s/camera.aspect,0,0,s*camera.aspect,c,0,0,0,0,1,0,0,0,0,1);
  }
  const faceTransform=new THREE.Matrix4();
  const studioFromBook=new THREE.Matrix4();
  const bookFromStudio=new THREE.Matrix4();
  const movingCamera=new THREE.Camera();
  const shadowOffset=new THREE.Matrix4();
  const overlay=new THREE.Scene();
  const surface=new THREE.Mesh();
  const shade=new THREE.Mesh();
  for(const mesh of [surface,shade]){
    mesh.matrixAutoUpdate=false;
    mesh.frustumCulled=false;
    overlay.add(mesh);
  }
  let card,portrait,scale,lastTime=0,clock=0;

  function resize(width,height) {
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    scale=coverScale(camera,mobile.matches);
    // Measure CSS pixels along the edge of the closed cover.
    const span=camera.getViewSize(camera.position.z,new THREE.Vector2());
    const cornerPx=mobile.matches ? 9 : 18;
    const extent=cornerPx*span.y/(height*scale);
    if (!card || portrait!==mobile.matches) {
      card?.dispose();
      portrait=mobile.matches;
      card=createWhiteCard(scene,portrait,'blind',extent);
      surface.geometry=card.printedFace.geometry;
      surface.material=card.printedFace.material;
      shade.geometry=card.shadow.geometry;
      shade.material=card.shadow.material;
    }
    card.setCornerExtent(extent);
    lastTime=0;
    return extent;
  }

  function draw(now) {
    const dt=lastTime ? Math.min((now-lastTime)/1000,.25) : 0;
    lastTime=now;
    if (reduced.matches) tilt.set(0,0);
    else {
      clock+=dt;
      tilt.lerp(pointer,1-Math.exp(-dt*9));
    }
    const yaw=-.095+tilt.x+(reduced.matches?0:.046*Math.sin(clock*.61));
    const pitch=-.145+tilt.y+(reduced.matches?0:.028*Math.sin(clock*.72));
    card.pose(0,yaw,pitch,scale);
    surface.material.uniforms.illumination.value=1;
    shade.material.uniforms.strength.value=1;
    const tone=renderer.toneMapping;
    renderer.toneMapping=THREE.NoToneMapping;
    renderer.render(scene,camera);
    renderer.toneMapping=tone;
  }

  function hit(point) {
    ray.setFromCamera(point,camera);
    return ray.intersectObjects([card.front,card.base],true).length>0;
  }

  // The anchor is centred on the outside of the moving leaf. Its X axis
  // follows the long edge, even when the studio print is in portrait format.
  function align(face) {
    face.updateWorldMatrix(true,false);
    faceTransform.copy(face.matrixWorld);
    faceTransform.scale(new THREE.Vector3(9.8/6.5/1.5,1,1));
    if(portrait) faceTransform.multiply(new THREE.Matrix4().makeRotationZ(-Math.PI/2));
  }

  function begin(face,view) {
    align(face);
    studioFromBook.copy(card.printedFace.matrixWorld).multiply(faceTransform.invert());
    bookFromStudio.copy(studioFromBook).invert();
    startProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      .multiply(studioFromBook).multiply(view.matrixWorld).multiplyScalar(1/camera.position.z);
    // Remove the initial roll before interpolating projections. Blending
    // perpendicular screen axes directly shrinks the sheet mid-turn.
    const m=startProjection.elements;
    startRoll=Math.atan2(m[1],m[0]*camera.aspect);
    startProjection.premultiply(screenRoll(-startRoll));
    shadowOffset.copy(card.printedFace.matrixWorld).invert().multiply(card.shadow.matrixWorld);
    pointer.set(0,0);
    lastTime=0;
  }

  function transition(view,progress) {
    // Allow room for the long edge to turn across a narrow viewport.
    const t=portrait ? 1-Math.pow(1-progress,2.4) : progress;
    const matrix=view.projectionMatrix.elements;
    for(let i=0;i<16;i++) matrix[i]=THREE.MathUtils.lerp(startProjection.elements[i],matrix[i],t);
    view.projectionMatrix.premultiply(screenRoll(startRoll*(1-progress)));
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
  }

  // Render the same embossed surface after the village tone mapping. Keep
  // its studio-space normals and eye vector while tracking the actual hinge.
  function drawOpening(face,view,open,dark) {
    // By the halfway point the printed side has turned away from the viewer.
    if(open>=.65)return;
    align(face);
    surface.matrix.multiplyMatrices(studioFromBook,faceTransform);
    surface.matrixWorldNeedsUpdate=true;
    surface.material.uniforms.illumination.value=1-.46*THREE.MathUtils.smoothstep(open,.04,.57);
    shade.material.uniforms.strength.value=1-dark;
    shade.visible=dark<1;
    shade.matrix.multiplyMatrices(surface.matrix,shadowOffset);
    shade.matrixWorldNeedsUpdate=true;
    movingCamera.projectionMatrix.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse)
      .multiply(bookFromStudio)
      .multiply(camera.matrixWorld);
    movingCamera.matrixWorld.copy(camera.matrixWorld);
    movingCamera.matrixWorldInverse.copy(camera.matrixWorldInverse);
    movingCamera.matrixWorldAutoUpdate=false;
    renderer.autoClear=false;
    renderer.clearDepth();
    renderer.render(overlay,movingCamera);
    renderer.autoClear=true;
  }

  return {resize,draw,hit,begin,transition,drawOpening,pointer};
}
