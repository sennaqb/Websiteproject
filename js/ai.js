"use strict";
// Optional AI customers. Claude only understands the player and voices the customer.
// The negotiation engine (talk.js) still owns every number, so a clever sentence can't break the game.
(function(){
const MODEL="claude-haiku-5-5", KEY="bobsApiKey", FLAG="bobsAI";
// Gemini models to try in order; a model this key can't use (404) falls through to the next.
const GEMINI=["gemini-3.5-flash-lite","gemini-3.1-flash-lite","gemini-flash-lite-latest","gemini-2.5-flash-lite"];
let gemIdx=0,gemAuth=0;
// Gemini 3 models think at "high" by default, which is far too slow for a conversation. Ask for the least thinking each
// model accepts; if a model rejects that setting, step down the list. What worked is remembered in this browser.
const THINK=[{thinkingLevel:"minimal"},{thinkingLevel:"low"},{thinkingBudget:0},null];
let gemThink={};
try{const g=JSON.parse(localStorage.getItem("bobsGem")||"{}");gemIdx=Math.min(g.i|0,GEMINI.length-1);gemAuth=g.a|0;gemThink=g.t||{}}catch(e){}
const gemSave=()=>{try{localStorage.setItem("bobsGem",JSON.stringify({i:gemIdx,a:gemAuth,t:gemThink}))}catch(e){}};
// Gemini customers are unhinged: loosest filters for swearing and roasts, still no slurs or sexual content.
const GEM_SAFETY=[["HARASSMENT","BLOCK_NONE"],["DANGEROUS_CONTENT","BLOCK_NONE"],["HATE_SPEECH","BLOCK_ONLY_HIGH"],["SEXUALLY_EXPLICIT","BLOCK_ONLY_HIGH"]]
  .map(([c,t])=>({category:"HARM_CATEGORY_"+c,threshold:t}));
const UNHINGED=`Style: you are an unhinged, foul-mouthed South Park style character. Swear freely, roast the manager (Miguel, whose face is on every poster in the building), go on absurd tangents, overshare weird personal details, be dramatic and petty. Stay in character no matter what. No slurs, nothing sexual.`;
const unhinged=()=>AI.mode==="key"&&AI.provider()==="gemini";
// Ways to send a Google key; if one is refused as invalid, try the next before giving up.
const GEM_AUTH=[
  (u,k)=>[u,{"x-goog-api-key":k}],
  (u,k)=>[u+"?key="+encodeURIComponent(k),{}],
  (u,k)=>[u,{"authorization":"Bearer "+k}]
];
const AI={mode:"rules",enabled:false,fails:0,note:"",sample:null};
const store={
  get(k){try{return localStorage.getItem(k)}catch(e){return null}},
  set(k,v){try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}}
};
AI.on=()=>AI.enabled&&AI.mode!=="rules"&&AI.fails<3;
AI.voiceOn=()=>AI.on();
AI.hasKey=()=>!!store.get(KEY);
// The pasted key decides the provider: Anthropic keys start with sk-ant-; anything else is Google's
// (older Google keys start with AIza, the newer auth keys with AQ.).
AI.provider=()=>/^sk-ant-/.test(store.get(KEY)||"")?"claude":"gemini";
AI.who=()=>AI.mode==="key"&&AI.provider()==="gemini"?"Gemini":"Claude";
AI.status=()=>AI.mode==="rules"?"Built-in customers":AI.on()?(AI.mode==="sample"?"Claude customers (built in)":AI.who()+" customers (your API key)"):"Built-in customers";

// Work out what is available. Called once at boot.
AI.init=async function(){
  AI.mode="rules";
  try{
    if(window.claude&&window.claude.use){
      const sm=await Promise.race([window.claude.use("sample"),new Promise(r=>setTimeout(()=>r(null),2500))]);
      if(sm){AI.sample=sm;AI.mode="sample"}
    }
  }catch(e){}
  if(AI.mode==="rules"&&AI.hasKey())AI.mode="key";
  AI.enabled=store.get(FLAG)==="1"&&AI.mode!=="rules";
  return AI.mode;
};
AI.setKey=function(k){
  k=(k||"").replace(/\s+/g,"").replace(/^["']+|["']+$/g,"");store.set(KEY,k||null);
  if(k&&AI.mode==="rules")AI.mode="key";
  if(!k&&AI.mode==="key"){AI.mode="rules";AI.enabled=false;store.set(FLAG,"0")}
};
// Turn AI customers on or off. Turning on makes one tiny call so any consent prompt appears now, not mid-deal.
AI.setEnabled=async function(on){
  AI.fails=0;AI.note="";
  if(!on){AI.enabled=false;store.set(FLAG,"0");return true}
  if(AI.mode==="rules"){AI.note="No AI available here. Paste an API key to use your own.";return false}
  try{
    await call("Reply with the single word OK.",25000);
    AI.enabled=true;store.set(FLAG,"1");return true;
  }catch(e){
    AI.enabled=false;store.set(FLAG,"0");
    AI.note=AI.mode==="key"?keyProblem(e):"Claude access was declined or isn't available.";
    return false;
  }
};

// Turn an API failure into something the player can act on.
function keyProblem(e){
  const k=store.get(KEY)||"",tag=` [sent to ${AI.provider()==="gemini"?"Google":"Anthropic"} · key starts "${k.slice(0,5)}…", ${k.length} characters · reply: ${String((e&&e.message)||"none").slice(0,160)}]`;
  return problem(e)+tag;
}
function problem(e){
  const st=e&&e.status,m=String((e&&e.message)||"");
  if(e&&e.name==="AbortError")return (AI.provider()==="gemini"?"Google":"Anthropic")+" didn't answer in time. Try again; the first reply after a new key can be slow.";
  if(AI.provider()==="gemini")return geminiProblem(st,m);
  if(!st)return "Couldn't reach Anthropic from this page. Play from the GitHub Pages link, not a saved file or the claude.ai page.";
  if(st===401)return "Anthropic says the key is invalid. Copy it again from console.anthropic.com (it starts with sk-ant-) and paste only the key.";
  if(st===403)return "This key isn't allowed to use the API. Check its workspace permissions in the Anthropic console. ("+m+")";
  if(/credit|billing|balance/i.test(m))return "Your Anthropic account has no API credit. Add some under Settings → Billing in the console, then try again.";
  if(st===404)return "Anthropic couldn't find the model this game uses for your account. ("+m+")";
  if(st===429)return "Rate limited by Anthropic. Wait a minute and try again.";
  if(st===529||st>=500)return "Anthropic is overloaded right now. Try again in a minute.";
  return "Anthropic rejected the request: "+m;
}

function geminiProblem(st,m){
  if(!st)return "Couldn't reach Google from this page. Play from the GitHub Pages link.";
  if(/API key not valid|API_KEY_INVALID/i.test(m))return "Google says the key is invalid. Copy it again from aistudio.google.com/apikey (it starts with AQ. or AIza) and paste only the key. A brand-new key can take a minute to start working.";
  if(/expired|blocked|disabled/i.test(m))return "Google says this key is blocked or expired. Create a new one at aistudio.google.com/apikey. ("+m+")";
  if(st===403)return "This key isn't allowed to use the Gemini API. Make sure the Generative Language API is enabled for its project. ("+m+")";
  if(st===404)return "None of the Gemini models this game uses are available to your key. ("+m+")";
  if(st===429)return "Gemini's free limit is used up for now. Wait a minute (or until tomorrow for the daily limit) and try again.";
  if(st>=500)return "Gemini is overloaded right now. Try again in a minute.";
  return "Google rejected the request: "+m;
}
async function callGemini(prompt,signal){
  let first=null;
  for(;;){
    const model=GEMINI[gemIdx],ti=gemThink[model]|0,think=THINK[ti];
    const [url,auth]=GEM_AUTH[gemAuth](`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,store.get(KEY)||"");
    const r=await fetch(url,{
      method:"POST",signal,
      headers:Object.assign({"content-type":"application/json"},auth),
      body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],safetySettings:GEM_SAFETY,
        generationConfig:Object.assign({maxOutputTokens:1024,temperature:1.1},think?{thinkingConfig:think}:{})})
    });
    if(r.status===404&&gemIdx<GEMINI.length-1){gemIdx++;gemSave();continue}
    if(!r.ok){
      let m="";try{const e=await r.json();m=(e&&e.error&&e.error.message)||""}catch(e){}
      if(r.status===400&&/think/i.test(m)&&ti<THINK.length-1){gemThink[model]=ti+1;gemSave();continue}   // that thinking setting isn't allowed here: try the next
      const err=new Error(m||"api "+r.status);err.status=r.status;
      if([400,401,403].includes(r.status)&&/key|credential|authenticat/i.test(m)){
        if(!first)first=err;
        if(gemAuth<GEM_AUTH.length-1){gemAuth++;gemSave();continue}
        gemAuth=0;throw first;   // every way failed: report Google's answer to the plain key header
      }
      throw err;
    }
    const j=await r.json(),c=j.candidates&&j.candidates[0];
    return ((c&&c.content&&c.content.parts)||[]).filter(p=>!p.thought&&p.text).map(p=>p.text).join("");
  }
}

async function call(prompt,timeout){
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),timeout||5000);
  try{
    if(AI.mode==="sample"){
      const r=await AI.sample(prompt,{modelTier:"quick",cache:false,signal:ctl.signal});
      return (r&&r.text)||"";
    }
    if(AI.provider()==="gemini")return await callGemini(prompt,ctl.signal);
    const r=await fetch("https://api.anthropic.com/v1/messages",{
      method:"POST",signal:ctl.signal,
      headers:{"content-type":"application/json","x-api-key":store.get(KEY)||"","anthropic-version":"2023-06-01","anthropic-dangerous-direct-browser-access":"true"},
      body:JSON.stringify({model:MODEL,max_tokens:400,thinking:{type:"disabled"},messages:[{role:"user",content:prompt}]})
    });
    if(!r.ok){let m="";try{const e=await r.json();m=(e&&e.error&&e.error.message)||""}catch(e){}const err=new Error(m||"api "+r.status);err.status=r.status;throw err}
    const j=await r.json();
    return (j.content||[]).filter(b=>b.type==="text").map(b=>b.text).join("");
  }finally{clearTimeout(timer)}
}
function guard(p){
  return p.then(v=>{AI.fails=0;return v},e=>{
    AI.fails++;
    if(AI.fails>=3){AI.note="Claude stopped answering. Using the built-in customers.";if(window.Game&&Game.toast)Game.toast(AI.note)}
    throw e;
  });
}

const INTENTS=`{"type":"offer","price":N}  the manager names a price they would sell for (N in dollars, "twenty five hundred" is 2500)
{"type":"middle"}  proposes splitting the difference
{"type":"accept"}  accepts the customer's number or says deal
{"type":"refuse"}  says no or holds firm
{"type":"sizzle","which":["feature",...]}  talks up specific features of the car. feature is any of: ${Object.keys(FEATS).map(k=>k+" ("+FEATS[k].n+")").join(", ")}. List every feature the manager claims, even ones this car doesn't have
{"type":"needs"}  asks what the customer needs, is looking for, or cares about in a car
{"type":"hot","which":"safety"|"mpg"|"looks"|"reliable"|"space"|"deal"}  pitches a benefit: safety, gas mileage, looks/style, reliability, space/room, or what a great deal it is
{"type":"rapport"}  friendly small talk: the customer's day, job, family, hobbies, compliments
{"type":"pitch_miles"}  claims the car has low mileage
{"type":"pitch_cond"}  claims the car is clean, in great shape, serviced
{"type":"urgency"}  says other buyers want it or it's going fast
{"type":"ask","topic":"miles"|"year"|"condition"}  asks the customer something about the car
{"type":"addon","which":"warranty"|"gap"|"acc"|"finance"}  offers a warranty, GAP, accessories, or financing and monthly payments
{"type":"finalize"}  wants to do paperwork or sign
{"type":"release"}  politely ends the conversation and sends the customer on their way
{"type":"greet"}  hello
{"type":"chat","reply":"..."}  anything else. reply is the customer's short in-character answer with no prices and no agreement to buy
{"type":"unclear"}`;
const OK=new Set(["cover","sizzle","needs","hot","offer","middle","accept","refuse","rapport","pitch_miles","pitch_cond","urgency","ask","addon","finalize","release","greet","chat","unclear"]);

AI.classify=function({T,u,said}){
  const c=T.car;
  const prompt=`You parse speech for a car-lot negotiation game. A used-car manager just spoke to a customer. Classify what the MANAGER said into 1 to 3 intents, in the order said.
Car: ${label(c)}, ${c.miles} miles, condition ${c.cond}%. The manager's asking price is $${c.price}. Customer's latest counter: ${T.counter?"$"+T.counter:"none yet"}. Price already agreed: ${T.agreed?"$"+T.agreed:"no"}.
Intent objects:
${INTENTS}${T.inc&&!T.inc.done?`\n{"type":"cover","how":"fix"|"feature"|"deny"|"blame"|"own"|"deal"}  RIGHT NOW ${INC_NOW[T.inc.kind](c)}, and the manager is explaining it away: fix = honest, will fix it or apologizes; feature = claims it's a feature or jokes; deny = says it's nothing or normal; blame = blames somebody else; own = says the customer did it (you break it, you buy it); deal = offers money off`:""}
For a chat reply, the customer's personality: ${persona(u).who}.${unhinged()?" Voice: "+UNHINGED:""}
Manager said: ${JSON.stringify(said)}
Reply with JSON only, like {"intents":[...]}.`;
  return guard(call(prompt,9000).then(text=>{
    const a=text.indexOf("{"),b=text.lastIndexOf("}");
    if(a<0||b<a)throw new Error("no json");
    const o=JSON.parse(text.slice(a,b+1));
    const out=[];
    for(const I of (o.intents||[]).slice(0,3)){
      if(!I||!OK.has(I.type))continue;
      if(I.type==="offer"){const p=Math.round(+I.price);if(!(p>=100&&p<=99999))continue;out.push({type:"offer",price:p})}
      else if(I.type==="ask"){if(["miles","year","condition"].includes(I.topic))out.push({type:"ask",topic:I.topic})}
      else if(I.type==="sizzle"){const w=(Array.isArray(I.which)?I.which:[I.which]).filter(k=>FEATS[k]);if(w.length)out.push({type:"sizzle",which:w.slice(0,4)})}
      else if(I.type==="cover"){if(T.inc&&!T.inc.done&&["fix","feature","deny","blame","own","deal"].includes(I.how))out.push({type:"cover",how:I.how})}
      else if(I.type==="hot"){if(["safety","mpg","looks","reliable","space","deal"].includes(I.which))out.push({type:"hot",which:I.which})}
      else if(I.type==="addon"){if(["warranty","gap","acc","finance"].includes(I.which))out.push({type:"addon",which:I.which})}
      else if(I.type==="chat"){
        const r=String(I.reply||"").trim().slice(0,unhinged()?280:200);
        if(r&&!/\$|\d{3,}|\bdeal\b|i'll take it/i.test(r))out.push({type:"chat",reply:r})
        else out.push({type:"unclear"});
      }
      else out.push({type:I.type});
    }
    return out;
  }));
};

AI.voice=function({u,T,text,said}){
  const ty=TYPES[u.type],c=T.car;
  const pe=persona(u);
  const prompt=`You are ${u.name}, ${ty.who}. Personality: ${pe.who}. You are at a run-down used car lot, talking to the manager, Miguel, about a ${label(c)} (${c.miles} miles, ${c.note}). You came in ${u.need}. It is day ${S.day}; Miguel's face is on ${S.day*12} employee-of-the-month posters around the lot.${T.wife?" Your wife is on the phone and you are relaying what she says.":""}${T.inc&&!T.inc.done?` ${T.inc.past?"A few minutes ago":"Right now"} ${INC_NOW[T.inc.kind](c)}.`:""}
Rewrite your reply below as natural spoken dialogue, one or two short sentences, in your own voice.${unhinged()?"\n"+UNHINGED:""}
Rules: keep every dollar amount exactly as written. Keep the meaning and the decision exactly the same. Never reveal a maximum price. No quotation marks, no stage directions.
The manager just said: ${JSON.stringify(said||"")}
Your reply: ${JSON.stringify(text)}
Rewritten reply:`;
  return guard(call(prompt,8000).then(out=>{
    out=String(out||"").trim().replace(/^["'\s]+|["'\s]+$/g,"").replace(/\s*\n+\s*/g," ");
    if(!out||out.length>(unhinged()?320:240))return null;
    const nums=(text.match(/\d[\d,]{2,}/g)||[]).map(n=>n.replace(/,/g,""));
    const have=(out.match(/\d[\d,]{2,}/g)||[]).map(n=>n.replace(/,/g,""));
    if(nums.some(n=>!have.includes(n))||have.some(n=>!nums.includes(n)))return null;
    return out;
  }));
};

// Tiffany, the receptionist, rates a flirt from Miguel. Returns {score:-3..3, reply} or throws.
AI.flirt=function(said){
  const prompt=`You are Tiffany, the sharp, witty receptionist at Bargain Bob's Auto Mart, a run-down used car lot. The manager, Miguel, is flirting with you.
Rate his line and answer it in character: one or two short spoken sentences, playful and teasing, PG-13, no stage directions, no quotation marks.
Car-dealer puns and real compliments land well. Creepy, crude, or "I'm your boss" lines land badly and you shut them down with a roast.
Reply with JSON only: {"score": an integer from -3 (awful) to 3 (smooth), "reply": "what you say"}.
Miguel says: ${JSON.stringify(said)}`;
  return guard(call(prompt,9000).then(t=>{const m=String(t||"").match(/\{[\s\S]*\}/);const j=JSON.parse(m?m[0]:t);
    const score=Math.max(-3,Math.min(3,Math.round(+j.score)));if(isNaN(score)||!j.reply)throw new Error("bad flirt json");return {score,reply:String(j.reply).slice(0,240)}}));
};

// End-of-day online reviews of Miguel, one per conversation. Returns [{stars,text}] or throws.
AI.reviews=function(entries){
  const prompt=`Write funny one-to-two sentence online reviews of a run-down used car lot called Bargain Bob's Auto Mart, written by customers about the manager, Miguel (his face is on every employee-of-the-month poster, even the dumpster). One review per customer below, in that customer's personality, based on what happened. Stars 1 to 5 to match how it went.${unhinged()?" "+UNHINGED:""}
${entries.map((e,i)=>`${i}. ${e.name}, ${e.who}. Car: ${e.car}. Outcome: ${e.out}${e.price?" for $"+e.price:""}.${e.cried?" Miguel cried during the deal.":""}${e.wife?" The customer's wife talked to Miguel on the phone.":""} Last lines: ${e.said}`).join("\n")}
Reply with JSON only: {"reviews":[{"i":0,"stars":1,"text":"..."}]}`;
  return call(prompt,15000).then(text=>{
    const a=text.indexOf("{"),b=text.lastIndexOf("}");if(a<0||b<a)throw new Error("no json");
    const o=JSON.parse(text.slice(a,b+1)),out=[];
    (o.reviews||[]).forEach(r=>{const i=r.i|0,st=Math.max(1,Math.min(5,Math.round(+r.stars||3))),t=String(r.text||"").trim().slice(0,260);if(entries[i]&&t)out[i]={stars:st,text:t}});
    return out;
  });
};

window.AI=AI;
})();
