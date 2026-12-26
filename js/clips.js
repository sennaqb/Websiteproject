"use strict";
// Deal of the Day: re-enacts a deal from today as a short vertical movie (camera cuts, captions, prices, voices)
// and records it to a video you can save or share. It's played back from the script after closing, so nothing is
// recorded during the shift, and the player's own voice is never in it: Miguel gets an actor.
(function(){
const VW=720,VH=1280,C={filming:false};
let G,W,film=null,cv,g,blobUrl=null;
const el=id=>document.getElementById(id),$n=n=>(n<0?"-$":"$")+Math.abs(Math.round(n)).toLocaleString();

// ---------- choosing and cutting ----------
// Called when a conversation ends: everything needed to act it out again.
C.capture=function(T,u,mesh){
  if(!mesh||T.lines.filter(l=>l.who==="p").length<2)return null;
  return {mesh,name:u.name,tag:persona(u).tag,sex:u.sex,uid:u.id,silent:!!persona(u).silent,pv:persona(u).voice||[1,1],kv:window.Voices?kvoiceFor(u):null,car:label(T.car),sticker:T.car.price,
    lines:T.lines.map(l=>({who:l.who,text:l.text,mood:l.mood,ask:l.ask,off:l.off})),sold:T.sold||0,gross:T.sold?u.gross||0:0,gun:!!T.gunned,cried:!!T.cried,wife:!!T.wifeDone,
    polite:!!u.polite,angry:!!T.over&&!T.sold&&!u.polite,day:S.day};
};
C.score=r=>(r.sold?3+Math.min(6,r.gross/300):0)+(r.gun?5:0)+(r.cried?4:0)+(r.wife?2:0)+(r.angry?3:0)+(r.silent?2:0)+Math.min(3,r.lines.length/4)-(r.polite?2:0);
C.ranked=()=>TALK_LOG.map(e=>e.clip).filter(Boolean).sort((a,b)=>C.score(b)-C.score(a));
C.headline=r=>r.gun?`${r.name} was persuaded`:r.cried&&r.sold?`Miguel cried and ${r.name} paid`:r.cried?`Miguel cried. It didn't help`:r.sold?`${r.name} drove off in a ${r.car}`:r.angry?`${r.name} stormed out`:`${r.name} got away`;
// Keep a line to a length people can read: whole sentences, favouring the ones with a price or a punchline.
function trim(t,max){
  t=t.replace(/\s+/g," ").trim();if(t.length<=max)return t;
  const s=t.match(/[^.!?]+[.!?]+["']?|[^.!?]+$/g)||[t];let out="",i=s.length-1;
  while(i>=0&&(s[i].trim()+" "+out).length<=max){out=(s[i].trim()+" "+out).trim();i--}
  return out||t.slice(0,max-1).replace(/\s\S*$/,"")+"…";
}
function cut(r){
  const L=r.lines,n=L.length,w=L.map((l,i)=>(i===0?9:0)+(i>=n-3?8:0)+(/\$|\d{3,}/.test(l.text)?2:0)+(/^\*|gun/.test(l.text)?7:0)+(l.mood==="angry"||l.mood==="shocked"?2:0)+Math.min(2,l.text.length/60)+(l.who==="p"?.5:0));
  const keep=new Set(L.map((l,i)=>i).sort((a,b)=>w[b]-w[a]).slice(0,7));
  // an answer makes no sense without its question
  L.forEach((l,i)=>{if(keep.has(i)&&l.who==="c"&&i>1&&L[i-1].who==="p"&&keep.size<9)keep.add(i-1)});
  return L.map((l,i)=>Object.assign({},l,{text:trim(l.text,l.who==="c"?112:95)})).filter((l,i)=>keep.has(i)&&l.text);
}

// ---------- sound ----------
// Natural voices when they're loaded; otherwise cartoon mumbling, which (unlike browser voices) can be recorded.
function mumble(ac,out,text,pitch,t0){
  const n=Math.max(3,Math.min(26,Math.round(text.length/4.6)));let t=t0,seed=text.length;const rnd=()=>(seed=(seed*16807+11)%2147483647)/2147483647;
  for(let i=0;i<n;i++){const o=ac.createOscillator(),f=ac.createBiquadFilter(),a=ac.createGain(),d=.075+rnd()*.05,p=pitch*(1+(rnd()-.5)*.28)*(i>n-3&&/\?$/.test(text)?1.25:1);
    o.type="sawtooth";o.frequency.setValueAtTime(p,t);o.frequency.linearRampToValueAtTime(p*(.9+rnd()*.2),t+d);f.type="bandpass";f.Q.value=3.2;f.frequency.setValueAtTime(450+rnd()*900,t);f.frequency.linearRampToValueAtTime(450+rnd()*1100,t+d);
    a.gain.setValueAtTime(0,t);a.gain.linearRampToValueAtTime(1.2,t+.015);a.gain.linearRampToValueAtTime(0,t+d);o.connect(f);f.connect(a);a.connect(out);o.start(t);o.stop(t+d+.02);t+=d+(rnd()<.14?.09:.012)}
  return t-t0;
}
const mumbleTime=text=>Math.max(3,Math.min(26,Math.round(text.length/4.6)))*.13;

// ---------- filming ----------
const STAGE={x:0,z:-16.75};
async function prepare(r){
  const beats=cut(r).map(l=>({l,buf:null,dur:0})),natural=window.Voices&&Voices.usable()&&Voices.render,my=film;
  for(let i=0;i<beats.length;i++){
    const b=beats[i],quiet=/^\*.*\*$/.test(b.l.text);b.quiet=quiet;
    if(natural&&!quiet){el("filmmsg").textContent=`Cutting the film… ${i+1} of ${beats.length}`;
      try{b.buf=await Promise.race([Voices.render(b.l.text.replace(/\*[^*]*\*/g,""),b.l.who==="p"?"am_michael":r.kv,b.l.who==="p"?1.08:Math.max(.85,Math.min(1.2,r.pv[1]*1.04))),new Promise((_,no)=>setTimeout(no,12000))])}catch(e){b.buf=null}
      if(film!==my)return null}
    b.dur=Math.max(1.5,b.buf?b.buf.duration+.25:quiet?2.2:Math.max(mumbleTime(b.l.text)+.3,b.l.text.length/19));
  }
  // one voice style per film: if any line failed to generate, everybody mumbles
  if(natural&&beats.some(b=>!b.quiet&&!b.buf))beats.forEach(b=>{b.buf=null;if(!b.quiet)b.dur=Math.max(1.5,mumbleTime(b.l.text)+.3,b.l.text.length/19)});
  return beats;
}
C.play=async function(i){
  const r=C.ranked()[i|0];if(!r||C.filming||film)return;
  G=G3.state;W=G3.world();if(!cv){cv=el("filmcv");cv.width=VW;cv.height=VH;g=cv.getContext("2d")}
  el("film").className="on";el("filmend").style.display="none";el("filmvid").style.display="none";cv.style.display="block";el("filmmsg").textContent="Cutting the film…";el("filmskip").style.display="";
  g.fillStyle="#0e1217";g.fillRect(0,0,VW,VH);
  if(blobUrl){el("filmvid").removeAttribute("src");URL.revokeObjectURL(blobUrl);blobUrl=null}
  const my=film={r,t:0,i:-1,phase:"title",pt:0,ask:r.sticker,off:0,saved:[]};
  hush();const ac=Sfx.init();try{await document.fonts.load("60px Bungee")}catch(e){}
  const beats=await prepare(r);if(!beats||film!==my)return;
  film.beats=beats;film.ac=ac;
  stage(r);C.frame();record();   // draw the title first: the opening frame is the thumbnail everywhere it's shared
  el("filmmsg").textContent="";C.filming=true;Sfx.chime();
};
// Clear the set, put the two actors on their marks. Everything moved is put back in strike().
function stage(r){
  const sv=film.saved,keep=(o,p)=>{sv.push([o,o.visible]);o.visible=p};
  const near=m=>Math.hypot(m.position.x-STAGE.x,m.position.z-STAGE.z)<3.4;
  G.cust.forEach(c=>{if(c.mesh&&c.mesh!==r.mesh)keep(c.mesh,false)});(G.kids||[]).forEach(k=>keep(k.mesh,false));
  G.sales.forEach(s=>{if(s.tag)keep(s.tag,false);if(near(s.mesh))keep(s.mesh,false)});(G.miniBots||[]).forEach(b=>keep(b.mesh,false));
  [G.owner&&G.owner.mesh,G.dale&&G.dale.mesh,G.lawyer&&G.lawyer.lw&&G.lawyer.lw.mesh].forEach(m=>{if(m)keep(m,false)});
  (G.pops||[]).forEach(p=>keep(p.s,false));
  const m=r.mesh,u=m.userData;film.was={parent:m.parent,pos:m.position.clone(),rot:m.rotation.y,vis:m.visible,sit:u.sit,mood:u.mood,mv:G.miguel.visible};
  m.children.forEach(c=>{if(c.isSprite)keep(c,false)});
  W.scene.add(m);if(window.VRMKit&&VRMKit.revive)VRMKit.revive(m);m.visible=true;u.sit=false;u.wave=0;u.talkLeft=0;
  m.position.set(STAGE.x-.62,0,STAGE.z);m.rotation.y=Math.PI/2;
  G.miguel.visible=true;G.miguel.userData.sit=false;G.miguel.position.set(STAGE.x+.62,0,STAGE.z);G.miguel.rotation.y=-Math.PI/2;
  if(W.gun)W.gun.visible=false;
  W.filmSize(VW,VH);
}
function strike(){
  if(!film)return;C.filming=false;
  if(film.voice)try{film.voice.stop()}catch(e){}
  if(film.was){const m=film.r.mesh,w=film.was,u=m.userData;m.position.copy(w.pos);m.rotation.y=w.rot;m.visible=w.vis;u.sit=w.sit;u.mood=w.mood;u.talkLeft=0;if(!w.parent)W.scene.remove(m);
    G.miguel.visible=w.mv;G.miguel.userData.talkLeft=0;G.miguel.userData.mood="neutral";W.post.box=0;W.post.flash=0;W.resize()}
  film.saved.forEach(([o,v])=>{o.visible=v});
  if(film.tap)Sfx.untap(film.tap);
}
const TYPES_=["video/mp4;codecs=avc1.42E01F,mp4a.40.2","video/mp4","video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"];
function record(){
  if(!window.MediaRecorder||!cv.captureStream)return;
  try{
    const type=TYPES_.find(t=>MediaRecorder.isTypeSupported(t));if(!type)return;
    const st=cv.captureStream(30);film.tap=Sfx.tap&&Sfx.tap();if(film.tap)film.tap.stream.getAudioTracks().forEach(t=>st.addTrack(t));
    const rec=film.rec=new MediaRecorder(st,{mimeType:type,videoBitsPerSecond:5e6}),parts=[],my=film;
    rec.ondataavailable=e=>{if(e.data&&e.data.size)parts.push(e.data)};
    rec.onstop=()=>{st.getTracks().forEach(t=>t.stop());if(!my.keep)return;finished(my.r,new Blob(parts,{type:type.split(";")[0]}))};
    rec.start(1000);
  }catch(e){console.warn("clip recording",e);film.rec=null}
}
const headOf=m=>{const u=m.userData,v=new THREE.Vector3();if(u.isHuman){u.human.bone.Bip01_Head.getWorldPosition(v);v.y+=.07;return v}const h=u.isVRM&&u.vrm?u.vrm.humanoid.getNormalizedBoneNode("head"):u.head;if(h){h.getWorldPosition(v);if(u.isVRM)v.y+=.06;else v.y+=.08}else v.set(m.position.x,1.6,m.position.z);return v};
C.frame=function(){
  // real time, not the game's capped step: on a slow computer the picture may skip but it stays with the sound
  const now=performance.now(),dt=Math.min(.5,(now-(film.now||now))/1000);film.now=now;
  const F=film,r=F.r,cam=W.cam;F.t+=dt;F.pt+=dt;G.anim+=dt;W.update(dt,G.anim);
  const len=F.phase==="title"?1.9:F.phase==="line"?F.beats[F.i].dur:3.6;
  if(F.pt>=len){
    if(F.phase==="end")return wrap();
    F.pt=0;F.i++;
    if(F.i>=F.beats.length){F.phase="end";F.voice=null;if(r.sold){Sfx.cash();setTimeout(()=>Sfx.win(),350)}else Sfx.lose()}
    else{F.phase="line";const b=F.beats[F.i],who=b.l.who==="p"?G.miguel:r.mesh,ac=F.ac;
      if(b.l.ask)F.ask=b.l.ask;if(b.l.off)F.off=b.l.off;
      if(ac&&!Sfx.muted&&!b.quiet){const out=F.vg||(F.vg=voiceOut(ac));
        if(b.buf){const s=ac.createBufferSource();s.buffer=b.buf;s.connect(out);s.start();F.voice=s}
        else mumble(ac,out,b.l.text,b.l.who==="p"?118:Math.min(330,(r.sex==="f"?205:125)*Math.max(.7,Math.min(1.5,r.pv[0]))),ac.currentTime+.05)}
      who.userData.talkLeft=b.quiet?0:b.dur-.2;if(b.l.who==="c")r.mesh.userData.mood=b.l.mood||"neutral";
      else{G.miguel.userData.mood=/gun/.test(b.l.text)?"angry":/sobbing/.test(b.l.text)?"worried":"happy";if(/I have a gun/.test(b.l.text)){r.mesh.userData.mood="shocked";F.hands=true}}}
  }
  // acting
  const line=F.phase==="line"&&F.beats[F.i],mine=line&&line.l.who==="p",win=F.phase==="end"&&r.sold;
  if(F.phase==="end")r.mesh.userData.mood=r.sold?"happy":"angry";
  [[r.mesh,line&&!mine,!!F.hands&&!win||win&&!r.gun],[G.miguel,mine,win]].forEach(([m,talk,up])=>{m.userData.talkLeft=Math.max(0,(m.userData.talkLeft||0)-dt);W.animatePerson(m,false,G.anim,up,!!talk)});
  // camera: over the shoulder on whoever is talking, a slow push in; wide for the title and the ending
  const c=headOf(r.mesh),me=headOf(G.miguel),k=Math.min(1,F.pt/len),sw=Math.sin(F.t*1.3)*.012;let pos,at,fov;
  if(line){const a=mine?me:c,s=mine?-1:1,d=1.62-.2*k;   // s: which side the camera stands on
    at=new THREE.Vector3(a.x,a.y-.2,a.z);pos=new THREE.Vector3(a.x+s*d*(mine?.97:.88),a.y+.02,a.z+d*(mine?.2:.5)+sw);fov=40}
  else{const y=(c.y+me.y)/2;at=new THREE.Vector3(STAGE.x,y-.28,STAGE.z);pos=new THREE.Vector3(STAGE.x+sw*3,y+.02,STAGE.z+(F.phase==="end"?2.4-.1*k:2.6-.25*k));fov=70}
  cam.position.copy(pos);cam.rotation.order="YXZ";cam.fov=fov;cam.aspect=VW/VH;cam.updateProjectionMatrix();cam.lookAt(at);
  W.post.box=0;W.post.flash=0;W.render();
  paint(F,line,mine,k);
};
function voiceOut(ac){const o=ac.createGain();o.gain.value=1;o.connect(ac.destination);if(film.tap)o.connect(film.tap);return o}

// ---------- titles and captions ----------
const DISP="Bungee,Impact,'Arial Black',sans-serif",BODY="system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
function text(s,x,y,font,col,stroke,maxw){g.font=font;g.textAlign="center";g.textBaseline="middle";if(stroke){g.lineJoin="round";g.lineWidth=stroke;g.strokeStyle="#000d";g.strokeText(s,x,y,maxw)}g.fillStyle=col;g.fillText(s,x,y,maxw)}
function wrapLines(s,font,max){g.font=font;const out=[];let cur="";s.split(" ").forEach(w=>{const t=cur?cur+" "+w:w;if(g.measureText(t).width>max&&cur){out.push(cur);cur=w}else cur=t});if(cur)out.push(cur);return out}
function chip(x,y,w,lab,val,col){g.fillStyle="#000b";g.beginPath();g.roundRect(x,y,w,84,18);g.fill();text(lab,x+w/2,y+24,`700 21px ${BODY}`,"#c9d2dc");text(val,x+w/2,y+57,`34px ${DISP}`,col,0,w-24)}
function paint(F,line,mine,k){
  const r=F.r;g.drawImage(W.R.domElement,0,0,VW,VH);
  let gr=g.createLinearGradient(0,VH*.55,0,VH);gr.addColorStop(0,"#0000");gr.addColorStop(1,"#000c");g.fillStyle=gr;g.fillRect(0,VH*.55,VW,VH*.45);
  gr=g.createLinearGradient(0,0,0,250);gr.addColorStop(0,"#000a");gr.addColorStop(1,"#0000");g.fillStyle=gr;g.fillRect(0,0,VW,250);
  if(F.phase==="title"){const p=Math.min(1,.55+F.pt*3),s=1.25-.25*p;g.save();g.translate(VW/2,250);g.scale(s,s);
    text("DEAL",0,-54,`104px ${DISP}`,"#ffb81c",16);text("OF THE DAY",0,34,`62px ${DISP}`,"#fff",14);g.restore();
    wrapLines(r.car,`700 42px ${BODY}`,600).forEach((l,i)=>text(l,VW/2,1040+i*50,`700 42px ${BODY}`,"#fff",9));text(`${r.name}, ${r.tag}`,VW/2,1150,`600 32px ${BODY}`,"#ffe08a",8,640)}
  if(line){
    chip(28,54,220,"MIGUEL WANTS",$n(F.ask),"#ffb81c");chip(VW-248,54,220,`${r.name.toUpperCase().slice(0,11)}`,F.off?$n(F.off):"no offer","#8dffa8");
    // captions: the whole line, with the words lighting up as they're said
    const L=line.l,font=`800 ${L.text.length>85?42:50}px ${BODY}`,lh=L.text.length>85?53:62,rows=wrapLines(L.text,font,VW-90),y0=1110-rows.length*lh/2;
    const words=L.text.split(" ").length,lit=Math.ceil(Math.min(1,F.pt/Math.max(.6,line.dur-.45))*words);let n=0;
    text(mine?"MIGUEL":r.name.toUpperCase(),VW/2,y0-62,`30px ${DISP}`,mine?"#9cc8ff":"#ffd86a",9);
    g.font=font;g.textAlign="left";g.textBaseline="middle";const sp=g.measureText(" ").width;
    rows.forEach((row,i)=>{const ws=row.split(" ");let x=(VW-g.measureText(row).width)/2;ws.forEach(w=>{const on=n++<lit;g.lineJoin="round";g.lineWidth=11;g.strokeStyle="#000";g.strokeText(w,x,y0+i*lh);g.fillStyle=on?"#fff":"#aab3bd";g.fillText(w,x,y0+i*lh);x+=g.measureText(w).width+sp})})
  }
  if(F.phase==="end"){const p=Math.min(1,F.pt*6),s=1.6-.6*p,gross=r.gross*Math.min(1,Math.max(0,(F.pt-.3)/1));
    g.save();g.translate(VW/2,235);g.rotate(-.06);g.scale(s,s);g.globalAlpha=p;
    const big=r.sold?"SOLD!":r.polite?"NO DEAL":"WALKED",col=r.sold?"#4cc569":"#f0524a";text(big,0,0,`${big.length>6?96:126}px ${DISP}`,col,20);g.restore();
    if(r.sold){text(`${$n(r.sold)} for a ${r.car}`,VW/2,1010,`700 34px ${BODY}`,"#fff",9,660);text(`${gross<0?"":"+"}${$n(gross)}`,VW/2,1085,`84px ${DISP}`,gross<0?"#f0524a":"#ffb81c",14);text("GROSS PROFIT",VW/2,1145,`700 26px ${BODY}`,"#fff",7)}
    else{wrapLines(C.headline(r),`800 44px ${BODY}`,620).forEach((l,i)=>text(l,VW/2,1040+i*54,`800 44px ${BODY}`,"#fff",10))}
    text("BARGAIN BOB'S AUTO MART",VW/2,1208,`30px ${DISP}`,"#ffb81c",8,660);if(/github\.io$/.test(location.hostname))text("Play it free in your browser",VW/2,1246,`600 23px ${BODY}`,"#dfe6ee",6)}
}

// ---------- afterwards ----------
function wrap(){
  const F=film,rec=F.rec;F.keep=true;strike();film=null;el("filmskip").style.display="none";
  if(rec&&rec.state!=="inactive")rec.stop();else finished(F.r,null);
}
let file=null;
function finished(r,blob){
  file=null;const v=el("filmvid"),framed=window.self!==window.top;
  if(blob&&blob.size>2000){const ext=/mp4/.test(blob.type)?"mp4":"webm";file=new File([blob],`bargain-bobs-day${r.day}-${r.name.toLowerCase().replace(/[^a-z]+/g,"-")}.${ext}`,{type:blob.type});
    blobUrl=URL.createObjectURL(blob);v.poster=cv.toDataURL("image/jpeg",.8);v.src=blobUrl;v.style.display="block";cv.style.display="none"}
  let share=false;try{share=!!(file&&!framed&&navigator.canShare&&navigator.canShare({files:[file]}))}catch(e){}
  el("filmbtns").innerHTML=(file&&!framed?`<button class=go onclick="Clips.save()">Save video</button>`:"")+(share?`<button class=b onclick="Clips.share()">Share</button>`:"")+(file?"":`<button class=b onclick="Clips.again()">Watch again</button>`)+`<button class=b onclick="Clips.close()">Back to the numbers</button>`;
  el("filmmsg").textContent=!file?"This browser can play the replay but can't record it.":framed?"Saving works on the public site, not in this preview.":"";
  C.last=C.ranked().indexOf(r);el("filmend").style.display="block";
}
C.save=()=>{if(!file)return;const a=document.createElement("a");a.href=blobUrl;a.download=file.name;document.body.appendChild(a);a.click();a.remove();el("filmmsg").textContent="Saved to your downloads."};
C.share=()=>{if(file)navigator.share({files:[file],title:"Bargain Bob's Auto Mart"}).catch(e=>{if(e.name!=="AbortError")el("filmmsg").textContent="Sharing didn't work here. Save the video instead."})};
C.again=()=>C.play(C.last);
C.close=()=>{if(film){const rec=film.rec;strike();film=null;if(rec&&rec.state!=="inactive")rec.stop()}try{el("filmvid").pause()}catch(e){}el("film").className=""};
// The card on the close-of-business screen.
C.card=function(){
  const L=C.ranked();if(!L.length)return "";
  return `<div class="card dod"><h3>🎬 Deal of the day</h3><div>${esc(C.headline(L[0]))}${L[0].sold?` · <b class=${L[0].gross>=0?"good":"bad"}>${$n(L[0].gross)} gross</b>`:""}</div>
    <button class=go style="margin-top:8px" onclick="Clips.play(0)">Watch the replay</button>${L.slice(1,4).map((r,i)=>`<button class=b onclick="Clips.play(${i+1})">${esc(r.name)}${r.sold?" · "+$n(r.gross):""}</button>`).join("")}
    <div class=dim style="margin-top:6px">It's made into a video you can save. Your real voice isn't in it.</div></div>`;
};
addEventListener("keydown",e=>{if(el("film")&&el("film").className==="on"&&e.code==="Escape"){e.preventDefault();e.stopImmediatePropagation();C.close()}},true);
document.addEventListener("visibilitychange",()=>{if(document.hidden&&film)C.close()});   // the picture stops in a hidden tab, so the recording would too
window.Clips=C;
})();
