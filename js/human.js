// Realistic people: Microsoft Rocketbox avatars (MIT, see models/crew/LICENSE.md) with real motion capture.
// Upper and lower body run separate clips, so a salesman can sit and talk with his hands. Faces blink, form
// words, show mood, and the head turns to look at you. Until a model has loaded, the simple body stands in.
import {clone} from "https://cdn.jsdelivr.net/npm/three@0.158.0/examples/jsm/utils/SkeletonUtils.js";
import {GLTFLoader} from "https://cdn.jsdelivr.net/npm/three@0.158.0/examples/jsm/loaders/GLTFLoader.js";
const DIR="models/crew/",loader=new GLTFLoader(),made={},live=new Set();
const small=matchMedia("(pointer:coarse)").matches;   // phones get half-size textures
const H={ready:true,failed:{}},MIG={id:"miguel",body:"riccardo",scale:1.05,walk:"m_walk_cool_01",talk:"m_gestic_talk_self_assured_01",habit:"m_sit_table_idle_neutral_01",smile:.3};
// Miguel: his own head, beard and tie on the white-shirt body. "Mini 0", "Mini 1"… are the pint-sized copies.
const o_=n=>n==="Miguel"?MIG:/^Mini /.test(n)?MINI:CREWP[n].human,MINI={...MIG,scale:.55,walk:"m_walk_fast_01",talk:"m_gestic_talk_excited_01",bigHead:1.45};
async function unpack(url){const r=await fetch(url);if(!r.ok)throw new Error(url+" "+r.status);const s=atob((await r.text()).trim()),a=new Uint8Array(s.length);for(let i=0;i<a.length;i++)a[i]=s.charCodeAt(i);
  return new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()}

// ---------- motion ----------
let movesP;const LOWER=/Pelvis|Spine$|Thigh|Calf|Foot|Toe/;   // the thighs hang off the first spine bone in this rig
function moves(){return movesP||(movesP=unpack(DIR+"moves.txt").then(buf=>{
  const n=new DataView(buf).getUint32(0,true),h=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n))),W=3+h.bones.length*4,out={};let at=4+n;
  h.clips.forEach(c=>{const d=new Int16Array(buf.slice(at,at+c.f*W*2)),v=new Float32Array(c.f*W);at+=c.f*W*2;   // columns of frame-to-frame deltas
    for(let k=0;k<W;k++){let s=0;for(let f=0;f<c.f;f++){s+=d[k*c.f+f];v[f*W+k]=s}}
    out[c.n]={c,v,W}});
  return{bones:h.bones,clips:out}}))}
const Q=new THREE.Quaternion(),Q2=new THREE.Quaternion(),V=new THREE.Vector3(),M=new THREE.Matrix4();
const Q3=new THREE.Quaternion(),hips=(v,o,q)=>q.set(v[o+3],v[o+4],v[o+5],v[o+6]).normalize().multiply(Q3.set(v[o+7],v[o+8],v[o+9],v[o+10]).normalize());   // pelvis and first spine bone together
// Build a three.js clip for one person: bone turns copy straight over, hips are scaled to their leg length.
function clip(p,mv,name,part){
  const key=name+part;if(p.clips[key])return p.clips[key];
  const {c,v,W}=mv.clips[name],times=new Float32Array(c.f);for(let f=0;f<c.f;f++)times[f]=f/c.r;const tr=[];
  let sit=null;if(part==="us"){const s=mv.clips[p.o.f?"f_sit_table_idle_neutral_01":"m_sit_table_idle_neutral_01"].v;sit=hips(s,0,new THREE.Quaternion()).invert()}
  mv.bones.forEach((b,i)=>{if(LOWER.test(b)!==(part==="lo")||!p.bone[b])return;const q=new Float32Array(c.f*4),pel=/Pelvis/.test(b),fix=sit&&b==="Bip01_Spine1";
    for(let f=0;f<c.f;f++){const o=f*W+3+i*4;Q.set(v[o],v[o+1],v[o+2],v[o+3]).normalize();if(pel)Q.premultiply(p.rootQi);if(fix)Q.premultiply(hips(v,f*W,Q2)).premultiply(sit);Q.toArray(q,f*4)}
    tr.push(new THREE.QuaternionKeyframeTrack(b+".quaternion",times,q));
    if(pel){const a=new Float32Array(c.f*3);for(let f=0;f<c.f;f++)V.set(v[f*W]/1e4*p.leg,v[f*W+1]/1e4*p.leg+p.lift,v[f*W+2]/1e4*p.leg).applyMatrix4(p.rootMi).toArray(a,f*3);tr.push(new THREE.VectorKeyframeTrack(b+".position",times,a))}});
  return p.clips[key]=new THREE.AnimationClip(key,(c.f-1)/c.r,tr)}
function play(p,part,name,speed,seated){
  const L=p.layer[part],take=part==="up"&&seated&&!/sit/.test(name)?"us":part;if(L.name===name&&L.take===take){if(L.act&&speed)L.act.timeScale=speed;return}
  const a=p.mixer.clipAction(clip(p,p.mv,name,take)),first=!L.act;a.enabled=true;a.reset();
  const o=p.layer[part==="lo"?"up":"lo"];if(o.name===name&&o.act)a.time=o.act.time;else if(!/walk/.test(name)&&part==="lo")a.time=Math.random()*a.getClip().duration;   // both halves of one take stay in step
  a.timeScale=speed||1;a.play();if(!first){a.fadeIn(.3);L.act.fadeOut(.3)}L.act=a;L.name=name;L.take=take}

// ---------- looks ----------
const texs={};function tex(name,k,srgb){const key=name+k;return texs[key]||(texs[key]=load(name,k,srgb).catch(e=>{delete texs[key];throw e}))}
// The artifact host takes few files, so customers are packed there: one <id>.pack.txt per person (tools/people/packs.py)
const packs={};let packed=false;
const packOf=name=>packs[name]||(packs[name]=fetch(DIR+name+".pack.txt").then(r=>{if(!r.ok)throw new Error("pack "+r.status);return r.json()}).catch(e=>{delete packs[name];throw e}));
function pic(name,k){const from=q=>{if(!q[k])throw new Error(k+" missing");packed=true;setTimeout(()=>{delete packs[name]},20000);return new Blob([Uint8Array.from(atob(q[k]),c=>c.charCodeAt(0))],{type:"image/webp"})};
  if(packed&&/people/.test(name))return packOf(name).then(from);
  return fetch(DIR+name+"-"+k+".webp").then(r=>{if(!r.ok)throw new Error(k+" "+r.status);return r.blob()}).catch(e=>{if(!/people/.test(name))throw e;return packOf(name).then(from,()=>{throw e})})}
function load(name,k,srgb){return new Promise((res,rej)=>{pic(name,k).then(async b=>{let i=await createImageBitmap(b,{premultiplyAlpha:"none",colorSpaceConversion:"none"});
  const cap=/people/.test(name)?(k==="head"?1024:512):1024;if(small&&i.width>cap){const j=await createImageBitmap(i,{resizeWidth:cap,resizeHeight:Math.round(cap*i.height/i.width),resizeQuality:"high",premultiplyAlpha:"none"});i.close();i=j}
  const t=new THREE.Texture(i);t.flipY=false;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;res(t)}).catch(rej)})}
// Skin lets a little light through: the edge of a shadow on a face glows red instead of going straight to grey.
function skin(m){m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace("#include <lights_physical_pars_fragment>",
  THREE.ShaderChunk.lights_physical_pars_fragment.replace("vec3 irradiance = dotNL * directLight.color;",
  "vec3 sw=vec3(.2,.1,.07);float rawNL=dot(geometryNormal,directLight.direction);vec3 irradiance = clamp((vec3(rawNL)+sw)/(1.+sw),0.,1.) * directLight.color;").replace("directSpecular += irradiance *","directSpecular += dotNL * directLight.color *"))};m.customProgramCacheKey=()=>"skin"}
// A beard of real strands: the skin patch is stacked in thin layers and each layer keeps only the hairs that reach it.
// Vertex colour carries the length (red) and how full it is (green); hairs grow out, then hang.
function beard(x,env){
  const N=small?18:36,g=x.geometry,n=g.attributes.position.count,out=new THREE.BufferGeometry(),rep=a=>{const A=new a.array.constructor(a.array.length*N);for(let i=0;i<N;i++)A.set(a.array,i*a.array.length);return new THREE.BufferAttribute(A,a.itemSize,a.normalized)};
  const flat=a=>{if(!a.isInterleavedBufferAttribute)return a;const A=new Float32Array(a.count*a.itemSize);for(let i=0;i<a.count;i++)for(let k=0;k<a.itemSize;k++)A[i*a.itemSize+k]=a.getComponent(i,k);return new THREE.BufferAttribute(A,a.itemSize)};
  for(const k of["position","normal","uv","skinIndex","skinWeight","color"])out.setAttribute(k,rep(flat(g.attributes[k])));
  const sh=new Float32Array(n*N),ix=new Uint32Array(g.index.count*N);for(let i=0;i<N;i++){sh.fill((i+.5)/N,i*n,(i+1)*n);for(let k=0;k<g.index.count;k++)ix[i*g.index.count+k]=g.index.array[k]+i*n}
  out.setAttribute("shell",new THREE.BufferAttribute(sh,1));out.setIndex(new THREE.BufferAttribute(ix,1));
  if(g.morphAttributes.position){out.morphAttributes.position=g.morphAttributes.position.map(a=>rep(flat(a)));out.morphTargetsRelative=g.morphTargetsRelative}
  // which way is down, and how long is a metre, in the model's own space
  const at=b=>{const i=x.skeleton.bones.findIndex(q=>q.name===b);return new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(x.skeleton.boneInverses[i]).invert())};
  const wp=b=>x.skeleton.bones.find(q=>q.name===b).getWorldPosition(new THREE.Vector3()),a=at("Bip01_Pelvis"),b=at("Bip01_Head"),unit=a.distanceTo(b)/wp("Bip01_Pelvis").distanceTo(wp("Bip01_Head")),down=a.sub(b).normalize();
  const m=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.62,envMap:env,envMapIntensity:.12,side:THREE.DoubleSide});
  m.onBeforeCompile=s=>{s.uniforms.uDown={value:down};s.uniforms.uUnit={value:unit*.043};
    s.vertexShader="attribute float shell;attribute vec4 color;uniform vec3 uDown;uniform float uUnit;varying float vS;varying float vF;varying vec2 vB;\n"+s.vertexShader.replace("#include <skinning_vertex>",
      "float hl=pow(color.r,.62)*uUnit;vS=shell;vF=color.g;vB=uv;transformed+=normalize(objectNormal)*hl*shell*(1.-.3*shell)+uDown*hl*shell*shell*.5;\n#include <skinning_vertex>");
    s.fragmentShader="varying float vS;varying float vF;varying vec2 vB;float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}\nfloat n1(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}\n"+s.fragmentShader.replace("#include <color_fragment>",
      `vec2 q=vB*380.;q+=(vec2(n1(vB*46.),n1(vB*46.+9.))-.5)*7.*vS;   // locks lean together, so it curls instead of standing like a brush
       vec2 ce=floor(q),fr=fract(q)-.5;float a=h1(ce),b=h1(ce+7.7);fr+=(vec2(h1(ce+3.1),b)-.5)*.5;
       if(h1(ce+1.3)>smoothstep(.12,.8,vF))discard;float tall=mix(.62,1.,a)*smoothstep(0.,.5,vF);if(vS>tall||length(fr)>mix(.6,.26,vS/max(tall,.01)))discard;
       vec3 hc=mix(vec3(.032,.014,.009),vec3(.15,.062,.032),b*.75+.25*n1(vB*30.));diffuseColor.rgb=hc*mix(.28,1.25,vS);`)};
  m.customProgramCacheKey=()=>"beard";x.geometry=out;x.material=m;x.castShadow=false}
// Burgundy silk with little cream wheels, like the real one.
function tieTex(){const c=document.createElement("canvas");c.width=256;c.height=1408;const g=c.getContext("2d");g.fillStyle="#5e0f1c";g.fillRect(0,0,256,1408);
  for(let r=0,y=0;y<1430;y+=37,r++)for(let x=r%2?0:26;x<290;x+=51){g.strokeStyle="#c9a98a";g.lineWidth=1.8;g.beginPath();g.arc(x,y,17,0,7);g.stroke();g.lineWidth=1.3;g.beginPath();g.arc(x,y,8,0,7);g.stroke();g.lineWidth=1;for(let k=0;k<8;k++){const a=k*Math.PI/4;g.beginPath();g.moveTo(x+Math.cos(a)*3,y+Math.sin(a)*3);g.lineTo(x+Math.cos(a)*14,y+Math.sin(a)*14);g.stroke()}}
  g.globalAlpha=.07;g.strokeStyle="#fff";g.lineWidth=1;for(let k=-1408;k<256;k+=5){g.beginPath();g.moveTo(k,0);g.lineTo(k+1408,1408);g.stroke()}
  const t=new THREE.CanvasTexture(c);t.flipY=false;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;t.colorSpace=THREE.SRGBColorSpace;return t}
const extra={tie:env=>new THREE.MeshStandardMaterial({map:tieTex(),roughness:.5,envMap:env,envMapIntensity:.3,side:THREE.DoubleSide}),
  gold:env=>new THREE.MeshStandardMaterial({color:0xe0b04a,metalness:1,roughness:.24,envMap:env,envMapIntensity:1.2,side:THREE.DoubleSide}),
  frame:env=>new THREE.MeshStandardMaterial({color:0xf2f4f6,transparent:true,opacity:.5,roughness:.1,envMap:env,envMapIntensity:.9,depthWrite:false}),
  lens:env=>new THREE.MeshStandardMaterial({color:0xdfeaf0,transparent:true,opacity:.09,roughness:.03,envMap:env,envMapIntensity:1.2,depthWrite:false,side:THREE.DoubleSide})};extra.bracelet=extra.gold;
const protos={};   // one download per model; every customer who wears it gets a copy that shares the geometry
function proto(id){return protos[id]||(protos[id]=unpack(DIR+id+".txt").then(buf=>new Promise((a,b)=>loader.parse(buf,"",a,b))).then(g=>({scene:g.scene,clips:{}})).catch(e=>{delete protos[id];throw e}))}
async function build(name,env,o=o_(name)){
  const id=o.id,sk=o.skin||id;
  const [mv,P,...t]=await Promise.all([moves(),proto(id),tex(o.body||id,"body",1),tex(o.bodyN||o.body||id,"body-n"),tex(o.bodyN||o.body||id,"body-r"),tex(sk,"head",1),tex(id,"head-n"),tex(id,"head-r"),o.hair?tex(id,"hair",1):null]);
  const first=!P.used,root=o.cust?clone(P.scene):P.scene,p={name,o,mv,root,bone:{},clips:{},layer:{lo:{},up:{}},morph:{},faces:[],parts:{}};P.used=true;
  root.traverse(x=>{if(x.isBone)p.bone[x.name]=x;if(!x.isMesh)return;const part=(x.material.name||x.name).replace(/\W.*/,""),hd=part==="head",hr=part==="opacity",k=hd?3:0;
    p.parts[part]=x;x.frustumCulled=false;if(x.morphTargetDictionary)p.faces.push(x);if(part==="beard"){p.beard=x;return}if(extra[part]){x.material=extra[part](env);x.castShadow=part==="tie";x.receiveShadow=true;return}
    x.material=hr?new THREE.MeshStandardMaterial({map:t[6],alphaTest:.35,side:THREE.DoubleSide,roughness:.8,envMap:env,envMapIntensity:.06})
      :new THREE.MeshStandardMaterial({map:t[k],normalMap:t[k+1],roughnessMap:t[k+2],roughness:1,metalness:0,envMap:env,envMapIntensity:hd?.35:.25,color:hd?0xffffff:(o.cloth||0xffffff)});
    if(hd)skin(x.material);x.castShadow=x.receiveShadow=true});
  root.updateMatrixWorld(true);if(p.beard)beard(p.beard,env);const pel=p.bone.Bip01_Pelvis,par=pel.parent;
  p.rootMi=new THREE.Matrix4().copy(par.matrixWorld).invert();p.rootQi=par.getWorldQuaternion(new THREE.Quaternion()).invert();
  if(o.cust){for(const k in p.parts){const x=p.parts[k],i=x.skeleton.bones.findIndex(b=>b.name==="Bip01_Pelvis"),c=new THREE.Matrix4().copy(x.skeleton.boneInverses[i]).invert();x.boundingSphere=new THREE.Sphere(new THREE.Vector3().setFromMatrixPosition(c),1.6*faceFrame(p).unit);x.frustumCulled=true}}
  const y=b=>b.getWorldPosition(V).y,toe0=y(p.bone.Bip01_L_Toe0);p.leg=(y(pel)-toe0)/(o.f?.915:.9);p.lift=0;
  p.mixer=new THREE.AnimationMixer(root);
  // stand him on the floor: compare the toes in the idle take with the model's own rest pose
  const idle=o.f?"f_idle_neutral_01":"m_idle_neutral_01",a=p.mixer.clipAction(clip(p,mv,idle,"lo"));if(o.cust)p.clips={};a.play();p.mixer.update(0);root.updateMatrixWorld(true);
  p.lift=toe0-Math.min(y(p.bone.Bip01_L_Toe0),y(p.bone.Bip01_R_Toe0));p.mixer.stopAllAction();p.mixer.uncacheRoot(root);p.clips=o.cust?P.clips:{};p.mixer=new THREE.AnimationMixer(root);p.idle=idle;
  if(o.bigHead)p.bone.Bip01_Head.scale.setScalar(o.bigHead);if(o.cust)dress(p,env);p.blink=1+Math.random()*3;p.vis={};p.look={y:0,p:0};
  if(o.phone){const ph=new THREE.Mesh(new THREE.BoxGeometry(.15,.009,.072),new THREE.MeshStandardMaterial({color:0x0c0c10,roughness:.25,metalness:.3,envMap:env}));ph.scale.setScalar(100);p.phone=ph;ph.visible=false;p.bone.Bip01_R_Hand.add(ph);ph.position.set(...(o.phoneAt||[9.5,2.7,.4]));ph.rotation.set(...(o.phoneRot||[0,0,0]))}
  return p}

// ---------- customers ----------
// The flapping head: the skull is cut at the lips and hinged at the back of the neck. Two copies share one skeleton; the
// lower one drops everything above the cut, the upper one everything below it and swings open. Dark red caps, teeth and a
// tongue close the holes. Hats and glasses ride on the upper half.
const PEOPLE="../people/",free={},at_=(sk,n)=>{const i=sk.bones.findIndex(b=>b.name===n);return new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(sk.boneInverses[i]).invert())};
// A ruler laid on the face: origin at the lips, x to the side, y up, z out of the face, in metres.
function faceFrame(p){if(p.ff)return p.ff;const sk=p.parts.head.skeleton,A=n=>at_(sk,"Bip01_"+n),wp=n=>p.bone["Bip01_"+n].getWorldPosition(new THREE.Vector3());
  const unit=A("Pelvis").distanceTo(A("Head"))/wp("Pelvis").distanceTo(wp("Head")),mouth=A("LMouthCorner").add(A("RMouthCorner")).multiplyScalar(.5),eye=A("LEye").add(A("REye")).multiplyScalar(.5),side=A("LEye").sub(A("REye")).normalize();
  const up=A("Head").sub(A("Pelvis")).normalize();up.addScaledVector(side,-up.dot(side)).normalize();const fwd=new THREE.Vector3().crossVectors(side,up).normalize();if(fwd.dot(mouth.clone().sub(A("Head")))<0){fwd.negate();side.negate()}
  const F=new THREE.Matrix4().makeBasis(side.clone().multiplyScalar(unit),up.clone().multiplyScalar(unit),fwd.clone().multiplyScalar(unit)).setPosition(mouth),Fi=F.clone().invert();
  return p.ff={unit,F,Fi,up,fwd,side,mouth,eyeL:A("LEye").applyMatrix4(Fi),eyeR:A("REye").applyMatrix4(Fi),lip:A("MUpperLip").applyMatrix4(Fi)}}
const TILT=.1;   // the cut climbs a little towards the back of the neck
function measure(p){const P=protos[p.o.id+"#"]||(protos[p.o.id+"#"]=(()=>{const f=faceFrame(p),pts=[],a=p.parts.head.geometry.attributes.position,ix=p.parts.head.geometry.index,cut=[];for(let i=0;i<a.count;i++)pts.push(new THREE.Vector3().fromBufferAttribute(a,i).applyMatrix4(f.Fi));
    const d=v=>v.y+TILT*v.z;for(let i=0;i<ix.count;i+=3){const T=[0,1,2].map(k=>pts[ix.getX(i+k)]);for(let k=0;k<3;k++){const u=T[k],w=T[(k+1)%3],du=d(u),dw=d(w);if(du*dw<0){const q=u.clone().lerp(w,du/(du-dw));cut.push([q.x,q.z])}}}
    cut.sort((u,w)=>u[0]-w[0]||u[1]-w[1]);const half=L=>{const h=[];for(const c of L){while(h.length>1&&(h[h.length-1][0]-h[h.length-2][0])*(c[1]-h[h.length-2][1])-(h[h.length-1][1]-h[h.length-2][1])*(c[0]-h[h.length-2][0])<=0)h.pop();h.push(c)}h.pop();return h},hull=half(cut).concat(half(cut.slice().reverse()));
    const up=pts.filter(v=>v.y>.02),top=Math.max(...up.map(v=>v.y)),band=up.filter(v=>v.y>top-.09&&v.y<top-.05),brow=up.filter(v=>Math.abs(v.y-f.eyeL.y-.035)<.012);
    const mm=(L,k)=>[Math.min(...L.map(v=>v[k])),Math.max(...L.map(v=>v[k]))],bx=mm(band,"x"),bz=mm(band,"z"),ez=mm(brow,"z"),ex=mm(up.filter(v=>Math.abs(v.y-f.eyeL.y)<.012&&v.z<f.eyeL.z-.03&&v.z>f.eyeL.z-.07),"x");
    return{hull,back:Math.min(...hull.map(q=>q[1])),front:Math.max(...hull.map(q=>q[1])),top,w:(bx[1]-bx[0])/2,cx:(bx[0]+bx[1])/2,cz:(bz[0]+bz[1])/2,dz:(bz[1]-bz[0])/2,brow:ez[1],temple:Math.max(-ex[0],ex[1])}})());return P}
const MT={},SHARED=new Set();const mt=(k,f)=>{if(!MT[k])SHARED.add(MT[k]=f());return MT[k]};
function capGeo(hull,s){const sh=new THREE.Shape(hull.map(q=>new THREE.Vector2(q[0]*s,q[1]*s-(1-s)*.03))),g=new THREE.ShapeGeometry(sh);const a=g.attributes.position;for(let i=0;i<a.count;i++){const x=a.getX(i),z=a.getY(i);a.setXYZ(i,x,-TILT*z,z)}g.computeVertexNormals();return g}
function teethGeo(hull,dir){   // a row of teeth just inside the lips
  const zs=hull.map(q=>q[1]),zf=Math.max(...zs),bk=Math.min(...zs),g=[],c=(zf*.3+bk*.1);const R=a=>{let r=0;for(let i=0;i<hull.length;i++){const p=hull[i],q=hull[(i+1)%hull.length],dx=Math.sin(a),dz=Math.cos(a),ex=q[0]-p[0],ez=q[1]-p[1],D=dx*ez-dz*ex;if(Math.abs(D)<1e-9)continue;const t=((p[0])*ez-(p[1]-c)*ex)/D,u=((p[0])*dz-(p[1]-c)*dx)/D;if(t>0&&u>=0&&u<=1)r=Math.max(r,t)}return r};
  const m=new THREE.Matrix4(),pos=[],nor=[],idx=[];for(let i=-6;i<=6;i++){if(dir<0&&i===6)continue;const a=(i+(dir<0?.5:0))*.155,r=R(a)*.86,x=Math.sin(a)*r,z=c+Math.cos(a)*r,h=(Math.abs(i)<2?.0125:.0105),b=new THREE.BoxGeometry(.0098,h,.006,1,1,1);b.applyMatrix4(m.makeRotationY(a));b.translate(x,-TILT*z+dir*h*.45,z);const o=pos.length/3;pos.push(...b.attributes.position.array);nor.push(...b.attributes.normal.array);b.index.array.forEach(k=>idx.push(k+o))}
  const o=new THREE.BufferGeometry();o.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));o.setAttribute("normal",new THREE.Float32BufferAttribute(nor,3));o.setIndex(idx);return o}
const LOWHAT={cap:.06,tinfoil:.05,bandana:.07,fedora:.045,beret:.03};   // hair above this line is tucked under the hat
function cutMat(src,p,top,hide){const m=src.clone(),old=src.onBeforeCompile,k0=src.customProgramCacheKey?src.customProgramCacheKey():"";
  m.onBeforeCompile=(s,r)=>{old.call(m,s,r);Object.assign(s.uniforms,p.fu,{uCT:{value:hide},uFU:{value:faceFrame(p).up.clone().divideScalar(faceFrame(p).unit)}});
    s.vertexShader="uniform vec3 uCP,uCN,uCH,uCX;uniform float uCA;uniform vec3 uFU;varying float vCut;varying float vTop;\nvec3 lid(vec3 v){float c=cos(uCA),s=sin(uCA);return v*c+cross(uCX,v)*s+uCX*dot(uCX,v)*(1.-c);}\n"+s.vertexShader
      .replace("#include <morphnormal_vertex>","#include <morphnormal_vertex>"+(top?"\nobjectNormal=lid(objectNormal);":""))
      .replace("#include <morphtarget_vertex>","#include <morphtarget_vertex>\nvCut=dot(position-uCP,uCN);vTop=dot(position-uCP,uFU);"+(top?"transformed=uCH+lid(transformed-uCH);":""));
    s.fragmentShader="varying float vCut;varying float vTop;uniform float uCA;uniform float uCT;\n"+s.fragmentShader.replace("#include <clipping_planes_fragment>","#include <clipping_planes_fragment>\nif(vTop>uCT)discard;"+(top?"if(vCut<0.)discard;":"if(uCA>.02&&vCut>0.)discard;"))};
  m.customProgramCacheKey=()=>k0+(top?"lidT":"lidB");return m}
function flap(p){const on=p.flap>.02;p.fu.uCA.value=on?p.flap:0;p.lid.rotation.x=on?-p.flap:0;if(p.lidOn!==on){p.lidOn=on;p.tops.forEach(x=>x.visible=on);p.inside.forEach(x=>x.visible=on)}}
function dress(p,env){
  const o=p.o,f=faceFrame(p),z=measure(p),n=f.up.clone().addScaledVector(f.fwd,TILT).normalize(),hinge=new THREE.Vector3(0,-TILT*z.back,z.back*.94);
  p.fu={uCP:{value:f.mouth},uCN:{value:n},uCH:{value:hinge.clone().applyMatrix4(f.F)},uCX:{value:new THREE.Vector3().crossVectors(f.fwd,f.up).normalize()},uCA:{value:0}};p.flap=0;p.tops=[];p.inside=[];
  for(const k of o.hood?["head","opacity","body"]:["head","opacity"]){const x=p.parts[k];if(!x)continue;const hide=k==="opacity"&&LOWHAT[o.hat]?z.top-LOWHAT[o.hat]:9;const y=x.clone();y.skeleton=x.skeleton;y.bindMatrix=x.bindMatrix;y.bindMatrixInverse=x.bindMatrixInverse;y.morphTargetInfluences=x.morphTargetInfluences;y.boundingSphere=x.boundingSphere;y.castShadow=false;y.visible=false;y.material=cutMat(x.material,p,true,hide);x.material=cutMat(x.material,p,false,hide);x.parent.add(y);p.tops.push(y)}
  const sk=p.parts.head.skeleton,inv=n=>sk.boneInverses[sk.bones.findIndex(b=>b.name===n)],hook=(n)=>{const g=new THREE.Group();g.matrixAutoUpdate=false;g.matrix.multiplyMatrices(inv(n),f.F);p.bone[n].add(g);return g};
  const face=hook("Bip01_Head"),lid=p.lid=new THREE.Group();lid.position.copy(hinge);face.add(lid);const deco=new THREE.Group();deco.position.copy(hinge).negate();lid.add(deco);
  const red=mt("red",()=>new THREE.MeshStandardMaterial({color:0x5a0a0e,roughness:.35,side:THREE.DoubleSide})),white=mt("teeth",()=>new THREE.MeshStandardMaterial({color:0xf3ecd9,roughness:.25})),pink=mt("pink",()=>new THREE.MeshStandardMaterial({color:0xb8434f,roughness:.35}));
  const G=protos[o.id+"#g"]||(protos[o.id+"#g"]={cap:capGeo(z.hull,.975),up:teethGeo(z.hull,-1),lo:teethGeo(z.hull,1),tongue:new THREE.SphereGeometry(1,16,10)});
  const add=(to,g,m)=>{const x=new THREE.Mesh(g,m);to.add(x);return x};const c1=add(face,G.cap,red),c2=add(deco,G.cap,red),t1=add(deco,G.up,white),t2=add(face,G.lo,white),tg=add(face,G.tongue,pink);
  c1.position.y=-.001;c2.position.y=.001;tg.scale.set(.021,.008,.036);tg.position.set(0,.004,z.front*.42);tg.rotation.x=.1;p.inside=[c1,c2,t1,t2,tg];p.inside.forEach(x=>x.visible=false);
  if(o.build)shape(p,o.build,o.size||1);
  if(o.hat&&HATS[o.hat])HATS[o.hat](deco,z,f,env,o);if(o.glasses)glasses(deco,z,f,env,o.glasses);if(o.mustache)mustache(deco,z,f,o.mustache);if(o.chain)chains(p,hook("Bip01_Spine2"),f,env,o.chain);
  flap(p)}
// belly or muscles: push the trunk or the arms outwards in the resting pose
function shape(p,kind,amt){const x=p.parts.body,key=p.o.id+"#"+kind+amt;if(!protos[key]){
    const f=faceFrame(p),g=x.geometry.clone(),a=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight,B=x.skeleton.bones,A=n=>at_(x.skeleton,"Bip01_"+n).applyMatrix4(f.Fi),v=new THREE.Vector3(),sp=A("Spine1"),pv=A("Pelvis"),ch=A("Spine2"),P=new Float32Array(a.count*3);
    const seg=[["L_UpperArm","L_Forearm"],["R_UpperArm","R_Forearm"],["L_Forearm","L_Hand"],["R_Forearm","R_Hand"]].map(([m,n])=>[m,A(m),A(n)]),q=new THREE.Vector3(),ax=new THREE.Vector3();
    for(let i=0;i<a.count;i++){v.fromBufferAttribute(a,i).applyMatrix4(f.Fi);let trunk=0;const W={};for(let k=0;k<4;k++){const w=sw.getComponent(i,k),nm=B[si.getComponent(i,k)].name.slice(6);W[nm]=(W[nm]||0)+w;if(/^(Pelvis|Spine|Spine1|Spine2|L_Thigh|R_Thigh)$/.test(nm))trunk+=w}
      if(kind==="fat"){const h=(v.y-(pv.y*.25+sp.y*.75))/(v.y<sp.y?.15:.2),b=Math.exp(-h*h)*trunk,sx=(v.x-sp.x)/.2,fr=Math.max(0,Math.min(1,(v.z-sp.z+.05)/.13)),rd=Math.sqrt(Math.max(0,1-Math.min(1,sx*sx)));v.z+=b*amt*.1*fr*(.35+.65*rd);v.x+=(v.x-sp.x)*b*amt*.13;if(v.z<sp.z)v.z-=b*amt*.02}
      else{const h=(v.y-ch.y+.02)/.17,b=Math.exp(-h*h)*trunk;v.x+=(v.x-ch.x)*b*amt*.13;v.z+=(v.z-ch.z)*b*amt*.2;for(const [m,s,e] of seg){const w=W[m]||0;if(!w)continue;ax.subVectors(e,s);const L=ax.length();ax.divideScalar(L);const t=q.subVectors(v,s).dot(ax);q.addScaledVector(ax,-t);v.addScaledVector(q,w*amt*.32*Math.max(0,Math.sin(Math.PI*Math.min(1,Math.max(0,t/L)))))}}
      v.applyMatrix4(f.F).toArray(P,i*3)}
    g.setAttribute("position",new THREE.BufferAttribute(P,3));protos[key]=g}
  x.geometry=protos[key]}
const std=(c,r,m,env,o)=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:r,metalness:m||0,envMap:env,envMapIntensity:m?1:.3},o));
const put=(to,g,m,x,y,z)=>{const q=new THREE.Mesh(g,m);q.position.set(x||0,y||0,z||0);q.castShadow=true;to.add(q);return q};
function cloth(c){return mt("cloth"+c,()=>{const t=document.createElement("canvas");t.width=t.height=64;const g=t.getContext("2d"),d=g.createImageData(64,64);for(let i=0;i<4096;i++){const v=205+((i%64+(i>>6))%4<2?28:0)+Math.random()*22;d.data.set([v,v,v,255],i*4)}g.putImageData(d,0,0);const m=new THREE.CanvasTexture(t);m.wrapS=m.wrapT=THREE.RepeatWrapping;m.repeat.set(14,8);m.colorSpace=THREE.SRGBColorSpace;return new THREE.MeshStandardMaterial({color:c,map:m,roughness:.92,side:THREE.DoubleSide})})}
function dome(z,over,low){   // a skullcap fitted to this head: low = how far below the top it reaches
  const g=new THREE.SphereGeometry(1,28,14,0,Math.PI*2,0,Math.PI/2);g.scale(z.w*over,low+.012,z.dz*over);g.translate(z.cx,z.top-low,z.cz);return g}
const HATS={
  cap(d,z,f,env,o){const m=cloth(o.hatColor||0x24324e),low=.085;put(d,dome(z,1.13,low),m);const n=20,P=[],I=[],R=.075;for(let i=0;i<=n;i++){const a=(i/n-.5)*2.1,sx=Math.sin(a),cz=Math.cos(a),x=z.cx+sx*z.w*1.12,q=z.cz+cz*z.dz*1.12;for(let k=0;k<4;k++){const e=k/3*R*Math.pow(Math.max(0,Math.cos(a*.75)),.6);P.push(x+sx*e*.25,z.top-low+.004-e*.22-Math.abs(sx)*.012,q+e*1.05)}}
    for(let i=0;i<n;i++)for(let k=0;k<3;k++){const a=i*4+k;I.push(a,a+1,a+4,a+1,a+5,a+4)}const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(new Float32Array(P.length/3*2).map((_,i)=>i%7/7),2));g.setIndex(I);g.computeVertexNormals();put(d,g,m);put(d,new THREE.SphereGeometry(.007,8,6),m,z.cx,z.top+.013,z.cz)},
  tinfoil(d,z,f,env){const g=new THREE.ConeGeometry(1,1,18,9,true),a=g.attributes.position,h=.2,low=.075;for(let i=0;i<a.count;i++){const t=.5-a.getY(i),s=Math.sin(i*12.99)*43758.5,r=(s-Math.floor(s)-.5),k=(i%19)*2.39996,w=Math.pow(t,.8);a.setXYZ(i,z.cx+Math.cos(k*0+(i%19)/18*Math.PI*2)*(z.w*1.16*w+r*.012+(t>.95?.018:0)),z.top-low+(1-t)*h+r*.01,z.cz+Math.sin((i%19)/18*Math.PI*2)*(z.dz*1.14*w+r*.012+(t>.95?.018:0)))}
    for(let k=0;k<10;k++){const A=k*19,B=A+18;a.setXYZ(B,a.getX(A),a.getY(A),a.getZ(A))}const q=g.toNonIndexed();q.computeVertexNormals();put(d,q,mt("foil",()=>std(0xd8dadc,.33,.55,env,{envMapIntensity:.55,flatShading:true,side:THREE.DoubleSide})))},
  fedora(d,z,f,env,o){const m=cloth(o.hatColor||0x101012),pr=[[1.75,0],[1.72,.006],[1.12,.004],[1.1,.02],[1.06,.07],[.98,.1],[.7,.112],[0,.1]].map(q=>new THREE.Vector2(q[0],q[1])),g=new THREE.LatheGeometry(pr,32),a=g.attributes.position;for(let i=0;i<a.count;i++){const x=a.getX(i),y=a.getY(i),q=a.getZ(i),br=Math.hypot(x,q);a.setXYZ(i,z.cx+x*z.w*1.04,z.top-.07+y+(br>1.2?Math.abs(x)*.012-(q>0?q*.008:0):0)-(br<.95&&Math.abs(x)<.3?.02:0),z.cz+q*z.dz*(br>1.2?1:1.04))}g.computeVertexNormals();put(d,g,m);
    const b=new THREE.CylinderGeometry(1,1,.022,32,1,true);b.scale(z.w*1.165,1,z.dz*1.165);put(d,b,mt("hband",()=>new THREE.MeshStandardMaterial({color:0x2c2c30,roughness:.45,side:THREE.DoubleSide})),z.cx,z.top-.054,z.cz)},
  beret(d,z){const g=new THREE.SphereGeometry(1,26,12);g.scale(z.w*1.42,.03,z.dz*1.22);const q=put(d,g,cloth(0x131315),z.cx+.018,z.top-.012,z.cz);q.rotation.z=-.2;put(d,dome(z,1.07,.052),cloth(0x131315));put(d,new THREE.CylinderGeometry(.002,.003,.018,6),cloth(0x131315),z.cx+.018,z.top+.026,z.cz)},
  bandana(d,z){const m=cloth(0x8f1a1c);put(d,dome(z,1.12,.092),m);const b=new THREE.TorusGeometry(1,.09,8,36);b.rotateX(Math.PI/2);b.scale(z.w*1.1,.12,z.dz*1.1);put(d,b,m,z.cx,z.top-.09,z.cz);for(const s of[-1,1]){const t=new THREE.BoxGeometry(.035,.17,.004,1,6,1),a=t.attributes.position;for(let i=0;i<a.count;i++){const y=a.getY(i);a.setX(i,a.getX(i)*(1-.35*Math.abs(y)/.085)+Math.sin(y*30)*.006*s)}t.computeVertexNormals();const q=put(d,t,m,z.cx+s*.02,z.top-.17,z.cz-z.dz*1.18);q.rotation.set(.12,0,s*.16)}},
  mohawk(d,z){const m=mt("hawk",()=>new THREE.MeshStandardMaterial({color:0x0d0b0a,roughness:.95}));const N=15;for(let i=0;i<N;i++){const a=-1.15+i/(N-1)*2.5,r=z.dz*1.0,g=new THREE.ConeGeometry(.0145,.062,7);g.scale(.8,1,1.25);const q=put(d,g,m,z.cx,z.top-.075+Math.cos(a)*(.075+.018),z.cz-Math.sin(a)*(r+.004));q.rotation.x=-a}}};
function glasses(d,z,f,env,kind){const sun=kind==="sun",ey=f.eyeL.y,ex=Math.abs(f.eyeL.x-f.eyeR.x)/2,cx=(f.eyeL.x+f.eyeR.x)/2,ez=z.brow+.004,black=mt("gfr",()=>std(0x0c0c0e,.28,0,env,{envMapIntensity:.7})),gold=mt("ggold",()=>std(0xc9a24a,.25,1,env));
  const M=kind==="round"?gold:black,lens=sun?mt("gsun",()=>std(0x060608,.05,.2,env,{envMapIntensity:1.3})):mt("gclr",()=>std(0xe8f0f4,.03,0,env,{transparent:true,opacity:.16,envMapIntensity:1.2,depthWrite:false}));
  const w=sun?.031:.0235,h=sun?.0235:kind==="round"?.0235:.0175,out=new THREE.Shape(),n=28;for(let i=0;i<=n;i++){const a=i/n*Math.PI*2,e=kind==="round"?1:sun?.62:.45,x=Math.sign(Math.cos(a))*Math.pow(Math.abs(Math.cos(a)),e)*w,y=Math.sign(Math.sin(a))*Math.pow(Math.abs(Math.sin(a)),e)*h;i?out.lineTo(x,y):out.moveTo(x,y)}
  const pts=out.getPoints().map(q=>new THREE.Vector3(q.x,q.y,0)),rim=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.slice(0,-1),true),48,sun?.0026:.0016,6,true),lg=new THREE.ShapeGeometry(out);
  for(const s of[-1,1]){const g=new THREE.Group();g.position.set(cx+s*(ex+.001),ey-.003,ez);g.rotation.y=s*.16;d.add(g);put(g,rim,M);const l=put(g,lg,lens);l.castShadow=sun;
    const a=new THREE.Vector3(cx+s*(ex+w),ey+.004,ez-.004),b=new THREE.Vector3(z.cx+s*(z.temple+.004),ey+.004,ez-.1),c=a.clone().add(b).multiplyScalar(.5),t=put(d,new THREE.BoxGeometry(.0028,sun?.007:.0032,a.distanceTo(b)),M,c.x,c.y,c.z);t.rotation.y=Math.atan2(b.x-a.x,b.z-a.z)}
  put(d,new THREE.TorusGeometry(.0085,.0016,6,12,Math.PI),M,cx,ey+.002,ez+.003)}
function mustache(d,z,f,c){const m=mt("stache",()=>new THREE.MeshStandardMaterial({color:0x17100c,roughness:.95})),L=f.lip,g=new THREE.SphereGeometry(1,20,10),a=g.attributes.position;for(let i=0;i<a.count;i++){let x=a.getX(i),y=a.getY(i),q=a.getZ(i);const e=Math.abs(x);a.setXYZ(i,x*.031,y*(.0085*(1-.45*e))-e*e*.007+(Math.sin(x*70)*.0006),q*.006-e*e*.011)}g.computeVertexNormals();put(d,g,m,L.x,L.y+.0085,L.z+.003)}
function chains(p,h,f,env,n){   // gold ropes laid over the shirt
  const x=p.parts.body,a=x.geometry.attributes.position,v=new THREE.Vector3(),nk=at_(x.skeleton,"Bip01_Neck").applyMatrix4(f.Fi),near=[];for(let i=0;i<a.count;i+=1){v.fromBufferAttribute(a,i).applyMatrix4(f.Fi);if(Math.abs(v.x)<.2&&v.y<nk.y+.08&&v.y>nk.y-.36)near.push(v.clone())}
  const m=mt("gold",()=>std(0xe2b04a,.22,1,env,{envMapIntensity:1.2}));for(let k=0;k<n;k++){const drop=.1+k*.045,w=.075+k*.007,pts=[];for(let i=0;i<26;i++){const t=i/26*Math.PI*2,x=Math.sin(t)*w,fr=(Math.cos(t)+1)/2,y=nk.y+.035-Math.pow(fr,1.25)*(drop+.035);let zz=fr>.18?-9:nk.z-.075;if(fr>.18){for(const q of near){const dx=q.x-x,dy=q.y-y;if(dx*dx+dy*dy<.0007)zz=Math.max(zz,q.z)}if(zz<-8)zz=pts.length?pts[pts.length-1].z:nk.z;zz+=.007}pts.push(new THREE.Vector3(x,y,zz))}
    for(let r=0;r<2;r++)for(let i=0;i<26;i++)pts[i].z=pts[i].z*.5+(pts[(i+1)%26].z+pts[(i+25)%26].z)*.25;put(h,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts,true),90,.0042+(k%2)*.0012,6,true),m)}}

const T_M="m_gestic_talk_neutral_01",T_X="m_gestic_talk_excited_01",T_R="m_gestic_talk_relaxed_01",T_C="m_gestic_talk_cool",T_S="m_gestic_talk_self_assured_01",W_N="m_walk_neutral_01",W_C="m_walk_cool_01",W_F="m_walk_fast_01",T_F="f_gestic_talk_self-assured_01",W_FN="f_walk_neutral_01",W_FC="f_walk_cool_01";
const man=(id,o)=>Object.assign({id,walk:W_N,talk:T_M},o),lady=(id,o)=>Object.assign({id,f:1,walk:W_FN,talk:T_F},o);
const CAST={
  foil:man("m20",{hat:"tinfoil",talk:T_X}),foil2:man("m16",{hat:"tinfoil",talk:T_X,walk:W_F}),
  karen:lady("f13",{}),karen2:lady("bf02",{glasses:"sun"}),pokemon:man("m01",{glasses:"square",talk:T_X,walk:W_F}),
  grandma:lady("f09",{glasses:"round",scale:.92}),mom:man("m17",{talk:T_R}),mom2:man("m06",{hat:"cap",hatColor:0x1a3a6a,talk:T_R}),
  influencer:lady("f08",{glasses:"sun",walk:W_FC}),influencer2:lady("fp1",{glasses:"sun",walk:W_FC}),influencer3:man("m10",{glasses:"sun",chain:1,talk:T_C,walk:W_C}),
  crypto:man("m09",{glasses:"sun",chain:1,talk:T_C,walk:W_C}),crypto2:man("m18",{glasses:"sun",chain:2,talk:T_C,walk:W_C}),dumped:man("m11",{}),dumped2:lady("f02",{}),
  prepper:man("dm1",{build:"muscle",talk:T_S}),mj:man("m10",{hat:"fedora",talk:T_C,walk:W_C}),elvis:man("bm03",{body:"elvis",bodyN:"bm03",glasses:"sun",chain:1,talk:T_C,walk:W_C}),
  arnold:man("bm04",{build:"muscle",size:1.7,glasses:"sun",scale:1.06,talk:T_S,walk:W_C}),walken:man("bm02",{talk:T_R,scale:1.02}),borat:man("bm03",{mustache:1,talk:T_X}),
  mrt:man("m12",{build:"muscle",size:1.4,chain:4,hat:"mohawk",talk:T_S,walk:W_C}),sparrow:man("pirate",{hat:"bandana",talk:T_R,walk:W_C}),mime:man("m01",{skin:"mime",hat:"beret",talk:T_X}),
  hungry:man("m14",{build:"fat",size:1.25}),hungry2:man("m13",{build:"fat",size:1.4,talk:T_R}),hungry3:man("m08",{build:"fat",size:1.2,hat:"cap",hatColor:0x333333}),
  flirt:lady("f11",{walk:W_FC,smile:.4}),flirt2:lady("fp2",{walk:W_FC,smile:.4}),glam:lady("f03",{walk:W_FC,smile:.35}),glam2:lady("fp1",{walk:W_FC,smile:.35}),
  n1:lady("f01",{}),n2:lady("f04",{}),n3:lady("f05",{}),n4:lady("f07",{}),n5:lady("f14",{}),n6:lady("f08",{}),n7:lady("f13",{glasses:"square"}),n8:lady("f02",{}),
  n10:man("m02",{}),n11:man("m06",{talk:T_R}),n12:man("m08",{}),n13:man("m12",{talk:T_R}),n14:man("m16",{talk:T_X}),n15:man("wm1",{talk:T_R}),n16:man("m11",{hat:"cap",hatColor:0x6a1a1a}),n17:man("m20",{}),n18:man("m09",{glasses:"square"}),n19:man("m14",{}),n20:man("m13",{build:"fat",size:.7}),n21:man("bm02",{}),n22:man("m05",{}),
  bob:man("m05",{hat:"cap",hatColor:0xb01010,glasses:"sun",chain:1,build:"fat",size:1.15,scale:1.04,talk:T_S}),dale:man("gm1",{talk:T_R}),lawyer:man("bm02",{glasses:"square",talk:T_S,scale:1.02}),client:man("m20",{talk:T_X}),
  kid1:lady("fc1",{talk:T_F}),kid2:man("mc1",{talk:T_X,walk:W_F}),kid3:man("mc2",{talk:T_X,walk:W_F})};
for(const k in CAST){const c=CAST[k];c.key=k;c.cust=true;c.hair=!/^(bm04|dm1|fc1|m11|m12|m13|m14|m16|m17|m18|m20|mc1|mc2|wm1)$/.test(c.id);c.hood=c.id==="m18";for(const q of["id","body","bodyN","skin"])if(c[q])c[q]=PEOPLE+c[q]}
const DRESS=function(g,key,env){const o=CAST[key],u=g.userData;if(!o)return Promise.resolve();u.humanLoading=true;const q=free[key]&&free[key].pop();
  used(o);loadingIds.set(o.id,(loadingIds.get(o.id)||0)+1);const fin=()=>{const n=loadingIds.get(o.id)-1;n?loadingIds.set(o.id,n):loadingIds.delete(o.id)};
  return(q?Promise.resolve(q):build(key,env,o)).finally(fin).then(p=>{g.children.forEach(c=>{if(!c.isSprite&&!c.userData.keep)c.visible=false});g.add(p.root);p.gs=g.scale.y;p.tall=(o.scale||1)*(u.tall||1);p.root.scale.setScalar(p.tall/p.gs);
    p.flap=0;flap(p);p.quiet=u.noFlap;p.phoneOn=false;u.human=p;u.isHuman=true;u.humanLoading=false;u.hipY=.8;live.add(g);H.animate(g,false,0,false,false);return p}).catch(e=>{u.humanLoading=false;H.failed[key]=String(e);console.warn("person "+key,e)})};
// Fetch customers a few ahead of the door, in the order they will walk in, and forget the ones who left long ago:
// a whole day's crowd would fill a phone's memory.
const AHEAD=small?2:5,KEEP=small?5:14,have=new Map();let queue=[],busy=0,fresh=new Set(),envP=null;
const fetchCast=o=>Promise.all([proto(o.id),tex(o.body||o.id,"body",1),tex(o.bodyN||o.body||o.id,"body-n"),tex(o.bodyN||o.body||o.id,"body-r"),tex(o.skin||o.id,"head",1),tex(o.id,"head-n"),tex(o.id,"head-r"),o.hair&&tex(o.id,"hair",1)]);
function pump(){while(!busy&&queue.length&&fresh.size<AHEAD){const o=CAST[queue.shift()];if(!o||have.has(o.id))continue;busy++;fresh.add(o.id);have.set(o.id,performance.now());fetchCast(o).catch(e=>{fresh.delete(o.id);have.delete(o.id);H.failed[o.key]=String(e)}).finally(()=>{busy--;pump()})}}
H.prefetchCast=(keys,env)=>{envP=env;queue=[...new Set(keys)];fresh.clear();pump()};
function used(o){have.delete(o.id);have.set(o.id,performance.now());fresh.delete(o.id);pump()}
function forget(){   // called when somebody leaves
  if(have.size<=KEEP)return;const on=new Set();live.forEach(g=>{const p=g.userData.human;if(p&&p.o.cust)on.add(p.o.id)});const soon=new Set(queue.slice(0,AHEAD).map(k=>CAST[k]&&CAST[k].id));
  for(const id of [...have.keys()]){if(have.size<=KEEP)break;if(on.has(id)||soon.has(id)||fresh.has(id)||loadingIds.has(id))continue;have.delete(id);
    const P=protos[id];delete protos[id];if(P)P.then(q=>q.scene.traverse(x=>{if(x.isMesh)x.geometry.dispose()}),()=>{});
    for(const k in protos)if(k.startsWith(id+"#")){const v=protos[k];delete protos[k];if(v.dispose)v.dispose();else if(v.cap)["cap","up","lo","tongue"].forEach(n=>v[n].dispose())}
    const names=new Set();for(const k in CAST)if(CAST[k].id===id){(free[k]||[]).forEach(p=>p.root.traverse(x=>{if(x.isMesh){if(x.skeleton)x.skeleton.dispose();if(!SHARED.has(x.material))x.material.dispose()}}));delete free[k];["id","body","skin"].forEach(q=>CAST[k][q]&&names.add(CAST[k][q]))}
    names.forEach(n=>["body","body-n","body-r","head","head-n","head-r","hair"].forEach(k=>{const t=texs[n+k];if(t){delete texs[n+k];t.then(q=>{q.dispose();q.image&&q.image.close&&q.image.close()},()=>{})}}))}}
const loadingIds=new Map();
H.stats=()=>({have:have.size,fresh:fresh.size,queue:queue.length,textures:Object.keys(texs).length,live:live.size});
H.CAST=CAST;
// One body per name, kept between days, so the crew never pops in after the first morning.
H.attach=function(g,name,env){const u=g.userData;u.humanLoading=true;
  return (made[name]||(made[name]=build(name,env))).then(p=>{
    g.children.forEach(c=>{if(!c.isSprite)c.visible=false});g.add(p.root);p.root.visible=true;p.gs=g.scale.y;p.tall=o_(name).scale||1;p.root.scale.setScalar(p.tall/p.gs);u.human=p;u.isHuman=true;u.humanLoading=false;u.hipY=.8;live.add(g);H.animate(g,false,0,false,false);return p
  }).catch(e=>{delete made[name];u.humanLoading=false;H.failed[name]=String(e);console.warn("person "+name,e)})};
H.prefetch=(names,env)=>names.forEach(n=>{if(!made[n]&&(n==="Miguel"||CREWP[n]&&CREWP[n].human))made[n]=build(n,env).catch(e=>{delete made[n];H.failed[n]=String(e)})});

// ---------- acting ----------
H.animate=function(g,moving,t,armsUp,talk){
  const u=g.userData,p=u.human;if(!p)return;const o=p.o,f=o.f?"f_":"m_",pos=g.position,now=performance.now()/1000;
  const up=armsUp||u.handsUp>0||u.wave>0||u.jump>0,seated=u.sit&&!moving,talking=u.talkLeft>0||(talk&&!u.talkLeft&&Math.sin(t*1.6)>.1);
  pos.y=0;p.phoneOn=false;
  if(moving){   // step rate follows the ground covered, so feet don't slide
    const w=o.walk,sp=p.mv.clips[w].c.s*p.leg*p.tall;if(p.lx!==undefined&&now>p.lt){const v=Math.hypot(pos.x-p.lx,pos.z-p.lz)/(now-p.lt);if(v<6)p.v=(p.v||2)*.9+v*.1}
    const k=Math.max(.7,Math.min(1.8,(p.v||2)/sp));play(p,"lo",w,k);play(p,"up",w,k)}
  else{p.v=2;
    const sit=f+"sit_table_idle_neutral_01";let up_,lo=seated?sit:p.idle;
    if(up)up_=f+"cheer_01";
    else if(talk||u.talkLeft>0){up_=o.talk;if(!seated)lo=o.talk}
    else if(seated&&u.deskIdle){const turn=(t*.055)%1<.62;up_=turn?o.habit:sit;p.phoneOn=turn&&!!p.phone;if(turn&&/sit/.test(o.habit))lo=o.habit}
    else up_=seated?sit:lo;
    if(up&&!seated)lo=up_;
    play(p,"lo",lo);play(p,"up",up_,0,seated)}
  p.lx=pos.x;p.lz=pos.z;p.lt=now;p.talking=talking;p.ft=t;p.mood=u.mood;p.seated=seated;p.free=!moving&&!up&&!p.phoneOn;
  p.root.position.y=seated?(.58-(o.f?.575:.565)*p.leg*p.tall)/p.gs:0};
const T1=new THREE.Vector3(),T2=new THREE.Vector3(),QA=new THREE.Quaternion(),QB=new THREE.Quaternion(),QC=new THREE.Quaternion(),EU=new THREE.Euler();
// turn a bone by yaw/pitch measured in the person's own frame
function nudge(b,g,yaw,pitch){g.getWorldQuaternion(QA);QB.setFromEuler(EU.set(pitch,yaw,0,"YXZ"));QC.copy(QA).multiply(QB).multiply(QA.invert());b.parent.getWorldQuaternion(QA);b.quaternion.premultiply(QB.copy(QA).invert().multiply(QC).multiply(QA));b.updateMatrixWorld(true)}
const VIS=["aa","ee","oh","ou","pp","ff"];
H.update=function(dt,cam){dt=Math.min(dt,.05);live.forEach(g=>{
  const u=g.userData,p=u.human;if(!g.parent||p.root.parent!==g){live.delete(g);if(p.o.cust&&p.root.parent===g){u.human=null;u.isHuman=false;(free[p.o.key]=free[p.o.key]||[]).push(p);forget()}return}if(!g.visible)return;
  p.mixer.update(dt);if(p.phone)p.phone.visible=p.phoneOn;
  // eyes on you when you're close and roughly in front
  let ty=0,tp=0;if(cam&&p.free){p.bone.Bip01_Head.getWorldPosition(T1);cam.getWorldPosition(T2).sub(T1);const d=T2.length();if(d<4.5&&d>.2){const y=Math.atan2(T2.x,T2.z)-g.rotation.y,a=Math.atan2(Math.sin(y),Math.cos(y));if(Math.abs(a)<1.5){ty=Math.max(-.95,Math.min(.95,a));tp=Math.max(-.35,Math.min(.35,-Math.atan2(T2.y,Math.hypot(T2.x,T2.z))))}}}
  const k=1-Math.exp(-dt*5),L=p.look;L.y+=(ty-L.y)*k;L.p+=(tp-L.p)*k;
  if(Math.abs(L.y)+Math.abs(L.p)>.01){p.root.updateMatrixWorld(true);nudge(p.bone.Bip01_Neck,g,L.y*.4,L.p*.35);nudge(p.bone.Bip01_Head,g,L.y*.5,L.p*.55)}
  if(p.lid){const a=p.talking&&!p.quiet?Math.abs(Math.sin(p.ft*11))*.6:0;p.flap+=(a-p.flap)*(1-Math.exp(-dt*40));flap(p)}
  // face
  const m=p.vis,want={};p.blink-=dt;if(p.blink<-.14)p.blink=1.5+Math.random()*4;want.blink=p.blink<0?1:0;
  if(p.talking&&p.lid)want.browUp=.5+.4*Math.sin(performance.now()/300);else if(p.talking){p.vt=(p.vt||0)-dt;if(p.vt<=0){p.vt=.07+Math.random()*.09;p.vk=Math.random()<.14?"pp":VIS[Math.random()*VIS.length|0]}want[p.vk]=.95;want.jaw=/aa|oh/.test(p.vk)?.22:.06;want.browUp=.25+.25*Math.sin(performance.now()/420)}
  const md=p.mood;if(/happy|excited|joy/.test(md))want.smile=1.15;else if(/angry|mad/.test(md))want.browDown=.9;else if(/sad|worried|cry/.test(md)){want.frown=.7;want.browUp=.7}else if(!p.talking)want.smile=(p.o.smile||0)*1.8;
  p.faces.forEach(x=>{for(const n in x.morphTargetDictionary){const i=x.morphTargetDictionary[n],r=n==="blink"?32:18;x.morphTargetInfluences[i]+=((want[n]||0)-x.morphTargetInfluences[i])*(1-Math.exp(-dt*r))}})})};
H.revive=g=>{if(g.userData.human)live.add(g)};
H.dress=DRESS
window.HumanKit=H;window.dispatchEvent(new Event("humankit-ready"));
