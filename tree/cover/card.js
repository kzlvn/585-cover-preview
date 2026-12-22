import * as THREE from 'three';
import {makePrint, cottonGrain, dieWidth, printScale, getDieData} from './print.js';

const vertexShader = `
  varying vec2 vUV;
  varying vec3 vEye;
  uniform vec2 dimensions;
  uniform float dieScale;
  uniform sampler2D dieSlopes;
  uniform bool printed;
  void main() {
    vUV = uv;
    vec3 surface = position;
    if (printed) {
      vec2 dieUV = (uv - .5) * dimensions * dieScale + .5;
      surface.z += texture2D(dieSlopes, dieUV).b * .004;
    }
    vec4 p = modelViewMatrix * vec4(surface, 1.);
    vEye = -p.xyz;
    gl_Position = projectionMatrix * p;
  }
`;

// These studio colours are specified in display space. Use the same lighting
// for the fibre relief and the foil so highlights respond to the viewing angle.
const fragmentShader = `
  uniform sampler2D grain, stamp, dieSlopes;
  uniform bool printed;
  uniform vec2 dimensions;
  uniform mat3 normalMatrix;
  uniform float dieScale, textureStrength, illumination, cornerExtent;
  uniform bool blindLattice;
  varying vec2 vUV;
  varying vec3 vEye;

  float relief(vec2 uv) {
    vec3 ink = texture2D(stamp, uv).rgb;
    return ink.g * (blindLattice ? -.205 : .26) + ink.r * .55;
  }
  float band(float n, float centre, float width) {
    return exp(-pow(abs((n-centre)/width),2.));
  }
  void main() {
    vec2 p = (vUV-.5)*dimensions;
    // Match the cubic superellipse of the paper edge on both printed faces.
    vec2 corner = max(vec2(0.),abs(p)-dimensions*.5+cornerExtent);
    if (dot(corner*corner,corner) > cornerExtent*cornerExtent*cornerExtent) discard;
    vec2 q = p*3.35;
    vec3 ink = printed ? texture2D(stamp,vUV).rgb : vec3(0.);
    float fleck = texture2D(grain,q).r-.5;
    float fibre = texture2D(grain,q*.47).r-.5;
    vec3 fine = texture2D(grain,p*1.14).rgb-.5;
    vec3 fibres = texture2D(grain,p*vec2(.48,.64)).rgb-.5;
    vec3 pulp = texture2D(grain,p*.216).rgb-.5;
    vec2 slope = fine.gb*.161 + fibres.gb*.093 + pulp.gb*.029;
    vec2 stepUV = 1. / (dimensions*${printScale}.);
    // Measure both sides of the groove even when the paper is foreshortened.
    if (blindLattice) stepUV = max(stepUV*1.35, fwidth(vUV)*.56);
    vec2 dx = vec2(stepUV.x,0.), dy = vec2(0.,stepUV.y);
    vec2 bevel = vec2(0.);
    if (printed) {
      vec3 die = texture2D(dieSlopes,p*dieScale+.5).rgb;
      if (die.b > 0.) {
        bevel = die.rg;
      } else {
        bevel = vec2(relief(vUV-dx)-relief(vUV+dx),relief(vUV-dy)-relief(vUV+dy));
      }
    }
    vec3 plane = normalize(normalMatrix * vec3(0.,0.,1.));
    vec3 light = normalize(vec3(-.72,.88,.62));
    vec3 normal = normalize(normalMatrix * vec3(bevel*1.35,1.));
    float sculpt = dot(normal-plane, light);
    float diffuse = dot(plane,light);
    vec3 cotton = normalize(normalMatrix * vec3(slope,1.));
    float tooth = dot(cotton-plane,light)*.83
                + fine.r*.048 + fibres.r*.030 + pulp.r*.014;
    if (blindLattice) tooth *= 1. - .68*ink.g;
    float face = .894 + diffuse*.083 + dot(p,vec2(-.032,.044)) + tooth*textureStrength;
    float paperRelief = sculpt*.54 - ink.g*.021;
    if (blindLattice && printed && ink.r == 0.) {
      vec3 rake = normalize(vec3(-.32,1.,.57));
      float edge = dot(normal-plane, rake);
      float grazing = 1. - clamp(dot(plane,rake),0.,1.);
      // The pressed floor traps light. Compressed fibres on the opposite
      // lip pick up a narrow sheen as the sheet turns under the softbox.
      vec3 halfVector = normalize(rake+normalize(vEye));
      float sheen = pow(max(dot(normal,halfVector),0.),24.);
      float flatSheen = pow(max(dot(plane,halfVector),0.),24.);
      paperRelief = edge*(.44+.27*grazing) - ink.g*(.023+.014*grazing)
                    + .12*max(sheen-flatSheen,0.);
    }
    vec3 paper = vec3(1.,.996,.984)*face + paperRelief;
    float recess = max(0.,texture2D(stamp,vUV+vec2(-.002,.003)/dimensions).r-ink.r);
    if (printed) paper -= recess*.21;

    vec3 result = paper;
    if (ink.r > .002) {
      float patina = texture2D(grain,q*.085).r-.5;
      vec2 ripple = vec2(sin(p.x*46.+p.y*6.), cos(p.y*37.-p.x*8.))*.019;
      vec3 goldNormal = normalize(normalMatrix * vec3(bevel*.64+ripple+p*.44+patina*.035,1.));
      vec3 reflection = reflect(-normalize(vEye), goldNormal);
      float u = reflection.x*.86 + reflection.y*.48 + p.x*.32;
      float v = reflection.y*.9 - reflection.x*.42;
      float value = .45 + .22*sin(u*12.+.8) + .13*cos(v*22.) + .085*cos(26.*u+v*5.);
      value += .6*band(u,-.19,.084) + .38*band(u,.42,.13) + .4*band(v,.34,.06);
      value += .28*sculpt + fleck*.10 + fibre*.058;
      vec3 foil = mix(vec3(.32,.155,.035),vec3(.89,.625,.245),smoothstep(-.05,.60,value));
      foil = mix(foil,vec3(1.,.94,.72),smoothstep(.52,1.2,value));
      foil += .125*band(u,-.18,.026);
      result = mix(paper,foil,smoothstep(.04,.95,ink.r));
    }
    gl_FragColor = vec4(result*illumination,1.);
  }
`;

function createCoverPrint(portrait, variant) {
  const grain = new THREE.CanvasTexture(cottonGrain());
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  // The two blind finishes share a die. Raised uses the original positive relief.
  const {canvas, dieScale} = makePrint(portrait,variant === 'raised' ? 'blind' : variant);
  const stamp = new THREE.CanvasTexture(canvas);
  const dieSlopes = new THREE.DataTexture(getDieData(),dieWidth,dieWidth,THREE.RGBAFormat,THREE.HalfFloatType);
  dieSlopes.flipY = true;
  dieSlopes.minFilter = dieSlopes.magFilter = THREE.LinearFilter;
  dieSlopes.needsUpdate = true;
  return {
    grain:{value:grain}, stamp:{value:stamp}, dieSlopes:{value:dieSlopes},
    dieScale:{value:dieScale}, textureStrength:{value:variant === 'minimal' ? 1.12 : 1},
    blindLattice:{value:variant === 'blind'}
  };
}

function createCoverFace(print, width, height, printed) {
  const segments = printed ? 192 : 1;
  const geometry = new THREE.PlaneGeometry(width,height,segments,segments);
  const material = new THREE.ShaderMaterial({
    vertexShader,fragmentShader,
    uniforms:{
      ...print, illumination:{value:1}, printed:{value:printed},
      dimensions:{value:new THREE.Vector2(width,height)}
    }
  });
  return new THREE.Mesh(geometry,material);
}

export function paperOutline(width,height,extent) {
  const outline=new THREE.Shape();
  for(let corner=0;corner<4;corner++){
    const sx=corner===0 || corner===3 ? 1 : -1;
    const sy=corner<2 ? 1 : -1;
    for(let i=0;i<=12;i++){
      const angle=(corner+i/12)*Math.PI/2;
      // Match the printed face's |x|³ + |y|³ = extent³ clip on both leaves.
      const dx=Math.cos(angle),dy=Math.sin(angle);
      const radius=extent/Math.cbrt(Math.abs(dx)**3+Math.abs(dy)**3);
      const x=sx*(width/2-extent)+radius*dx;
      const y=sy*(height/2-extent)+radius*dy;
      if(corner===0 && i===0)outline.moveTo(x,y);
      else outline.lineTo(x,y);
    }
  }
  outline.closePath();
  return outline;
}

function paperSlab(width,height,extent) {
  const outline=paperOutline(width,height,extent);
  const slab = new THREE.ExtrudeGeometry(outline,{
    depth:.0026, bevelSegments:3, bevelSize:.0004, bevelThickness:.00035, curveSegments:5
  });
  slab.translate(0,0,-.0013);
  return slab;
}

function sheet(width, height, print, printed) {
  const panel=new THREE.Group();
  const slab=paperSlab(width,height,print.cornerExtent.value);
  const edge = new THREE.MeshStandardMaterial({color:0xfffdf7,emissive:0x706e68,roughness:.9});
  panel.userData.stock=new THREE.Mesh(slab,edge);
  panel.add(panel.userData.stock);
  for (const front of [true,false]) {
    const face = createCoverFace(print,width,height,printed && front);
    face.position.z = front ? .0018 : -.0018;
    if (!front) face.rotation.y = Math.PI;
    if (printed && front) panel.userData.printedFace=face;
    panel.add(face);
  }
  return panel;
}

export function createWhiteCard(scene,portrait,variant,extent=.006) {
  const width=portrait?1:1.5, height=portrait?1.5:1;
  const rig = new THREE.Group();
  const print = createCoverPrint(portrait,variant);
  print.cornerExtent={value:extent};
  const base = sheet(width,height,print,false);
  const front = sheet(width,height,print,true);
  const hinge = new THREE.Group();
  const half = portrait ? width/2 : height/2;
  const axis = portrait ? 'x' : 'y';
  hinge.position[axis] = -half;
  front.position[axis] = half;
  front.position.z = .00205;
  base.position.z = -.00205;
  hinge.add(front);
  rig.add(base,hinge);
  scene.add(rig);
  const shape = new THREE.Vector2(width,height);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5,5),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{shape:{value:shape},strength:{value:1},cornerExtent:print.cornerExtent},
    vertexShader:`varying vec2 p;
      void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform vec2 shape;uniform float strength,cornerExtent;
      varying vec2 p;
      float shade(vec2 pos,float softness){
        vec2 delta=abs(pos)-shape*.5+cornerExtent;
        vec2 q=max(delta,vec2(0.));
        float d=pow(dot(q*q,q),1./3.)+min(max(delta.x,delta.y),0.)-cornerExtent;
        return 1.-smoothstep(-softness,softness*1.65,d);
      }
      void main(){
        float ambient=shade(p-vec2(.022,-.041),.095);
        float contact=shade(p-vec2(.004,-.007),.013);
        gl_FragColor=vec4(.125,.091,.058,strength*(.245*ambient+.235*contact));
      }`
  }));
  shadow.position.z=-.006;
  rig.add(shadow);

  function setCornerExtent(value) {
    if(print.cornerExtent.value===value)return;
    print.cornerExtent.value=value;
    for(const panel of [front,base]){
      const stock=panel.userData.stock;
      stock.geometry.dispose();
      stock.geometry=paperSlab(width,height,value);
    }
  }

  function pose(open, yaw, pitch, scale) {
    rig.scale.setScalar(scale);
    rig.rotation.set(pitch, yaw, (portrait ? -.055 : .069)*(1-open));
    rig.position[axis]=half*open*scale;
    hinge.rotation[portrait?'y':'x']=(portrait?-1:1)*open*Math.PI;
    shape.set(width,height);
    shape[axis]+=open*half*2;
    shadow.position[axis]=-half*open;
    rig.updateMatrixWorld(true);
  }
  function dispose() {
    scene.remove(rig);
    print.grain.value.dispose();
    print.stamp.value.dispose();
    print.dieSlopes.value.dispose();
    rig.traverse(object=>{
      if(object.isMesh){object.material.dispose();object.geometry.dispose();}
    });
  }
  return {pose,dispose,setCornerExtent,rig,front,base,shadow,printedFace:front.userData.printedFace};
}

export function createStudio() {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#fff7ed','#967e61',1.45));
  const key = new THREE.DirectionalLight('#fff8eb',2);
  key.position.set(-2,3,3);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(26,1,1,10);
  camera.position.z = 5;
  camera.updateMatrixWorld();
  return {scene,camera};
}

export function coverScale(camera,portrait) {
  const span=2*camera.position.z*Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
  return span*(portrait ? Math.min(.81*camera.aspect,.72/1.5) : Math.min(.73*camera.aspect/1.5,.69));
}
