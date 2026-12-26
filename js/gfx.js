"use strict";
// Graphics engine used by world.js:
//   1 procedural instancing (grass, trees, rocks, litter, skyline)   2 PBR textures (color + normal + roughness, all generated)
//   3 planar reflections (showroom floor, puddles)                    4 HDR emissive bloom
//   5 volumetric light (sun shafts through the shadow map, lamp haze) 6 color grading (time of day, rain, indoors)
// Quality is picked automatically from the frame rate; the player can override it.
(function(){
const X={};
const TIERS=["fastest","low","medium","high"];
X.Q={ high:{post:true,pr:1.5,msaa:4,refl:.5,vol:.5,steps:22,grass:1},
      medium:{post:true,pr:1.25,msaa:4,refl:.34,vol:.34,steps:12,grass:.55},
      low:{post:true,pr:1,msaa:2,refl:0,vol:0,steps:0,grass:.3},
      fastest:{post:false,pr:1.25,msaa:0,refl:0,vol:0,steps:0,grass:.15} };

// ---------- 2. PBR textures ----------
// Tileable value noise. n = lattice cells per tile.
function lattice(n,seed){const a=new Float32Array(n*n);let s=seed*7919+17;for(let i=0;i<a.length;i++){s=(s*16807)%2147483647;a[i]=s/2147483647}
  return (u,v)=>{u=(u%1+1)%1*n;v=(v%1+1)%1*n;const x=u|0,y=v|0,x1=(x+1)%n,y1=(y+1)%n;let f=u-x,g=v-y;f=f*f*(3-2*f);g=g*g*(3-2*g);
    const p=a[y*n+x],q=a[y*n+x1],r=a[y1*n+x],t=a[y1*n+x1];return p+(q-p)*f+(r-p)*g+(p-q-r+t)*f*g}}
const cl=v=>v<0?0:v>255?255:v;
// fn(u,v,o) fills o.h (height), o.r/g/b (0-255) and o.k (roughness 0-1). Returns the three maps.
function pbr(size,fn,rep,bump){
  const N=size*size,H=new Float32Array(N),o={h:0,r:0,g:0,b:0,k:1};
  const mk=()=>{const c=document.createElement("canvas");c.width=c.height=size;const g=c.getContext("2d");return{c,g,d:g.createImageData(size,size)}},A=mk(),B=mk(),C=mk();
  for(let y=0,i=0;y<size;y++)for(let x=0;x<size;x++,i++){fn(x/size,y/size,o);H[i]=o.h;const j=i*4;
    A.d.data[j]=cl(o.r);A.d.data[j+1]=cl(o.g);A.d.data[j+2]=cl(o.b);A.d.data[j+3]=255;C.d.data[j]=0;C.d.data[j+1]=cl(o.k*255);C.d.data[j+2]=0;C.d.data[j+3]=255}
  for(let y=0,i=0;y<size;y++){const yu=((y+size-1)%size)*size,yd=((y+1)%size)*size;for(let x=0;x<size;x++,i++){
    const dx=(H[y*size+(x+size-1)%size]-H[y*size+(x+1)%size])*bump,dy=(H[yd+x]-H[yu+x])*bump,l=1/Math.sqrt(dx*dx+dy*dy+1),j=i*4,d=B.d.data;
    d[j]=(dx*l*.5+.5)*255;d[j+1]=(dy*l*.5+.5)*255;d[j+2]=(l*.5+.5)*255;d[j+3]=255}}
  const T=(e,srgb)=>{e.g.putImageData(e.d,0,0);const t=new THREE.CanvasTexture(e.c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep[0],rep[1]);t.anisotropy=8;if(srgb)t.colorSpace=THREE.SRGBColorSpace;return t};
  return{map:T(A,true),normalMap:T(B),roughnessMap:T(C)};
}
X.asphalt=(rep,size)=>{const a=lattice(8,1),b=lattice(24,2),c=lattice(200,3),d=lattice(97,4),e=lattice(5,5),w1=lattice(9,6),w2=lattice(9,7);
  return pbr(size||1024,(u,v,o)=>{
    const big=a(u,v)*.6+b(u,v)*.4,st=c(u,v),st2=d(u,v),wu=u+(w1(u*2,v*2)-.5)*.09,wv=v+(w2(u*2,v*2)-.5)*.09;
    // cracks follow the edges between noise regions
    const cr=Math.abs(e(wu,wv)-.5),crack=cr<.012?1-cr/.012:0,patch=a(v+.31,u+.17)>.71?1:0,oil=Math.max(0,b(u*.5+.2,v*.5)-.74)*3.2;
    o.h=st*.5+st2*.35+big*.5-crack*2.2+patch*.25;
    const l=(patch?112:128)+(st-.5)*34+(st2-.5)*18+(big-.5)*26-crack*62-oil*50;o.r=l;o.g=l*.995;o.b=l*1.01;
    o.k=.96-oil*.45-(st>.86?.14:0)-patch*.05},rep,1.05)};
X.tiles=rep=>{const a=lattice(6,11),b=lattice(40,12),c=lattice(150,13);   // 2x2 waxed vinyl tiles with grout, scuffs and speckle
  return pbr(512,(u,v,o)=>{const tx=u*2,ty=v*2,fx=tx%1,fy=ty%1,e=Math.min(fx,1-fx,fy,1-fy),gr=e<.012?1:0,odd=((tx|0)+(ty|0))&1,sp=c(u,v),sc=Math.max(0,b(u*.4,v*3)-.7)*1.6,w=a(u,v);
    o.h=(gr?0:1)*.9+Math.min(1,e*18)*.25+w*.08;const l=gr?-52:(sp-.5)*20+(w-.5)*16-sc*18;
    o.r=(odd?176:146)+l;o.g=(odd?170:139)+l;o.b=(odd?150:118)+l;o.k=gr?.95:.2+w*.16+sc*.55+(sp>.9?.12:0)},rep,1.3)};
X.ceiling=rep=>{const c=lattice(120,21),d=lattice(48,22),s=lattice(4,23);
  return pbr(256,(u,v,o)=>{const e=Math.min(u,1-u,v,1-v),gr=e<.022?1:0,p=c(u,v),hole=p>.8?1:0,st=Math.max(0,s(u,v)-.8)*2;
    o.h=gr?1.6:1-hole*.7+d(u,v)*.2;const l=gr?16:-hole*42+(d(u,v)-.5)*12;o.r=207+l-st*24;o.g=202+l-st*42;o.b=184+l-st*74;o.k=gr?.45:.97},rep,.7)};
X.dirt=rep=>{const a=lattice(5,31),b=lattice(30,32),c=lattice(170,33);
  return pbr(512,(u,v,o)=>{const g=a(u,v)*.6+b(u,v)*.4,p=c(u,v),k=Math.max(0,Math.min(1,(g-.38)*3.4));   // dry dirt into scrubby green
    o.h=g*1.2+p*.9;const l=(p-.5)*36;o.r=136-k*46+l;o.g=122-k*8+l;o.b=88-k*28+l*.8;o.k=.97},rep,1.6)};
X.panel=(w,colors)=>{const gr=lattice(180,41),b=lattice(7,42);   // showroom wall: plaster above, stripes, wood panelling below. 3.2 m tall, one tile = 3.2 m wide
  const t=pbr(512,(u,v,o)=>{const y=(1-v)*3.2,n=gr(u,v);
    if(y<.95){const pl=(u*10)%1,seam=pl<.03||pl>.985,g=gr(u*4,v*.12)*.7+b(u*5,v*.5)*.3,cap=y>.9||y<.12;o.h=(seam&&!cap?0:1)+g*.2+(cap?.7:0);const l=(g-.5)*46-(seam&&!cap?42:0)-(y<.12?34:0)+(((u*10)|0)%3-1)*5;o.r=118+l;o.g=80+l*.8;o.b=48+l*.6;o.k=.42+g*.25}
    else{const s=y<1.17&&y>=.96?((y-.96)/.07)|0:-1,c=s>=0?[[239,185,53],[224,122,31],[179,38,30]][Math.min(2,s)]:[217,203,166],m=(b(u*2,v*2)-.5)*10+(n-.5)*7;o.h=1+n*.22+(s>=0?.12:0);o.r=c[0]+m;o.g=c[1]+m;o.b=c[2]+m;o.k=s>=0?.5:.88}},[w/3.2,1],1.1);
  [t.map,t.normalMap,t.roughnessMap].forEach(x=>{x.wrapT=THREE.ClampToEdgeWrapping});return t};
// Small shared grain so plain painted things (furniture, trim) don't look like flat plastic.
X.grain=()=>{const a=lattice(90,51),b=lattice(12,52);return pbr(256,(u,v,o)=>{const n=a(u,v),m=b(u,v);o.h=n*.6+m*.4;o.r=o.g=o.b=255;o.k=.78+n*.14+m*.08},[2,2],.7)};

// ---------- surfaces that reflect ----------
const NOISE=`float gHs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float gN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gHs(i),gHs(i+vec2(1,0)),f.x),mix(gHs(i+vec2(0,1)),gHs(i+vec2(1,1)),f.x),f.y);}
float gF(vec2 p){return gN(p)*.55+gN(p*2.1+7.)*.3+gN(p*4.3+3.)*.15;}`;
X.shared={uRefl:{value:null},uRM:{value:new THREE.Matrix4()},uOn:{value:0},uWet:{value:0},uT:{value:0}};
X.reflective=function(mat,kind){   // kind: "lot" (puddles) or "floor" (waxed)
  mat.onBeforeCompile=s=>{Object.assign(s.uniforms,X.shared);
    s.vertexShader=s.vertexShader.replace("#include <common>","#include <common>\nuniform mat4 uRM;varying vec3 vWp;varying vec4 vRf;")
      .replace("#include <project_vertex>","#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;vRf=uRM*vec4(vWp,1.);");
    let f=s.fragmentShader.replace("#include <common>","#include <common>\nuniform sampler2D uRefl;uniform float uOn,uWet,uT;varying vec3 vWp;varying vec4 vRf;\n"+NOISE+
      "\nvec3 gRefl(vec2 off,float lod){vec2 q=vRf.xy/vRf.w+off;float r=.0011*(1.+lod*2.);return(textureLod(uRefl,q+vec2(r,r),lod).rgb+textureLod(uRefl,q+vec2(-r,r),lod).rgb+textureLod(uRefl,q+vec2(r,-r),lod).rgb+textureLod(uRefl,q-vec2(r,r),lod).rgb)*.25;}");
    if(kind==="lot")f=f.replace("#include <map_fragment>",`#include <map_fragment>
      float gm=gF(vWp.xz*.13+3.7),pud=smoothstep(.62-uWet*.17,.66-uWet*.14,gm),damp=max(uWet*.75,smoothstep(.54-uWet*.17,.66-uWet*.14,gm)*.8);
      diffuseColor.rgb*=(.86+.3*gF(vWp.xz*.45))*(1.-.42*damp)*(1.-.35*pud);`)
      .replace("#include <roughnessmap_fragment>","#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.55,damp*.7);roughnessFactor=mix(roughnessFactor,.05,pud);")
      .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
      vec2 rip=(vec2(gN(vWp.xz*7.+uT*1.3),gN(vWp.zx*7.-uT*1.1))-.5)*(.03+uWet*.16);
      normal=normalize(mix(normal,normalize((viewMatrix*vec4(rip.x,1.,rip.y,0.)).xyz),pud));`)
      .replace("#include <opaque_fragment>",`{float nv=clamp(dot(normalize(vViewPosition),normal),0.,1.),fr=.03+.97*pow(1.-nv,4.);
      float a=uOn*fr*max(pud,damp*.22*uWet);if(a>.002)outgoingLight=mix(outgoingLight,gRefl(rip*.35,mix(3.,.4,pud)),min(a,.92));}
      #include <opaque_fragment>`);
    else f=f.replace("#include <opaque_fragment>",`{float nv=clamp(dot(normalize(vViewPosition),normal),0.,1.),fr=.13+.6*pow(1.-nv,2.6),gl=1.-smoothstep(.25,.8,roughnessFactor);
      if(uOn>0.){vec3 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);vec3 dn=normal-up;outgoingLight=mix(outgoingLight,gRefl(dn.xy*.035,.4+roughnessFactor*3.6),fr*gl*uOn);}}
      #include <opaque_fragment>`);
    s.fragmentShader=f};
  mat.customProgramCacheKey=()=>"gfx-"+kind;return mat;
};

// ---------- 1. procedural instancing ----------
const D=new THREE.Object3D();
X.instances=function(scene,geo,mat,list,o){   // list: [x,y,z,ry,sx,sy,sz,color,rx,rz]
  const m=new THREE.InstancedMesh(geo,mat,list.length),c=new THREE.Color();
  list.forEach((e,i)=>{D.position.set(e[0],e[1],e[2]);D.rotation.set(e[8]||0,e[3]||0,e[9]||0);D.scale.set(e[4]||1,e[5]||e[4]||1,e[6]||e[4]||1);D.updateMatrix();m.setMatrixAt(i,D.matrix);if(e[7]!=null)m.setColorAt(i,c.set(e[7]))});
  m.castShadow=!!(o&&o.shadow);m.receiveShadow=!(o&&o.noReceive);m.computeBoundingSphere();scene.add(m);return m;
};
function rng(s){return()=>(s=(s*16807)%2147483647)/2147483647}
X.nature=function(scene){
  const R=rng(4242),grass=[],out={grass,wind:{value:0}},n1=lattice(16,61);
  // a tuft: seven bent blades
  const P=[],Nn=[],C=[],b0=new THREE.Color(0x6f6f45),b1=new THREE.Color(0xffffff);
  for(let i=0;i<7;i++){const a=i/7*6.283+R()*.6,r=.03+R()*.07,h=.55+R()*.45,w=.03,ln=.14+R()*.24,x=Math.cos(a)*r,z=Math.sin(a)*r,px=-Math.sin(a)*w,pz=Math.cos(a)*w,mx=x+Math.cos(a)*ln*.35,mz=z+Math.sin(a)*ln*.35,tx=x+Math.cos(a)*ln,tz=z+Math.sin(a)*ln;
    const q=[[x-px,0,z-pz,0],[x+px,0,z+pz,0],[mx+px*.7,h*.55,mz+pz*.7,.6],[x-px,0,z-pz,0],[mx+px*.7,h*.55,mz+pz*.7,.6],[mx-px*.7,h*.55,mz-pz*.7,.6],[mx-px*.7,h*.55,mz-pz*.7,.6],[mx+px*.7,h*.55,mz+pz*.7,.6],[tx,h,tz,1]];
    q.forEach(v=>{P.push(v[0],v[1],v[2]);Nn.push(Math.cos(a)*.25,.95,Math.sin(a)*.25);const c=b0.clone().lerp(b1,v[3]);C.push(c.r,c.g,c.b)})}
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(Nn,3));g.setAttribute("color",new THREE.Float32BufferAttribute(C,3));
  const gm=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,side:THREE.DoubleSide});
  gm.onBeforeCompile=s=>{s.uniforms.uWind=out.wind;s.vertexShader=s.vertexShader.replace("#include <common>","#include <common>\nuniform float uWind;").replace("#include <begin_vertex>",`#include <begin_vertex>
    {vec3 o=instanceMatrix[3].xyz;float k=position.y*position.y;transformed.x+=k*(sin(uWind*1.7+o.x*.5+o.z*.3)*.16+sin(uWind*4.1+o.x*2.)*.05);transformed.z+=k*cos(uWind*1.3+o.z*.6)*.1;}`)
    // both faces of a blade are lit from above
    s.fragmentShader=s.fragmentShader.replace("#include <normal_fragment_begin>","vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;")};
  const cols=[0x7d8a3c,0x8f9445,0xa39a55,0x66793a,0xb3a566,0x5d7036];
  const patch=(n,x0,x1,z0,z1,hmin,hmax,clump)=>{const L=[];let guard=0;while(L.length<n&&guard++<n*8){const x=x0+R()*(x1-x0),z=z0+R()*(z1-z0);if(clump&&n1(x*.031,z*.031)+R()*.35<clump)continue;const s=hmin+R()*(hmax-hmin);L.push([x,-.02,z,R()*6.28,s*(.9+R()*.5),s,s,cols[R()*cols.length|0]])}
    const m=X.instances(scene,g,gm,L);m.layers.set(1);m.userData.full=L.length;grass.push(m)};
  patch(1500,-58,-28.3,-34,29,.4,1.05,.6);patch(1500,28.3,58,-34,29,.4,1.05,.6);patch(1300,-45,45,-52,-27.8,.4,1.1,.6);
  patch(900,-50,-3.4,27.8,29.9,.25,.6,.45);patch(900,3.4,50,27.8,29.9,.25,.6,.45);patch(1900,-55,55,42.2,58,.35,1,.6);
  // weeds winning against the asphalt: along the fence, the showroom walls and the dumpster
  patch(150,-27.8,-26.9,-27,27,.1,.3);patch(150,26.9,27.8,-27,27,.1,.3);patch(110,-27,-10.4,-27.2,-26.6,.1,.32);patch(110,10.4,27,-27.2,-26.6,.1,.32);
  patch(26,-10.6,-10.2,-27,-14,.08,.22);patch(26,10.2,10.6,-27,-14,.08,.22);
  // trees: trunk and leaves are two instanced meshes that share positions
  const spots=[],tr=[],lv=[];let guard=0;while(spots.length<74&&guard++<2000){const a=R()*6.283,r=40+R()*42,x=Math.cos(a)*r*1.1,z=Math.sin(a)*r;if(Math.abs(x)<33&&z>-33&&z<44||Math.abs(z-36)<9||spots.some(s=>Math.hypot(s[0]-x,s[1]-z)<4))continue;spots.push([x,z])}
  spots.forEach(([x,z])=>{const h=2.6+R()*2.6,w=.16+R()*.12;tr.push([x,h/2-.1,z,R()*6,w,h,w,[0x5a4632,0x6a543c,0x4c3c2c][R()*3|0]]);const c=[0x4d6b2e,0x5f7a34,0x3f5c2c,0x748238][R()*4|0];
    for(let i=0;i<5;i++){const s=1+R()*.95,a=i/5*6.28+R();lv.push([x+Math.cos(a)*(i?.95:0),h+(i?R()*1.1:1.2),z+Math.sin(a)*(i?.95:0),R()*6,s*1.1,s*.82,s*1.1,new THREE.Color(c).multiplyScalar(.85+R()*.35)])}});
  X.instances(scene,new THREE.CylinderGeometry(.6,1,1,7),new THREE.MeshStandardMaterial({roughness:.95}),tr);
  X.instances(scene,new THREE.IcosahedronGeometry(1,1),new THREE.MeshStandardMaterial({roughness:.95,flatShading:true}),lv);
  // rocks and litter
  const rk=[],lt=[];for(let i=0;i<420;i++){const s=.03+Math.pow(R(),4)*.3,side=R();const x=side<.35?-28.5-R()*20:side<.7?28.5+R()*20:(R()-.5)*110,z=side<.7?(R()-.5)*58:42.5+R()*12;rk.push([x,s*.2,z,R()*6,s*1.3,s*.8,s,[0x8a857a,0x76726a,0x9c958a][R()*3|0],R(),R()])}
  for(let i=0;i<150;i++){const s=.012+R()*.03,e=R()<.5?-1:1;rk.push([e*(24+R()*3.6),.01,(R()-.5)*52,R()*6,s,s*.7,s,0x77746c])}
  for(let i=0;i<46;i++){const e=R()<.5?-1:1;lt.push([e*(20+R()*7),.035,(R()-.5)*50,R()*6,.1+R()*.12,.006,.08+R()*.1,[0xd8d4c4,0xc8b890,0xb8c4d0,0xc04030][R()*4|0],(R()-.5)*.2,(R()-.5)*.2])}
  X.instances(scene,new THREE.IcosahedronGeometry(1,0),new THREE.MeshStandardMaterial({roughness:.95,flatShading:true}),rk);
  X.instances(scene,new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({roughness:.9}),lt);
  // skyline: one draw call, windows light up at dusk
  const sk=[],uv=[];guard=0;while(sk.length<64&&guard++<900){const a=R()*6.283,r=92+R()*46,x=Math.cos(a)*r,z=Math.sin(a)*r;if(Math.abs(z-36)<14)continue;const h=7+Math.pow(R(),2)*34,w=7+R()*11;sk.push([x,h/2,z,R()*.5,w,h,w,new THREE.Color([0x8a8f9a,0x9a8f86,0x7a8494,0xa09a90][R()*4|0])]);uv.push(Math.max(1,Math.round(w/6)),Math.max(1,Math.round(h/12)),R())}
  const wt=(()=>{const c=document.createElement("canvas");c.width=128;c.height=256;const q=c.getContext("2d");q.fillStyle="#3a404c";q.fillRect(0,0,128,256);for(let y=8;y<250;y+=16)for(let x=8;x<122;x+=16){q.fillStyle=R()<.34?"#f6dc92":"#1c212b";q.fillRect(x,y,9,9)}const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;t.colorSpace=THREE.SRGBColorSpace;return t})();
  const sg=new THREE.BoxGeometry(1,1,1);sg.setAttribute("aUv",new THREE.InstancedBufferAttribute(new Float32Array(uv),3));
  out.dusk={value:0};const sm=new THREE.MeshBasicMaterial({map:wt});
  sm.onBeforeCompile=s=>{s.uniforms.uDusk=out.dusk;s.vertexShader=s.vertexShader.replace("#include <common>","#include <common>\nattribute vec3 aUv;").replace("#include <uv_vertex>","#include <uv_vertex>\nvMapUv=vec2(uv.x*aUv.x+aUv.z,uv.y*aUv.y);");
    s.fragmentShader=s.fragmentShader.replace("#include <common>","#include <common>\nuniform float uDusk;").replace("#include <map_fragment>","vec4 wt=texture2D(map,vMapUv);float lit=smoothstep(.45,.6,wt.r);diffuseColor.rgb*=wt.rgb*mix(1.7,.6,uDusk);if(uDusk<1.)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.24,.3),lit*(1.-uDusk)*.7);diffuseColor.rgb=mix(diffuseColor.rgb,wt.rgb*(.7+uDusk*1.9),lit*(.06+.94*uDusk));")};
  X.instances(scene,sg,sm,sk,{noReceive:true});
  return out;
};

// ---------- 3-6. the frame ----------
const VS="varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
const VOL_FS=`#include <packing>
uniform sampler2D tD,tSh;uniform mat4 iP,cW,sM;uniform vec3 cP,sunD,sunC,lampC;uniform vec4 lamps[4];uniform vec2 dens;uniform float frame;varying vec2 vUv;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
  float d=texture2D(tD,vUv).x;vec4 v=iP*vec4(vUv*2.-1.,d*2.-1.,1.);v/=v.w;vec3 w=(cW*vec4(v.xyz,1.)).xyz,rd=w-cP;float L=length(rd);rd/=L;
  float M=min(L,46.),dt=M/float(STEPS),j=ign(gl_FragCoord.xy),acc=0.;
  for(int i=0;i<STEPS;i++){vec3 p=cP+rd*dt*(float(i)+j);vec4 q=sM*vec4(p,1.);vec3 s=q.xyz/q.w;float lit=1.;
    if(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.&&s.z<1.)lit=step(s.z-.002,unpackRGBAToDepth(texture2D(tSh,s.xy)));
    float in_=step(abs(p.x),10.)*step(-27.,p.z)*step(p.z,-14.)*step(p.y,3.2);
    acc+=lit*mix(dens.x*exp(-max(p.y,0.)*.09),dens.y,in_)*dt;}
  float mu=dot(rd,sunD),g=.62,ph=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5)*.55+.3;
  vec3 c=sunC*acc*ph;
  // light scattered around the lot lamps: exact integral along the view ray
  for(int i=0;i<4;i++){vec3 q=cP-lamps[i].xyz;float b=dot(rd,q),s=1./sqrt(max(dot(q,q)-b*b,.02));float a=s*(atan((min(L,120.)+b)*s)-atan(b*s));c+=lampC*lamps[i].w*a;}
  gl_FragColor=vec4(c,1.);}`;
const VBLUR_FS=`uniform sampler2D t,tD;uniform vec2 dir;uniform vec2 nf;varying vec2 vUv;
float z(vec2 u){float d=texture2D(tD,u).x*2.-1.;return 2.*nf.x*nf.y/(nf.y+nf.x-d*(nf.y-nf.x));}
void main(){float z0=z(vUv),W=0.;vec3 s=vec3(0.);for(int i=-3;i<=3;i++){vec2 u=vUv+dir*float(i);float w=exp(-float(i*i)*.16)*exp(-abs(z(u)-z0)/(.12*z0+.05));s+=texture2D(t,u).rgb*w;W+=w;}gl_FragColor=vec4(s/max(W,1e-4),1.);}`;
const PRE_FS=`uniform sampler2D t;uniform vec2 px;varying vec2 vUv;
vec3 f(vec2 u){vec3 c=min(texture2D(t,u).rgb,vec3(7.));float l=max(c.r,max(c.g,c.b)),k=clamp(l-.85,0.,.5);k=k*k/2.;return c*max(k,l-1.1)/max(l,1e-4);}
void main(){gl_FragColor=vec4((f(vUv+px)+f(vUv-px)+f(vUv+vec2(px.x,-px.y))+f(vUv+vec2(-px.x,px.y)))*.25,1.);}`;
const DOWN_FS=`uniform sampler2D t;uniform vec2 px;varying vec2 vUv;void main(){vec3 c=texture2D(t,vUv).rgb*4.;c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+vec2(px.x,-px.y)).rgb+texture2D(t,vUv+vec2(-px.x,px.y)).rgb;gl_FragColor=vec4(c/8.,1.);}`;
const UP_FS=`uniform sampler2D t,tB;uniform vec2 px;uniform float k;varying vec2 vUv;void main(){vec3 c=texture2D(t,vUv).rgb*4.;
  c+=(texture2D(t,vUv+vec2(px.x,0.)).rgb+texture2D(t,vUv-vec2(px.x,0.)).rgb+texture2D(t,vUv+vec2(0.,px.y)).rgb+texture2D(t,vUv-vec2(0.,px.y)).rgb)*2.;
  c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+vec2(px.x,-px.y)).rgb+texture2D(t,vUv+vec2(-px.x,px.y)).rgb;gl_FragColor=vec4(texture2D(tB,vUv).rgb+c/16.*k,1.);}`;
const COMP_FS=`uniform sampler2D tS,tB,tV;uniform float time,bloom,vol,vig,grain,flash,box,sat,con,expo;uniform vec3 lift,gain,shT,hiT;uniform vec2 res;varying vec2 vUv;
float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 sh(vec3 x){return mix(x,.72+.28*(1.-exp(-(x-.72)/.28)),step(.72,x));}   // highlights roll off instead of clipping
void main(){
  vec2 uv=vUv,d=uv-.5;float r2=dot(d,d),ca=.006*r2;
  vec3 c=vec3(texture2D(tS,uv+d*ca).r,texture2D(tS,uv).g,texture2D(tS,uv-d*ca).b);
  c+=texture2D(tV,uv).rgb*vol+texture2D(tB,uv).rgb*bloom;
  // grade: exposure and white balance in light, then tint shadows and highlights, saturation, contrast
  c=max(c*gain*expo+lift,0.);float l=dot(c,vec3(.2126,.7152,.0722)),t=smoothstep(.02,.75,l);
  c*=mix(shT,hiT,t);c=mix(vec3(l),c,sat);c=sh(max(c,0.));
  c=mix(c,c*c*(3.-2.*c),con);
  c*=1.-vig*smoothstep(.12,.7,r2*1.8);
  c=mix(c,vec3(.6,.03,.02),flash*.55*smoothstep(.05,.5,r2*2.2));
  c+=(hs(uv*res+fract(time)*100.)-.5)*grain*(.12+sqrt(max(l,0.)));
  c=mix(c,vec3(0.),step(.5-box,abs(uv.y-.5)));
  gl_FragColor=vec4(max(c,0.),1.);
  #include <colorspace_fragment>
}`;
// Looks by time of day (0 opening, 1 sunset), plus rain and indoors. Each: exposure, gain, shadow tint, highlight tint, saturation, contrast.
const LOOKS={t:[[0,1.02,[1,1,1.02],[.95,1,1.08],[1.03,1.01,.96],1.1,.24],[.45,1,[1.02,1,.98],[.97,1,1.05],[1.03,1.01,.96],1.15,.26],[.8,1.02,[1.05,1,.93],[.94,.98,1.1],[1.09,1.01,.88],1.18,.3],[1,1.12,[1.06,.99,.94],[.84,.95,1.2],[1.16,1,.82],1.16,.32]],
  rain:[0,.98,[.95,1,1.05],[.92,1,1.1],[.97,1,1.03],.82,.2],inside:[0,1.04,[1.04,1.01,.94],[.98,1,1],[1.05,1.01,.92],1.12,.3]};
const mixL=(a,b,k)=>a.map((v,i)=>Array.isArray(v)?v.map((q,j)=>q+(b[i][j]-q)*k):v+(b[i]-v)*k);

X.create=function(W,sun,o){   // o: {floor, lot, hide:[...], lamps:[Vector3...]}
  const R=W.R,scene=W.scene,cam=W.cam,post={on:true,flash:0,box:0};W.post=post;
  const HF=THREE.HalfFloatType,rt=(o2)=>new THREE.WebGLRenderTarget(4,4,Object.assign({type:HF,depthBuffer:false},o2));
  const sm=(fs,u,def)=>new THREE.ShaderMaterial({uniforms:u,vertexShader:VS,fragmentShader:fs,depthTest:false,depthWrite:false,defines:def||{}}),V2=()=>({value:new THREE.Vector2()}),V3=()=>({value:new THREE.Vector3(1,1,1)}),T_=()=>({value:null}),F=v=>({value:v});
  const BL=5,down=[],up=[];let q=X.Q.high,tier="high",w=4,h=4,main=null,refl=null,volA=null,volB=null;
  for(let i=0;i<BL;i++){down.push(rt());if(i<BL-1)up.push(rt())}
  const mat={pre:sm(PRE_FS,{t:T_(),px:V2()}),down:sm(DOWN_FS,{t:T_(),px:V2()}),up:sm(UP_FS,{t:T_(),tB:T_(),px:V2(),k:F(1)}),
    vb:sm(VBLUR_FS,{t:T_(),tD:T_(),dir:V2(),nf:V2()}),
    vol:sm(VOL_FS,{tD:T_(),tSh:T_(),iP:F(new THREE.Matrix4()),cW:F(new THREE.Matrix4()),sM:F(new THREE.Matrix4()),cP:V3(),sunD:V3(),sunC:V3(),lampC:V3(),lamps:F(o.lamps.map(p=>new THREE.Vector4(p.x,p.y,p.z,0))),dens:V2(),frame:F(0)},{STEPS:22}),
    comp:sm(COMP_FS,{tS:T_(),tB:T_(),tV:T_(),time:F(0),bloom:F(.55),vol:F(1),vig:F(.35),grain:F(.03),flash:F(0),box:F(0),sat:F(1.15),con:F(.25),expo:F(1),lift:F(new THREE.Vector3()),gain:V3(),shT:V3(),hiT:V3(),res:V2()})};
  const black=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);black.needsUpdate=true;
  const fs=new THREE.Scene(),fc=new THREE.OrthographicCamera(-1,1,1,-1,0,1),quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mat.comp);quad.frustumCulled=false;fs.add(quad);
  const pass=(m,to)=>{quad.material=m;R.setRenderTarget(to);R.render(fs,fc)};
  // --- quality ---
  function targets(){[main,refl,volA,volB].forEach(t=>{if(t){if(t.depthTexture)t.depthTexture.dispose();t.dispose()}});main=refl=volA=volB=null;if(!q.post)return;
    main=rt({depthBuffer:true,samples:q.msaa});if(q.vol){main.depthTexture=new THREE.DepthTexture(4,4,THREE.UnsignedIntType);volA=rt();volB=rt()}
    if(q.refl){refl=rt({depthBuffer:true,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});X.shared.uRefl.value=refl.texture}}
  const S2=(t,a,b)=>t&&t.setSize(Math.max(2,a|0),Math.max(2,b|0));
  W.gfxSize=(a,b)=>{w=a;h=b;if(!q.post)return;S2(main,w,h);S2(refl,w*q.refl,h*q.refl);S2(volA,w*q.vol,h*q.vol);S2(volB,w*q.vol,h*q.vol);let x=w/2,y=h/2;for(let i=0;i<BL;i++){S2(down[i],x,y);if(up[i])S2(up[i],x,y);x/=2;y/=2}mat.comp.uniforms.res.value.set(w,h)};
  function apply(t){tier=t;q=X.Q[t];post.on=q.post;W.quality=t;targets();X.shared.uOn.value=q.refl?1:0;if(q.steps&&mat.vol.defines.STEPS!==q.steps){mat.vol.defines.STEPS=q.steps;mat.vol.needsUpdate=true}
    (o.grass||[]).forEach(m=>{m.count=Math.ceil(m.userData.full*q.grass)});
    o.lot.envMap=q.refl?null:W.carEnv;o.lot.envMapIntensity=.22;o.lot.needsUpdate=true;
    if(!(window.Clips&&Clips.filming)){R.setPixelRatio(Math.min(window.devicePixelRatio||1,q.pr))}slow=0;t0=0;n=0;warm=performance.now()+4000;if(W.resize)W.resize()}
  // "auto" starts high and steps down while the game can't hold about 38 frames a second
  let auto=true,slow=0,t0=0,n=0,last=0,warm=0;
  W.gfxMode=()=>auto?"auto":tier;
  W.setQuality=(m,start)=>{auto=m==="auto"||!X.Q[m];try{localStorage.setItem("bobsGfx",auto?"auto":m)}catch(e){}apply(auto?start||W.gfxStart||"high":m)};
  function measure(){const now=performance.now(),dt=now-last;last=now;if(!auto||tier==="fastest"||now<warm||dt>1500||document.hidden||window.Clips&&Clips.filming){t0=0;n=0;return}
    if(!t0){t0=now;n=0;return}n++;if(now-t0>2000){slow=n/((now-t0)/1000)<38?slow+1:0;t0=0;if(slow>=2)apply(TIERS[TIERS.indexOf(tier)-1])}}
  // --- 3. planar reflection: the scene again from below the floor ---
  const vc=new THREE.PerspectiveCamera(),PY=.028,rot=new THREE.Matrix4(),pos=new THREE.Vector3(),look=new THREE.Vector3(),hid=[];
  function reflect(){
    pos.setFromMatrixPosition(cam.matrixWorld);if(pos.y<PY+.05)return;rot.extractRotation(cam.matrixWorld);
    look.set(0,0,-1).applyMatrix4(rot);vc.up.set(0,1,0).applyMatrix4(rot);vc.up.y*=-1;vc.position.set(pos.x,2*PY-pos.y,pos.z);vc.lookAt(vc.position.x+look.x,vc.position.y-look.y,vc.position.z+look.z);
    vc.updateMatrixWorld();vc.near=cam.near;vc.far=cam.far;vc.projectionMatrix.copy(cam.projectionMatrix);vc.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    X.shared.uRM.value.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    hid.length=0;o.hide.concat(W.gun||[],W.rainMesh||[]).forEach(m=>{if(m.visible){m.visible=false;hid.push(m)}});
    const au=R.shadowMap.autoUpdate;R.shadowMap.autoUpdate=false;R.setRenderTarget(refl);R.render(scene,vc);R.shadowMap.autoUpdate=au;hid.forEach(m=>{m.visible=true});
  }
  // --- 6. pick the look ---
  let cur=null,lt=0;
  function grade(){const now=performance.now(),dt=Math.min(.2,(now-lt)/1000);lt=now;const t=W.lastTime||0;let a=LOOKS.t[0],b=a;for(let i=0;i<LOOKS.t.length-1;i++)if(t>=LOOKS.t[i][0]){a=LOOKS.t[i];b=LOOKS.t[i+1]}
    let L=mixL(a,b,b[0]>a[0]?(t-a[0])/(b[0]-a[0]):0);L=mixL(L,LOOKS.rain,(W.rainAmt||0)*.8);
    if(pos.setFromMatrixPosition(cam.matrixWorld).z<-14&&Math.abs(pos.x)<10&&pos.z>-27)L=mixL(L,LOOKS.inside,.75);
    cur=cur?mixL(cur,L,Math.min(1,dt*2.5)):L;const u=mat.comp.uniforms;u.expo.value=cur[1];u.gain.value.fromArray(cur[2]);u.shT.value.fromArray(cur[3]);u.hiT.value.fromArray(cur[4]);u.sat.value=cur[5];u.con.value=cur[6]}
  W.gradeNow=()=>{cur=null};
  function volume(){const u=mat.vol.uniforms,sh=sun.shadow.map;if(!sh)return false;const t=W.lastTime||0,rn=W.rainAmt||0,dk=W.dusk||0;
    u.tD.value=main.depthTexture;u.tSh.value=sh.texture;u.iP.value.copy(cam.projectionMatrixInverse);u.cW.value.copy(cam.matrixWorld);u.cP.value.setFromMatrixPosition(cam.matrixWorld);u.sM.value.copy(sun.shadow.matrix);
    u.sunD.value.copy(sun.position).normalize();u.sunC.value.set(sun.color.r,sun.color.g,sun.color.b).multiplyScalar(sun.intensity);u.dens.value.set((.0014+dk*.0022+Math.max(0,.25-t)*.004)*(1-rn*.7),(.1+dk*.035)*(1-rn*.7));
    u.lampC.value.set(1,.7,.4).multiplyScalar(dk*(.16+rn*.12));u.lamps.value.forEach(l=>{l.w=1});
    pass(mat.vol,volA);const b=mat.vb.uniforms;b.tD.value=main.depthTexture;b.nf.value.set(cam.near,cam.far);b.t.value=volA.texture;b.dir.value.set(1.2/volA.width,0);pass(mat.vb,volB);b.t.value=volB.texture;b.dir.value.set(0,1.2/volA.height);pass(mat.vb,volA);return true}
  function bloom(){const P=(m,s)=>m.uniforms.px.value.set(1/s.width,1/s.height);
    mat.pre.uniforms.t.value=main.texture;P(mat.pre,main);pass(mat.pre,down[0]);
    for(let i=1;i<BL;i++){mat.down.uniforms.t.value=down[i-1].texture;P(mat.down,down[i-1]);pass(mat.down,down[i])}
    for(let i=BL-2;i>=0;i--){const s=i===BL-2?down[BL-1]:up[i+1];mat.up.uniforms.t.value=s.texture;mat.up.uniforms.tB.value=down[i].texture;P(mat.up,s);pass(mat.up,up[i])}}
  W.render=function(){
    measure();X.shared.uT.value=performance.now()/1000%1000;X.shared.uWet.value=W.rainAmt||0;
    if(!q.post||!main){R.setRenderTarget(null);R.render(scene,cam);return}
    try{
      cam.updateMatrixWorld();if(refl)reflect();
      R.setRenderTarget(main);R.render(scene,cam);
      const v=volA&&volume();bloom();grade();
      const u=mat.comp.uniforms;u.tS.value=main.texture;u.tB.value=up[0].texture;u.tV.value=v?volA.texture:black;u.time.value=performance.now()/1000%100;u.flash.value=post.flash;u.box.value=post.box;
      pass(mat.comp,null);
    }catch(e){console.warn("graphics fell back",e);auto=false;apply("fastest");R.setRenderTarget(null);R.render(scene,cam)}
  };
  X.dbg={mat,get main(){return main},get refl(){return refl},get volA(){return volA},up};
  let saved="auto";try{saved=localStorage.getItem("bobsGfx")||"auto"}catch(e){}
  auto=!X.Q[saved];apply(auto?"high":saved);
};
window.Gfx=X;
})();
