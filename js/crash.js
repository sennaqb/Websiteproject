"use strict";
// These cars are junk: smoke, steam, fire and sparks (one draw call of soft sprites), real crashes with Jolt Physics,
// and "Lot Cam", a little security-camera picture that cuts in when something goes wrong where Miguel can't see it.
// Jolt (lib/jolt, 0.9 MB on the wire) is fetched only when a crash is on its way. If it can't load, a small built-in
// stand-in shoves the cars around instead.
(function(){
const phone=matchMedia("(pointer:coarse)").matches,rnd=(a,b)=>a+Math.random()*(b-a),V=(x,y,z)=>new THREE.Vector3(x,y,z),C={};
let W=null,wind=.5;

// ---------- particles ----------
const MAX=phone?230:460,parts=[];let geo=null,cloud=null,glowTex=null;
// tile: 0 puff, 1 flame, 2 spark, 3 shard. add: how additive (fire glows, smoke covers).
const KIND={
  smoke:{tile:0,add:0,life:[2.4,3.8],size:[.35,.55,2.3],col:[[.07,.065,.06],[.24,.235,.23]],a:.62,v:[.35,1.5],lift:.55,drag:.7},
  light:{tile:0,add:0,life:[2,3.2],size:[.25,.4,1.7],col:[[.42,.42,.42],[.66,.66,.67]],a:.42,v:[.3,1.3],lift:.4,drag:.8},
  steam:{tile:0,add:.12,life:[.9,1.7],size:[.12,.2,1.25],col:[[.86,.88,.9],[.9,.92,.95]],a:.5,v:[.5,2.4],lift:.2,drag:1.6},
  dust:{tile:0,add:0,life:[.9,1.8],size:[.4,.7,1.9],col:[[.42,.36,.29],[.46,.41,.35]],a:.42,v:[1.6,.5],lift:.05,drag:2.2},
  fire:{tile:1,add:.93,life:[.35,.75],size:[.75,1.05,.3],col:[[3.4,1.5,.34],[1.9,.36,.04]],a:.85,v:[.3,1.9],lift:1.6,drag:.5},
  ember:{tile:2,add:1,life:[.9,2],size:[.05,.09,.03],col:[[5,1.8,.3],[2.4,.4,.05]],a:1,v:[.7,2.6],lift:.5,drag:.4},
  spark:{tile:2,add:1,life:[.25,.8],size:[.06,.11,.03],col:[[7,4.6,1.8],[3.6,1,.15]],a:1,v:[4.2,3.2],lift:-9,drag:.4,hop:.35},
  glass:{tile:3,add:.25,life:[1.2,2.2],size:[.05,.1,.05],col:[[.8,.95,1],[.7,.85,.9]],a:.95,v:[2.6,2.6],lift:-9.8,drag:.2,hop:.3}};
function atlas(){
  const c=document.createElement("canvas");c.width=c.height=256;const g=c.getContext("2d");
  const blob=(x,y,r,a)=>{const q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,`rgba(255,255,255,${a})`);q.addColorStop(.5,`rgba(255,255,255,${a*.45})`);q.addColorStop(1,"rgba(255,255,255,0)");g.fillStyle=q;g.beginPath();g.arc(x,y,r,0,7);g.fill()};
  let s=7;const R=()=>(s=(s*16807)%2147483647)/2147483647;
  for(let i=0;i<26;i++){const a=R()*6.28,d=R()*30;blob(64+Math.cos(a)*d,64+Math.sin(a)*d,14+R()*20,.3)}
  for(let i=0;i<30;i++){const k=i/30,w=26*Math.sin(Math.min(1,k*1.5+.18)*Math.PI*.82);blob(192+(R()-.5)*w,112-k*92,(1-k)*22+5,.34)}
  blob(64,192,58,1);blob(64,192,24,1);
  g.fillStyle="#fff";g.beginPath();g.moveTo(150,170);g.lineTo(232,182);g.lineTo(196,238);g.fill();
  const t=new THREE.CanvasTexture(c);t.flipY=false;return t}
function initParts(){
  geo=new THREE.BufferGeometry();["position","aD","aC"].forEach((n,i)=>{const b=new THREE.BufferAttribute(new Float32Array(MAX*(i?4:3)),i?4:3);b.setUsage(THREE.DynamicDrawUsage);geo.setAttribute(n,b)});
  const m=new THREE.ShaderMaterial({uniforms:{t:{value:atlas()},uS:{value:400}},transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
    vertexShader:"attribute vec4 aD;attribute vec4 aC;varying vec4 vC,vD;uniform float uS;void main(){vC=aC;vD=aD;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(aD.x*uS/max(.05,-p.z),1.,1000.);}",
    fragmentShader:"uniform sampler2D t;varying vec4 vC,vD;void main(){vec2 p=gl_PointCoord-.5;float s=sin(vD.y),c=cos(vD.y);p=mat2(c,-s,s,c)*p+.5;if(p.x<0.||p.y<0.||p.x>1.||p.y>1.)discard;p=clamp(p,.02,.98)*.5+vec2(mod(vD.z,2.),floor(vD.z*.5))*.5;float a=texture2D(t,p).a*vC.a;gl_FragColor=vec4(vC.rgb*a,a*(1.-vD.w));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}"});
  const vp=new THREE.Vector4();
  cloud=new THREE.Points(geo,m);cloud.frustumCulled=false;cloud.visible=false;cloud.renderOrder=6;
  cloud.onBeforeRender=(R,s,cam)=>{const rt=R.getRenderTarget(),h=rt?rt.height:R.getCurrentViewport(vp).w;m.uniforms.uS.value=h*cam.projectionMatrix.elements[5]*.5;m.uniformsNeedUpdate=true};
  W.scene.add(cloud);
}
function puff(kind,x,y,z,o){
  const k=KIND[kind];if(!k||!W)return;if(parts.length>=MAX)parts.splice(0,1);
  const a=Math.random()*6.28,s=Math.random()*k.v[0],d=o&&o.dir;
  parts.push({k,x,y,z,vx:Math.cos(a)*s+(d?d.x:0),vy:k.v[1]*rnd(.6,1.25)+(d?d.y:0),vz:Math.sin(a)*s+(d?d.z:0),t:0,life:rnd(k.life[0],k.life[1]),s0:rnd(k.size[0],k.size[1])*(o&&o.s||1),s1:k.size[2]*rnd(.75,1.2)*(o&&o.s||1),r:kind==="fire"?rnd(-.3,.3):a,w:kind==="fire"?0:rnd(-.7,.7)*(k.hop?8:1)})}
C.burst=function(kind,p,n,o){n=Math.ceil(n*(phone?.55:1));for(let i=0;i<n;i++)puff(kind,p.x+rnd(-.2,.2),p.y+rnd(-.1,.1),p.z+rnd(-.2,.2),o)};
function stepParts(dt){
  const P=geo.attributes.position.array,D=geo.attributes.aD.array,Q=geo.attributes.aC.array;let n=0;
  for(let i=0;i<parts.length;i++){const p=parts[i],k=p.k;p.t+=dt;if(p.t>=p.life)continue;
    const f=p.t/p.life,dr=Math.exp(-k.drag*dt);p.vx*=dr;p.vz*=dr;p.vy=p.vy*(k.hop?1:dr)+k.lift*dt*(k.hop?1:1.2);if(k.tile===0)p.vx+=wind*dt*f;
    p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.r+=p.w*dt;if(k.hop&&p.y<.03){p.y=.03;p.vy=Math.abs(p.vy)*k.hop;p.vx*=.6;p.vz*=.6}
    const fade=k.tile===0?Math.min(1,f*7)*(1-f)*(1-f*.35):k.tile===1?Math.min(1,f*9)*(1-f*f):1-f*f;
    P[n*3]=p.x;P[n*3+1]=p.y;P[n*3+2]=p.z;D[n*4]=p.s0+(p.s1-p.s0)*(k.tile===0?Math.sqrt(f):f);D[n*4+1]=p.r;D[n*4+2]=k.tile;D[n*4+3]=k.add;
    for(let j=0;j<3;j++)Q[n*4+j]=k.col[0][j]+(k.col[1][j]-k.col[0][j])*f;Q[n*4+3]=k.a*fade;parts[n++]=p}
  parts.length=n;cloud.visible=n>0;geo.setDrawRange(0,n);if(n)for(const a in geo.attributes)geo.attributes[a].needsUpdate=true}

// ---------- a car that smokes, steams or burns ----------
const fumes=new Map(),tmp=new THREE.Vector3(),tq=new THREE.Quaternion(),tm=new THREE.Matrix4();
const hoodOf=m=>{const u=m.userData;return V(0,u.hoodY||.95,u.hood||(u.len||4.6)*.31)};
C.fume=function(mesh,kind,dur,o){C.clear(mesh);fumes.set(mesh,Object.assign({kind,t:0,dur:dur||20,acc:0,at:hoodOf(mesh),glow:null},o||{}))};
C.clear=function(mesh){const f=fumes.get(mesh);if(f&&f.glow)W.scene.remove(f.glow);fumes.delete(mesh)};
C.state=mesh=>{const f=fumes.get(mesh);return f?f.kind:null};
C.burning=mesh=>C.state(mesh)==="fire";
// a fire extinguisher (or somebody's coffee)
C.douse=function(mesh){const f=fumes.get(mesh);if(!f)return;const p=mesh.localToWorld(f.at.clone());if(f.glow)W.scene.remove(f.glow);fumes.set(mesh,{kind:"steam",t:0,dur:5,acc:0,at:f.at,glow:null});C.burst("steam",p,26);C.burst("light",p,10);if(window.Sfx&&Sfx.hiss)Sfx.hiss()};
function stepFumes(dt){
  fumes.forEach((f,mesh)=>{
    f.t+=dt;if(!mesh.parent||f.t>f.dur){const was=f.kind;C.clear(mesh);if(mesh.parent&&was==="fire"){C.fume(mesh,"smoke",9);if(f.out)f.out(mesh)}return}
    const amt=Math.min(1,f.t*1.2,(f.dur-f.t)*.6)*(phone?.55:1);f.acc+=dt;mesh.updateMatrixWorld();
    const put=(kind,rate,sx,sz,y,o)=>{f[kind]=(f[kind]||0)+dt*rate*amt;while(f[kind]>1){f[kind]--;tmp.set(f.at.x+rnd(-sx,sx),f.at.y+(y||0),f.at.z+rnd(-sz,sz)).applyMatrix4(mesh.matrixWorld);puff(kind,tmp.x,tmp.y,tmp.z,o)}};
    if(f.kind==="steam"){put("steam",24,.45,.12,0)}
    if(f.kind==="smoke"){put("light",9,.4,.3,0);put("smoke",6,.4,.3,0)}
    if(f.kind==="fire"){put("fire",44,.52,.42,-.02);put("smoke",10,.4,.35,.75,{s:1.25});put("ember",6,.4,.3,.3);
      const w=mesh.userData.wear;if(w&&w.z<1)w.z=Math.min(1,w.z+dt*.09*(f.burn||1));
      if(!f.glow){f.glow=new THREE.Mesh(new THREE.PlaneGeometry(7,7),new THREE.MeshBasicMaterial({map:glowTex,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,color:0xff7a22}));f.glow.rotation.x=-Math.PI/2;f.glow.renderOrder=2;W.scene.add(f.glow)}
      tmp.copy(f.at).applyMatrix4(mesh.matrixWorld);f.glow.position.set(tmp.x,.04,tmp.z);f.glow.material.opacity=amt*(.36+Math.sin(f.t*23)*.09+Math.sin(f.t*37)*.07)}
  })}

// ---------- damage you can see ----------
// c.dmg (saved with the car): s = burnt hood 0..1, d = dent [x,y,z,radius] in the car's own space
C.dent=function(c,mesh,world,r){const p=mesh.worldToLocal(world.clone()),d=[p.x,Math.max(.35,Math.min(.95,p.y)),p.z,r].map(v=>+v.toFixed(2));if(c){c.dmg=c.dmg||{};c.dmg.d=d}const u=mesh.userData.dent;if(u)u.fromArray(d)};
C.wear=function(g,c){const q=c.dmg;if(!q)return;if(q.d&&g.userData.dent)g.userData.dent.fromArray(q.d);if(q.s&&g.userData.wear)g.userData.wear.z=Math.max(g.userData.wear.z,q.s)};

// ---------- physics ----------
let J=null,jolt=null,iface=null,loading=null,hint=0;
C.engine=()=>iface?"jolt":"simple";
C.load=function(){return loading||(loading=(async()=>{
  const mod=await import(new URL("lib/jolt/jolt-physics.wasm-compat.js",document.baseURI).href);J=await mod.default();
  const s=new J.JoltSettings(),pf=new J.ObjectLayerPairFilterTable(2);pf.EnableCollision(0,1);pf.EnableCollision(1,1);
  const b0=new J.BroadPhaseLayer(0),b1=new J.BroadPhaseLayer(1),bi=new J.BroadPhaseLayerInterfaceTable(2,2);bi.MapObjectToBroadPhaseLayer(0,b0);bi.MapObjectToBroadPhaseLayer(1,b1);J.destroy(b0);J.destroy(b1);
  s.mObjectLayerPairFilter=pf;s.mBroadPhaseLayerInterface=bi;s.mObjectVsBroadPhaseLayerFilter=new J.ObjectVsBroadPhaseLayerFilterTable(bi,2,pf,2);
  jolt=new J.JoltInterface(s);J.destroy(s);iface=jolt.GetPhysicsSystem().GetBodyInterface();
  // the lot: the ground, the showroom and the fence
  [[40,.5,40,0,-.5,0],[11,3,3,0,3,-17],[26,2,.3,0,2,25],[.3,2,26,-25.6,2,0],[.3,2,26,25.6,2,0]].forEach(q=>joltBody(boxShape(q[0],q[1],q[2]),V(q[3],q[4],q[5]),new THREE.Quaternion(),null,.8,.1));
})().catch(e=>{console.warn("physics: using the simple version.",e&&e.message||e);J=jolt=iface=null}))};
function boxShape(x,y,z){const h=new J.Vec3(x,y,z),s=new J.BoxShape(h,Math.min(.03,x*.4,y*.4,z*.4));J.destroy(h);return s}
function joltBody(shape,p,q,mass,fr,re,v,w){
  const P=new J.RVec3(p.x,p.y,p.z),Q=new J.Quat(q.x,q.y,q.z,q.w),s=new J.BodyCreationSettings(shape,P,Q,mass?J.EMotionType_Dynamic:J.EMotionType_Static,mass?1:0);
  s.mFriction=fr;s.mRestitution=re;if(mass){s.mOverrideMassProperties=J.EOverrideMassProperties_CalculateInertia;s.mMassPropertiesOverride.mMass=mass;s.mLinearDamping=.05;s.mAngularDamping=.12}
  const b=iface.CreateBody(s);iface.AddBody(b.GetID(),mass?J.EActivation_Activate:J.EActivation_DontActivate);J.destroy(P);J.destroy(Q);J.destroy(s);
  if(mass&&(v||w)){const a=new J.Vec3(v?v.x:0,v?v.y:0,v?v.z:0),c=new J.Vec3(w?w.x:0,w?w.y:0,w?w.z:0);b.SetLinearVelocity(a);b.SetAngularVelocity(c);J.destroy(a);J.destroy(c)}
  return b}
// Everything that is moving: {mesh, off (middle of the box in mesh space), half, body | v,w, car, t}
let bodies=[],acc=0,run=null;
function addBody(o){   // o: mesh, half, off, mass, v, w, car, round
  const m=o.mesh;m.updateMatrixWorld();const c=o.off.clone().applyQuaternion(m.quaternion).add(m.position);
  const b={mesh:m,half:o.half,off:o.off,car:!!o.car,data:o.data,t:0,v:o.v?o.v.clone():V(0,0,0),w:o.w?o.w.clone():V(0,0,0),mass:o.mass,round:o.round,body:null,last:0,from:m.position.clone(),yaw0:m.rotation.y};
  if(iface){let sh;if(o.round){sh=new J.CylinderShape(o.half.x,o.half.z,.01)}else sh=boxShape(o.half.x,o.half.y,o.half.z);
    let q=m.quaternion.clone();if(o.round)q.multiply(LAY);b.body=joltBody(sh,c,q,o.mass,o.car?.62:.5,o.car?.12:.32,b.v,b.w)}
  bodies.push(b);return b}
const LAY=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),Math.PI/2),LAYI=LAY.clone().invert();   // Jolt's cylinders stand on y; our hubcaps spin on x
function kill(b){if(b.body){iface.RemoveBody(b.body.GetID());iface.DestroyBody(b.body.GetID());b.body=null}b.dead=true}
C.drop=function(mesh){bodies.forEach(b=>{if(b.mesh===mesh){kill(b);mesh.position.y=0;mesh.rotation.set(0,mesh.rotation.y,0)}});bodies=bodies.filter(b=>!b.dead)};
const yawOf=q=>{const f=V(0,0,1).applyQuaternion(q);return Math.atan2(f.x,f.z)};
function pull(b){   // Jolt -> three
  const p=b.body.GetPosition(),r=b.body.GetRotation(),m=b.mesh;tq.set(r.GetX(),r.GetY(),r.GetZ(),r.GetW());if(b.round)tq.multiply(LAYI);
  m.quaternion.copy(tq);tmp.copy(b.off).applyQuaternion(tq);m.position.set(p.GetX()-tmp.x,p.GetY()-tmp.y,p.GetZ()-tmp.z);
  const v=b.body.GetLinearVelocity(),w=b.body.GetAngularVelocity();b.v.set(v.GetX(),v.GetY(),v.GetZ());b.w.set(w.GetX(),w.GetY(),w.GetZ())}
// the stand-in: cars are two circles sliding on the ground, loose parts bounce
function simple(dt){
  const cars=bodies.filter(b=>b.car);
  cars.forEach(b=>{const s=b.v.length(),k=Math.max(0,s-5.6*dt);if(s>0)b.v.multiplyScalar(k/s);b.w.y*=Math.exp(-2.6*dt);b.mesh.position.addScaledVector(b.v,dt);b.mesh.rotation.y+=b.w.y*dt;b.mesh.rotation.z*=Math.exp(-3*dt)});
  const pts=b=>[-1,1].map(s=>{const a=b.mesh.rotation.y,l=b.half.z*.5*s;return V(b.mesh.position.x+Math.sin(a)*l,0,b.mesh.position.z+Math.cos(a)*l)});
  for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++){const a=cars[i],b=cars[j],R=(a.half.x+b.half.x)*1.12;
    pts(a).forEach(p=>pts(b).forEach(q=>{const n=q.clone().sub(p),d=n.length();if(d>=R||d<.01)return;n.divideScalar(d);const o=(R-d)*.3;a.mesh.position.addScaledVector(n,-o);b.mesh.position.addScaledVector(n,o);
      const rel=a.v.clone().sub(b.v).dot(n);if(rel<=0)return;const im=rel*.58;a.v.addScaledVector(n,-im);b.v.addScaledVector(n,im);
      const tw=(b2,c,s)=>{const r=c.clone().sub(b2.mesh.position);b2.w.y+=(r.z*n.x-r.x*n.z)*im*.42*s};tw(a,p,-1);tw(b,q,1);b.mesh.rotation.z=Math.max(-.07,Math.min(.07,n.x*im*.02))}))}
  bodies.forEach(b=>{if(b.car)return;const m=b.mesh,lo=b.round&&Math.abs(b.v.x)+Math.abs(b.v.z)>.7?b.half.y:Math.min(b.half.x,b.half.y)+.01;b.v.y-=9.8*dt;m.position.addScaledVector(b.v,dt);
    if(b.round&&lo===b.half.y){m.rotation.x+=dt*Math.hypot(b.v.x,b.v.z)/b.half.y}else if(m.position.y>lo+.03){m.rotation.x+=b.w.x*dt;m.rotation.y+=b.w.y*dt}
    if(m.position.y<lo){m.position.y=lo;b.v.y=Math.abs(b.v.y)>1?-b.v.y*.35:0;const f=Math.exp(-(b.round?.7:4)*dt);b.v.x*=f;b.v.z*=f;b.w.multiplyScalar(.8);if(b.round&&lo!==b.half.y)m.rotation.set(0,m.rotation.y,Math.PI/2-.04);if(!b.round)m.rotation.x*=.8}
    if(Math.abs(m.position.x)>24.6)b.v.x*=-.5,m.position.x=Math.sign(m.position.x)*24.6;if(m.position.z<-13&&Math.abs(m.position.x)<11)b.v.z=Math.abs(b.v.z)})}
function stepBodies(dt){
  if(!bodies.length)return;acc=Math.min(acc+dt,.1);
  while(acc>=1/60){acc-=1/60;if(iface)jolt.Step(1/60,1);else simple(1/60)}
  bodies.forEach(b=>{b.t+=dt;if(b.body)pull(b);
    if(b.car&&run){const s=b.v.length();if(!b.lead&&!b.hit&&s>.7){b.hit=true;if(run.onHit)run.onHit(b.mesh,b.data)}b.last=s}});
  // loose parts settle and stay where they landed
  bodies=bodies.filter(b=>{if(b.car)return true;const s=b.v.length()+b.w.length()*.2;if(b.t>9||b.t>1.5&&s<.08){kill(b);return false}
    if(b.round&&s>1.2&&b.mesh.position.y<b.half.y*1.3&&Math.random()<dt*7)C.burst("spark",b.mesh.position,1);return true});
  if(run){run.t+=dt;const cars=bodies.filter(b=>b.car);
    if(run.t>1.4&&cars.every(b=>b.v.length()<.18&&b.w.length()<.25)||run.t>5.5||!cars.length){
      cars.forEach(b=>{kill(b);const m=b.mesh,y=yawOf(m.quaternion);let x=m.position.x,z=m.position.z;
        if(!b.lead){const d=Math.hypot(x-b.from.x,z-b.from.z),k=d>1.7?1.7/d:1;x=b.from.x+(x-b.from.x)*k;z=b.from.z+(z-b.from.z)*k}   // nobody gets shoved into the aisle for good
        ease.push({m,t:0,q0:m.quaternion.clone(),q1:new THREE.Quaternion().setFromAxisAngle(V(0,1,0),y),p0:m.position.clone(),p1:V(x,0,z)})});
      bodies=bodies.filter(b=>!b.car);const r=run;run=null;if(r.done)r.done()}}}
const ease=[];   // the last wobble back onto four wheels
function stepEase(dt){for(let i=ease.length-1;i>=0;i--){const e=ease[i];e.t=Math.min(1,e.t+dt*1.7);const k=e.t*e.t*(3-2*e.t);e.m.quaternion.slerpQuaternions(e.q0,e.q1,k);e.m.position.lerpVectors(e.p0,e.p1,k);if(e.t>=1){e.m.rotation.set(0,yawOf(e.q1),0);ease.splice(i,1)}}}
C.easing=mesh=>ease.some(e=>e.m===mesh);
C.busy=()=>!!run;
const carBody=(mesh,o)=>{const u=mesh.userData,h=V((u.W||1.8)/2,.56,(u.len||4.6)/2);return addBody(Object.assign({mesh,half:h,off:V(0,.57,0),mass:1250,car:true},o))};
// lead: {mesh, v, w}; others: [{mesh, data}]; onHit(mesh, data) for each car that gets shoved; done() when it is all over
C.crash=function(o){
  if(run)return false;run={t:0,onHit:o.onHit,done:o.done};
  carBody(o.mesh,{v:o.v,w:o.w,data:o.data}).lead=true;o.others.forEach(q=>carBody(q.mesh,{data:q.data}));return true};

// ---------- loose parts ----------
const loose=[],hubGeo=()=>C._hg||(C._hg=(()=>{const g=new THREE.CylinderGeometry(.19,.205,.035,28,1);g.rotateZ(-Math.PI/2);return g})());
let hubMat=null;
C.hubcap=function(car,dir){
  if(!hubMat){const c=document.createElement("canvas");c.width=c.height=128;const g=c.getContext("2d");g.fillStyle="#b9bec4";g.fillRect(0,0,128,128);g.translate(64,64);for(let i=0;i<14;i++){g.rotate(Math.PI/7);g.fillStyle=i%2?"#6d7278":"#8b9096";g.beginPath();g.moveTo(-5,-20);g.lineTo(5,-20);g.lineTo(9,-54);g.lineTo(-9,-54);g.fill()}g.fillStyle="#e2e6ea";g.beginPath();g.arc(0,0,15,0,7);g.fill();
    const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;hubMat=[new THREE.MeshStandardMaterial({color:0x9a9fa5,roughness:.35,metalness:.8,envMap:W.carEnv||null}),...[0,1].map(()=>new THREE.MeshStandardMaterial({map:t,roughness:.32,metalness:.65,envMap:W.carEnv||null}))]}
  const u=car.userData,sx=Math.random()<.5?-1:1,m=new THREE.Mesh(hubGeo(),hubMat),d=dir||V(0,0,1).applyQuaternion(car.quaternion);m.castShadow=true;
  m.position.set(sx*((u.W||1.8)/2+.12),.24,(u.len||4.6)*.3).applyMatrix4(car.matrixWorld);m.rotation.y=Math.atan2(d.x,d.z)+rnd(-.35,.35);W.scene.add(m);loose.push({m});
  const f=V(0,0,1).applyQuaternion(m.quaternion),sp=rnd(4.5,6.5),ax=V(1,0,0).applyQuaternion(m.quaternion);
  addBody({mesh:m,round:true,half:V(.018,.2,.2),off:V(0,0,0),mass:1.4,v:f.clone().multiplyScalar(sp).setY(.8),w:ax.multiplyScalar(sp/.2)});return m};
// the front bumper: real cars have one that comes loose; the others lose a hubcap instead
C.bumperOff=function(car,v){
  const b=car&&car.userData.bumper;if(!b||b.userData.dropped||!b.parent)return false;b.userData.dropped=true;
  car.updateMatrixWorld(true);const home={p:b.parent,x:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()},s=V(1,1,1);b.updateMatrixWorld(true);b.matrixWorld.decompose(b.position,b.quaternion,s);b.scale.copy(s);home.p.remove(b);W.scene.add(b);loose.push({m:b,home});
  const bb=new THREE.Box3();b.children.forEach(c=>{c.geometry.computeBoundingBox();const q=c.geometry.boundingBox.clone().translate(c.position);bb.union(q)});const h=bb.getSize(V(0,0,0)).multiply(s).multiplyScalar(.5);h.x=Math.max(.2,h.x);h.y=Math.max(.05,h.y);h.z=Math.max(.05,h.z);
  addBody({mesh:b,half:h,off:V(0,0,0),mass:9,v:v||V(0,0,0).applyQuaternion(car.quaternion),w:V(rnd(-3,3),rnd(-4,4),rnd(-1,1))});return true};
// overnight: the lot is swept, bumpers are taped back on, nothing is on fire
C.reset=function(){
  bodies.forEach(kill);bodies=[];run=null;ease.length=0;parts.length=0;if(cloud)cloud.visible=false;[...fumes.keys()].forEach(C.clear);
  loose.forEach(l=>{W.scene.remove(l.m);if(l.home&&l.home.p){l.home.p.add(l.m);l.m.position.copy(l.home.x);l.m.quaternion.copy(l.home.q);l.m.scale.copy(l.home.s);l.m.userData.dropped=false}});loose.length=0;C.cctv(null)};

// ---------- Lot Cam ----------
let tv=null,box=null,rt=null,cam2=null,qs=null,qc=null,qm=null,frame=0;
const css=document.createElement("style");css.textContent=`#cctv{position:fixed;left:max(12px,env(safe-area-inset-left));top:64px;width:min(27vw,380px);min-width:160px;aspect-ratio:16/9;z-index:5;pointer-events:none;display:none;border:2px solid #0b0e12;outline:1px solid #ffffff30;border-radius:4px;color:#fff;font:700 clamp(10px,.85vw,14px)/1.2 ui-monospace,Consolas,monospace;text-shadow:0 1px 2px #000}
#cctv.on{display:block;animation:cctvin .22s ease-out}#cctv span{position:absolute;padding:5px 7px}#cctv .a{left:0;top:0}#cctv .b{right:0;top:0}#cctv .c{left:0;right:0;bottom:0;background:linear-gradient(#0000,#000b)}#cctv .a::before{content:"";display:inline-block;width:.7em;height:.7em;border-radius:50%;background:#ff3b30;margin-right:.45em;animation:pulse 1s infinite}
@keyframes cctvin{from{transform:scaleY(.04)}to{transform:none}}@media (max-height:520px){#cctv{left:auto;right:max(12px,env(safe-area-inset-right));top:max(10px,env(safe-area-inset-top));width:170px}}@media (prefers-reduced-motion:reduce){#cctv.on{animation:none}}`;
document.head.appendChild(css);
C.cctv=function(target,text,dur){
  if(!target){tv=null;if(box)box.className="";return}
  if(!box){box=document.createElement("div");box.id="cctv";document.body.appendChild(box)}
  const p=target.position,row=p.z<-3?1:p.z<13?-1:-1,x=p.x-Math.sign(p.x||1)*4.3;
  if(!cam2){cam2=new THREE.PerspectiveCamera(52,16/9,.2,120);rt=new THREE.WebGLRenderTarget(phone?288:448,phone?162:252,{type:THREE.HalfFloatType});
    qc=new THREE.OrthographicCamera(-1,1,1,-1,0,1);qs=new THREE.Scene();qm=new THREE.ShaderMaterial({uniforms:{t:{value:rt.texture},k:{value:0}},depthTest:false,depthWrite:false,vertexShader:"varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader:"uniform sampler2D t;uniform float k;varying vec2 v;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}void main(){vec2 p=v;p.x+=step(.985,h(vec2(floor(v.y*40.),k)))*.03;vec3 c=texture2D(t,p).rgb;float g=dot(c,vec3(.3,.59,.11));c=mix(vec3(g),c,.72)*vec3(.92,1.04,.97);c*=.93+.07*sin(v.y*520.);c+=(h(v*311.+k)-.5)*.045;c*=1.-.45*pow(length(v-.5)*1.25,3.);gl_FragColor=vec4(max(c,0.),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}"});
    const q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),qm);q.frustumCulled=false;qs.add(q)}
  cam2.position.set(x,3.1,p.z+row*5.6);tv={target,t:0,dur:dur||7,look:p.clone().setY(.8)};
  box.innerHTML=`<span class=a>LOT CAM ${1+Math.abs(Math.round(p.x))%4}</span><span class=b></span><span class=c></span>`;box.lastChild.textContent=text||"";box.className="on";frame=0};
C.onAir=()=>!!tv;
function stepTv(dt){if(!tv)return;tv.t+=dt;if(tv.t>tv.dur||!tv.target.parent){C.cctv(null);return}tv.look.lerp(tmp.copy(tv.target.position).setY(.8),Math.min(1,dt*3));cam2.lookAt(tv.look)}
function drawTv(){
  if(!tv||window.Clips&&Clips.filming||document.body.classList.contains("overlay"))return;const R=W.R,X=window.Gfx&&Gfx.shared,every=W.quality==="fastest"||phone?6:3;
  if(frame++%every===0){const on=X?X.uOn.value:0,au=R.shadowMap.autoUpdate;if(X)X.uOn.value=0;R.shadowMap.autoUpdate=false;cam2.updateMatrixWorld();R.setRenderTarget(rt);R.render(W.scene,cam2);R.setRenderTarget(null);R.shadowMap.autoUpdate=au;if(X)X.uOn.value=on;
    const s=box.children[1];if(s&&W.clock)s.textContent=W.clock()}
  const r=box.getBoundingClientRect(),cv=R.domElement.getBoundingClientRect(),ac=R.autoClear,y=cv.height-(r.bottom-cv.top);if(r.width<4||r.height<4)return;qm.uniforms.k.value=frame%97;
  R.autoClear=false;R.setRenderTarget(null);R.setViewport(r.left-cv.left,y,r.width,r.height);R.render(qs,qc);R.setViewport(0,0,cv.width,cv.height);R.autoClear=ac}

C.init=function(w){
  W=w;const c=document.createElement("canvas");c.width=c.height=128;const g=c.getContext("2d"),q=g.createRadialGradient(64,64,2,64,64,64);q.addColorStop(0,"#fff");q.addColorStop(.35,"#777");q.addColorStop(1,"#000");g.fillStyle=q;g.fillRect(0,0,128,128);glowTex=new THREE.CanvasTexture(c);
  initParts();const r0=W.render;W.render=function(){r0.apply(W,arguments);try{drawTv()}catch(e){console.warn("lot cam",e);C.cctv(null)}};
  const u0=W.update;W.update=function(dt,t){u0(dt,t);C.update(dt)}};
C.update=function(dt){if(!W)return;stepBodies(dt);stepEase(dt);stepFumes(dt);if(parts.length||cloud.visible)stepParts(dt);stepTv(dt)};
C.count=()=>({parts:parts.length,bodies:bodies.length,loose:loose.length,fumes:fumes.size});
window.Crash=C;
})();
