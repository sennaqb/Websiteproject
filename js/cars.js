// Realistic used cars. Bodies are open-licensed models (see models/cars/LICENSE.md) packed small; paint, fading, rust, dirt,
// the door from another car and the burnt hood are worked out per car in the paint shader. Far away a light version is drawn.
// Until a model has loaded (or if it can't) world.js shows its simple car instead.
(function(){
"use strict";
const DIR="models/cars/",packs={},texs={},geos={},K={failed:{}};
const phone=matchMedia("(pointer:coarse)").matches,FAR=phone?9:19;
// door = where the front door sits along the car, hood = middle of the hood, both in metres from the middle (nose is +z)
const KIND={
  jeep:{door:[-.02,.92],hood:1.5,belt:1.12},patrol:{door:[-.05,.98],hood:1.75,belt:1.15,tex:1},pickup:{door:[-.1,.85],hood:1.75,belt:1.2,tex:1},
  fast:{door:[-.12,.86],hood:1.45,belt:.95},hatch:{door:[-.12,.82],hood:1.3,belt:.95,tex:1},audi:{door:[-.06,.98],hood:1.6,belt:.96,tex:1}};
const BY={Cherokee:"jeep",Explorer:"patrol",Blazer:"jeep",Taurus:"fast",LeSabre:"audi",Cavalier:"hatch","Grand Am":"fast",Neon:"hatch",Ion:"audi",Sentra:"hatch","Grand Marquis":"audi"};
const kind=c=>c.body==="truck"?"pickup":c.body==="coupe"?"fast":BY[c.model]||(c.body==="suv"?"patrol":"audi");

async function unpack(n){
  const r=await fetch(DIR+n+".txt");if(!r.ok)throw new Error(n+" "+r.status);const s=atob((await r.text()).trim()),a=new Uint8Array(s.length);for(let i=0;i<a.length;i++)a[i]=s.charCodeAt(i);
  const buf=await new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(),hn=new DataView(buf).getUint32(0,true),h=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,hn)));let at=4+hn;
  const col=(n,k,div)=>{const d=new Int16Array(buf.slice(at,at+n*k*2)),o=new Float32Array(n*k);at+=n*k*2;for(let j=0;j<k;j++){let s=0;for(let i=0;i<n;i++){s=(s+d[j*n+i])<<16>>16;o[i*k+j]=s/div}}return o};
  const parts={};h.parts.forEach(p=>{const g={pos:col(p.v,3,8000),nor:col(p.v,3,120)};if(p.uv)g.uv=col(p.v,2,16000);
    const b=new Uint8Array(buf,at,p.i*4),ix=new Uint32Array(p.i);at+=p.i*4;let s=0;for(let i=0;i<p.i;i++){s+=(b[i]|b[p.i+i]<<8|b[2*p.i+i]<<16|b[3*p.i+i]<<24);ix[i]=s}g.ix=ix;parts[p.n]=g});
  return{meta:h.meta,parts}}
function tex(n,srgb){return texs[n]?Promise.resolve(texs[n]):new Promise((ok,no)=>new THREE.TextureLoader().load(DIR+n+".webp",t=>{t.flipY=false;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;if(srgb)t.colorSpace=THREE.SRGBColorSpace;ok(texs[n]=t)},undefined,()=>no(new Error("texture "+n))))}
const loading={};
K.load=function(c){const k=kind(c);return loading[k]||(loading[k]=(async()=>{const [p]=await Promise.all([unpack(k),KIND[k].tex&&tex(k,1),KIND[k].tex&&tex(k+"-m")]),w="wheel-"+p.meta.wheel;
  await(loading[w]||(loading[w]=unpack(w).then(x=>{packs[w]=x})));packs[k]=p})().catch(e=>{delete loading[k];K.failed[k]=String(e);throw e}))};
K.ready=c=>!!packs[kind(c)];

// ---------- geometry (shared by every car of the same kind) ----------
function join(list){   // [{g, m (matrix), col}] -> one geometry
  let v=0,n=0;list.forEach(q=>{v+=q.g.pos.length/3;n+=q.g.ix.length});const P=new Float32Array(v*3),N=new Float32Array(v*3),C=list[0].col?new Float32Array(v*3):null,U=list[0].g.uv?new Float32Array(v*2):null,I=new Uint32Array(n);let a=0,b=0;const V=new THREE.Vector3(),NM=new THREE.Matrix3();
  list.forEach(q=>{const k=q.g.pos.length/3;if(q.m)NM.getNormalMatrix(q.m);for(let i=0;i<k;i++){V.fromArray(q.g.pos,i*3);if(q.m)V.applyMatrix4(q.m);V.toArray(P,(a+i)*3);V.fromArray(q.g.nor,i*3);if(q.m)V.applyMatrix3(NM);V.normalize().toArray(N,(a+i)*3);if(C)q.col.toArray(C,(a+i)*3)}
    if(U)U.set(q.g.uv,a*2);for(let i=0;i<q.g.ix.length;i++)I[b+i]=q.g.ix[i]+a;a+=k;b+=q.g.ix.length});
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.BufferAttribute(P,3));g.setAttribute("normal",new THREE.BufferAttribute(N,3));if(C)g.setAttribute("color",new THREE.BufferAttribute(C,3));if(U)g.setAttribute("uv",new THREE.BufferAttribute(U,2));
  g.setIndex(new THREE.BufferAttribute(v<65536?new Uint16Array(I):I,1));g.computeBoundingSphere();return g}
const geo=(key,f)=>geos[key]||(geos[key]=f());
function corners(meta,flat,part){   // four wheels in one geometry; a flat one sags onto its rim
  return meta.wheels.map(([x,z],i)=>{const dead=i===flat,m=new THREE.Matrix4().compose(new THREE.Vector3(x,meta.r*(dead?.86:1),z),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),x>0?0:Math.PI),new THREE.Vector3(meta.r*(dead?1.12:1),meta.r*(dead&&/rubber/.test(part)?.86:1),meta.r));return{g:packs["wheel-"+meta.wheel].parts[part],m}})}

// ---------- materials ----------
const M={};
function mats(env){if(M.glass)return M;const S=(c,r,m,o)=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:r,metalness:m||0,envMap:env,envMapIntensity:.8},o));
  return Object.assign(M,{
    glass:new THREE.MeshPhysicalMaterial({color:0x0b1216,roughness:.05,envMap:env,envMapIntensity:1.3,transparent:true,opacity:.66,depthWrite:false,side:THREE.DoubleSide}),
    lens:S(0xffffff,.05,0,{transparent:true,opacity:.22,depthWrite:false}),head:S(0xdfe5e8,.12,.55,{emissive:0x3a3a34}),tail:S(0x9c0f12,.16,.1,{emissive:0x3a0405}),tailDead:S(0x3a1010,.5),amber:S(0xd8761a,.2,.1,{emissive:0x3a1c00}),
    trim:S(0x191a1c,.62,0,{envMapIntensity:.4,side:THREE.DoubleSide}),rubber:S(0x141414,.93,0,{envMapIntensity:.15}),under:S(0x0b0b0b,1,0,{envMapIntensity:.1,side:THREE.DoubleSide}),interior:S(0x4a443d,.9,0,{envMapIntensity:.2,side:THREE.DoubleSide}),
    chrome:S(0xdfe3e6,.16,1,{envMapIntensity:1.1,side:THREE.DoubleSide}),steel:S(0x8b8f93,.42,.85,{side:THREE.DoubleSide}),badge:S(0xd0d4d8,.25,1),
    alloy:S(0xa9adb1,.34,.9,{side:THREE.DoubleSide}),oldrim:S(0x4a4441,.75,.5,{side:THREE.DoubleSide}),far:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.55,metalness:.1,envMap:env,envMapIntensity:.5}),plate:S(0xffffff,.5,0,{map:plate()})})}
function plate(){const c=document.createElement("canvas");c.width=256;c.height=128;const g=c.getContext("2d");g.fillStyle="#f1eedd";g.fillRect(0,0,256,128);g.strokeStyle="#27406e";g.lineWidth=6;g.strokeRect(5,5,246,118);g.fillStyle="#a3231f";g.textAlign="center";g.font="bold 22px Arial";g.fillText("BARGAIN BOB'S",128,32);g.fillStyle="#1d2f55";g.font="bold 58px Arial";g.fillText("DEALER",128,86);g.font="bold 16px Arial";g.fillText("NO REFUNDS · NO WARRANTY",128,112);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t}
const FAR_COL={glass:0x0c1216,trim:0x17181a,rubber:0x121212,under:0x080808,interior:0x2a2622,chrome:0xb9bec2,steel:0x808488,head:0xe4e8ea,tail:0xa01216,amber:0xd8761a,rim:0x8d9195};
const HEAD=`varying vec3 vP;varying vec3 vO;uniform vec3 uPaint;uniform vec3 uDoorC;uniform vec4 uDoor;uniform vec4 uWear;uniform vec4 uAx;uniform float uHood;
float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return n3(p)*.5+n3(p*2.1+3.7)*.27+n3(p*4.3+9.1)*.15+n3(p*9.+1.3)*.08;}
`;
function paint(k,c,o,env){
  const cfg=KIND[k],meta=packs[k].meta,wear=Math.max(0,(70-c.cond)/70),odd=c.cond<60||c.id%3===0,sx=c.id%2?1:-1,T=!!cfg.tex;
  const m=new THREE.MeshPhysicalMaterial({color:0xffffff,metalness:.3,roughness:.34,clearcoat:1,clearcoatRoughness:.06+wear*.25,envMap:env,envMapIntensity:1.05-wear*.35,side:THREE.DoubleSide});
  if(T)m.map=texs[k];
  const u={uPaint:{value:new THREE.Color(o.col)},uDoorC:{value:new THREE.Color(o.col2)},uDoor:{value:new THREE.Vector4(odd?sx:0,cfg.door[0],cfg.door[1],cfg.belt)},uWear:{value:new THREE.Vector4(wear,(c.id*13.7)%50,c.cond<40?1:0,0)},uAx:{value:new THREE.Vector4(meta.wheels[0][1],meta.wheels[2][1],meta.r,0)},uHood:{value:cfg.hood},uMask:{value:T?texs[k+"-m"]:null},uDent:{value:new THREE.Vector4()}};m.userData.wear=u.uWear.value;m.userData.dent=u.uDent.value;
  m.onBeforeCompile=s=>{Object.assign(s.uniforms,u);
    s.vertexShader="varying vec3 vP;varying vec3 vO;varying float vDn;uniform vec4 uDent;\n"+s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvP=position;vO=normal;vDn=uDent.w>0.?1.-smoothstep(0.,uDent.w,distance(position,uDent.xyz)):0.;transformed+=vDn*(normalize(vec3(-uDent.x*.6,.0001,-uDent.z))*.15+sin(position.yzx*19.)*sin(position.zxy*13.)*.06);");
    s.fragmentShader="varying float vDn;\n"+HEAD+(T?"uniform sampler2D uMask;\n":"")+s.fragmentShader.replace("#include <map_fragment>",`#include <map_fragment>
      float pm=1.,gl=0.,la=0.;${T?"vec4 mk=texture2D(uMask,vMapUv);pm=mk.r;gl=mk.g;la=mk.b;":""}
      vec3 raw=diffuseColor.rgb,seed=vec3(uWear.y);float W=uWear.x;
      vec3 pc=uPaint;if(uDoor.x!=0.&&vP.x*uDoor.x>.45&&vP.z>uDoor.y&&vP.z<uDoor.z&&vP.y<uDoor.w&&abs(vO.x)>.3)pc=uDoorC;
      float big=fb(vP*2.3+seed),fine=fb(vP*11.+seed),up=smoothstep(.45,.9,vO.y);
      float fade=W*smoothstep(.3,.62,big+up*.22)*(.35+.65*up);pc=mix(pc,mix(vec3(dot(pc,vec3(.33))),vec3(.62),.35),fade*.62);
      float shade=${T?"clamp(dot(raw,vec3(.333))/.86,0.,1.1)":"1."};vec3 cc=mix(raw,pc*shade,pm);
      float rf=length(vec2(vP.y-uAx.z,vP.z-uAx.x)),rr=length(vec2(vP.y-uAx.z,vP.z-uAx.y)),arch=max(1.-smoothstep(uAx.z*1.12,uAx.z*1.75,rf),1.-smoothstep(uAx.z*1.12,uAx.z*1.75,rr));
      float zone=max(arch,1.-smoothstep(.24,.62,vP.y));zone=max(zone,up*.35*step(.45,W));
      float ru=smoothstep(.0,.05,W*1.05*zone+(fine*.55+big*.45)*.95-1.03+.12*W)*pm*step(.02,W),halo=smoothstep(-.09,.03,W*1.05*zone+(fine*.55+big*.45)*.95-1.03+.12*W)*pm*step(.02,W);
      vec3 rc=mix(vec3(.075,.026,.011),vec3(.27,.105,.035),smoothstep(.3,.7,fb(vP*26.)));cc=mix(cc,cc*vec3(.72,.55,.42),halo*.6);cc=mix(cc,rc,ru);
      float dirt=(1.-smoothstep(.15,.95,vP.y+(big-.5)*.5))*(.12+.5*W)+up*fine*W*.25;cc=mix(cc,vec3(.23,.19,.14),clamp(dirt,0.,.75)*(1.-.4*gl));
      float soot=uWear.z*up*(1.-smoothstep(.12,.62,length(vec2(vP.x*.9-.05,vP.z-uHood))+(big-.5)*.7));cc=mix(cc,vec3(.012),soot*.93);
      cc=mix(cc,mix(vec3(.018,.026,.032),vec3(.16,.14,.11),dirt*.5),gl);
      cc=mix(cc,vec3(.62,.66,.68)*(1.-dirt*.5),la);cc=mix(cc,mix(vec3(.05),vec3(.3,.31,.32),step(.62,fb(vP*vec3(9.,30.,9.)))),vDn*smoothstep(.42,.6,fine)*.85);diffuseColor.rgb=cc;float dull=clamp(ru+dirt*.7+soot+fade*.55,0.,1.);`)
      .replace("#include <roughnessmap_fragment>","float roughnessFactor=mix(mix(mix(.6,.34,pm),.05,max(gl,la)),.92,dull*(1.-gl*.7));")
      .replace("#include <metalnessmap_fragment>","float metalnessFactor=(.3*pm+.6*la)*(1.-dull);")
      .replace("#include <clearcoat_normal_fragment_maps>","#include <clearcoat_normal_fragment_maps>\nif(vDn>.02){vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));normal=normalize(mix(normal,fn,vDn*.85));clearcoatNormal=normal;}")
      .replace("#include <lights_physical_fragment>","#include <lights_physical_fragment>\nmaterial.clearcoat*=max(max(pm,gl),la)*(1.-dull);")};
  m.customProgramCacheKey=()=>"carpaint"+T;return m}

// ---------- one car ----------
// Fills group g. o = {col, col2 (odd door), env}. Returns what world.js needs: length, bumper, where the price paper goes.
K.fill=function(g,c,o){
  const k=kind(c),P=packs[k],meta=P.meta,parts=P.parts,m=mats(o.env),pm=paint(k,c,o,o.env),feats=c.feats||[],flat=c.cond<30?c.id%4:-1;
  const near=new THREE.Group(),far=new THREE.Group(),lod=new THREE.LOD();lod.addLevel(near,0);lod.addLevel(far,FAR,.08);if(c.body==="coupe")lod.scale.set(1,.94,.97);g.add(lod);
  const add=(to,ge,ma,sh)=>{const x=new THREE.Mesh(ge,ma);x.castShadow=!!sh;to.add(x);return x},isP=n=>/paint$/.test(n),own=k==="jeep"&&c.model==="Cherokee";
  const mat=n=>isP(n)?pm:n==="tail"&&c.cond<40?m.tailDead:m[n]||m.trim;
  for(const n in parts){if(/^lo_|^bumper_/.test(n)||(n==="badge"&&!own))continue;const x=add(near,geo(k+n,()=>join([{g:parts[n]}])),mat(n),isP(n)||n==="trim");if(n==="lens"||n==="glass")x.renderOrder=1}
  const rim=feats.includes("rims")?m.chrome:c.cond<45?m.oldrim:m.alloy;
  add(near,geo(k+"rim"+flat,()=>join(corners(meta,flat,"wheel_rim"))),rim);add(near,geo(k+"tire"+flat,()=>join(corners(meta,flat,"wheel_rubber"))),m.rubber,true);
  // the bumper hangs from its own middle, so it can drop off
  let bumper=null;const bn=Object.keys(parts).filter(n=>/^bumper_/.test(n));
  if(bn.length){bumper=new THREE.Group();near.add(bumper);const mid=geo(k+"bmid",()=>{const b=new THREE.Box3();bn.forEach(n=>{const a=parts[n].pos;for(let i=0;i<a.length;i+=3)b.expandByPoint(new THREE.Vector3(a[i],a[i+1],a[i+2]))});return b.getCenter(new THREE.Vector3())});bumper.position.copy(mid);
    bn.forEach(n=>{const x=add(bumper,geo(k+n,()=>join([{g:parts[n]}])),mat(n.slice(7)),false);x.position.copy(mid).negate()})}
  // far away: paint plus one mesh for all the rest
  const lp=Object.keys(parts).find(n=>/^lo_.*paint$/.test(n));add(far,geo(k+lp,()=>join([{g:parts[lp]}])),pm,true);
  add(far,geo(k+"rest"+flat,()=>{const L=[];for(const n in parts){const q=n.replace(/^lo_/,"");if(q!==n&&!isP(n)&&FAR_COL[q])L.push({g:{...parts[n],uv:null},col:new THREE.Color(FAR_COL[q])})}
    ["rim","rubber"].forEach(q=>corners(meta,flat,"lowheel_"+q).forEach(w=>L.push({...w,col:new THREE.Color(FAR_COL[q])})));return join(L)}),m.far,true);
  if(feats.includes("sunroof")&&k!=="pickup"){const s=add(near,geo("sun",()=>new THREE.BoxGeometry(.78,.012,.5)),m.glass);s.position.set(0,meta.roof[1]+.006,meta.roof[2]+.12)}
  if(feats.includes("tow")){const s=add(near,geo("tow",()=>new THREE.BoxGeometry(.07,.07,.6)),m.steel);s.position.set(0,.36,meta.back[2]+.2)}
  const pl=add(near,geo("plate",()=>new THREE.PlaneGeometry(.31,.155)),m.plate);pl.position.set(0,meta.back[1]+.02,meta.back[2]-.02);pl.rotation.y=Math.PI;
  return{len:meta.L,W:meta.W,bumper,paper:meta.paper,scale:lod.scale,lod,wear:pm.userData.wear,dent:pm.userData.dent,hood:KIND[k].hood,hoodY:KIND[k].belt}};
K.kind=kind;window.CarKit=K;
})();
