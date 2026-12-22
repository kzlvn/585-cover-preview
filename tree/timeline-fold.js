import * as THREE from 'three';
import {paperOutline} from './cover/card.js?v=4';

// One folded sheet. Only terrain follows the centre crease; moving cutouts stay rigid.
// The original tree hinge, two local Z folds and garland morphs are preserved.
export function createBookFold(scene,renderer,camera,recipientView=false){
 const rig=new THREE.Group();rig.name='BOOK • shared spine';scene.add(rig);
 const leaves=[new THREE.Group(),new THREE.Group()];leaves.forEach(p=>rig.add(p));
 const open={value:0},visible={value:0},matrix={value:new THREE.Matrix4()};
 const materials=new Map();
 function material(source,terrain=false,side=0,air=false){
  const key=source.uuid+':'+Number(terrain)+':'+side+':'+Number(air);
  if(materials.has(key))return materials.get(key);
  const mat=source.clone();mat.uniforms={...source.uniforms};
  mat.uniforms.uBookOpen=open;mat.uniforms.uBookVisible=visible;mat.uniforms.uBookMatrix=matrix;
  mat.uniforms.uBookSide={value:side};
  const declarations=`uniform float uBookOpen;uniform float uBookSide;uniform mat4 uBookMatrix;varying vec3 vCardPoint;
   vec3 foldBook(vec3 p){
    p.y-=.5;
    ${air?'return p;':''}
    ${terrain?'p.y*=mix(.001,1.,smoothstep(.35,.94,uBookOpen));':''}
    ${terrain?'':`float release=smoothstep(.12,.68,uBookOpen);p.y*=mix(.001,1.,release);p.z=mix(clamp(p.z,-4.65,4.65),p.z,release);p.x=mix(clamp(p.x,-6.35,6.35),p.x,release);`}

    float a=${terrain?'sign(p.x)':'mix(sign(p.x),uBookSide,release)'}*(1.-uBookOpen)*1.57079633;
    float c=cos(a),s=sin(a);p.xy=mat2(c,s,-s,c)*p.xy;
    vCardPoint=p;return (uBookMatrix*vec4(p,1.)).xyz;
   }`;
  mat.vertexShader=declarations+'\n'+mat.vertexShader;
  if(!air){
   mat.fragmentShader='uniform float uBookOpen;varying vec3 vCardPoint;\n'+mat.fragmentShader.replace(/void main\(\)\s*\{/,
    'void main(){float angle=(1.-uBookOpen)*1.57079633;float inside=cos(angle)*vCardPoint.y-sin(angle)*abs(vCardPoint.x);if(inside<-.018)discard;if(uBookOpen<.985&&(abs(vCardPoint.z)>4.88||abs(vCardPoint.x)>6.48))discard;');
  }


  mat.vertexShader=mat.vertexShader.replace(/gl_Position\s*=\s*projectionMatrix\s*\*\s*modelViewMatrix\s*\*\s*vec4\((transformed|position),\s*1\.\s*\);/g,
   (_,p)=>`gl_Position=projectionMatrix*viewMatrix*vec4(foldBook((modelMatrix*vec4(${p},1.)).xyz),1.);`);
  mat.needsUpdate=true;materials.set(key,mat);return mat;
 }
 function surface(root){
  root.traverse(o=>{
   if(!o.isMesh||o.userData.removedBookBase)return;
   const terrain=!!o.userData.bookTerrain;
   let ancestor=o,owner;
   while(ancestor){if(ancestor.userData.sourceName)owner=ancestor;ancestor=ancestor.parent;}
   const central=!owner||/^(TREE POPUP|BRIDGE POPUP)|Tree crown star/.test(owner.userData.sourceName);
   const air=!!owner&&/^(SKY DROP |GIFT DROP |ENVELOPE DROP )/.test(owner.userData.sourceName)||/TREE • supplied luminous gold star|TREE • warm star halo/.test(o.name);
   const side=central?0:Math.sign(owner.getWorldPosition(new THREE.Vector3()).x);
   o.material=Array.isArray(o.material)?o.material.map(m=>material(m,terrain,side,air)):material(o.material,terrain,side,air);
  });
 }

 // A softbox environment is used only by the folded stock.
 const studio=new THREE.Scene();studio.background=new THREE.Color('#b7ada0');
 for(const [position,scale,intensity] of [[[2,7,4],[9,8],3],[[-8,4,-3],[6,10],1.5],[[3,-4,-8],[10,5],2]]){
  const soft=new THREE.Mesh(new THREE.PlaneGeometry(...scale),new THREE.MeshBasicMaterial({color:new THREE.Color().setScalar(intensity)}));
  soft.position.fromArray(position);soft.lookAt(0,0,0);studio.add(soft);
 }
 const pmrem=new THREE.PMREMGenerator(renderer),environment=pmrem.fromScene(studio,.025).texture;pmrem.dispose();
 studio.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});
 const stock=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.88,emissive:'#fff6e8',emissiveIntensity:.13,metalness:.015,envMap:environment,envMapIntensity:.4});
 const inner=new THREE.MeshStandardMaterial({color:'#414a4d',roughness:.92,envMap:environment,envMapIntensity:.4});
 // Fine paper fibres and mottling, generated locally at the material scale.
 const paperCanvas=document.createElement('canvas');paperCanvas.width=paperCanvas.height=512;
 const ctx=paperCanvas.getContext('2d'),pixels=ctx.createImageData(512,512);let seed=271828;
 for(let y=0;y<512;y++)for(let x=0;x<512;x++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const grain=243+(seed>>>29)+3*Math.sin(x*.043+Math.sin(y*.025)*2)+2*Math.sin(y*.061+x*.017);const i=(y*512+x)*4;pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=grain;pixels.data[i+3]=255;}
 ctx.putImageData(pixels,0,0);
 for(let i=0;i<15000;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const x=seed%512;seed=(Math.imul(seed,1664525)+1013904223)>>>0;const y=seed%512;ctx.strokeStyle=i%2?'rgba(138,127,108,.075)':'rgba(255,255,255,.25)';ctx.lineWidth=.35;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+2+(i%5),y+(i%3-1)*.7);ctx.stroke();}
 const grainMap=new THREE.CanvasTexture(paperCanvas);grainMap.wrapS=grainMap.wrapT=THREE.RepeatWrapping;grainMap.repeat.set(.55,.5);stock.map=grainMap;
 stock.bumpMap=grainMap;stock.bumpScale=.055;stock.roughnessMap=grainMap;
 inner.bumpMap=grainMap;inner.bumpScale=.02;
 const edge=new THREE.MeshStandardMaterial({color:'#343c40',roughness:.9,envMap:environment});
 const ambient=new THREE.HemisphereLight('#fff2d7','#4f514e',.85);scene.add(ambient);
 const key=new THREE.DirectionalLight('#fff2d9',1.7);key.position.set(-3,3,12);scene.add(key);
 const rim=new THREE.DirectionalLight('#e0e8ef',.6);rim.position.set(6,4,-8);scene.add(rim);

 // One sheet folded once: two thin halves, with no boards or page stack.
 const width=6.5,depth=9.8,thickness=.012,stockOffset=-.02;
 const coverFace=new THREE.Group();
 coverFace.name='CARD • front print anchor';
 coverFace.scale.setScalar(width);
 coverFace.rotation.set(Math.PI/2,0,Math.PI/2);
 coverFace.position.set(-width/2,stockOffset-thickness/2-.0012,0);
 const panels=leaves.map((leaf,i)=>{
  leaf.name=i?'CARD • back half':'CARD • front half';
  const panel=new THREE.Mesh(undefined,[stock,edge,inner]);
  panel.position.set((i?1:-1)*width/2,stockOffset,0);
  leaf.add(panel);
  return panel;
 });
 let currentExtent;
 function setCornerExtent(extent=.15/width){
  if(currentExtent===extent)return;
  currentExtent=extent;
  const shape=paperOutline(width,depth,width*extent);
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:thickness,steps:1,bevelEnabled:true,bevelSegments:3,bevelSize:.001,bevelThickness:.001,curveSegments:16});
  geometry.rotateX(-Math.PI/2);
  geometry.translate(0,-thickness/2,0);
  const normals=geometry.attributes.normal;
  const facesByMaterial=[[],[],[]];
  for(let v=0;v<normals.count;v+=3){
   const normalY=normals.getY(v);
   facesByMaterial[normalY>.5?2:normalY<-.5?0:1].push(v,v+1,v+2);
  }
  geometry.setIndex(facesByMaterial.flat());
  geometry.clearGroups();
  let first=0;
  facesByMaterial.forEach((faces,material)=>{
   geometry.addGroup(first,faces.length,material);
   first+=faces.length;
  });
  const previous=new Set(panels.map(panel=>panel.geometry));
  for(const panel of panels)panel.geometry=geometry;
  for(const old of previous)old.dispose();
 }
 leaves[0].add(coverFace);
 // Ground contact is deliberately independent of the opening leaves.
 const shadowUniforms={uOpen:open,uDark:{value:0}};
 const shadow=new THREE.Mesh(new THREE.PlaneGeometry(25,19),new THREE.ShaderMaterial({uniforms:shadowUniforms,transparent:true,depthWrite:false,
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform float uOpen;uniform float uDark;varying vec2 vUv;void main(){vec2 p=(vUv-.5)*2.;p.x/=.85;p.y/=mix(.22,.8,uOpen);float d=dot(p,p*vec2(1.,2.));float a=(exp(-d*3.)*.48+exp(-d*18.)*.34)*(1.-uDark);gl_FragColor=vec4(.075,.055,.035,a);}'
 }));shadow.rotation.x=-Math.PI/2;shadow.position.y=-.3;scene.add(shadow);
 const warmBackground=new THREE.Color('#bcb6ab'),nightBackground=new THREE.Color('#040a10'),background=new THREE.Color();
 scene.background=background;
 const backdropUniform={value:0};
 const backdrop=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:{uDark:backdropUniform},depthWrite:false,depthTest:false,
 vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}',
 fragmentShader:`uniform float uDark;varying vec2 vUv;void main(){vec2 p=(vUv-vec2(.46,.67))*vec2(.85,1.);float glow=exp(-dot(p,p)*5.5);vec3 warm=mix(vec3(.22,.125,.075),vec3(.94,.78,.57),glow);vec3 night=vec3(.0012,.003,.0052);gl_FragColor=vec4(mix(warm,night,uDark),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 ${recipientView ? 'gl_FragColor.rgb=mix(vec3(.91,.855,.8),gl_FragColor.rgb,uDark);' : ''}
 }` }));backdrop.frustumCulled=false;backdrop.renderOrder=-10000;scene.add(backdrop);

 return {rig,surface,material,coverFace,setCornerExtent,
  update(amount,yaw,pitch=0,show=false,warm=0,dark=0,roll=0){
   open.value=amount;backdropUniform.value=dark;shadowUniforms.uDark.value=dark;document.documentElement.style.setProperty('--intro-alpha',String(1-dark));visible.value=show?1:0;shadow.position.y=.62*(1-amount)-.05;
   ambient.intensity=THREE.MathUtils.lerp(1.2,.18,amount);key.intensity=THREE.MathUtils.lerp(2.5,.22,amount);rim.intensity=THREE.MathUtils.lerp(.6,.12,amount);
   stock.envMapIntensity=THREE.MathUtils.lerp(.4,.08,amount);inner.color.set('#414a4d').lerp(new THREE.Color('#969990'),warm);inner.envMapIntensity=.01;edge.color.copy(inner.color).multiplyScalar(.8);edge.envMapIntensity=.01;
   // Camera framing owns the pullback. Keep the sheet at its physical size.
   rig.scale.setScalar(1+Math.abs(roll)*.6);
   rig.position.y=(1-amount)*.65;rig.rotation.set(pitch,yaw,0,'XYZ');rig.updateMatrixWorld(true);matrix.value.copy(rig.matrixWorld);
   leaves[0].rotation.z=-(1-amount)*1.57079633;leaves[1].rotation.z=(1-amount)*1.57079633;

   background.copy(warmBackground).lerp(nightBackground,THREE.MathUtils.clamp(dark,0,1));
   document.documentElement.style.setProperty('--book-bg',background.getStyle());
  },
  hit(raycaster){return raycaster.intersectObjects(leaves,true).length>0;}
 };
}

// Split triangles at the real centre fold so wide terrain sheets do not bridge it.
export function splitSpine(mesh){
 const geometry=mesh.geometry;if(geometry.morphAttributes.position?.length)return;
 const pos=geometry.attributes.position,m=mesh.matrixWorld.elements;
 let min=Infinity,max=-Infinity;
 const worldX=i=>m[0]*pos.getX(i)+m[4]*pos.getY(i)+m[8]*pos.getZ(i)+m[12];
 for(let i=0;i<pos.count;i++){const x=worldX(i);min=Math.min(min,x);max=Math.max(max,x);}
 if(min>=-1e-5||max<=1e-5)return;
 const attrs=Object.entries(geometry.attributes),out=Object.fromEntries(attrs.map(([name])=>[name,[]]));
 const indices=geometry.index,triangles=indices?indices.count:pos.count;
 const read=i=>({x:worldX(i),data:attrs.map(([,a])=>Array.from({length:a.itemSize},(_,j)=>a.array[i*a.itemSize+j]))});
 const interp=(a,b,t)=>({x:0,data:a.data.map((v,k)=>v.map((x,j)=>x+(b.data[k][j]-x)*t))});
 const emit=poly=>{for(let j=1;j<poly.length-1;j++)for(const v of [poly[0],poly[j],poly[j+1]])attrs.forEach(([name],k)=>out[name].push(...v.data[k]));};
 for(let i=0;i<triangles;i+=3){
  const tri=[0,1,2].map(k=>read(indices?indices.getX(i+k):i+k));
  if(tri.every(v=>v.x>=0)||tri.every(v=>v.x<=0)){emit(tri);continue;}
  for(const side of [-1,1]){
   const poly=[];for(let k=0;k<3;k++){
    const a=tri[k],b=tri[(k+1)%3],inside=a.x*side>=0,next=b.x*side>=0;
    if(inside)poly.push(a);if(inside!==next)poly.push(interp(a,b,a.x/(a.x-b.x)));
   }if(poly.length>2)emit(poly);
  }
 }
 const replacement=new THREE.BufferGeometry();attrs.forEach(([name,a])=>replacement.setAttribute(name,new THREE.Float32BufferAttribute(out[name],a.itemSize)));
 mesh.geometry=replacement;
}
