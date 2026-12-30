"use strict";
// Understanding Miguel. Turns what he said into intents for the negotiation engine (talk.js), using car-lot English:
// "eighteen fifty" is $1,850, "I'll knock 200 off" is the ask minus 200, "this 2003 Buick for 1800" is 1800.
// One sentence can carry several intents ("it's got leather and I can do 1900").
const NUMW={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
// Rewrite spoken numbers as digits, leaving every other word alone.
function digits(t){
  t=t.toLowerCase().replace(/[’]/g,"'").replace(/(\d),(?=\d{3})/g,"$1").replace(/\$\s*/g,"$ ").replace(/([a-z])-([a-z])/g,"$1 $2");
  t=t.replace(/\b(\w+(?:\.\d+)?) and a half (grand|thousand)\b/g,"$1 thousand five hundred").replace(/\ba (hundred|grand|thousand)\b/g,"one $1");
  const out=[];let tot=0,cur=0,on=false;
  const end=()=>{if(on)out.push(String(tot+cur));tot=cur=0;on=false};
  const toks=t.split(/\s+/);
  for(let i=0;i<toks.length;i++){
    const raw=toks[i],w=raw.replace(/[.,!?;:]+$/,""),tail=raw.slice(w.length),num=w in NUMW?NUMW[w]:/^\d+(\.\d+)?$/.test(w)?+w:null,k=w.match(/^(\d+(?:\.\d+)?)k$/);
    if(k){end();out.push(String(Math.round(k[1]*1000))+tail);continue}
    if(num!==null){
      if(!on||cur===0&&(tot===0||num<1000)){if(on&&tot===0&&cur===0)end();on=true;cur=num}
      else if(cur%10===0&&cur%100>=20&&num<10)cur+=num;                 // twenty + five
      else if(cur>=10&&cur<100&&num>=10&&num<100)cur=cur*100+num;       // eighteen fifty
      else if(cur>=100&&cur%100===0&&num<100)cur+=num;                  // eight hundred (and) fifty
      else{end();on=true;cur=num}
    }else if(on&&w==="hundred")cur=(cur||1)*100;
    else if(on&&(w==="thousand"||w==="grand")){tot+=Math.round((cur||1)*1000);cur=0}
    else if(on&&w==="and"&&(tot>0||cur>=100)&&toks[i+1]&&toks[i+1].replace(/[.,!?]+$/,"") in NUMW)continue;
    else{end();out.push(raw);continue}
    if(tail){end();out[out.length-1]+=tail}
  }
  end();return out.join(" ");
}
// The price Miguel is naming, or 0. ctx: car, lastAsk, counter (the engine's T works as is).
function parsePrice(s,ctx){
  let t=digits(s);const car=ctx.car||{},ask=ctx.lastAsk||car.price||0,ref=ask||2000;
  const r50=n=>Math.max(0,Math.round(n/10)*10);
  if(/\b(full|sticker|asking) price\b|\bsticker\b|price on the (window|windshield|sticker)|full ask/.test(t)&&car.price&&!/\b(off|below|under|less|not|isn't)\b/.test(t))return car.price;
  // numbers that aren't prices: mileage, the car's own year, percentages
  t=t.replace(/\b\d+(\.\d+)? (thousand )?(original |actual |highway )?miles\b/g," ").replace(/\b\d+ (years?|days?|minutes?|hours?|weeks?|months?|owners?|kids?|seats?|airbags?|doors?|cylinders?|mpg)\b/g," ");
  let m=t.match(/\b(\d{1,2}) ?(%|percent)( off| less)?/);if(m){if(m[3]||/\b(off|knock|take|discount|drop)\b/.test(t))return r50(ask*(1-m[1]/100));t=t.replace(m[0]," ")}
  if(car.make){const nm=[car.make,car.model].join(" ").toLowerCase().split(/\s+/).join("|");t=t.replace(new RegExp(`\\b(19[89]\\d|20[0-2]\\d) (?=(\\w+ )?(${nm})\\b)`,"g")," ")}
  if(car.year)t=t.replace(new RegExp(`(\\$ |\\b(?:for|at|do|take|about|around|say|need|to|want) )?\\b${car.year}\\b(?! (?:dollars|bucks|even|flat|cash))`,"g"),(x,p)=>p?x:" ");
  // moves relative to a number already on the table
  const N="\\$? ?(\\d{2,4})(?: dollars| bucks)?";
  if((m=t.match(new RegExp(`\\b(?:knock|shave|chop|take|cut|drop|lop)\\b(?:(?! to ).){0,24}?${N}(?:(?! to ).){0,14}?\\boff\\b`))||t.match(new RegExp(`${N} (?:off|less|cheaper|discount)\\b`))||t.match(new RegExp(`\\b(?:knock|shave)\\b[^.]{0,20}?${N}`))
    ||t.match(new RegExp(`\\b(?:come|go|drop|bring|lower)\\b(?: it| the price| that)?(?: down)?(?: another| by| an extra)* ${N}\\b(?! (?:is|and it's yours))`))&&!/\b(down|drop|lower)( it)? to\b/.test(t)&&/\b(down|drop|lower|bring|by)\b/.test(t)&&t.match(new RegExp(`(?:down|drop|lower|by|another|it) ${N}`)))&&+m[1]<ref*.6)return r50(ask-m[1]);
  if(ctx.counter&&(m=t.match(new RegExp(`\\b(?:another|extra|more like|add|bump (?:it|that|me)(?: up)?)\\b (?:another )?${N}\\b`))||ctx.counter&&t.match(new RegExp(`${N} more\\b`)))&&+m[1]<ref*.6)return r50(ctx.counter+ +m[1]);
  // plain numbers: the last one that could be a price for this car ("you're at 1400, I need 1900")
  const all=[...t.matchAll(/\b(\d+(?:\.\d+)?)\b/g)].map(x=>+x[1]);
  const big=all.filter(n=>n>=100&&n<=99999),near=big.filter(n=>n>=ref*.25&&n<=ref*5);
  if(near.length)return Math.round(near[near.length-1]);
  // "I can do nineteen" means nineteen hundred
  if((m=t.match(/\b(?:do|at|for|need|say|about|take|to|around|like|want) (\d{1,2})\b(?! \w*(?:\d|percent|%))/))&&m[1]>=5&&m[1]*100>=ref*.4&&m[1]*100<=ref*3)return m[1]*100;
  return big.length?Math.round(big[big.length-1]):0;
}
const Q_START=/^(so |and |ok(ay)? |well |hey |um |uh )*(what|why|how|who|where|when|do|does|did|is|are|can|could|would|will|have|has|had|any)\b/;
// What Miguel said, as one to three intents in a sensible order. ctx is the engine's T.
// Talking your way out of a car that's on fire (or parked in another car). how: what kind of excuse it was.
const COVER=[["own",/you (just )?(broke?|break|crash(ed)?|hit|wreck(ed)?)|bought it|buy it|your fault|you were driving|your insurance|you did (that|this)|you drove/],
  ["feature",/feature|heat(ed|er|ing)|warm(s|ing|ed)? ?up|remote start|(smoke|fog) machine|turbo|sport mode|horse ?power|barbecue|bbq|grill|marshmallow|hot ?dog|self[- ]?clean|hot (car|deal|ride|rod)|sauna|vap(e|ing)|incense|comes with|included|no extra charge|crumple|custom|character|ventilat|mood light|fireplace/],
  ["fix",/\bfix|repair|extinguish|put (it|that|this) out|mechanic|new (engine|bumper|hood|radiator)|on (the house|us|me)|free of charge|(we'll|i'll|we will|i will|let me) (take care|handle|get|have)|sorry|apolog|my bad|honest|replace|body shop|refund/],
  ["deal",/(knock|take|come|cut|bring) (it |the price |some |a (bit|little|few) )?.{0,16}(off|down)|discount|cheaper|half price|lower the price|better price|off the price/],
  ["blame",/\b(frenchy|sam|andres|riccardo|vanessa|juanny|bob|tiffany|dale|raccoon|salesman|sales guy|intern)\b|somebody else|not my fault|wasn't me/],
  ["deny",/what (fire|smoke|steam|crash|car|dent)|(don't|do not|didn't) (see|smell|hear)|see nothing|\bnormal\b|supposed to|they all|happens all|all the time|nothing('s)? (is )?(wrong|burning|there)|just (the )?(weather|clouds?|fog|steam|dust)|\bfog\b|not (my|our|this|that|your) (car|one)|different car|other car|ignore|look (at me|over here|away)|don't (look|worry)|relax|it's fine|that's fine|buffs? out|steam from|allerg/]];
const coverOf=t=>(COVER.find(c=>c[1].test(t))||[])[0];
function parseSay(s,ctx){
  const t=digits(s).replace(/[^\w\s'$%.?/-]/g," ").replace(/\s+/g," ").trim(),words=t.split(" ").length,q=/\?\s*$/.test(s)||Q_START.test(t);
  const price=parsePrice(s,ctx),out=[],has=k=>out.some(I=>I.type===k),add=I=>{out.push(I)};
  if(ctx.inc&&!ctx.inc.done&&!ctx.wife&&!ctx.agreed){const how=price?"deal":coverOf(t);if(how)return price?[{type:"cover",how},{type:"offer",price}]:[{type:"cover",how}]}
  const needs=/what (kind|sort|type) of (car|truck|vehicle)|what (are|were) you (looking|after|hoping|shopping|driving)|what (do|did) you (need|want|use)|what('s| is) (most )?(important|the car for)|what matters|what brings you|what can i (help|do for)|(tell me|talk to me) (about|a little about) (yourself|you\b|what you)|what will you use|how will you use|what happened to your|priorit|what kind of driving|looking for (today|anything)/.test(t);
  // goodbyes. "Thanks for coming in, what are you looking for?" is a hello, not a goodbye.
  const bye=/\b(have|enjoy) (a|the rest|your) ?(nice|good|great|wonderful|blessed|rest|one)?\b.{0,12}\b(day|night|evening|one|1|weekend|afternoon)\b|\bgood ?bye\b|^bye\b|\bbye( now| bye)?$|\bgood luck\b|no hard feelings|(not|never) (going to|gonna) work|can't make (that|this|it) work|shake your hand|see you (around|later)|too far apart|get out of (here|my)|wish you (the best|luck|well)/.test(t);
  const soft=/thanks? (you )?for (coming|stopping|your time)|^take care\b|\btake care$|appreciate you (coming|stopping)/.test(t);
  if(!/\?\s*$/.test(s)&&!/^(did|do|are|is|were|will|would) /.test(t)&&!price&&!needs&&(bye||soft&&!/welcome|^(hi|hey|hello)\b/.test(t)&&(ctx.rounds>0||ctx.agreed)&&words<=9))return[{type:"release"}];
  for(const k in ADDONS)if(ADDONS[k].re.test(t)||k==="finance"&&/\b\d+ down\b|money down|down payment|low payments|payments? of\b/.test(t))add({type:"addon",which:k});
  if(ctx.agreed){
    if(out.length)return out.slice(0,3);
    if(ctx.wife)return[price?{type:"offer",price}:/hang up|tell (her|him) no|shut|whatever|not my problem/.test(t)?{type:"refuse"}:{type:"rapport"}];
    if(price)return[{type:"offer",price}];
    if(!/\b(don't|wait|hold on|not yet|before (we|you) sign)\b/.test(t)&&/\b(done|that's (all|it|everything)|finali[sz]e|sign|signature|paperwork|papers|close|deal|sold|shake|agreed|congrat\w*|let's do (it|this)|keys|ok(ay)?|yes|yeah|sure|fine|all set|perfect|great)\b/.test(t))return[{type:"finalize"}];
    return[{type:"unclear",text:s}];
  }
  if(out.length&&(!price||/\b\d+ down\b/.test(t)))return out.slice(0,1);
  if(!price){
    if(/test ?drive|take (it|her|this|that)( \w+)? (out|for a (spin|drive|ride))|go for a (spin|ride|drive)|behind the wheel|grab the keys|want to drive|wanna drive/.test(t))return[{type:"testdrive"}];
    if(/trade ?in|trading (in|it)|your trade|trade (it|your|that)|what are you driving now|current car/.test(t))return[{type:"trade"}];
    if(/budget|how much (do|are|were|can) you|what (number|price) (works|were you|are you|do you|can you)|what would it take|what's it (going to|gonna) take|where do you (need|want) to be|what can you (afford|do|spend)|price range|ballpark|make me an offer|what's your (number|best)/.test(t))return[{type:"budget"}];
    if(q&&/car ?fax|history|owners?\b|service records|clean title|salvage|\btitle\b/.test(t))return[{type:"history"}];
  }
  const feats=q&&!/\b(this|that|it|she)('s| has| is| comes)\b|did you (know|see)|how about (that|this|those|the)/.test(t)?[]:Object.keys(FEATS).filter(k=>FEATS[k].re.test(t));
  if(/\b(how are you|how's it going|how you doing|how (is|was|'s) your|how's your|your day|your (name|family|job|weekend|team|kids?|dog|commute)|nice to meet|good to (see|meet)|welcome|congrat|weather|what do you do|for work|where (are )?you from|love (your|that|the) (shirt|hat|shoes|jacket|glasses|hair|outfit|accent|jumpsuit|costume|vibe)|nice (shirt|hat|shoes|jacket|glasses|outfit|cards)|like your (shirt|hat|shoes|jacket|glasses|hair|outfit|style)|you look (great|good|nice|sharp|familiar)|weekend|hobb(y|ies)|football|basketball|baseball|soccer|hockey|fishing|golf|last night|your eyes|pets?|dogs?|cats?|wife|husband|girlfriend|boyfriend|kids too|family|thank you for coming|thanks for (coming|stopping)|appreciate you|(get|want) you (a |some )?(water|coffee|soda|drink)|thirsty|hungry|have a seat|take care of you|treat you right)\b/.test(t))add({type:"rapport"});
  if(needs)add({type:"needs"});
  if(feats.length)add({type:"sizzle",which:feats});
  const ht=feats.some(k=>k==="leather"||k==="heated")?t.replace(/seats?/g,""):t;
  const hots=Object.keys(HOT).filter(k=>HOT[k].re.test(ht)&&!(k==="deal"&&(price||/hard bargain/.test(t)))).concat(!HOT.reliable.re.test(t)&&/runs (great|good|like|perfect|smooth|strong)|engine is/.test(t)?["reliable"]:[]);
  if(!q)hots.sort((a,b)=>t.search(HOT[a].re)-t.search(HOT[b].re)).slice(0,2).forEach(k=>{if(!feats.some(f=>FEATS[f].hot===k&&hots.length>1))add({type:"hot",which:k})});
  if(/low[ -]mile|few miles|low mileage|barely (been )?driven|hardly (been )?driven/.test(t))add({type:"pitch_miles"});
  else if(!feats.length&&/\bmiles?\b|mileage/.test(t)&&!has("hot"))add(/\bonly\b|\bjust\b/.test(t)&&!q?{type:"pitch_miles"}:{type:"ask",topic:"miles"});
  if(!feats.length&&/(great|excellent|good|clean|mint|perfect|amazing) (shape|condition)|reconditioned|serviced|inspected|detailed|spotless|like new|clean car/.test(t)&&!q)add({type:"pitch_cond"});
  if(/(another|other) (buyer|customer|guy|lady|person|offer)|(someone|somebody) else|last one|going fast|won't last|be gone|popular|in demand|other offers|looking at it (today|this|tomorrow|right)/.test(t))add({type:"urgency"});
  if(price)return out.filter(I=>I.type!=="addon"&&I.type!=="ask").slice(0,2).concat({type:"offer",price});
  if(/\b(middle|halfway|half way|split the difference|split it)\b/.test(t))return out.slice(0,2).concat({type:"middle"});
  // yes and no. "Okay so this thing has a sunroof" is not a yes; "no deal" is not a deal.
  const no=/^(no|nope|nah)\b(?! (problem|worries|doubt))|\bno (deal|way|can do)\b|\b(can't|cannot|can not|won't|couldn't|not gonna|not going to) (do|go|take|accept|sell|come|let|happen|get)\b|too low|\bfirm\b|final (offer|price|answer)|bottom (line|dollar)|lowest i can|not (enough|happening|a chance)|need more|\binsult/.test(t);
  const yes=/\b(you('ve| have)? got (yourself )?(a|the) (deal|car)|it's a deal|let's do (it|this)|i'll take (it|that)|works for me|that works|you got it|you're on|shake on it|sold|done deal|i can live with that)\b|^(ok(ay)? |alright |fine |yes |yeah |sure )?deal\b/.test(t)||words<=4&&!q&&/^(ok(ay)?|yes|yeah|yep|yup|sure|fine|alright|agreed|done|absolutely|perfect)\b/.test(t);
  if(out.length)return out.slice(0,3);
  if(no)return[{type:"refuse"}];
  if(yes)return[{type:"accept"}];
  if(/\b(what|which) year\b|how old|\bmodel\b/.test(t))return[{type:"ask",topic:"year"}];
  if(/condition|\bshape\b|accident/.test(t))return[{type:"ask",topic:"condition"}];
  if(words<=6&&/\b(hi|hello|hey|howdy|good (morning|afternoon|evening)|what's up)\b/.test(t))return[{type:"greet"}];
  return[{type:q?"question":"unclear",text:s}];
}
// Sure enough about these that the AI doesn't need to be asked what Miguel meant (it still voices the reply).
const SURE=new Set(["cover","offer","middle","addon","sizzle","needs","hot","release","finalize","testdrive","budget"]);
const parseSure=(ints,s)=>ints.length>0&&ints.every(I=>SURE.has(I.type))&&String(s).trim().split(/\s+/).length<=16;
