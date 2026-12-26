// Realistic people: Microsoft Rocketbox avatars (MIT, see models/crew/LICENSE.md) with real motion capture.
// Upper and lower body run separate clips, so a salesman can sit and talk with his hands. Faces blink, form
// words, show mood, and the head turns to look at you. Until a model has loaded, the simple body stands in.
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
function load(name,k,srgb){return new Promise((res,rej)=>{fetch(DIR+name+"-"+k+".webp").then(r=>{if(!r.ok)throw new Error(k+" "+r.status);return r.blob()}).then(async b=>{let i=await createImageBitmap(b,{premultiplyAlpha:"none",colorSpaceConversion:"none"});
  if(small&&i.width>1024){const j=await createImageBitmap(i,{resizeWidth:1024,resizeHeight:Math.round(1024*i.height/i.width),resizeQuality:"high",premultiplyAlpha:"none"});i.close();i=j}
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
async function build(name,env){
  const o=o_(name),id=o.id;
  const [mv,buf,...t]=await Promise.all([moves(),unpack(DIR+id+".txt"),tex(o.body||id,"body",1),tex(o.body||id,"body-n"),tex(o.body||id,"body-r"),tex(id,"head",1),tex(id,"head-n"),tex(id,"head-r"),o.hair?tex(id,"hair",1):null]);
  const g=await new Promise((a,b)=>loader.parse(buf,"",a,b)),root=g.scene,p={name,o,mv,root,bone:{},clips:{},layer:{lo:{},up:{}},morph:{},faces:[]};
  root.traverse(x=>{if(x.isBone)p.bone[x.name]=x;if(!x.isMesh)return;const part=(x.material.name||x.name).replace(/\W.*/,""),hd=part==="head",hr=part==="opacity",k=hd?3:0;
    x.frustumCulled=false;if(x.morphTargetDictionary)p.faces.push(x);if(part==="beard"){p.beard=x;return}if(extra[part]){x.material=extra[part](env);x.castShadow=part==="tie";x.receiveShadow=true;return}
    x.material=hr?new THREE.MeshStandardMaterial({map:t[6],alphaTest:.35,side:THREE.DoubleSide,roughness:.8,envMap:env,envMapIntensity:.06})
      :new THREE.MeshStandardMaterial({map:t[k],normalMap:t[k+1],roughnessMap:t[k+2],roughness:1,metalness:0,envMap:env,envMapIntensity:hd?.35:.25,color:hd?0xffffff:(o.cloth||0xffffff)});
    if(hd)skin(x.material);x.castShadow=x.receiveShadow=true});
  root.updateMatrixWorld(true);if(p.beard)beard(p.beard,env);const pel=p.bone.Bip01_Pelvis,par=pel.parent;
  p.rootMi=new THREE.Matrix4().copy(par.matrixWorld).invert();p.rootQi=par.getWorldQuaternion(new THREE.Quaternion()).invert();
  const y=b=>b.getWorldPosition(V).y,toe0=y(p.bone.Bip01_L_Toe0);p.leg=(y(pel)-toe0)/(o.f?.915:.9);p.lift=0;
  p.mixer=new THREE.AnimationMixer(root);
  // stand him on the floor: compare the toes in the idle take with the model's own rest pose
  const idle=o.f?"f_idle_neutral_01":"m_idle_neutral_01",a=p.mixer.clipAction(clip(p,mv,idle,"lo"));a.play();p.mixer.update(0);root.updateMatrixWorld(true);
  p.lift=toe0-Math.min(y(p.bone.Bip01_L_Toe0),y(p.bone.Bip01_R_Toe0));p.mixer.stopAllAction();p.mixer.uncacheRoot(root);p.clips={};p.mixer=new THREE.AnimationMixer(root);p.idle=idle;
  if(o.bigHead)p.bone.Bip01_Head.scale.setScalar(o.bigHead);p.blink=1+Math.random()*3;p.vis={};p.look={y:0,p:0};
  if(o.phone){const ph=new THREE.Mesh(new THREE.BoxGeometry(.15,.009,.072),new THREE.MeshStandardMaterial({color:0x0c0c10,roughness:.25,metalness:.3,envMap:env}));ph.scale.setScalar(100);p.phone=ph;ph.visible=false;p.bone.Bip01_R_Hand.add(ph);ph.position.set(...(o.phoneAt||[9.5,2.7,.4]));ph.rotation.set(...(o.phoneRot||[0,0,0]))}
  return p}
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
  p.lx=pos.x;p.lz=pos.z;p.lt=now;p.talking=talking;p.mood=u.mood;p.seated=seated;p.free=!moving&&!up&&!p.phoneOn;
  p.root.position.y=seated?(.58-(o.f?.575:.565)*p.leg*p.tall)/p.gs:0};
const T1=new THREE.Vector3(),T2=new THREE.Vector3(),QA=new THREE.Quaternion(),QB=new THREE.Quaternion(),QC=new THREE.Quaternion(),EU=new THREE.Euler();
// turn a bone by yaw/pitch measured in the person's own frame
function nudge(b,g,yaw,pitch){g.getWorldQuaternion(QA);QB.setFromEuler(EU.set(pitch,yaw,0,"YXZ"));QC.copy(QA).multiply(QB).multiply(QA.invert());b.parent.getWorldQuaternion(QA);b.quaternion.premultiply(QB.copy(QA).invert().multiply(QC).multiply(QA));b.updateMatrixWorld(true)}
const VIS=["aa","ee","oh","ou","pp","ff"];
H.update=function(dt,cam){dt=Math.min(dt,.05);live.forEach(g=>{
  const u=g.userData,p=u.human;if(!g.parent||p.root.parent!==g){live.delete(g);return}if(!g.visible)return;
  p.mixer.update(dt);if(p.phone)p.phone.visible=p.phoneOn;
  // eyes on you when you're close and roughly in front
  let ty=0,tp=0;if(cam&&p.free){p.bone.Bip01_Head.getWorldPosition(T1);cam.getWorldPosition(T2).sub(T1);const d=T2.length();if(d<4.5&&d>.2){const y=Math.atan2(T2.x,T2.z)-g.rotation.y,a=Math.atan2(Math.sin(y),Math.cos(y));if(Math.abs(a)<1.5){ty=Math.max(-.95,Math.min(.95,a));tp=Math.max(-.35,Math.min(.35,-Math.atan2(T2.y,Math.hypot(T2.x,T2.z))))}}}
  const k=1-Math.exp(-dt*5),L=p.look;L.y+=(ty-L.y)*k;L.p+=(tp-L.p)*k;
  if(Math.abs(L.y)+Math.abs(L.p)>.01){p.root.updateMatrixWorld(true);nudge(p.bone.Bip01_Neck,g,L.y*.4,L.p*.35);nudge(p.bone.Bip01_Head,g,L.y*.5,L.p*.55)}
  // face
  const m=p.vis,want={};p.blink-=dt;if(p.blink<-.14)p.blink=1.5+Math.random()*4;want.blink=p.blink<0?1:0;
  if(p.talking){p.vt=(p.vt||0)-dt;if(p.vt<=0){p.vt=.07+Math.random()*.09;p.vk=Math.random()<.14?"pp":VIS[Math.random()*VIS.length|0]}want[p.vk]=.95;want.jaw=/aa|oh/.test(p.vk)?.22:.06;want.browUp=.25+.25*Math.sin(performance.now()/420)}
  const md=p.mood;if(/happy|excited|joy/.test(md))want.smile=1.15;else if(/angry|mad/.test(md))want.browDown=.9;else if(/sad|worried|cry/.test(md)){want.frown=.7;want.browUp=.7}else if(!p.talking)want.smile=(p.o.smile||0)*1.8;
  p.faces.forEach(x=>{for(const n in x.morphTargetDictionary){const i=x.morphTargetDictionary[n],r=n==="blink"?32:18;x.morphTargetInfluences[i]+=((want[n]||0)-x.morphTargetInfluences[i])*(1-Math.exp(-dt*r))}})})};
H.revive=g=>{if(g.userData.human)live.add(g)};
window.HumanKit=H;window.dispatchEvent(new Event("humankit-ready"));
