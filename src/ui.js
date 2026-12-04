/* ===== RENDERER + INPUT: reads sim.observe()-style state, sends actions, never edits state ===== */
const $=id=>document.getElementById(id),cv=$("cv"),ctx=cv.getContext("2d");
let sim,pending,mode="build",pick="autogun",sel=null,moving=null,speed=1,hover=null,shots=[],msg="",acc=0,last=performance.now();

function newRun(seed){closeStart();if(RP)stopReplay(true);if(sim)saveRun(sim);sim=new Sim(seed>>>0,{w:mapW,h:mapH,fac:$("fac").value,diff:$("diff").value,draft:$("tmode").value!=="all",dir:$("dir").checked});savePrefs();moving=null;pending=[];shots=[];fx=[];leakT=-1e9;acc=0;sel=null;for(const k in aimOf)delete aimOf[k];autoT=0;setPause(false);sim._day=today();
  sizeBoard();ghost=null;$("seed").value=sim.s.seed;$("code").value=mapCode();say(wxLine());}
function wxLine(){const Wd=WEATHER[sim.s.weather]||WEATHER.clear;return"Weather this run: "+Wd.n+". "+Wd.d;}
function sizeBoard(){SC=Math.min(2,Math.max(1,3600/(sim.s.w*CELL)));cv.width=Math.round(sim.s.w*CELL*SC);cv.height=Math.round(sim.s.h*CELL*SC);$("boardwrap").style.setProperty("--cols",sim.s.w);cv.style.maxWidth=$("boardwrap").style.maxWidth=Math.round(sim.s.w*CELL*1.6)+"px";fitBoard();}
/* ===== LAYOUT: on wide screens the board takes whatever height is left, so the board, the inspector and the build bar fit without scrolling ===== */
const NARROW=()=>innerWidth<980;
function fitBoard(){const wrap=$("boardwrap"),col=$("boardcol");if(!sim)return;
  if(NARROW()){if(wrap.style.width)wrap.style.width="";return;}
  const ar=cv.width/cv.height,cap=Math.round(sim.s.w*CELL*1.6),h=col.clientHeight-$("tip").offsetHeight-4,w=Math.max(200,Math.floor(Math.min(col.clientWidth,cap,h*ar))),v=w+"px";
  if(wrap.style.width!==v)wrap.style.width=v;}
function holdHeights(){const lock=!NARROW()&&sim&&sim.s.phase==="wave"; // during a wave the strips above the board only grow, so the board never shifts under the pointer mid-wave
  for(const e of[$("intel")]){if(!lock){if(e.style.minHeight)e.style.minHeight="";e._h=0;continue;}const h=e.offsetHeight;if(h>(e._h||0)){e._h=h;e.style.minHeight=h+"px";}}}
if(window.ResizeObserver){new ResizeObserver(()=>fitBoard()).observe($("boardcol"));new ResizeObserver(()=>holdHeights()).observe($("intel"));
  new ResizeObserver(()=>document.documentElement.style.setProperty("--dockH",$("dock").offsetHeight+"px")).observe($("dock"));}
addEventListener("resize",()=>{fitBoard();if(innerWidth>=1240)closeMenu();}); // from 1240px wide the page buttons sit in the header, not the menu
/* inspector tabs */
const TABS={sel:["tSel","pSel"],proj:["tProj","pProj"],perks:["tPerks","pPerks"],info:["tInfo","pInfo"]};let tabNow="sel";
function setTab(k,focus){tabNow=k;for(const q in TABS){const[t,pn]=TABS[q],on=q===k;$(t).setAttribute("aria-selected",on);$(t).tabIndex=on?0:-1;$(pn).hidden=!on;}if(focus)$(TABS[k][0]).focus();}
for(const q in TABS)$(TABS[q][0]).onclick=()=>setTab(q);
document.querySelector(".tabs").addEventListener("keydown",e=>{const ks=Object.keys(TABS),i=ks.indexOf(tabNow);
  if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();e.stopPropagation();setTab(ks[(i+(e.key==="ArrowRight"?1:ks.length-1))%ks.length],true);}});
/* on narrow screens the details (tabs) open over the board and close again with Details or Back to map */
function sideOpen(on,tab){if(tab)setTab(tab);$("side").classList.toggle("open",!!on);if(on)$("side").scrollTop=0;}
$("sideX").onclick=()=>sideOpen(false);
for(const[b,t]of[["bProjM","proj"],["bPerksM","perks"],["bInfoM","info"]])$(b).onclick=()=>sideOpen(true,t);
/* the menu button (narrow screens) */
function closeMenu(){$("menuW").classList.remove("open");$("bMenu").setAttribute("aria-expanded","false");}
$("bMenu").onclick=e=>{e.stopPropagation();const o=$("menuW").classList.toggle("open");$("bMenu").setAttribute("aria-expanded",o);};
document.addEventListener("click",e=>{if(!$("menuW").classList.contains("open"))return;const b=e.target.closest&&e.target.closest("button");
  if(!e.target.closest("#menuW"))closeMenu();else if(b&&b.id!=="bNewRun")setTimeout(closeMenu,0);}); // New run needs a second press, so its menu stays open
/* fullscreen */
{const B=$("bFull"),D=document,fsEl=()=>D.fullscreenElement||D.webkitFullscreenElement;B.hidden=!(D.fullscreenEnabled||D.webkitFullscreenEnabled);
  const lab=()=>{const on=!!fsEl();B.textContent=on?"Exit fullscreen":"Fullscreen";B.setAttribute("aria-pressed",on);};
  B.onclick=()=>{const no=()=>say("Fullscreen isn't available here.");try{const E=D.documentElement,r=fsEl()?(D.exitFullscreen||D.webkitExitFullscreen).call(D):(E.requestFullscreen||E.webkitRequestFullscreen).call(E);if(r&&r.catch)r.catch(no);}catch(e){no();}};
  D.addEventListener("fullscreenchange",lab);D.addEventListener("webkitfullscreenchange",lab);lab();}
/* the selected panel above the build bar on narrow screens: status, the next upgrade, Sell and Details */
let sheetKey="",sheetBtns=[];
function updSheet(s,t){const S=$("sheet"),on=!!t&&NARROW()&&!RP;if(S.hidden===on){S.hidden=!on;$("dock").classList.toggle("selmode",on);}if(!on){sheetKey="";return;}
  const isR=!t.type,key=t.x+","+t.y+","+(t.type||"relay")+","+t.up+","+t.tier;
  if(sheetKey!==key){sheetKey=key;S.innerHTML="";sheetBtns=[];
    const hd=el("div","shd"),nm=el("div"),x=el("button","selx","×");hd.appendChild(iconFor(isR?"relay":t.type,t.up,isR?null:t.type==="decoy"?t.dt:eff(t).type));
    nm.appendChild(el("strong",null,isR?(t.up?RUPG[t.up].n:"Relay"):TOWERS[t.type].name+(t.up?" "+t.up+t.tier:"")));const st=el("div","muted");nm.appendChild(st);S._st=st;hd.appendChild(nm);
    x.setAttribute("aria-label","Deselect");x.onclick=deselect;hd.appendChild(x);S.appendChild(hd);
    const A=el("div","sacts"),add=(label,tier,cost,b,u)=>{const bt=el("button","primary");bt.appendChild(el("b",null,label));bt.appendChild(el("small",null,(tier?tier+" · ":"")+cost+" cash"));bt.dataset.c=cost;if(u)bt.dataset.u=u;bt.onclick=()=>pending.push({t:"upgrade",x:t.x,y:t.y,b});A.appendChild(bt);sheetBtns.push(bt);return bt;};
    if(isR){if(!t.up)for(const b of["A","B"])add(RUPG[b].n,null,RUPG[b].cost,b);}
    else if(!t.up){for(const b of["A","B"]){const L=UPG[t.type][b],bt=add(L[0].n,b+"1",upCost(s,t.type,L[0]),b);if(FACTIONS[s.fac].lockUp.includes(t.type+"."+b))bt.dataset.l="1";}}
    else{const u=nextTier(t,t.up);if(u)add(u.n,t.up+(t.tier+1),upCost(s,t.type,u),t.up,t.tier===3?t.type+"."+t.up:null);}
    const sb=el("button","sell");sb.onclick=()=>{pending.push({t:"sell",x:t.x,y:t.y});sel=null;};A.appendChild(sb);S._sell=sb;
    const db=el("button",null,"Details");db.onclick=()=>sideOpen(!$("side").classList.contains("open"),"sel");A.appendChild(db);S._det=db;S.appendChild(A);}
  const stx=isR?rtip(s,t):(q=>q[0].charAt(0).toUpperCase()+q[0].slice(1)+": "+q[1])(tstat(s,t));if(S._st.textContent!==stx)S._st.textContent=stx;
  for(const b of sheetBtns){const tk=!!b.dataset.u&&s.towers.some(o=>o!==t&&o.type+"."+o.up===b.dataset.u&&o.tier>=4);b.disabled=s.cash<+b.dataset.c||b.dataset.l==="1"||tk;}
  const sv="Sell "+refundOf(s,t);if(S._sell.textContent!==sv)S._sell.textContent=sv;
  const dv=$("side").classList.contains("open")?"Back to map":"Details";if(S._det.textContent!==dv){S._det.textContent=dv;S._det.setAttribute("aria-pressed",dv!=="Details");}}
const PREF="supplyline-prefs";
function savePrefs(){try{localStorage.setItem(PREF,JSON.stringify({fac:$("fac").value,tmode:$("tmode").value,dir:$("dir").checked}));}catch(e){}}
function loadPrefs(){try{const p=JSON.parse(localStorage.getItem(PREF)||"{}");for(const id of["fac","tmode"])if(p[id]&&[...$(id).options].some(o=>o.value===p[id]))$(id).value=p[id];if(typeof p.dir==="boolean")$("dir").checked=p.dir;}catch(e){}}
const mapCode=()=>sim.s.w+"x"+sim.s.h+"-"+sim.s.diff+"-"+sim.s.seed;
function parseCode(v){const m=/^\s*(\d+)\s*x\s*(\d+)\s*(?:-\s*d\s*\d+\s*)?-\s*(?:([emh])\s*-\s*)?(\d+)\s*$/i.exec(v||""); // older codes with a depot count or no difficulty still load
  if(!m||+m[4]>4294967295)return null;const cl=(v,lo,hi)=>Math.min(hi,Math.max(lo,+v));return{w:cl(m[1],10,50),h:cl(m[2],6,30),d:(m[3]||"m").toLowerCase(),seed:+m[4]};}
function loadCode(){const c=parseCode($("code").value);
  if(!c){say("That map code isn't valid. It should look like 20x12-m-123456789.");return;}
  $("diff").value=c.d;mapW=c.w;mapH=c.h;$("mw").value=mapW;$("mh").value=mapH;
  newRun(c.seed);closeSetup();say("Loaded map "+mapCode()+". "+wxLine());}
let vclock=0,fx=[],leakT=-1e9,mapW=20,mapH=12,SC=1,paused=false,autoT=0,pilotT=0,pilotEv=null;const AUTO_MS=2000,PILOT_MS=1500;
function autopilot(dt){const s=sim.s; // takes a random reward and says yes to events (no, if yes is refused), through the same logged actions a player would use
  if(s.phase!=="build"||s.wave<1||(!s.offer&&!s.event)){pilotT=0;return;}
  pilotT+=dt;if(pilotT<PILOT_MS)return;pilotT=0;
  if(s.offer)pending.push({t:"perk",k:s.offer[Math.floor(Math.random()*s.offer.length)]});
  else{const key=s.event.k+":"+s.wave;pending.push({t:"event",c:pilotEv===key?"no":"yes"});pilotEv=key;}}
function setPause(v){paused=v;const b=$("bPause");b.setAttribute("aria-pressed",v);b.innerHTML=(v?"Resume":"Pause")+"<kbd>P</kbd>";}
const autoOn=()=>$("auto").checked||pilotOn(),pilotOn=()=>$("pilot").checked;const LW=()=>cv.width/SC,LH=()=>cv.height/SC; // logical board size; the canvas backs it at SC pixels per unit so it stays sharp when scaled up
let msgTimer=0;
function say(t){msg=t;const M=$("msg");M.textContent=t;M.classList.remove("fade");clearTimeout(msgTimer);if(t)msgTimer=setTimeout(()=>M.classList.add("fade"),6000); // shown over the board, fading after 6 seconds
  const m=$("sMsg");if(m&&!$("setupM").hidden)m.textContent=t;}
function colors(){const c=getComputedStyle(document.documentElement),g=n=>c.getPropertyValue(n).trim();
  return{cell:g("--cell"),path:g("--path"),tower:g("--tower"),enemy:g("--enemy"),fg:g("--fg"),line:g("--line"),
  muted:g("--muted"),accent:g("--accent"),kinetic:g("--kinetic"),fire:g("--fire"),shock:g("--shock"),acid:g("--acid")};}

function cellAt(ev){const r=cv.getBoundingClientRect(),W=sim.s.w,H=sim.s.h;
  return[Math.floor((ev.clientX-r.left)/r.width*W),Math.floor((ev.clientY-r.top)/r.height*H)];}
let ptrType="mouse",ghost=null; // on touch, the first tap previews a placement and a second tap (or Place) builds it
cv.addEventListener("pointerdown",e=>{ptrType=e.pointerType||"mouse";});
function clearGhost(){ghost=null;if(ptrType!=="mouse")hover=null;}
function placeGhost(){if(!ghost)return;const[x,y]=ghost;pending.push(pick==="relay"?{t:"relay",x,y}:{t:"place",x,y,tower:pick});clearGhost();}
cv.addEventListener("click",ev=>{const[x,y]=cellAt(ev);
  const tw=sim.s.towers.find(t=>t.x===x&&t.y===y)||sim.s.relays.find(r=>r.x===x&&r.y===y);
  if(RP){sel=tw||null;return;} // replays are watch-only: clicks just inspect towers
  if(moving){const mv=moving;moving=null;clearGhost();if(tw){if(tw!==mv)sel=tw;return;}pending.push({t:"move",x:mv.x,y:mv.y,tx:x,ty:y});return;} // Nomads: the next click picks the new tile
  if(mode==="build"&&tw){sel=tw;clearGhost();return;}
  sel=null;
  if(mode==="build"&&ptrType!=="mouse"){if(ghost&&ghost[0]===x&&ghost[1]===y)placeGhost();else{ghost=[x,y];hover=ghost;}return;}
  pending.push(mode==="build"?(pick==="relay"?{t:"relay",x,y}:{t:"place",x,y,tower:pick}):{t:"sell",x,y});});
cv.addEventListener("mousemove",ev=>{if(!ghost)hover=cellAt(ev);});
cv.addEventListener("mouseleave",()=>{if(!ghost)hover=null;});
$("gPlace").onclick=placeGhost;$("gCancel").onclick=clearGhost;
$("bWave").onclick=()=>pending.push({t:"startWave"});
function toggleMode(){mode=mode==="build"?"sell":"build";if(mode==="sell")sel=null;$("bMode").setAttribute("aria-pressed",mode==="sell");$("bMode").innerHTML="Sell mode "+(mode==="sell"?"on":"off")+"<kbd>S</kbd>";}
function cycleSpeed(){speed=speed===1?2:speed===2?4:1;$("bSpeed").innerHTML="Speed "+speed+"x<kbd>F</kbd>";}
function toggleNet(){netView=!netView;$("bNet").setAttribute("aria-pressed",netView);}
$("bMode").onclick=toggleMode;
$("bSpeed").onclick=cycleSpeed;
$("bNew").onclick=()=>{readSize();const v=formSeed();newRun(v!==null?v:rseed());closeSetup();};
$("bNet").onclick=toggleNet;
$("bAgain").onclick=()=>openSetup(true);
$("bSkip").onclick=()=>pending.push({t:"perk",k:"skip"});
$("bReroll").onclick=()=>pending.push({t:"reroll"});
$("bRetry").onclick=()=>{syncForm();newRun(sim.s.seed);say("Restarted the same run.");};
/* ===== RUN SETUP POPUP: opened by New run (pressed twice) or from the run-over screen; nothing changes until Start run ===== */
const rseed=()=>(Math.random()*4294967296)>>>0;
function readSize(){const f=(id,lo,hi,d)=>{const v=parseInt($(id).value,10);return Math.min(hi,Math.max(lo,Number.isFinite(v)?v:d));};mapW=f("mw",10,50,20);mapH=f("mh",6,30,12);$("mw").value=mapW;$("mh").value=mapH;}
function formSeed(){const v=parseInt($("seed").value,10);return Number.isFinite(v)&&v>=0&&v<=4294967295?v:null;} // what Start run will use; blank or invalid means a random seed
function formCode(){const f=(id,lo,hi,d)=>{const v=parseInt($(id).value,10);return Math.min(hi,Math.max(lo,Number.isFinite(v)?v:d));},sd=formSeed();
  return sd===null?"":f("mw",10,50,20)+"x"+f("mh",6,30,12)+"-"+$("diff").value+"-"+sd;}
function updCode(){$("code").value=formCode();} // keeps the map code in step with the seed, size and difficulty fields
function syncForm(){const s=sim.s;$("fac").value=s.fac;$("diff").value=s.diff;$("tmode").value=s.draft?"draft":"all";$("dir").checked=s.dir;$("mw").value=mapW=s.w;$("mh").value=mapH=s.h;$("seed").value=s.seed;$("code").value=mapCode();}
function setupPreview(){const k=$("fac").value,F=FACTIONS[k];setT("sFacName",F.n+" · "+F.tag.toLowerCase());const B=$("sFac");B.innerHTML="";facBlock(k,B);}
let setupPaused=false,setupReturn=null,armT=-1e9,armTimer=0;
function openSetup(fresh){syncForm();if(fresh)$("seed").value=rseed();updCode();setupPreview();renderMaps();$("sMsg").textContent="";setupReturn=document.activeElement;
  if(!paused&&sim.s.phase==="wave"){setPause(true);setupPaused=true;}$("setupM").hidden=false;$("setupM").querySelector(".gbody").scrollTop=0;try{$("bNew").focus({preventScroll:true});}catch(e){}}
function closeSetup(){if($("setupM").hidden)return;$("setupM").hidden=true;syncForm();if(setupPaused){setPause(false);setupPaused=false;}try{setupReturn&&setupReturn.focus&&setupReturn.focus();}catch(e){}}
function disarm(){armT=-1e9;clearTimeout(armTimer);const b=$("bNewRun");b.textContent="New run";b.setAttribute("aria-pressed","false");}
$("bNewRun").onclick=()=>{const b=$("bNewRun");if(performance.now()-armT<3000){disarm();openSetup(true);return;}
  armT=performance.now();b.textContent="Press again for run setup";b.setAttribute("aria-pressed","true");clearTimeout(armTimer);armTimer=setTimeout(disarm,3000);};
$("sClose").onclick=closeSetup;
$("setupM").addEventListener("click",e=>{if(e.target===$("setupM"))closeSetup();});
$("fac").onchange=setupPreview;
$("bRand").onclick=()=>{$("seed").value=rseed();updCode();};
for(const id of["seed","mw","mh"])$(id).addEventListener("input",updCode);$("diff").addEventListener("change",updCode);
$("code").addEventListener("input",()=>{const c=parseCode($("code").value);if(c){$("mw").value=c.w;$("mh").value=c.h;$("diff").value=c.d;$("seed").value=c.seed;}}); // a typed or pasted code fills the fields in
$("bLoad").onclick=loadCode;
$("code").addEventListener("keydown",e=>{if(e.key==="Enter")loadCode();});
$("bCopy").onclick=()=>{const v=$("code").value.trim();if(!parseCode(v)){say("Enter a seed (or a map code) first.");return;}
  const done=()=>say("Map code copied: "+v),fb=()=>{try{$("code").select();document.execCommand("copy");done();}catch(e){say("Select the code and copy it manually.");}};
  try{navigator.clipboard.writeText(v).then(done,fb);}catch(e){fb();}};
$("bDaily").onclick=()=>{const ds=today();
  mapW=20;mapH=12;$("mw").value=20;$("mh").value=12;$("diff").value="m";newRun(dailySeed(ds));closeSetup();say("Today's map ("+ds+"): "+mapCode()+". Everyone gets this map today. "+wxLine());};
$("bVerify").onclick=()=>say(verifyReplay(sim)?"Replay matches: same seed and actions rebuilt the exact same run.":"Replay mismatch: the sim is not deterministic.");

let netView=false;
let ptxt="";
function previewNet(s,C,px){ // while placing: draw the links the new tower or relay would make
  ptxt="";
  if(mode!=="build"||!hover)return;const[x,y]=hover,pk=moving?moving.type:pick;
  if(x<0||y<0||x>=s.w||y>=s.h||s.path.some(p=>p[0]===x&&p[1]===y)||s.depots.some(d=>d[0]===x&&d[1]===y)||s.towers.some(t=>t.x===x&&t.y===y)||s.relays.some(r=>r.x===x&&r.y===y))return;
  if(pk!=="relay"&&!s.avail.includes(pk))return;
  const cc=v=>px(v)+CELL/2,NT=netOf(s),nodes=NT.nodes,depth=new Set(NT.net);
  const me={x,y,hi:isHigh(s,x,y)},d2=n=>(n.x-x)**2+(n.y-y)**2;
  const ln=(a,ok)=>{ctx.strokeStyle=ok?"#3fb950":"#e5484d";ctx.lineWidth=3;ctx.setLineDash(ok?[]:[6,5]);ctx.globalAlpha=.9;ctx.beginPath();ctx.moveTo(cc(x),cc(y));ctx.lineTo(cc(a.x),cc(a.y));ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;};
  if(pk==="relay"){
    const near=nodes.filter(n=>d2(n)<=Math.max(lr(me),lr(n))),up=near.some(n=>depth.has(n)),tw=s.towers.filter(t=>d2(t)<=lr(me));
    near.forEach(n=>ln(n,depth.has(n)));tw.forEach(t=>ln(t,up));
    ptxt="Relay here: "+(up?"linked to the supply network":"NOT linked to a supply source (no linked node in range)")+"; reaches "+tw.length+" tower"+(tw.length===1?"":"s")+(up?" ("+tw.filter(t=>!t.on).length+" currently unlinked)":"")+".";
  }else{
    const near=nodes.filter(n=>d2(n)<=lr(n)&&feeds(n)),linked=near.filter(n=>depth.has(n)); // a Conduit in range doesn't count: towers can't draw from one
    near.forEach(n=>ln(n,depth.has(n)));
    let best=1e9;for(const n of depth)best=Math.min(best,Math.sqrt(d2(n)));
    ptxt=(moving?"Move the "+TOWERS[pk].name+" here: ":TOWERS[pk].name+" here: ")+(linked.length?"linked to supply via "+linked.length+" node"+(linked.length===1?"":"s"):near.length?"only in range of an isolated relay, not linked to a supply source":"NO link; nearest connected node is "+best.toFixed(1)+" tiles away, build a relay between")+".";
  }
}
function sup(s){const d=s.rout-s.rin;return s.pool+" (+"+s.rin+" in, -"+s.rout+" out, max "+s.flow*30+" per s"+(s.nref?", "+s.nref+" refiner"+(s.nref===1?"y":"ies"):"")+")"+(s.pool===0&&s.rout>0?" EMPTY":d>0&&s.pool>0?", dry in "+Math.ceil(s.pool/d)+"s":"");}
function tstat(s,t){const c=eff(t),rr=rng(t),why=t.lim===1?"every route to a source with supply is full; add a parallel route, upgrade relays to Conduits or research Logistics":t.lim===2?"every source it can reach is empty; build a Refinery nearby, link another depot or expand your depots":"refilling";
  if(t.hp<=0)return["downed","needs repair or selling"];
  if(t.stun>0)return["stunned","shut down by an EMP for "+Math.ceil(t.stun/30)+"s"];
  if(t.cut>0&&s.phase==="wave")return["cut off","a leech is draining it and blocking its supply"];
  if(!t.on)return["no link","not linked to any depot or refinery; build a relay nearby"];
  if(c.sup)return t.pw>0?["powered",t.up?tierOf(t).n+": "+tierOf(t).d:c.desc]:["unpowered","waiting for ammo ("+why+")"];
  if(t.ammo<c.draw&&s.phase==="build")return["ready","linked; it loads ammo when the wave starts"];
  if(t.ammo<c.draw)return["starved","out of ammo ("+t.ammo+"/"+capOf(t)+"): "+why];
  if(c.heal)return["ready","heals structures in range"];
  const hit=s.enemies.some(e=>{const p=posOf(s,e),dx=t.x*1000-p[0],dy=t.y*1000-p[1];return dx*dx+dy*dy<=rr*rr;});
  return hit?["firing","enemy in range, ammo "+t.ammo+"/"+capOf(t)+(c.decoy?", posing as "+t.dt:"")]:["idle","no enemy in range, ammo "+t.ammo+"/"+capOf(t)+(c.decoy?", posing as "+t.dt:"")];}
function rtip(s,r){const T=netOf(s),on=T.dp.has(r);
  return"Relay"+(r.up?" ("+RUPG[r.up].n+")":"")+": "+(on?"carrying "+(r.lds||0)+" of "+rcap(r,s)*30+" ammo per s":"NOT linked to a depot or refinery")+(r.up==="A"?"; its own store holds "+(r.st||0)+" of "+REFCAP+" and refills 30 per s":"")+(r.up==="B"?"; links depots and relays only, towers can't draw from it":"")+"; HP "+r.hp+"/"+rmax(r)+".";}
function drawNet(s,C,px){ // supply graph: links colored by the ammo they carried in the last second against what they can carry; sources by how empty they are; blocked links in red
  const cc=v=>px(v)+CELL/2,ph=performance.now()/700%1,T=netOf(s),E=s.els||{};
  const col=f=>"hsl("+Math.round(120*(1-Math.min(1,f)))+",70%,48%)",stn=n=>srcOf(n)&&n.dep?1-stockOf(s,n)/srcCap(s,n):Math.min(1,(n.lds||0)/(rcap(n,s)*30)),lcap=(a,b)=>Math.min(a.dep?1e9:rcap(a,s),b.dep?1e9:rcap(b,s))*30;
  ctx.globalAlpha=.4;ctx.fillStyle="#000";ctx.fillRect(0,0,LW(),LH());ctx.globalAlpha=1;
  const line=(a,b,ok,pulse,f)=>{ctx.strokeStyle=ok?col(f):"#8b949e";ctx.lineWidth=ok?2.5+3*Math.min(1,f):2;ctx.setLineDash(ok?[]:[6,5]);ctx.beginPath();ctx.moveTo(cc(a.x),cc(a.y));ctx.lineTo(cc(b.x),cc(b.y));ctx.stroke();ctx.setLineDash([]);
    if(ok&&pulse){ctx.fillStyle="#fff";for(let k=0;k<2;k++){const g=(ph+k/2)%1;ctx.beginPath();ctx.arc(cc(a.x)+(cc(b.x)-cc(a.x))*g,cc(a.y)+(cc(b.y)-cc(a.y))*g,3.5,0,6.283);ctx.fill();}}};
  for(const[a0,b0,bl,k]of T.edges){const[a,b]=(T.dp.get(a0)??99)<=(T.dp.get(b0)??99)?[a0,b0]:[b0,a0]; // ammo flows away from the sources
    if(bl){ctx.strokeStyle="#e5484d";ctx.lineWidth=2.5;ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(cc(a.x),cc(a.y));ctx.lineTo(cc(b.x),cc(b.y));ctx.stroke();ctx.setLineDash([]);
      const mx=(cc(a.x)+cc(b.x))/2,my=(cc(a.y)+cc(b.y))/2;ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(mx-5,my-5);ctx.lineTo(mx+5,my+5);ctx.moveTo(mx+5,my-5);ctx.lineTo(mx-5,my+5);ctx.stroke();continue;} // blocked by the player
    const ok=T.dp.has(a)&&T.dp.has(b),ld=E[k]||0;
    if(ok&&!ld){ctx.globalAlpha=.3;line(a,b,true,false,0);ctx.globalAlpha=1;continue;} // usable, but carried nothing in the last second
    line(a,b,ok,ld>0,ok?ld/lcap(a,b):0);}
  for(const t of s.towers){const at=attach(T,t);
    if(at)line(at,t,t.hp>0,t.ammo<capOf(t),t.lim?1:stn(at));
    else for(const n of T.nodes)if(!T.dp.has(n)&&feeds(n)&&(t.x-n.x)**2+(t.y-n.y)**2<=lr(n))line(n,t,false);}
  ctx.font="600 11px system-ui,sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";
  for(const n of T.nodes){const ok=T.dp.has(n);ctx.fillStyle=ok?col(stn(n)):"#8b949e";ctx.beginPath();ctx.arc(cc(n.x),cc(n.y),7,0,6.283);ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.stroke();
    if(ok){const lab=n.dep?stockOf(s,n)+"/"+srcCap(s,n):(n.lds||0)+"/"+rcap(n,s)*30+(n.up==="A"?" · "+stockOf(s,n)+"/"+REFCAP:"");ctx.fillStyle="#fff";ctx.fillText(lab,cc(n.x),cc(n.y)-15);}}
  ctx.textAlign="start";ctx.font="600 12px system-ui,sans-serif";ctx.fillStyle="#fff";ctx.fillText("Load:",8,LH()-14);
  for(let i=0;i<5;i++){ctx.fillStyle=col(i/4);ctx.fillRect(48+i*20,LH()-21,18,12);}
  ctx.fillStyle="#fff";ctx.fillText("light to full (ammo/s used of capacity); depots: stock; red X = blocked; grey dashed = unlinked",154,LH()-14);ctx.textBaseline="alphabetic";}
function fc(s){const c={};for(const k of s.next)c[k]=(c[k]||0)+1;return Object.keys(c).map(k=>c[k]+" "+k).join(", ");}
const GROUPS=[["Attack",["autogun","flame","arc","acid","mortar"]],["Support",["repair","beacon","rig","decoy"]],["Network",["relay"]]],ORDER=GROUPS.flatMap(g=>g[1]).filter(k=>k!=="relay");
const DMG=["kinetic","fire","shock","acid"],swc=ty=>"var(--"+(DMG.includes(ty)?ty:"tower")+")";
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;}
const stripBtns={},pickBtns=stripBtns;let hoverTip=null; // the build bar's buttons; hoverTip: what the build-bar button under the mouse is
function setPick(k,keepMode){const s=sim.s;if(!k)return;
  if(k!=="relay"&&!s.avail.includes(k)){if(!keepMode)say(FACTIONS[s.fac].lock.includes(k)?FACTIONS[s.fac].n+" cannot build the "+TOWERS[k].name+".":"You don't have the "+TOWERS[k].name+" blueprint yet. New blueprints are offered every 3 waves.");return;}
  pick=k;moving=null;if(!keepMode&&mode!=="build")toggleMode();for(const q in stripBtns)stripBtns[q].setAttribute("aria-pressed",q===k);}
function updPick(){const s=sim.s,F=FACTIONS[s.fac];
  for(const k in stripBtns){const sb=stripBtns[k],lock=k!=="relay"&&F.lock.includes(k),na=k!=="relay"&&!lock&&!s.avail.includes(k),c=k==="relay"?relayCost(s):costOf(s,k); // towers you can't build: hidden if your faction can't, greyed out until you have the blueprint
    const st=String(c);if(sb._t!==st){sb._t=st;sb._c.textContent=st;}sb.disabled=lock||na;sb.hidden=lock;const cls=(na?"na":"")+(!lock&&!na&&s.cash<c?"poor":"");if(sb.className!==cls)sb.className=cls;
    const ti=sb._name+(lock?": your faction can't build it":na?": no blueprint yet (new ones are offered every 3 waves)":", "+c+" cash. "+sb._desc);if(sb.title!==ti)sb.title=ti;}
  if(pick!=="relay"&&!s.avail.includes(pick))setPick(ORDER.find(k=>s.avail.includes(k))||"relay",true);}
let selStat=null,buyBtns=[],moveBtn=null,supEl=null,lkEl=null,liveEl=null;
function deselect(){sel=null;moving=null;clearGhost();if($("side").classList.contains("open"))sideOpen(false);}
const refund=t=>refundOf(sim.s,t);
function updPanel(){const s=sim.s,P=$("up"),t=sel&&(s.towers.includes(sel)||s.relays.includes(sel))?sel:null,isR=t&&!t.type,key=t?t.x+","+t.y+","+(t.type||"relay")+","+t.up+","+t.tier+","+t.dt:"none";
  if(!t)sel=null;
  if(P.dataset.k!==key){if(t&&tabNow!=="sel")setTab("sel");P.dataset.k=key;P.innerHTML="";buyBtns=[];selStat=null;moveBtn=null;supEl=null;lkEl=null;liveEl=null;
    if(!t)P.appendChild(el("p","small muted","Click a tower or relay on the map to see its status, upgrades and sell value."));
    else{const hd=el("div","selhead"),sw=iconFor(isR?"relay":t.type,t.up,isR?null:t.type==="decoy"?t.dt:eff(t).type),nm=el("div"),cap=x=>x.charAt(0).toUpperCase()+x.slice(1)+".";
      nm.appendChild(el("strong",null,isR?"Relay":TOWERS[t.type].name));
      if(t.up)nm.appendChild(el("div","muted",isR?RUPG[t.up].n:t.up+t.tier+": "+tierOf(t).n));
      const xb=el("button","selx","\u00d7");xb.title="Deselect (Esc)";xb.setAttribute("aria-label","Deselect");xb.onclick=deselect;
      hd.appendChild(sw);hd.appendChild(nm);hd.appendChild(xb);P.appendChild(hd);
      // buttons come first and live status goes underneath, so nothing you might click moves while the game runs
      liveEl=el("div","sellive");if(isR){lkEl=el("div","links");liveEl.appendChild(lkEl);}selStat=el("p","selstat");liveEl.appendChild(selStat);supEl=el("ul","suplist");liveEl.appendChild(supEl);
      const card=(label,u,b,lk,path)=>{const o=el("div","opt"),row=el("div","row"),uc=isR?u.cost:upCost(s,t.type,u);row.appendChild(el("strong",null,label+": "+u.n));row.appendChild(el("span","muted",uc+" cash"));o.appendChild(row);
        o.appendChild(el("p",null,cap(u.d||"")));if(path)o.appendChild(el("p","path",path));
        const bt=el("button",null,lk?"Locked by faction":"Buy "+u.n);bt.dataset.c=uc;bt.dataset.l=lk?"1":"0";bt.dataset.n=u.n;bt.onclick=()=>pending.push({t:"upgrade",x:t.x,y:t.y,b});o.appendChild(bt);buyBtns.push(bt);return o;};
      if(isR){if(!t.up){P.appendChild(el("p","small muted","Choose one upgrade. The choice is permanent."));const g=el("div","upg");for(const b of["A","B"]){let path;if(b==="B"){const T=netOf(s),cut=s.towers.filter(o=>{const A=inReach(T,o).map(i=>T.nodes[i]);return A.length===1&&A[0]===t;}).length; // towers that would be left with no supply
          path=cut?"Towers can't draw from a Conduit: "+cut+" tower"+(cut===1?"":"s")+" next to it would lose supply.":"Towers can't draw from a Conduit; it only links depots and relays.";}g.appendChild(card(b,RUPG[b],b,false,path));}P.appendChild(g);}
        else P.appendChild(el("p","small muted",cap(RUPG[t.up].d)));}
      else if(!t.up){P.appendChild(el("p","small muted","Pick a branch; the choice is permanent. Each has 4 tiers, each much pricier than the last, and you can own one of each tier 4."));const g=el("div","upg");
        for(const b of["A","B"]){const L=UPG[t.type][b];g.appendChild(card(b+"1",L[0],b,FACTIONS[s.fac].lockUp.includes(t.type+"."+b),"Then "+L[1].n+", "+L[2].n+" and "+L[3].n+"."));}P.appendChild(g);}
      else{P.appendChild(el("p","small muted",cap(tierOf(t).d)));const u=nextTier(t,t.up);
        if(u){const g=el("div","upg"),c=card(t.up+(t.tier+1),u,t.up,false,t.tier+1<4?"Then "+UPG[t.type][t.up].slice(t.tier+1).map(u=>u.n).join(", then ")+".":"Final tier. You can only have one "+u.n+".");g.appendChild(c);P.appendChild(g);
          if(t.tier===3){const bt=c.querySelector("button");bt.dataset.u=t.type+"."+t.up;}} // the button notices when another tower already has this tier 4
        else P.appendChild(el("p","small","Fully upgraded."));}
      if(t.type==="decoy"){P.appendChild(el("p","small","Counts as damage of type:"));const sg=el("div","seg");
        for(const k of DMG){const bt=el("button",null,k.charAt(0).toUpperCase()+k.slice(1));bt.setAttribute("aria-pressed",t.dt===k);bt.onclick=()=>pending.push({t:"decoy",x:t.x,y:t.y,k});sg.appendChild(bt);}P.appendChild(sg);}
      const sb=el("button","sell","Sell for "+refund(t)+(t.fresh?" (full refund)":""));sb.onclick=()=>{pending.push({t:"sell",x:t.x,y:t.y});sel=null;};P.appendChild(sb);P.appendChild(liveEl);}}
  for(const bt of buyBtns){const tk=bt.dataset.u&&t&&s.towers.some(o=>o!==t&&o.type+"."+o.up===bt.dataset.u&&o.tier>=4),tx=tk?"You already have one":bt.dataset.l==="1"?"Locked by faction":"Buy "+bt.dataset.n;
    if(bt.textContent!==tx)bt.textContent=tx;bt.disabled=s.cash<+bt.dataset.c||bt.dataset.l==="1"||tk;}
  if(moveBtn&&t){const mt=s.phase!=="build"?"Move (between waves)":moving===t?"Cancel move":"Move tower (free)";if(moveBtn._t!==mt){moveBtn._t=mt;moveBtn.innerHTML=mt+"<kbd>M</kbd>";}moveBtn.disabled=s.phase!=="build";moveBtn.setAttribute("aria-pressed",moving===t);}
  if(selStat&&t){let tx=isR?rtip(s,t):(()=>{const q=tstat(s,t);return q[0].charAt(0).toUpperCase()+q[0].slice(1)+": "+q[1]+". HP "+t.hp+"/"+mhp(t)+"."+(t.dmg||t.kills?" Damage dealt "+t.dmg+", kills "+t.kills+".":"");})();if(selStat.textContent!==tx){selStat.textContent=tx;liveEl._d=1;}}
  if(lkEl&&isR){const T=netOf(s),E=s.els||{},L=T.edges.filter(e=>e[0]===t||e[1]===t),k=L.map(e=>e[3]+(e[2]?"x":"")+(e[0]===t?e[1].up:e[0].up)).join("|"); // this relay's supply links, each with a Block button
    if(lkEl.dataset.k!==k){lkEl.dataset.k=k;lkEl.innerHTML="";lkEl._r=[];lkEl.appendChild(el("p","small muted",L.length?"Supply links. Block one to stop ammo using it; ammo then goes another way.":"No depot or relay in link range."));
      for(const[a,b,bl,lk]of L){const o=a===t?b:a,row=el("div","lkrow"),nm=o.dep?"Depot":o.up==="A"?"Refinery":o.up==="B"?"Conduit":"Relay",sp=el("span");
        row.appendChild(sp);const bt=el("button",null,bl?"Unblock":"Block");bt.setAttribute("aria-pressed",bl);
        bt.onclick=()=>pending.push({t:"block",x:t.x,y:t.y,tx:o.x,ty:o.y});row.appendChild(bt);lkEl.appendChild(row);lkEl._r.push([sp,nm+" at "+o.x+","+o.y,bl,lk]);}}
    for(const[sp,nm,bl,lk]of lkEl._r){const tx=nm+(bl?": blocked":": "+(E[lk]||0)+" ammo/s");if(sp.textContent!==tx){sp.textContent=tx;liveEl._d=1;}}}
  if(supEl&&t){const L=buffsOn(s,t),k=L.map(b=>b.k+b.txt).join("|");if(supEl.dataset.k!==k){supEl.dataset.k=k;supEl.innerHTML="";supEl.hidden=!L.length;liveEl._d=1;
    if(L.length)supEl.appendChild(el("li","suphead","Support on this "+(isR?"relay":"tower")+":"));for(const b of L){const li=el("li");const d=el("i","supdot");d.style.background=b.k==="fort"?"var(--accent)":b.k==="high"?"var(--muted)":SUPCOL[b.k];li.appendChild(d);li.appendChild(document.createTextNode(b.txt.charAt(0).toUpperCase()+b.txt.slice(1)+"."));supEl.appendChild(li);}}}
  if(liveEl&&liveEl._d&&liveEl.isConnected){liveEl._d=0;const h=liveEl.offsetHeight;if(h>(liveEl._h||0)){liveEl._h=h;liveEl.style.minHeight=h+"px";}}} // the status area only grows while the same thing is selected, so the cards below it stay put
const projBtns=[],PNOW={kinetic:l=>"+"+12*l+"% kinetic damage",fire:l=>"+"+12*l+"% fire damage",shock:l=>"+"+12*l+"% shock damage",acid:l=>"+"+12*l+"% acid damage",tooling:l=>"+"+8*l+"% fire rate",
  depot:l=>"+"+30*l+" supply/s and +"+60*l+" storage per depot",logistics:l=>"+"+30*l+" ammo/s per relay",intel:l=>l+" extra reroll"+(l===1?"":"s")+" bought",plating:l=>"+"+25*l+"% max HP",walls:l=>"+"+4*l+" base HP so far"};
function updProj(s){const L=$("projList");if(!L)return;const k=Object.keys(PROJECTS).map(p=>PL(s,p)).join(); // run-wide projects: rebuilt when a level changes, buttons follow cash every frame
  if(L.dataset.k!==k){L.dataset.k=k;L.innerHTML="";projBtns.length=0;
    for(const p of Object.keys(PROJECTS)){const P=PROJECTS[p],lv=PL(s,p),done=lv>=PMAX,c=done?0:projCost(s,p),row=el("div","prow"),tx=el("div");
      tx.appendChild(el("strong",null,P.n+(lv?" · level "+lv:"")));tx.appendChild(el("div","small muted",capF(P.d)+" per level."+(lv?" Now "+PNOW[p](lv)+".":"")));row.appendChild(tx);
      const bt=el("button",null,done?"Complete":"Buy "+c);bt.dataset.c=c;bt.disabled=done;if(!done){bt.onclick=()=>pending.push({t:"project",k:p});projBtns.push(bt);}row.appendChild(bt);L.appendChild(row);}}
  for(const bt of projBtns)bt.disabled=s.cash<+bt.dataset.c||!!RP;}
function setT(id,v){const e=$(id);v=String(v);if(e.textContent!==v)e.textContent=v;}
function updHud(s){setT("hCash",s.cash);setT("hHp",s.hp+" / 10");$("sHp").className="stat"+(s.hp<=3?" warn":"");
  setT("hWave",s.wave);setT("hPhase",paused&&s.phase!=="over"?"paused":s.phase==="build"?"between waves":s.phase==="wave"?"in progress":"run over");
  setT("hSup",s.pool+" / "+s.cap);$("hSupBar").style.width=Math.round(100*s.pool/Math.max(1,s.cap))+"%";
  setT("hFlow","+"+s.rin+" in, -"+s.rout+" out per s"+(s.nref?", "+s.nref+" refiner"+(s.nref===1?"y":"ies"):""));
  $("sSup").className="stat sup"+(s.pool===0&&s.rout>0?" warn":"");
  setT("iDiff",DIFF[s.diff].n+", "+s.nd+(s.nd===1?" depot":" depots"));setT("iFoes",s.efac.slice(0,2).map(f=>EFAC[f].n).join(" and ")+(s.efac[2]?", "+EFAC[s.efac[2]].n+" from wave 6":"")+(s.efac[3]?", "+EFAC[s.efac[3]].n+" from wave 18":""));{const N=$("iNext"),nk=fc(s)+(s.bossNext?s.bossNext.k:"");if(N.dataset.k!==nk){N.dataset.k=nk;N.innerHTML="";const cnt={};for(const k of s.next)cnt[k]=(cnt[k]||0)+1;
    for(const k in cnt){const bk=k==="boss"&&s.bossNext?s.bossNext.k:null,sp=el("span","ei");sp.title=bk?BOSSES[bk].n:k;sp.appendChild(enemyIcon(k,bk));sp.appendChild(el("span",null,cnt[k]+" "+(bk?BOSSES[bk].n.replace(/^The /,""):k)));N.appendChild(sp);}}}
  {const Wd=WEATHER[s.weather]||WEATHER.clear;setT("iWx",Wd.n);setT("iWxD",Wd.n+": "+Wd.d);const ws=$("iWxS");if(ws.title!==Wd.d)ws.title=Wd.d;}
  setT("iDir",s.dir?"on":"off");
  updAlerts(s);updFac(s);
  const R=$("iRes"),rk=DMG.map(k=>s.res[k]).join();
  if(R.dataset.k!==rk){R.dataset.k=rk;R.innerHTML=DMG.map(k=>'<span><i class="dot" style="background:var(--'+k+')"></i>'+k.charAt(0).toUpperCase()+k.slice(1)+" "+s.res[k]+"%</span>").join("");}
  const wb=$("bWave"),wt=RP?"Watching a replay":s.offer?(s.wave===0?"Choose your third tower":"Choose a reward first"):s.event?"Answer the event first":s.phase==="build"?"Start wave "+(s.wave+1)+(autoOn()&&s.wave>0&&!paused?" (auto in "+Math.max(1,Math.ceil((AUTO_MS-autoT)/1000))+"s)":""):s.phase==="wave"?"Wave "+s.wave+" in progress":"Run over";
  if(wb.dataset.t!==wt){wb.dataset.t=wt;wb.innerHTML=wt+(!RP&&s.phase==="build"&&!s.offer&&!s.event?"<kbd>Space</kbd>":"");}
  wb.disabled=!!RP||s.phase!=="build"||!!s.offer||!!s.event;const ov=$("over"),isOver=s.phase==="over"&&!RP;if(ov.hidden===isOver){ov.hidden=!isOver;if(isOver){saveRun(sim);setT("overTitle","Run over: you reached wave "+s.wave);showSummary(s);$("bRetry").focus();}}
  updPerks(s);}
function showSummary(s){const L=s.stats.leaks,lk=Object.keys(L).sort((a,b)=>L[b]-L[a]),top=s.towers.slice().sort((a,b)=>b.dmg-a.dmg)[0];
  const parts=[s.stats.kills+" kills, "+s.stats.earned+" cash from kills."];
  if(lk.length)parts.push("Most damage to your base came from "+lk[0]+"s ("+L[lk[0]]+" HP)"+(lk[1]?", then "+lk[1]+"s ("+L[lk[1]]+")":"")+".");
  if(top&&top.dmg)parts.push("Top tower: "+TOWERS[top.type].name+(top.up?" ("+tierOf(top).n+")":"")+" with "+top.dmg+" damage and "+top.kills+" kills.");
  if(s.stats.bosses)parts.push("Bosses destroyed: "+s.stats.bosses+".");
  if(s.perks.length)parts.push("Perks: "+[...new Set(s.perks)].map(k=>PERKS[k].n+(lvl(s,k)>1?" ×"+lvl(s,k):"")).join(", ")+".");
  setT("overStats",parts.join(" "));
  let best=0;const key="supplyline-best:"+mapCode()+":"+s.fac+":"+(s.draft?"draft":"all")+(s.dir?"+dir":"");try{best=+localStorage.getItem(key)||0;if(s.wave>best)localStorage.setItem(key,String(s.wave));}catch(e){}
  setT("overBest",s.wave>best?(best?"New best on this map, faction and mode! Previous: wave "+best+".":"First run saved for this map, faction and mode."):"Your best on this map, faction and mode: wave "+best+".");}
function updPerks(s){const ev=s.phase==="build"?s.event:null,show=!RP&&s.phase==="build"&&(!!s.offer||!!ev),ov=$("perkOv");
  if(ov.hidden===show){ov.hidden=!show;}
  const key=!show?"":ev?"ev:"+ev.k+":"+s.wave:s.offer.join()+":"+s.wave;if(ov.dataset.k!==key){ov.dataset.k=key;const L=$("perkList"),E=$("evBtns");L.innerHTML="";E.innerHTML="";L.hidden=!!ev;E.hidden=!ev;$("skipRow").hidden=!show||!!ev;$("bSkip").hidden=s.wave===0;
    if(show&&ev){const X=EVENTS[ev.k];setT("perkTitle","Event: "+X.n);setT("perkTxt",X.d+" The next wave starts after you answer.");
      const y=el("button","primary",X.yes+(X.cost?" ("+X.cost+" cash)":""));y.dataset.c=X.cost||0;y.onclick=()=>pending.push({t:"event",c:"yes"});
      const n=el("button","alt",X.no);n.onclick=()=>pending.push({t:"event",c:"no"});E.appendChild(y);E.appendChild(n);setTimeout(()=>{try{if(!anyModal())(y.disabled?n:y).focus();}catch(e){}},0);}
    else if(show){const hasBp=s.offer.some(k=>k.startsWith("bp:"));
      setT("perkTitle",s.wave===0?"Choose your third tower":"Wave "+s.wave+" cleared: choose "+(hasBp?"a reward":"a perk"));
      setT("perkTxt",s.wave===0?"You start with the "+s.avail.map(k=>TOWERS[k].name).join(" and the ")+". Pick one more. New blueprints are offered every 3 waves, next to perks.":hasBp?"A blueprint unlocks a tower for the rest of this run. A perk is a bonus for the rest of the run, and stacks: another copy adds a smaller bonus. Pick one or skip; the next wave starts after you choose.":"Perks are bonuses for the rest of the run, with no downsides. They stack: another copy adds a smaller bonus. Pick one or skip; the next wave starts after you choose.");
      s.offer.forEach((k,i)=>{const b=el("button","perkbtn");
        if(k.startsWith("bp:")){const tk=k.slice(3),T=TOWERS[tk],hd=el("span","bph"),nm=el("span");hd.appendChild(iconFor(tk,null,T.type));nm.appendChild(el("small","tag","Blueprint"));nm.appendChild(el("strong",null,T.name));hd.appendChild(nm);b.appendChild(hd);
          b.appendChild(el("span",null,capF(T.desc)+". Costs "+costOf(s,tk)+(DMG.includes(T.type)?", deals "+T.type+" damage":"")+"."));}
        else{const P=PERKS[k],n=lvl(s,k),up=P.fx(n+1),cap=x=>x.charAt(0).toUpperCase()+x.slice(1);b.appendChild(el("small","tag",P.cat+(n?" · you have "+n:"")));b.appendChild(el("strong",null,P.n+(n?" (copy "+(n+1)+")":"")));
          b.appendChild(el("span","up",(n?"Total with this copy: ":"Gain: ")+up+"."));if(n)b.appendChild(el("span","now","Now: "+P.fx(n)+"."));}
        b.onclick=()=>pending.push({t:"perk",k});L.appendChild(b);if(i===0)setTimeout(()=>{try{if(!anyModal())b.focus();}catch(e){}},0);});}}
  if(ev){const y=$("evBtns").firstChild;if(y){const dis=s.cash<+y.dataset.c;if(y.disabled!==dis)y.disabled=dis;}}
  {const pn=$("pilotNote"),on=show&&pilotOn()&&s.wave>0;if(pn.hidden===on)pn.hidden=!on;}
  if(show&&!ev){const rb=$("bReroll"),n=s.rr||0,rt=n>0?"Reroll ("+n+" left)":"No rerolls left";if(rb.textContent!==rt)rb.textContent=rt;rb.disabled=n<1;}
  const pk=s.perks.join();const U=$("perkUl");if(U.dataset.k!==pk){U.dataset.k=pk;U.innerHTML="";{const n=s.perks.length,b=$("perkN");b.hidden=!n;b.textContent=n;$("perkNone").hidden=!!n;}
    for(const k of [...new Set(s.perks)]){const n=lvl(s,k),li=el("li");li.appendChild(el("b",null,PERKS[k].n+(n>1?" ×"+n:"")+": "));li.appendChild(el("span",null,PERKS[k].fx(n)+"."));U.appendChild(li);}}}

function bossIcon(bk,sz){const c=document.createElement("canvas");c.width=c.height=sz*2;const g=c.getContext("2d");g.scale(2,2);enemyArt(g,"boss",sz/2,sz/2,sz*.34,0,colors().enemy,bk);return c;}
function updAlerts(s){ // boss: a note before the boss wave (shown between waves, tucked away when a wave starts), then a slim health bar during the fight; director: a note that hides itself
  const A=$("aBoss"),BB=$("bossBar"),CB=$("bBoss"),boss=s.enemies.find(e=>e.k==="boss"),bn=s.bossNext,n=bn?bn.wave-s.wave:0,key=boss?"live"+boss.id:bn?"warn"+bn.wave+bn.k+":"+n:"";
  const ph=s.phase,phNew=A._ph!==ph;A._ph=ph;
  if(BB.hidden===!!boss){BB.hidden=!boss;$("boardwrap").classList.toggle("fight",!!boss);}
  if(A.dataset.k!==key){const was=A.dataset.k;A.dataset.k=key;const body=$("aBossBody");body.innerHTML="";
    if(key){const bk=boss?boss.bk:bn.k,B=BOSSES[bk],af=boss?boss.af:bn.af,rt=boss?boss.rt:bn.rt,hd=el("div");body.appendChild(bossIcon(bk,30));const d=el("div");
      hd.appendChild(el("b",null,boss?B.n+" is here":"Boss on wave "+bn.wave+" ("+(n<=1?"next wave":"in "+n+" waves")+"): "+B.n));
      if(af.length)hd.appendChild(document.createTextNode(" · "+af.map(a=>AFFIX[a].n).join(", ")));d.appendChild(hd);
      d.appendChild(el("div","ad",B.d+(af.length?" "+af.map(a=>AFFIX[a].n+": "+(a==="resist"&&rt?"takes 75% less "+rt+" damage":AFFIX[a].d)+".").join(" "):"")));
      d.appendChild(el("div","tip","Counter: "+B.tip));body.appendChild(d);
      if(boss)setT("bbName",B.n.replace(/^The /,""));else CB.textContent="Boss: wave "+bn.wave;}
    if(!key||(boss&&!was.startsWith("live")))bossShow(false); // the fight starts with a clear field: just the health bar
    else if(!boss&&ph==="build")bossShow(true);}
  if(phNew){if(ph==="wave")bossShow(false);else if(ph==="build"&&bn&&!boss)bossShow(true);} // details between waves; out of the way once a wave starts
  {const show=!!bn&&!boss;if(CB.hidden===show)CB.hidden=!show;}
  if(boss){const w=Math.max(0,Math.round(100*boss.hp/boss.max))+"%",sw=boss.shm?Math.round(100*(boss.sh||0)/boss.shm)+"%":"0%",hp=$("bbHp"),sh=$("bbSh");
    if(hp.style.width!==w)hp.style.width=w;if(sh.style.width!==sw)sh.style.width=sw;
    const rs=boss.rs&&Object.keys(boss.rs)[0],tx=Math.max(0,Math.round(100*boss.hp/boss.max))+"%"+(boss.sh?" · shield "+boss.sh:"")+(boss.ph?" · phased":"")+(boss.spr?" · sprinting":"")+(boss.enr?" · enraged":"")+(rs?" · resists "+rs:"");
    setT("bbTxt",tx);const full="HP "+Math.max(0,boss.hp)+" / "+boss.max+(boss.sh?", shield "+boss.sh:"");if(BB.title!==full)BB.title=full;}
  const D=$("aDir"),C=$("bDir"),dc=s.dirC&&s.dirC.until>=(s.phase==="wave"?s.wave:s.wave+1)?s.dirC:null,on=dc&&s.phase==="wave"&&s.wave>=dc.from,dk=dc?dc.k+dc.from+(on?"on":""):"";
  if(D.dataset.k!==dk){D.dataset.k=dk;C.hidden=!dk;const B=$("aDirBody"),isNew=!!dc&&D.dataset.n!==dc.k+dc.from;B.innerHTML="";
    if(dc){B.appendChild(el("b",null,"Director: "+DIRECTOR[dc.k].n));B.appendChild(document.createTextNode(" on waves "+dc.from+" and "+dc.until+(on?" (active now)":"")+". Expect "+DIRECTOR[dc.k].d+"."));
      B.appendChild(el("div","tip ad","Why: "+DIR_WHY[dc.why]+"."));D.dataset.n=dc.k+dc.from;
      C.textContent="Director: "+(on?"active":"wave "+dc.from);C.classList.toggle("on",!!on);}
    if(!dc)dirShow(false);else if(isNew)dirShow(true,true);}} // a new counter pops up on its own for a few seconds; after that the corner button brings it back
let dirT=0,dirHover=false;
function dirShow(open,auto){const D=$("aDir");clearTimeout(dirT);D.classList.remove("fade");D.hidden=!open;$("bDir").setAttribute("aria-expanded",open);
  if(open&&auto)dirT=setTimeout(function fade(){if(dirHover){dirT=setTimeout(fade,1500);return;}D.classList.add("fade");dirT=setTimeout(()=>dirShow(false),400);},7000);}
$("bDir").onclick=()=>dirShow($("aDir").hidden);
$("aDirX").onclick=()=>dirShow(false);
$("aDir").addEventListener("mouseenter",()=>{dirHover=true;});$("aDir").addEventListener("mouseleave",()=>{dirHover=false;});
function bossShow(open){const A=$("aBoss");A.hidden=!open;$("bBoss").setAttribute("aria-expanded",open);$("bossBar").setAttribute("aria-expanded",open);}
$("bBoss").onclick=()=>bossShow($("aBoss").hidden);$("bossBar").onclick=()=>bossShow($("aBoss").hidden);$("aBossX").onclick=()=>bossShow(false);
const MODTXT={thp:v=>[v>1,"Towers have "+pct(v)+(v>1?" more":" less")+" HP"],rate:v=>[v<1,"Towers fire "+pct(v)+(v<1?" faster":" slower")],espd:v=>[v<1,"Enemies move "+pct(v)+(v<1?" slower":" faster")],
  range:v=>[v>1,"Tower range "+pct(v)+(v>1?" longer":" shorter")],income:v=>[v>1,"Wave income "+(v>1?"+":"-")+pct(v)],adapt:v=>[v<1,"Enemies adapt "+pct(v)+(v>1?" harder":" less")],start:v=>[v>0,"+"+v+" starting cash"]};
function facInfo(key){const F=FACTIONS[key],pros=[],cons=[],nm=k=>TOWERS[k].name;
  const grp=(obj,label)=>{const E=Object.entries(obj||{}),one=(L,s)=>{const by={};for(const[k,v]of L){const q=s+pct(v);(by[q]=by[q]||[]).push(nm(k));}return Object.keys(by).map(q=>by[q].join(", ")+" "+q).join("; ");},dn=E.filter(e=>e[1]<1),up=E.filter(e=>e[1]>1);
    if(dn.length)pros.push("Cheaper "+label+": "+one(dn,"-"));if(up.length)cons.push("Pricier "+label+": "+one(up,"+"));};
  grp(F.cost,"towers");grp(F.upc,"upgrades");if(F.relay)(F.relay<1?pros:cons).push("Relays "+(F.relay<1?"-":"+")+pct(F.relay));
  for(const[t,v]of Object.entries(F.dmg))(v>1?pros:cons).push((v>1?"+":"-")+pct(v)+" "+t+" damage");
  for(const[k,v]of Object.entries(F.mods||{})){const[good,txt]=MODTXT[k](v);(good?pros:cons).push(txt);}
  for(const t of F.lock)cons.push("Cannot build the "+nm(t));for(const x of F.lockUp){const[k,b]=x.split(".");cons.push("No "+nm(k)+" branch "+b+" ("+UPG[k][b][0].n+" line)");}
  if(F.prim)pros.unshift("Always starts with the "+nm(F.prim));
  return{F,R:F.rule?RULES[F.rule]:null,pros,cons};}
function facBlock(key,parent){const I=facInfo(key),r=el("p","rule");if(I.R){r.appendChild(el("b",null,I.R.n+": "));r.appendChild(document.createTextNode(I.R.d));}else r.appendChild(document.createTextNode("No special rule, no bonuses and no drawbacks: every tower, upgrade and branch at its base price, and a random starting pair."));parent.appendChild(r);
  const ul=el("ul","flist");for(const x of I.pros)ul.appendChild(el("li","pro",x));for(const x of I.cons)ul.appendChild(el("li","con",x));parent.appendChild(ul);}
function updFac(s){const C=$("facCard");if(C.dataset.k===s.fac)return;C.dataset.k=s.fac;const F=FACTIONS[s.fac];setT("facName","Faction: "+F.n+" · "+F.tag.toLowerCase());const B=$("facBody");B.innerHTML="";facBlock(s.fac,B);}
/* ===== SUPPORT EFFECTS: auras of support towers, and which ones reach a given tower or relay ===== */
const SUPCOL={heal:"#3fb950",guard:"#8fb3d9",buff:"#4aa3ff",lure:"#ff8a3d",jam:"#b48cff",scrap:"#e8b931"};
const SUPNAME={heal:"Repairs",guard:"Bastion",buff:"Beacon boost",lure:"Lure cover",jam:"Jammer field",scrap:"Scrap bonus"};
function auraOf(t){const c=eff(t); // area a support tower affects (centre-to-centre distance in tiles) and what it does there
  if(t.type==="repair")return{R:rng(t)/1000,k:c.dr<1?"guard":"heal",hitsT:1,hitsR:1,self:!!c.self};
  if(t.type==="beacon")return c.buff?{R:rng(t)/1000,k:"buff",hitsT:1}:{R:rng(t)/1000,k:"jam"};
  if(t.type==="rig"&&c.scrap)return{R:rng(t)/1000,k:"scrap"};
  if(t.type==="decoy"&&c.lure)return{R:c.lure/1000,k:"lure",hitsT:1,hitsR:1};
  return null;}
function buffsOn(s,o,srcs){const out=[],isT=!!o.type,nm=r=>r.up?tierOf(r).n:TOWERS[r.type].name;
  for(const r of srcs||s.towers){if(r.hp<=0||!/repair|beacon|decoy/.test(r.type))continue;const c=eff(r);
    if(r===o){if(r.type==="repair"&&c.self)out.push({src:r,k:"heal",txt:"heals itself "+c.heal+" HP every "+(c.cd/30).toFixed(1)+"s"});continue;}
    const d2=(r.x-o.x)**2+(r.y-o.y)**2,R2=(rng(r)/1000)**2;
    if(r.type==="repair"&&d2<=R2){out.push({src:r,k:"heal",txt:"healed "+c.heal+" HP every "+(c.cd/30).toFixed(1)+"s by a "+nm(r)});if(c.dr<1)out.push({src:r,k:"guard",dr:c.dr,txt:"takes "+Math.round((1-c.dr)*100)+"% less damage ("+nm(r)+")"});}
    else if(r.type==="beacon"&&isT&&c.buff&&d2<=R2)out.push({src:r,k:"buff",b:c.buff,txt:"fires "+Math.round((1-c.buff)*100)+"% faster"+(c.drawm>1?" and uses "+Math.round((c.drawm-1)*100)+"% more ammo":"")+" ("+nm(r)+(r.pw>0?"":", only while it has supply")+")"});
    else if(r.type==="decoy"&&c.lure&&d2<=(c.lure/1000)**2)out.push({src:r,k:"lure",txt:"the "+nm(r)+" draws "+Math.round((c.lsh||.6)*100)+"% of the attacks of enemies near it"});}
  const best=(k,f)=>{const L=out.filter(x=>x.k===k);if(L.length>1){L.sort((a,b)=>a[f]-b[f]);for(const x of L.slice(1))x.txt+=" (doesn't stack; the strongest one applies)";}};best("buff","b");best("guard","dr");
  if(isT&&FACTIONS[s.fac].rule==="fortress"&&s.towers.some(q=>q!==o&&Math.abs(q.x-o.x)<=1&&Math.abs(q.y-o.y)<=1))out.push({src:null,k:"fort",txt:"+15% damage from Fortress Doctrine (a tower next to it)"});
  if(o.hi)out.push({src:null,k:"high",txt:isT?"high ground: +60% range and +25% damage":"high ground: longer links and more HP"});
  return out;}
function drawAura(a,x,y,px,s,C){ // tint every tile the aura reaches and ring the towers and relays it affects
  const R2=a.R*a.R,col=SUPCOL[a.k];ctx.save();ctx.fillStyle=col;ctx.globalAlpha=.2;
  for(let ty=Math.max(0,Math.floor(y-a.R));ty<=Math.min(s.h-1,Math.ceil(y+a.R));ty++)for(let tx=Math.max(0,Math.floor(x-a.R));tx<=Math.min(s.w-1,Math.ceil(x+a.R));tx++)
    if((tx-x)**2+(ty-y)**2<=R2)ctx.fillRect(px(tx)+1,px(ty)+1,CELL-2,CELL-2);
  ctx.globalAlpha=.9;ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.setLineDash([5,4]);let n=0;
  const ring=o=>{ctx.beginPath();ctx.arc(px(o.x)+CELL/2,px(o.y)+CELL/2,CELL*.46,0,6.2832);ctx.stroke();n++;};
  if(a.hitsT)for(const t of s.towers)if((t.x!==x||t.y!==y)&&(t.x-x)**2+(t.y-y)**2<=R2)ring(t);
  if(a.hitsR)for(const r of s.relays)if((r.x-x)**2+(r.y-y)**2<=R2)ring(r);
  ctx.restore();return n;}
function badge(cx,cy,k,i){const x=cx-16.5,y=cy-2+i*10,col=SUPCOL[k];ctx.fillStyle=col;ctx.strokeStyle="rgba(0,0,0,.55)";ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,4.8,0,6.2832);ctx.fill();ctx.stroke();
  ctx.strokeStyle="#fff";ctx.fillStyle="#fff";ctx.lineWidth=1.4;ctx.beginPath();
  if(k==="heal"){ctx.moveTo(x-2.4,y);ctx.lineTo(x+2.4,y);ctx.moveTo(x,y-2.4);ctx.lineTo(x,y+2.4);ctx.stroke();}
  else if(k==="buff"){ctx.moveTo(x-2.2,y+1.4);ctx.lineTo(x,y-1.4);ctx.lineTo(x+2.2,y+1.4);ctx.stroke();}
  else if(k==="guard"){ctx.moveTo(x-2,y-2);ctx.lineTo(x+2,y-2);ctx.lineTo(x+2,y);ctx.lineTo(x,y+2.4);ctx.lineTo(x-2,y);ctx.closePath();ctx.fill();}
  else{ctx.arc(x,y,1.4,0,6.2832);ctx.fill();}}
/* ===== ART: each tower, structure and enemy has its own silhouette, drawn in board units ===== */
const INK="rgba(0,0,0,.55)",LITE="rgba(255,255,255,.9)",DARK="rgba(0,0,0,.32)",METAL="#283037",aimOf={},AIMED={autogun:1,flame:1,acid:1,mortar:1};
function poly(g,n,r,rot){g.beginPath();for(let i=0;i<n;i++){const a=rot+i*6.2832/n;g.lineTo(Math.cos(a)*r,Math.sin(a)*r);}g.closePath();}
function rrect(g,x,y,w,h,r){g.beginPath();if(g.roundRect)g.roundRect(x,y,w,h,r);else g.rect(x,y,w,h);}
function dot(g,x,y,r){g.beginPath();g.arc(x,y,r,0,6.2832);g.fill();}
const headingOf=(s,e)=>{const i=Math.min((e.pos/1000)|0,s.path.length-2),a=s.path[i],b=s.path[i+1];return Math.atan2(b[1]-a[1],b[0]-a[0]);};
function towerArt(g,type,up,r,col,ang,badge){
  g.save();g.lineJoin="round";g.lineCap="round";g.lineWidth=Math.max(1.5,r*.12);g.strokeStyle=INK;g.fillStyle=col;const fs=()=>{g.fill();g.stroke();};
  switch(type){
  case"autogun":{rrect(g,-r*.85,-r*.85,r*1.7,r*1.7,r*.35);fs();g.rotate(ang);g.fillStyle=DARK;dot(g,0,0,r*.5);
    const n=up==="A"?3:up==="B"?1:2,w=up==="B"?r*.36:r*.2,L=up==="B"?r*1.2:r*1.1;g.fillStyle="#e3e9ed";g.lineWidth=Math.max(1,r*.07);
    for(let i=0;i<n;i++){const o=(i-(n-1)/2)*r*.3;g.beginPath();g.rect(r*.1,o-w/2,L-r*.1,w);g.fill();g.stroke();}g.fillStyle=METAL;dot(g,0,0,r*.36);g.fillStyle=LITE;dot(g,0,0,r*.14);break;}
  case"flame":{g.beginPath();g.arc(0,0,r*.85,0,6.2832);fs();g.rotate(ang);g.fillStyle=DARK;dot(g,-r*.28,-r*.3,r*.26);dot(g,-r*.28,r*.3,r*.26);
    const wd=up==="A"?r*.62:up==="B"?r*.2:r*.4;g.fillStyle=METAL;g.beginPath();g.moveTo(r*.05,-r*.16);g.lineTo(r*1.08,-wd);g.lineTo(r*1.08,wd);g.lineTo(r*.05,r*.16);g.closePath();g.fill();
    g.fillStyle="#ffcf7a";dot(g,r*1.08,0,Math.max(r*.1,wd*.55));break;}
  case"arc":{poly(g,8,r*.95,Math.PI/8);fs();g.strokeStyle=LITE;g.lineWidth=up==="B"?r*.2:r*.09;
    for(const k of up==="B"?[.58]:[.66,.42]){g.beginPath();g.arc(0,0,r*k,0,6.2832);g.stroke();}
    if(up==="A"){g.fillStyle=LITE;for(let i=0;i<3;i++){const a=-1.5708+i*2.0944;dot(g,Math.cos(a)*r*.84,Math.sin(a)*r*.84,r*.13);}}
    g.fillStyle="#fff";g.beginPath();g.moveTo(r*.1,-r*.44);g.lineTo(-r*.2,r*.06);g.lineTo(r*.02,r*.06);g.lineTo(-r*.1,r*.44);g.lineTo(r*.22,-r*.08);g.lineTo(r*.0,-r*.08);g.closePath();g.fill();break;}
  case"acid":{g.save();g.rotate(Math.PI/4);rrect(g,-r*.7,-r*.7,r*1.4,r*1.4,r*.3);fs();g.restore();g.rotate(ang);g.fillStyle=LITE;
    if(up==="B"){dot(g,-r*.15,-r*.2,r*.3);dot(g,r*.22,0,r*.34);dot(g,-r*.15,r*.22,r*.28);}
    else{g.beginPath();g.moveTo(r*.98,0);g.quadraticCurveTo(r*.2,-r*.46,-r*.18,0);g.quadraticCurveTo(r*.2,r*.46,r*.98,0);g.fill();g.fillStyle=col;dot(g,r*.16,0,r*.12);}
    if(up==="A"){g.strokeStyle=LITE;g.lineWidth=r*.1;g.beginPath();g.moveTo(-r*.55,-r*.5);g.lineTo(-r*.3,-r*.25);g.moveTo(-r*.55,r*.5);g.lineTo(-r*.3,r*.25);g.stroke();}break;}
  case"mortar":{rrect(g,-r*.9,-r*.9,r*1.8,r*1.8,r*.18);fs();g.fillStyle=DARK;for(const[a,b]of[[-1,-1],[1,-1],[-1,1],[1,1]])dot(g,a*r*.64,b*r*.64,r*.1);
    g.rotate(ang);g.fillStyle=METAL;dot(g,r*.14,0,r*.56);g.fillStyle=up==="B"?"#ff8a3d":"#0b0f12";dot(g,r*.2,0,r*.34);
    if(up==="A"){g.fillStyle=LITE;for(let i=0;i<6;i++){const a=i*1.0472;dot(g,r*.14+Math.cos(a)*r*.47,Math.sin(a)*r*.47,r*.06);}}break;}
  case"repair":{g.beginPath();g.arc(0,0,r*.9,0,6.2832);fs();
    if(up==="B"){g.fillStyle=DARK;g.beginPath();g.moveTo(0,-r*.76);g.lineTo(r*.62,-r*.48);g.lineTo(r*.5,r*.26);g.lineTo(0,r*.76);g.lineTo(-r*.5,r*.26);g.lineTo(-r*.62,-r*.48);g.closePath();g.fill();}
    g.fillStyle="#fff";const a=r*.17,b=r*.52;g.fillRect(-a,-b,a*2,b*2);g.fillRect(-b,-a,b*2,a*2);
    if(up==="A"){g.strokeStyle=LITE;g.lineWidth=r*.09;g.beginPath();g.arc(0,0,r*.72,0,6.2832);g.stroke();}break;}
  case"beacon":{poly(g,6,r*.95,0);fs();g.strokeStyle=LITE;g.lineWidth=r*.1;
    if(up==="B"){g.beginPath();g.moveTo(-r*.62,-r*.22);g.lineTo(-r*.31,r*.22);g.lineTo(0,-r*.22);g.lineTo(r*.31,r*.22);g.lineTo(r*.62,-r*.22);g.stroke();}
    else for(const k of up==="A"?[.36,.56,.76]:[.4,.64]){g.beginPath();g.arc(0,0,r*k,-2.4,-.74);g.stroke();g.beginPath();g.arc(0,0,r*k,.74,2.4);g.stroke();}
    g.fillStyle="#fff";dot(g,0,0,r*.15);break;}
  case"rig":{const T=8;g.beginPath();for(let i=0;i<T*2;i++){const a=i*Math.PI/T,q=i%2?r*.72:r*.95;g.lineTo(Math.cos(a-.19)*q,Math.sin(a-.19)*q);g.lineTo(Math.cos(a+.19)*q,Math.sin(a+.19)*q);}g.closePath();fs();
    g.fillStyle=up==="B"?"#ffd36b":DARK;dot(g,0,0,r*.36);
    if(up==="A"){g.strokeStyle=LITE;g.lineWidth=r*.1;g.beginPath();g.moveTo(-r*.2,-r*.2);g.lineTo(r*.2,r*.2);g.moveTo(r*.2,-r*.2);g.lineTo(-r*.2,r*.2);g.stroke();}
    else if(!up){g.fillStyle="#fff";dot(g,0,0,r*.13);}break;}
  case"decoy":{g.save();g.rotate(Math.PI/4);g.globalAlpha=.3;rrect(g,-r*.74,-r*.74,r*1.48,r*1.48,r*.2);g.fill();g.globalAlpha=1;g.setLineDash([r*.24,r*.17]);g.strokeStyle=col;g.lineWidth=r*.13;g.stroke();g.setLineDash([]);g.restore();
    g.fillStyle=col;g.strokeStyle=INK;g.lineWidth=Math.max(1.2,r*.1);
    if(up==="B"){g.beginPath();for(let i=0;i<10;i++){const a=-1.5708+i*.62832,q=i%2?r*.2:r*.5;g.lineTo(Math.cos(a)*q,Math.sin(a)*q);}g.closePath();fs();}else{poly(g,4,r*.42,0);fs();}
    if(up==="A"){g.strokeStyle=col;g.lineWidth=r*.12;g.beginPath();g.arc(0,0,r*1.0,0,6.2832);g.stroke();}break;}
  }
  g.restore();
  if(badge&&up){const lb=up+(badge>0?badge:""),bw=r*(lb.length>1?.5:.34);g.fillStyle=badge>=4?"#8a6d1a":"#1b2329";g.strokeStyle="#fff";g.lineWidth=1.2;rrect(g,r*.74-bw,r*.74-r*.34,bw*2,r*.68,r*.34);g.fill();g.stroke();
    g.fillStyle="#fff";g.font="700 "+Math.round(r*.44)+"px system-ui,sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText(lb,r*.74,r*.76);g.textAlign="start";g.textBaseline="alphabetic";}}
function relayArt(g,r,up,C){const col=up==="A"?C.fire:up==="B"?C.tower:C.muted;g.save();g.lineCap="round";g.lineJoin="round";
  g.strokeStyle=col;g.lineWidth=r*.2;g.beginPath();for(let i=0;i<4;i++){const a=.7854+i*1.5708;g.moveTo(0,0);g.lineTo(Math.cos(a)*r,Math.sin(a)*r);}g.stroke();
  g.fillStyle=col;g.strokeStyle=INK;g.lineWidth=Math.max(1.4,r*.13);
  if(up==="A")poly(g,6,r*.64,0);else if(up==="B")rrect(g,-r*.56,-r*.56,r*1.12,r*1.12,r*.18);else{g.beginPath();g.arc(0,0,r*.5,0,6.2832);}g.fill();g.stroke();
  g.fillStyle="#fff";
  if(up==="A"){g.beginPath();g.moveTo(0,-r*.34);g.quadraticCurveTo(r*.32,0,0,r*.3);g.quadraticCurveTo(-r*.32,0,0,-r*.34);g.fill();}
  else if(up==="B"){g.fillRect(-r*.36,-r*.21,r*.72,r*.13);g.fillRect(-r*.36,r*.08,r*.72,r*.13);}
  else dot(g,0,0,r*.18);
  g.restore();}
function depotArt(g,r,C){g.save();g.fillStyle=C.fg;rrect(g,-r*.9,-r*.9,r*1.8,r*1.8,r*.22);g.fill();
  g.fillStyle=C.accent;rrect(g,-r*.58,-r*.58,r*1.16,r*1.16,r*.1);g.fill();
  g.strokeStyle=C.fg;g.lineWidth=Math.max(1.4,r*.12);g.beginPath();g.moveTo(-r*.58,-r*.58);g.lineTo(r*.58,r*.58);g.moveTo(r*.58,-r*.58);g.lineTo(-r*.58,r*.58);g.stroke();
  g.strokeRect(-r*.58,-r*.58,r*1.16,r*1.16);g.restore();}
const BOSS_ART={warden:{n:6,c:"#58c6ff"},hydra:{n:9,c:"#3fb950"},colossus:{n:4,c:"#8b949e"},wraith:{n:7,c:"#d0c4ff"},devourer:{n:12,c:"#ff8a3d"},brood:{n:10,c:"#c7e36b"},
  disruptor:{n:8,c:"#b48cff"},mimic:{n:5,c:"#ffd37a"},comet:{n:3,c:"#ff6b5e"},fission:{n:14,c:"#7ee0d6"},_:{n:14,c:"#ffffff"}};
function enemyArt(g,k,x,y,r,ang,col,bk){g.save();g.translate(x,y);g.rotate(ang);g.lineJoin="round";g.fillStyle=col;g.strokeStyle="rgba(0,0,0,.6)";g.lineWidth=Math.max(1.2,r*.14);const fs=()=>{g.fill();g.stroke();};
  if(k==="swarmer"){g.beginPath();g.moveTo(r*1.3,0);g.lineTo(-r*.9,-r*.95);g.lineTo(-r*.4,0);g.lineTo(-r*.9,r*.95);g.closePath();fs();}
  else if(k==="tank"){g.fillStyle="#2b1715";g.fillRect(-r*1.1,-r*1.02,r*2.2,r*.42);g.fillRect(-r*1.1,r*.6,r*2.2,r*.42);g.fillStyle=col;rrect(g,-r*.95,-r*.72,r*1.9,r*1.44,r*.25);fs();
    g.fillStyle=DARK;dot(g,0,0,r*.46);g.fillStyle="#2b1715";g.fillRect(0,-r*.1,r*1.18,r*.2);}
  else if(k==="raider"){g.beginPath();g.moveTo(r*1.25,0);g.lineTo(r*.1,-r*.45);g.lineTo(-r*.3,-r*1.05);g.lineTo(-r*.55,-r*.3);g.lineTo(-r*1.0,0);g.lineTo(-r*.55,r*.3);g.lineTo(-r*.3,r*1.05);g.lineTo(r*.1,r*.45);g.closePath();fs();g.fillStyle="#fff";dot(g,r*.35,0,r*.16);}
  else if(k==="boss"){const A=BOSS_ART[bk]||BOSS_ART._,n=A.n*2;g.beginPath();for(let i=0;i<n;i++){const a=i*6.2832/n,q=i%2?r*.78:r*1.04;g.lineTo(Math.cos(a)*q,Math.sin(a)*q);}g.closePath();fs();
    g.fillStyle=DARK;dot(g,0,0,r*.62);g.fillStyle=A.c;dot(g,0,0,r*.44);g.strokeStyle="#fff";g.lineWidth=Math.max(1.2,r*.1);g.fillStyle="#fff";
    switch(bk){
    case"warden":poly(g,6,r*.3,0);g.stroke();break;
    case"hydra":for(const a of[-.65,0,.65])dot(g,Math.cos(a)*r*.62,Math.sin(a)*r*.62,r*.13);break;
    case"colossus":g.fillStyle=DARK;g.fillRect(-r*.24,-r*.24,r*.48,r*.48);break;
    case"wraith":g.beginPath();g.moveTo(-r*.95,-r*.35);g.quadraticCurveTo(-r*1.4,0,-r*.95,r*.35);g.stroke();dot(g,r*.15,0,r*.12);break;
    case"devourer":g.fillStyle=DARK;g.beginPath();g.moveTo(r*1.0,-r*.36);g.lineTo(r*.15,0);g.lineTo(r*1.0,r*.36);g.closePath();g.fill();break;
    case"brood":for(let i=0;i<5;i++){const a=i*1.2566;dot(g,Math.cos(a)*r*.24,Math.sin(a)*r*.24,r*.08);}break;
    case"disruptor":g.beginPath();g.moveTo(r*.08,-r*.36);g.lineTo(-r*.14,r*.04);g.lineTo(r*.04,r*.04);g.lineTo(-r*.06,r*.36);g.lineTo(r*.16,-r*.06);g.lineTo(0,-r*.06);g.closePath();g.fill();break;
    case"mimic":g.beginPath();g.arc(0,0,r*.44,-1.5708,1.5708);g.fill();break;
    case"comet":g.strokeStyle="#ffd27a";g.lineWidth=r*.12;g.beginPath();for(const o of[-.4,0,.4]){g.moveTo(-r*1.05,o*r);g.lineTo(-r*1.7,o*r*1.4);}g.stroke();break;
    case"fission":g.lineWidth=Math.max(1,r*.07);g.beginPath();g.ellipse(0,0,r*.6,r*.22,.6,0,6.2832);g.stroke();g.beginPath();g.ellipse(0,0,r*.6,r*.22,-.6,0,6.2832);g.stroke();break;
    default:dot(g,r*.28,-r*.2,r*.13);dot(g,r*.28,r*.2,r*.13);}}
  else if(k==="splitter"){g.beginPath();for(let i=0;i<3;i++){const a=i*2.094;g.moveTo(Math.cos(a)*r*.42+r*.55,Math.sin(a)*r*.42);g.arc(Math.cos(a)*r*.42,Math.sin(a)*r*.42,r*.55,0,6.2832);}fs();g.fillStyle=DARK;for(let i=0;i<3;i++){const a=i*2.094;dot(g,Math.cos(a)*r*.42,Math.sin(a)*r*.42,r*.18);}}
  else if(k==="mender"){g.beginPath();g.arc(0,0,r,0,6.2832);fs();g.fillStyle="#fff";g.fillRect(-r*.16,-r*.58,r*.32,r*1.16);g.fillRect(-r*.58,-r*.16,r*1.16,r*.32);}
  else if(k==="bulwark"){poly(g,6,r,0);fs();g.strokeStyle="rgba(255,255,255,.85)";g.lineWidth=Math.max(1.2,r*.14);g.beginPath();g.arc(-r*.1,0,r*.62,-1.2,1.2);g.stroke();}
  else if(k==="blinker"){g.beginPath();g.moveTo(r*1.25,0);g.lineTo(0,-r*.8);g.lineTo(-r*.9,0);g.lineTo(0,r*.8);g.closePath();fs();g.fillStyle="#fff";dot(g,r*.3,0,r*.18);g.globalAlpha*=.45;g.beginPath();g.moveTo(-r*.9,0);g.lineTo(-r*1.6,-r*.5);g.lineTo(-r*1.6,r*.5);g.closePath();g.fill();}
  else if(k==="leech"){g.beginPath();g.ellipse(0,0,r*1.1,r*.72,0,0,6.2832);fs();g.fillStyle="#fff";g.beginPath();g.moveTo(r*1.05,-r*.32);g.lineTo(r*.6,-r*.12);g.lineTo(r*1.05,0);g.lineTo(r*.6,r*.12);g.lineTo(r*1.05,r*.32);g.closePath();g.fill();g.fillStyle=DARK;dot(g,-r*.25,0,r*.25);}
  else if(k==="warlord"){poly(g,5,r*1.05,0);fs();g.fillStyle="#c9a227";g.fillRect(-r*.15,-r*.85,r*.3,r*1.1);g.beginPath();g.moveTo(r*.15,-r*.85);g.lineTo(r*.75,-r*.62);g.lineTo(r*.15,-r*.4);g.closePath();g.fill();}
  else if(k==="herald"){g.beginPath();g.moveTo(r*1.2,0);g.lineTo(-r*.55,-r*.85);g.lineTo(-r*.2,0);g.lineTo(-r*.55,r*.85);g.closePath();fs();g.strokeStyle="#f0f0a0";g.lineWidth=Math.max(1,r*.12);g.beginPath();g.moveTo(-r*.75,-r*.45);g.lineTo(-r*1.35,-r*.75);g.moveTo(-r*.75,r*.45);g.lineTo(-r*1.35,r*.75);g.stroke();}
  else if(k==="bombardier"){rrect(g,-r*.85,-r*.78,r*1.7,r*1.56,r*.32);fs();g.fillStyle="#2b1715";g.save();g.rotate(-.55);g.fillRect(r*.05,-r*.24,r*1.2,r*.48);g.restore();g.fillStyle="#ffd27a";dot(g,-r*.32,0,r*.24);} // bombardier: squat body, raised barrel
  else if(k==="behemoth"){poly(g,8,r,.39);fs();g.fillStyle=DARK;poly(g,8,r*.62,.39);g.fill();g.fillStyle="#fff";dot(g,r*.38,-r*.2,r*.11);dot(g,r*.38,r*.2,r*.11);}
  else if(k==="sapper"){g.beginPath();g.arc(0,0,r,0,6.2832);fs();g.fillStyle=DARK;g.fillRect(-r*.22,-r*.95,r*.44,r*1.9);
    g.strokeStyle="#2b1715";g.lineWidth=Math.max(1.2,r*.18);g.beginPath();g.moveTo(-r*.6,-r*.6);g.quadraticCurveTo(-r*1.1,-r*1.05,-r*1.35,-r*.55);g.stroke();g.fillStyle="#ffd27a";dot(g,-r*1.35,-r*.55,r*.26);}
  else{g.beginPath();g.arc(0,0,r,0,6.2832);fs();g.fillStyle="#fff";dot(g,r*.42,-r*.32,r*.19);dot(g,r*.42,r*.32,r*.19);}
  g.restore();}
function iconFor(kind,up,ty){const c=document.createElement("canvas");c.className="sw";c.width=60;c.height=60;const g=c.getContext("2d"),C=colors();g.scale(2,2);g.translate(15,15);
  if(kind==="relay")relayArt(g,11,up,C);else towerArt(g,kind,up,12,C[ty]||C.tower,-Math.PI/4,false);return c;}
function enemyIcon(k,bk){const c=document.createElement("canvas");c.width=40;c.height=40;const g=c.getContext("2d");g.scale(2,2);enemyArt(g,k,10,10,Math.min(8.5,6.2*ENEMIES[k].r/.24),0,colors().enemy,bk);return c;}
function updDock(s){const name=pick==="relay"?"Relay":TOWERS[pick].name,cost=pick==="relay"?relayCost(s):costOf(s,pick),st=sel&&(s.towers.includes(sel)||s.relays.includes(sel))?sel:null;let txt;
  const onPath=ghost&&s.path.some(p=>p[0]===ghost[0]&&p[1]===ghost[1]);
  if(RP)txt="Watching a replay. Use the bar above the board to pause, skip ahead or exit.";
  else if(ghost)txt=onPath?"You can't build on the enemy path. Tap another tile.":(ptxt||name+" here.")+(s.cash<cost?" Not enough cash ("+cost+" needed).":"");
  else if(moving)txt="Tap a free tile to move the "+TOWERS[moving.type].name+". Tap a tower to cancel.";
  else if(st)txt=st.type?TOWERS[st.type].name+": "+tstat(s,st).join(", "):rtip(s,st);
  else if(s.offer)txt=s.wave===0?"Choose your third tower to begin.":"Choose a reward to continue.";
  else if(s.event)txt="Answer the event to continue.";
  else txt=mode==="sell"?"Sell mode: tap a tower or relay to sell it.":"Tap a tile to preview the "+name+". Tap it again to build.";
  setT("dockTxt",txt);const gp=$("gPlace");gp.hidden=$("gCancel").hidden=!ghost;
  const gt="Place for "+cost;if(gp.textContent!==gt)gp.textContent=gt;gp.disabled=!!onPath||s.cash<cost;
  const dr=document.querySelector(".drow"),hide=!!st&&!ghost&&NARROW();if(dr.hidden!==hide)dr.hidden=hide; // on a phone the selected panel above the build bar says it all
  updSheet(s,st);}
/* ===== ATTACK ANIMATIONS: one look per tower and branch, timed on the game clock ===== */
const ADUR={lob:620,autogun:110,flame:260,arc:170,acid:340,mortar:760,decoy:420,heal:520,pulse:850,emp:700,blast:520,zap:220,spread:420,mend:600,blink:300,drain:450};
function jag(g,x1,y1,x2,y2,amp,n){const nx=-(y2-y1),ny=x2-x1,L=Math.hypot(nx,ny)||1;g.beginPath();g.moveTo(x1,y1);for(let i=1;i<n;i++){const f=i/n,o=(Math.random()*2-1)*amp;g.lineTo(x1+(x2-x1)*f+nx/L*o,y1+(y2-y1)*f+ny/L*o);}g.lineTo(x2,y2);g.stroke();}
function drawShots(C,px){const now=vclock;shots=shots.filter(a=>now-a.t0<a.dur);if(shots.length>400)shots.splice(0,shots.length-400);
  const P=v=>px(v)+CELL/2,TAU=6.2832;ctx.save();ctx.lineCap="round";ctx.lineJoin="round";
  for(const a of shots){const k=Math.max(0,(now-a.t0)/a.dur),sx=P(a.x),sy=P(a.y),tx=P(a.tx),ty=P(a.ty),col=C[a.dmg]||C.tower,dx=tx-sx,dy=ty-sy,dist=Math.hypot(dx,dy)||1,ux=dx/dist,uy=dy/dist;
    switch(a.tw){
    case"autogun":{const heavy=a.br==="B",n=a.br==="A"?(a.tr>=3?3:2):1,f=Math.min(1,k*1.25);
      if(k<.35){ctx.globalAlpha=1-k/.35;ctx.fillStyle="#fff3b0";ctx.beginPath();ctx.arc(sx+ux*CELL*.45,sy+uy*CELL*.45,heavy?6:4,0,TAU);ctx.fill();}
      if(heavy&&a.tr>=3&&k<.6){ctx.globalAlpha=.55*(1-k/.6);ctx.strokeStyle="#9ad7ff";ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(tx,ty);ctx.stroke();}
      for(let i=0;i<n;i++){const ff=Math.max(0,f-i*.18),hx=sx+dx*ff,hy=sy+dy*ff,len=heavy?22:12;ctx.globalAlpha=1-k*.5;ctx.strokeStyle=heavy?"#ffe08a":"#fff6c8";ctx.lineWidth=heavy?(a.tr>=3?5:4):2;
        ctx.beginPath();ctx.moveTo(hx-ux*len,hy-uy*len);ctx.lineTo(hx,hy);ctx.stroke();}break;}
    case"flame":{const spread=a.br==="A"?.55:a.br==="B"?.12:.32,n=a.br==="A"?10:a.br==="B"?5:7,base=Math.atan2(dy,dx);
      for(let i=0;i<n;i++){const j1=((a.seed*997+i*61)%1),j2=((a.seed*131+i*17)%1),ang=base+(j1-.5)*spread*2,d=dist*Math.min(1,k*1.3)*(.75+j2*.25),r=3+k*(a.br==="B"?4:8);
        ctx.globalAlpha=Math.max(0,.9-k);ctx.fillStyle=k<.4?"#ffd27a":"#ff7a3d";ctx.beginPath();ctx.arc(sx+Math.cos(ang)*d,sy+Math.sin(ang)*d,r,0,TAU);ctx.fill();}
      if(a.br==="B"){ctx.globalAlpha=Math.max(0,.8-k);ctx.strokeStyle="#bfe9ff";ctx.lineWidth=a.tr>=3?4:2.5;ctx.beginPath();ctx.moveTo(sx+ux*CELL*.4,sy+uy*CELL*.4);ctx.lineTo(tx,ty);ctx.stroke();}
      if(a.aoe&&k>.35){const R=Math.sqrt(a.aoe)/1000*CELL;ctx.globalAlpha=.35*(1-k);ctx.fillStyle="#ff7a3d";ctx.beginPath();ctx.arc(tx,ty,R,0,TAU);ctx.fill();}break;}
    case"arc":{const heavy=a.br==="B";ctx.globalAlpha=1-k;ctx.strokeStyle=col;ctx.lineWidth=heavy?(a.tr>=2?7:6):4;jag(ctx,sx,sy,tx,ty,heavy?10:7,8);ctx.strokeStyle="#fff";ctx.lineWidth=heavy?2.5:1.5;jag(ctx,sx,sy,tx,ty,heavy?6:4,8);
      if(a.ch)for(const c of a.ch){ctx.strokeStyle=col;ctx.lineWidth=2.5;jag(ctx,tx,ty,P(c[0]),P(c[1]),5,5);ctx.strokeStyle="#fff";ctx.lineWidth=1;jag(ctx,tx,ty,P(c[0]),P(c[1]),3,5);}
      if(heavy&&k<.5){ctx.globalAlpha=.6*(1-k*2);ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(tx,ty,10+k*20,0,TAU);ctx.fill();}break;}
    case"acid":{const tf=.55,ff=Math.min(1,k/tf),hh=Math.min(40,dist*.3);
      if(k<tf){const x=sx+dx*ff,y=sy+dy*ff-Math.sin(Math.PI*ff)*hh;ctx.globalAlpha=1;ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,y,a.br==="B"?6:4.5,0,TAU);ctx.fill();ctx.strokeStyle="rgba(0,0,0,.4)";ctx.lineWidth=1;ctx.stroke();}
      else{const q=(k-tf)/(1-tf),R=a.aoe?Math.sqrt(a.aoe)/1000*CELL:CELL*.35;ctx.globalAlpha=.55*(1-q);ctx.fillStyle=col;ctx.beginPath();ctx.arc(tx,ty,R*(.5+q*.5),0,TAU);ctx.fill();
        if(!a.aoe){ctx.globalAlpha=1-q;for(let i=0;i<5;i++){const an=i*1.2566+a.seed*6;ctx.beginPath();ctx.arc(tx+Math.cos(an)*R*q,ty+Math.sin(an)*R*q,2,0,TAU);ctx.fill();}}}break;}
    case"mortar":{const tf=.6,ff=Math.min(1,k/tf),hh=Math.min(90,40+dist*.35),fireS=a.dmg==="fire";
      if(k<tf){const x=sx+dx*ff,y=sy+dy*ff,lift=Math.sin(Math.PI*ff)*hh;ctx.globalAlpha=.3;ctx.fillStyle="#000";ctx.beginPath();ctx.arc(x,y,4,0,TAU);ctx.fill();
        ctx.globalAlpha=1;ctx.fillStyle="#2a3238";ctx.beginPath();ctx.arc(x,y-lift,5+Math.sin(Math.PI*ff)*2,0,TAU);ctx.fill();ctx.fillStyle=fireS?"#ff8a3d":"#d9e0e5";ctx.beginPath();ctx.arc(x,y-lift,2,0,TAU);ctx.fill();}
      else{const q=(k-tf)/(1-tf),R=Math.sqrt(a.aoe||1210000)/1000*CELL;ctx.globalAlpha=.6*(1-q);ctx.fillStyle=fireS?"#ff7a3d":"#ffd27a";ctx.beginPath();ctx.arc(tx,ty,R*(.35+q*.65),0,TAU);ctx.fill();
        ctx.globalAlpha=1-q;ctx.strokeStyle=fireS?"#ff4d2e":"#fff";ctx.lineWidth=3;ctx.beginPath();ctx.arc(tx,ty,R*(.4+q*.7),0,TAU);ctx.stroke();
        if(a.br==="A"&&a.tr>=2){ctx.fillStyle="#fff";for(let i=0;i<6;i++){const an=i*1.047+a.seed*3;ctx.beginPath();ctx.arc(tx+Math.cos(an)*R*q,ty+Math.sin(an)*R*q,2.5,0,TAU);ctx.fill();}}}break;}
    case"decoy":{ctx.globalAlpha=.6*(1-k);ctx.strokeStyle=col;ctx.lineWidth=2;ctx.setLineDash([4,4]);ctx.beginPath();ctx.arc(sx,sy,CELL*(.3+k*.6),0,TAU);ctx.stroke();
      const f=Math.min(1,k*1.4);ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(sx+dx*f,sy+dy*f);ctx.stroke();ctx.setLineDash([]);break;}
    case"heal":{const R=a.r*CELL;ctx.globalAlpha=.22*(1-k);ctx.fillStyle="#3fb950";ctx.beginPath();ctx.arc(sx,sy,R*k,0,TAU);ctx.fill();ctx.globalAlpha=.8*(1-k);ctx.strokeStyle="#3fb950";ctx.lineWidth=2.5;ctx.stroke();
      ctx.globalAlpha=1-k;ctx.font="700 15px system-ui,sans-serif";ctx.textAlign="center";ctx.lineWidth=3;ctx.strokeStyle="rgba(0,0,0,.5)";
      if(a.hs)for(const q of a.hs){ctx.strokeText("+",P(q[0]),P(q[1])-12-k*14);ctx.fillText("+",P(q[0]),P(q[1])-12-k*14);}ctx.textAlign="start";break;}
    case"mend":{ctx.globalAlpha=.5*(1-k);ctx.strokeStyle="#3fb950";ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(sx,sy,CELL*1.5*Math.min(1,k*1.4),0,TAU);ctx.stroke();ctx.globalAlpha=1-k;ctx.fillStyle="#3fb950";ctx.font="700 14px system-ui,sans-serif";ctx.textAlign="center";ctx.fillText("+",sx,sy-14-k*10);ctx.textAlign="start";break;}
    case"blink":{ctx.globalAlpha=.8*(1-k);ctx.strokeStyle="#c9a7ff";ctx.lineWidth=3;ctx.setLineDash([4,6]);ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(tx,ty);ctx.stroke();ctx.setLineDash([]);ctx.beginPath();ctx.arc(sx,sy,CELL*.3*(1-k),0,TAU);ctx.stroke();break;}
    case"drain":{ctx.globalAlpha=.75*(1-k);ctx.strokeStyle="#b048c8";ctx.lineWidth=2;for(const q of a.ts||[]){const qx=P(q[0]),qy=P(q[1]);ctx.beginPath();ctx.moveTo(qx+(sx-qx)*k,qy+(sy-qy)*k);ctx.lineTo(sx,sy);ctx.stroke();}break;}
    case"emp":{const R=a.r*CELL;ctx.globalAlpha=.35*(1-k);ctx.fillStyle="#b48cff";ctx.beginPath();ctx.arc(sx,sy,R*Math.min(1,k*1.6),0,TAU);ctx.fill();ctx.globalAlpha=1-k;ctx.strokeStyle="#b48cff";ctx.lineWidth=3;ctx.stroke();break;}
    case"blast":{const R=a.r*CELL;ctx.globalAlpha=.5*(1-k);ctx.fillStyle="#ff8a3d";ctx.beginPath();ctx.arc(sx,sy,R*(.3+.7*k),0,TAU);ctx.fill();ctx.globalAlpha=1-k;ctx.strokeStyle="#ffd27a";ctx.lineWidth=3;ctx.stroke();break;}
    case"lob":{const tf=.75,ff=Math.min(1,k/tf),hh=Math.min(70,24+dist*.3); // a bombardier's shell: high arc, small burst on the tower
      if(k<tf){const x=sx+dx*ff,y=sy+dy*ff-Math.sin(Math.PI*ff)*hh;ctx.globalAlpha=1;ctx.fillStyle="#2a3238";ctx.beginPath();ctx.arc(x,y,4,0,TAU);ctx.fill();ctx.fillStyle="#ff6b5e";ctx.beginPath();ctx.arc(x,y,1.8,0,TAU);ctx.fill();}
      else{const q=(k-tf)/(1-tf);ctx.globalAlpha=.7*(1-q);ctx.fillStyle="#ff8a3d";ctx.beginPath();ctx.arc(tx,ty,CELL*.32*(.4+q*.6),0,TAU);ctx.fill();}break;}
    case"zap":{ctx.globalAlpha=1-k;ctx.strokeStyle=C.shock;ctx.lineWidth=2.5;jag(ctx,sx,sy,tx,ty,5,5);ctx.strokeStyle="#fff";ctx.lineWidth=1;jag(ctx,sx,sy,tx,ty,3,5);break;}
    case"spread":{const f=Math.min(1,k*1.5);ctx.globalAlpha=1-k;ctx.fillStyle=C.fire;for(let i=0;i<4;i++){const q=Math.max(0,f-i*.12);ctx.beginPath();ctx.arc(sx+dx*q,sy+dy*q-Math.sin(Math.PI*q)*10,3,0,TAU);ctx.fill();}break;}
    case"pulse":{const R=a.r*CELL;ctx.globalAlpha=.32*(1-k);ctx.strokeStyle=a.jam?"#b48cff":C.tower;ctx.lineWidth=a.jam?3:2;if(a.jam)ctx.setLineDash([6,5]);ctx.beginPath();ctx.arc(sx,sy,R*k,0,TAU);ctx.stroke();ctx.setLineDash([]);break;}
    }}
  ctx.restore();ctx.globalAlpha=1;}
function draw(){
  const s=sim.s,W=s.w,H=s.h,C=colors(),px=v=>v*CELL;
  if(moving&&(s.phase!=="build"||!s.towers.includes(moving)))moving=null;
  ctx.setTransform(SC,0,0,SC,0,0);ctx.clearRect(0,0,LW(),LH());
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){ctx.fillStyle=C.cell;ctx.fillRect(px(x)+1,px(y)+1,CELL-2,CELL-2);}
  ctx.fillStyle=C.path;for(const p of s.path)ctx.fillRect(px(p[0]),px(p[1]),CELL,CELL);
  s.bog.forEach((b,i)=>{if(b){ctx.fillStyle="rgba(40,90,50,.45)";ctx.fillRect(px(s.path[i][0]),px(s.path[i][1]),CELL,CELL);}});
  ctx.font="700 14px system-ui,sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle=C.fg;ctx.globalAlpha=.55;
  for(const c of s.terrain){const occ=c.k==="cache"&&(s.towers.some(o=>o.x===c.x&&o.y===c.y)||s.relays.some(o=>o.x===c.x&&o.y===c.y));
    ctx.globalAlpha=occ?.9:.4;ctx.fillStyle=c.k==="high"?C.line:C.fire;ctx.fillRect(px(c.x)+1,px(c.y)+1,CELL-2,CELL-2);
    ctx.globalAlpha=.85;ctx.fillStyle=C.fg;ctx.fillText(c.k==="high"?"\u25B2":"$",px(c.x)+CELL/2,px(c.y)+CELL/2+1);}
  ctx.globalAlpha=1;ctx.textAlign="start";ctx.textBaseline="alphabetic";
  const d=s.path[s.path.length-1];ctx.strokeStyle=C.fg;ctx.lineWidth=3;ctx.strokeRect(px(d[0])+5,px(d[1])+5,CELL-10,CELL-10);
  const sp=s.path[0];ctx.strokeStyle=C.enemy;ctx.lineWidth=3;ctx.beginPath();ctx.arc(px(sp[0])+CELL/2,px(sp[1])+CELL/2,CELL*0.3,0,6.283);ctx.stroke();
  const nodes=[...s.depots.map(d=>({x:d[0],y:d[1]})),...s.relays],cc=v=>px(v)+CELL/2;
  ctx.strokeStyle=C.fg;ctx.lineWidth=1.5;ctx.globalAlpha=.45;ctx.beginPath();
  for(const a of nodes){
    for(const b of nodes)if((a.x<b.x||(a.x===b.x&&a.y<b.y))&&(a.x-b.x)**2+(a.y-b.y)**2<=Math.max(lr(a),lr(b))){ctx.moveTo(cc(a.x),cc(a.y));ctx.lineTo(cc(b.x),cc(b.y));}
    if(feeds(a))for(const t of s.towers)if((t.x-a.x)**2+(t.y-a.y)**2<=lr(a)){ctx.moveTo(cc(a.x),cc(a.y));ctx.lineTo(cc(t.x),cc(t.y));}
  }
  ctx.stroke();ctx.globalAlpha=1;
  const auras=[]; // the selected support tower, and the support tower being placed or moved
  if(sel&&sel.type&&s.towers.includes(sel)){const a=auraOf(sel);if(a)auras.push([a,sel.x,sel.y]);}
  if(mode==="build"&&hover&&hover[0]>=0&&hover[1]>=0&&hover[0]<W&&hover[1]<H&&!s.path.some(q=>q[0]===hover[0]&&q[1]===hover[1])&&!s.towers.some(t=>t.x===hover[0]&&t.y===hover[1])&&!s.relays.some(r=>r.x===hover[0]&&r.y===hover[1])&&!s.depots.some(d=>d[0]===hover[0]&&d[1]===hover[1])){
    const pk=moving?moving.type:pick;if(pk!=="relay"&&s.avail.includes(pk)){const a=auraOf(moving?{...moving,x:hover[0],y:hover[1],hi:isHigh(s,hover[0],hover[1])}:{type:pk,up:null,tier:0,x:hover[0],y:hover[1],hi:isHigh(s,hover[0],hover[1]),rm:rngMul(s)});if(a)auras.push([a,hover[0],hover[1],1]);}}
  let auraHits=-1;
  const stockBar=(x,y,f)=>{ctx.fillStyle="rgba(0,0,0,.55)";ctx.fillRect(cc(x)-13,cc(y)+CELL*.42-1,26,5);ctx.fillStyle=f>.25?C.shock:C.enemy;ctx.fillRect(cc(x)-12,cc(y)+CELL*.42,24*Math.max(0,Math.min(1,f)),3);}; // how full each source is
  s.depots.forEach((d,i)=>{ctx.save();ctx.translate(cc(d[0]),cc(d[1]));depotArt(ctx,CELL*.42,C);ctx.restore();if(s.dst)stockBar(d[0],d[1],s.dst[i]/dcap(s));});
  for(const r of s.relays){ctx.save();ctx.translate(cc(r.x),cc(r.y));relayArt(ctx,CELL*(r.up?.36:.3),r.up,C);ctx.restore();if(r.up==="A")stockBar(r.x,r.y,(r.st||0)/REFCAP);
    if(r.hp<rmax(r)){ctx.fillStyle=C.enemy;ctx.fillRect(cc(r.x)-7,cc(r.y)+11,14*r.hp/rmax(r),3);}}
  for(const t of s.towers){const cx=px(t.x)+CELL/2,cy=px(t.y)+CELL/2,col=C[t.type==="decoy"?t.dt:eff(t).type]||C.tower,ang=aimOf[t.x+","+t.y]??-Math.PI/4;
    ctx.save();ctx.translate(cx,cy);if(t.hp<=0)ctx.globalAlpha=.45;towerArt(ctx,t.type,t.up,CELL*.4,col,AIMED[t.type]?ang:0,t.tier);ctx.restore();
    if(!t.on){ctx.lineWidth=2;ctx.strokeStyle=C.enemy;ctx.beginPath();ctx.arc(cx,cy,CELL*0.4,0,6.283);ctx.stroke();}
    ctx.fillStyle=C.fg;ctx.fillRect(cx-12,cy+CELL*0.38,24*t.ammo/capOf(t),3);
    if(t.hi){ctx.fillStyle=C.fg;ctx.beginPath();ctx.moveTo(cx+9,cy-12);ctx.lineTo(cx+19,cy-12);ctx.lineTo(cx+14,cy-20);ctx.fill();}
    {const st=tstat(s,t)[0];ctx.fillStyle=st==="stunned"||st==="cut off"?"#b48cff":st==="firing"||st==="ready"||st==="powered"?"#3fb950":st==="unpowered"?"#f5a524":st==="starved"?"#f5a524":st==="idle"?"#8b949e":"#e5484d";ctx.beginPath();ctx.arc(cx-14,cy-14,4,0,6.283);ctx.fill();ctx.strokeStyle="rgba(0,0,0,.6)";ctx.lineWidth=1;ctx.stroke();}
    if(t.hp<mhp(t)){ctx.fillStyle=C.enemy;ctx.fillRect(cx-12,cy-CELL*0.5+2,24*t.hp/mhp(t),3);}
    if(t.hp<=0){ctx.strokeStyle=C.enemy;ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(cx-10,cy-10);ctx.lineTo(cx+10,cy+10);ctx.moveTo(cx+10,cy-10);ctx.lineTo(cx-10,cy+10);ctx.stroke();}}
  ctx.textAlign="start";ctx.textBaseline="alphabetic";
  {const srcs=s.towers.filter(r=>r.hp>0&&/repair|beacon|decoy/.test(r.type)); // small badges on the left edge of towers that a support tower is helping
   if(srcs.length)for(const t of s.towers){const ks=[...new Set(buffsOn(s,t,srcs).filter(b=>b.src&&b.src!==t).map(b=>b.k))];ks.forEach((k,i)=>badge(px(t.x)+CELL/2,px(t.y)+CELL/2,k,i));}}
  for(const[a,x,y,isNew]of auras){const n=drawAura(a,x,y,px,s,C);if(isNew)auraHits=n;}
  if(sel&&(s.towers.includes(sel)||s.relays.includes(sel))){ctx.save();ctx.lineWidth=2.5;ctx.setLineDash([3,4]);
    for(const b of buffsOn(s,sel))if(b.src&&b.src!==sel){ctx.strokeStyle=SUPCOL[b.k];ctx.globalAlpha=.95;ctx.beginPath();ctx.moveTo(px(b.src.x)+CELL/2,px(b.src.y)+CELL/2);ctx.lineTo(px(sel.x)+CELL/2,px(sel.y)+CELL/2);ctx.stroke();}
    ctx.restore();}
  if(sel&&(s.towers.includes(sel)||s.relays.includes(sel))){ctx.strokeStyle=C.fg;ctx.lineWidth=2;ctx.strokeRect(px(sel.x)+1,px(sel.y)+1,CELL-2,CELL-2);ctx.globalAlpha=.4;ctx.beginPath();ctx.arc(px(sel.x)+CELL/2,px(sel.y)+CELL/2,(sel.type?rng(sel)/1000:Math.sqrt(lr(sel)))*CELL,0,6.283);ctx.stroke();
    if(sel.type&&eff(sel).minr){ctx.setLineDash([4,4]);ctx.beginPath();ctx.arc(px(sel.x)+CELL/2,px(sel.y)+CELL/2,eff(sel).minr/1000*CELL,0,6.283);ctx.stroke();ctx.setLineDash([]);}ctx.globalAlpha=1;}
  if(hover&&hover[0]>=0&&hover[0]<W&&hover[1]>=0&&hover[1]<H){
    ctx.strokeStyle=C.fg;ctx.lineWidth=1.5;ctx.strokeRect(px(hover[0])+1,px(hover[1])+1,CELL-2,CELL-2);
    const hiT=isHigh(s,hover[0],hover[1]),hr=moving?eff(moving).range*(hiT?1.6:1)*(moving.rm||1)/1000:TOWERS[pick]?TOWERS[pick].range/1000*(hiT?1.6:1)*fm(s,"range"):Math.sqrt(LINK2)*(hiT?1.5:1);
    ctx.globalAlpha=.35;ctx.beginPath();ctx.arc(px(hover[0])+CELL/2,px(hover[1])+CELL/2,hr*CELL,0,6.283);ctx.stroke();ctx.globalAlpha=1;
    if(moving&&!s.towers.some(t=>t.x===hover[0]&&t.y===hover[1])){ctx.save();ctx.globalAlpha=.55;ctx.translate(px(hover[0])+CELL/2,px(hover[1])+CELL/2);towerArt(ctx,moving.type,moving.up,CELL*.4,C[moving.type==="decoy"?moving.dt:eff(moving).type]||C.tower,-Math.PI/4,false);ctx.restore();}
  }
  if(moving){ctx.strokeStyle=C.accent;ctx.lineWidth=3;ctx.setLineDash([6,4]);ctx.strokeRect(px(moving.x)+2,px(moving.y)+2,CELL-4,CELL-4);ctx.setLineDash([]);}
  previewNet(s,C,px);
  if(auraHits>=0&&ptxt){const a=auras.find(q=>q[3])[0];ptxt+=" "+SUPNAME[a.k]+" would reach "+(a.hitsT||a.hitsR?auraHits+" of your "+(a.hitsR?"towers and relays":"towers"):"the tinted tiles")+".";}
  if(ghost){const gx=px(ghost[0])+CELL/2,gy=px(ghost[1])+CELL/2;ctx.strokeStyle=C.accent;ctx.lineWidth=3;ctx.strokeRect(px(ghost[0])+2,px(ghost[1])+2,CELL-4,CELL-4);
    ctx.save();ctx.globalAlpha=.6;ctx.translate(gx,gy);if(pick==="relay")relayArt(ctx,CELL*.3,null,C);else towerArt(ctx,pick,null,CELL*.4,C[TOWERS[pick].type]||C.tower,-Math.PI/4,false);ctx.restore();}
  for(const e of s.enemies){const p=posOf(s,e),x=px(p[0]/1000)+CELL/2,y=px(p[1]/1000)+CELL/2;
    const er=CELL*ENEMIES[e.k].r;if(e.ph)ctx.globalAlpha=.3;enemyArt(ctx,e.k,x,y,er,headingOf(s,e),C.enemy,e.bk);ctx.globalAlpha=1;
    if(e.sh>0){ctx.strokeStyle="#58c6ff";ctx.lineWidth=3.5;ctx.beginPath();ctx.arc(x,y,er+5,-1.5708,-1.5708+6.2832*e.sh/e.shm);ctx.stroke();}
    if(ENEMIES[e.k].guard){ctx.globalAlpha=.18;ctx.fillStyle="#58c6ff";ctx.beginPath();ctx.arc(x,y,CELL*1.5,0,6.2832);ctx.fill();ctx.globalAlpha=1;}
    if(ENEMIES[e.k].aura){ctx.globalAlpha=.16;ctx.fillStyle=ENEMIES[e.k].aura==="armor"?"#c9a227":"#f0f0a0";ctx.beginPath();ctx.arc(x,y,CELL*1.5,0,6.2832);ctx.fill();ctx.globalAlpha=1;} // warlord and herald auras
    if(e.aa){ctx.strokeStyle="#c9a227";ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,er+3,-2.4,-.74);ctx.stroke();} // armored up by a warlord
    if(e.hs){ctx.strokeStyle="#f0f0a0";ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(x-er-7,y-3);ctx.lineTo(x-er-3,y);ctx.lineTo(x-er-7,y+3);ctx.stroke();} // hurried by a herald
    if(e.gd){ctx.fillStyle="#58c6ff";ctx.strokeStyle="rgba(0,0,0,.6)";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x+er*.7,y-er-2);ctx.lineTo(x+er*.7+6,y-er);ctx.lineTo(x+er*.7+6,y-er+5);ctx.lineTo(x+er*.7+3,y-er+8);ctx.lineTo(x+er*.7,y-er+5);ctx.closePath();ctx.fill();ctx.stroke();}
    if(e.noslow){ctx.strokeStyle="#ffd37a";ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(x,y,er+1.5,0,6.2832);ctx.stroke();}
    ctx.lineWidth=2;if(e.slow>0){ctx.strokeStyle="#58c6ff";ctx.beginPath();ctx.arc(x,y,er+3,0,6.2832);ctx.stroke();}
    if(e.dot){ctx.strokeStyle=C[e.dot.type];ctx.setLineDash([3,3]);ctx.beginPath();ctx.arc(x,y,er+(e.slow>0?6:3),0,6.2832);ctx.stroke();ctx.setLineDash([]);}
    if(e.cor){ctx.fillStyle=C.acid;ctx.beginPath();ctx.arc(x-er*.7,y+er*.7,3,0,6.2832);ctx.fill();}
    const bw=e.k==="boss"?36:24;ctx.fillStyle=C.fg;ctx.fillRect(x-bw/2,y-er-6,bw*Math.max(0,e.hp)/e.max,3);}
  drawShots(C,px);
  {const now=performance.now();fx=fx.filter(f=>now-f.t0<800);if(fx.length>120)fx.splice(0,fx.length-120); // kill puffs, floating cash and leak marks
   ctx.textAlign="center";ctx.textBaseline="middle";
   for(const f of fx){const k=(now-f.t0)/800,x=px(f.x)+CELL/2,y=px(f.y)+CELL/2;ctx.globalAlpha=1-k;
     if(f.c>0){ctx.strokeStyle=C.enemy;ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,CELL*(f.big?.5:.22)*(1+k*1.4),0,6.2832);ctx.stroke();}
     ctx.font="700 "+(f.big?18:13)+"px system-ui,sans-serif";ctx.lineWidth=3;ctx.strokeStyle="rgba(0,0,0,.55)";const tx=(f.c>0?"+":"")+f.c,ty=y-10-k*18;ctx.strokeText(tx,x,ty);ctx.fillStyle=f.c>0?"#ffd37a":"#ff6b5e";ctx.fillText(tx,x,ty);}
   ctx.globalAlpha=1;ctx.textAlign="start";ctx.textBaseline="alphabetic";
   if(now-leakT<450){ctx.globalAlpha=1-(now-leakT)/450;ctx.strokeStyle="#e5484d";ctx.lineWidth=8;ctx.strokeRect(4,4,LW()-8,LH()-8);ctx.globalAlpha=1;}}
  if(netView)drawNet(s,C,px);
  if(paused&&s.phase!=="over"){ctx.fillStyle="rgba(0,0,0,.35)";ctx.fillRect(0,0,LW(),LH());ctx.fillStyle="#fff";ctx.textAlign="center";ctx.font="600 28px system-ui,sans-serif";ctx.fillText("Paused",LW()/2,LH()/2);
    ctx.font="500 15px system-ui,sans-serif";ctx.fillText("You can still build. Press Resume or P to continue.",LW()/2,LH()/2+28);ctx.textAlign="start";}
  updHud(s);updPanel();updProj(s);updPick();
  {const ht=(hover&&s.towers.find(t=>t.x===hover[0]&&t.y===hover[1]))||(sel&&s.towers.includes(sel)?sel:null),rs=!ht&&((hover&&s.relays.find(r=>r.x===hover[0]&&r.y===hover[1]))||(sel&&s.relays.includes(sel)?sel:null));
   $("tip").textContent=hoverTip?hoverTip:moving?"Click a free tile to move the "+TOWERS[moving.type].name+" there for free. Esc or a click on a tower cancels.":ht?TOWERS[ht.type].name+": "+tstat(s,ht).join(" - "):rs?rtip(s,rs):mode==="sell"?"Sell mode: click a tower or relay to sell it. Anything built since the last wave refunds in full.":ptxt;}
  updDock(s);
}

function handleEvents(){const now=performance.now(),add=t=>say(msg?msg+" "+t:t),E=sim.s.events;
  for(const ev of E)switch(ev.k){
    case"heal":case"pulse":shots.push({...ev,tw:ev.k,t0:vclock,dur:ADUR[ev.k]});break;
    case"shot":shots.push({...ev,t0:vclock,dur:ADUR[ev.tw]||150,seed:Math.random()});aimOf[ev.x+","+ev.y]=Math.atan2(ev.ty-ev.y,ev.tx-ev.x);break;
    case"enrage":say(BOSSES[ev.bk].n+" is enraged and moving faster!");break;
    case"mend":case"blink":case"drain":case"emp":case"blast":case"zap":case"spread":case"lob":shots.push({...ev,tw:ev.k,t0:vclock,dur:ADUR[ev.k],seed:Math.random()});break;
    case"reject":if(!RP)say(ev.why);break;
    case"cache":if(ev.n)add("Caches paid +"+6*ev.n+".");break;
    case"perk":if(ev.p==="skip")say("Reward skipped.");else if(ev.p.startsWith("bp:"))say("Blueprint unlocked: "+TOWERS[ev.p.slice(3)].name+". You can build it now.");else{const n=lvl(sim.s,ev.p);say("Perk taken: "+PERKS[ev.p].n+(n>1?" ×"+n:"")+". Now: "+PERKS[ev.p].fx(n)+".");}break;
    case"kill":fx.push({x:ev.x,y:ev.y,c:ev.c,big:ev.boss,t0:now});break;
    case"leak":leakT=now;fx.push({x:sim.s.path[sim.s.path.length-1][0],y:sim.s.path[sim.s.path.length-1][1],c:-ev.n,t0:leakT});break;
    case"relayLost":say("A relay was destroyed. Enemies attack relays near the path.");break;
    case"adapt":{const r=sim.s.res,a=Object.keys(r).filter(k=>r[k]).map(k=>k+" "+r[k]+"%").join(", ");say((E.some(e=>e.k==="bossDown")?msg+" ":"")+"Wave cleared."+(a?" Enemies now resist "+a+".":""));break;}
    case"project":{const P=PROJECTS[ev.p];say(P.n+" level "+ev.l+": "+P.d+".");break;}
    case"reroll":say("Rerolled: three new choices. "+(ev.left?ev.left+" reroll"+(ev.left===1?"":"s")+" left.":"No rerolls left; the Field Intelligence project in Projects adds more."));break;
    case"link":say(ev.blocked?"Link blocked. Ammo will take another route.":"Link opened.");break;
    case"bossWarn":{const b=sim.s.bossNext;if(b)add("Warning: "+BOSSES[b.k].n+" arrives on wave "+b.wave+".");break;}
    case"bossSpawn":say(BOSSES[ev.bk].n+" has arrived! Click or tap its health bar for the counter.");break; // keep the field clear: the counter was shown before the wave and is one tap away
    case"bossDown":say(BOSSES[ev.bk].n+" destroyed!");break;
    case"mimic":say(BOSSES.mimic.n+" adapted: it now resists "+ev.type+" damage.");break;
    case"director":add("Director: "+DIRECTOR[ev.d].n+" on the next 2 waves.");break;
    case"eventDone":{const X=EVENTS[ev.e];say(ev.c==="no"?X.n+": declined.":X.n+": "+(ev.e==="gamble"?(ev.r==="won"?"the raid paid off, +200 cash.":"the raid failed, -2 base HP."):ev.e==="market"?(ev.r?"bought the "+TOWERS[ev.r].name+" blueprint.":"nothing left to buy, refunded."):"done."));break;}}}
let lastPh="";
function frame(now){if(sim&&sim.s.phase!==lastPh){lastPh=sim.s.phase;holdHeights();fitBoard();}const dt=Math.min(100,now-last);last=now;if(!paused)vclock+=dt*speed; // animations run on game time, so they freeze when paused and speed up with the game
  if(RP){pending.length=0;if(!paused&&!RP.done){acc+=dt*speed;let n=0;while(acc>=TICK_MS&&n<400){if(!rpStep())break;acc-=TICK_MS;handleEvents();n++;}if(n>=400)acc=0;}else acc=0;updRpBar();}
  else if(paused){if(pending.length){sim.act(pending.splice(0));handleEvents();}acc=0;}
  else{
    if(pilotOn())autopilot(dt);
    if(autoOn()&&sim.s.phase==="build"&&sim.s.wave>0&&!sim.s.offer&&!sim.s.event){autoT+=dt;if(autoT>=AUTO_MS){autoT=0;pending.push({t:"startWave"});}}else autoT=0;
    acc+=dt*speed;
    while(acc>=TICK_MS){sim.step(pending.splice(0));acc-=TICK_MS;handleEvents();}}
  try{draw();}catch(e){console.error(e);} // a drawing bug must never stop the game loop
  requestAnimationFrame(frame);
}
$("bPause").onclick=()=>setPause(!paused);$("bPause").title="Pause or resume (P)";$("bSpeed").title="Change speed (F)";
{const P=$("strip");let n=0; // the build bar: attack towers, support towers, then the relay
  GROUPS.forEach(([g,ks],gi)=>{if(gi)P.appendChild(el("span","sep"));
    for(const k of ks){const c=k==="relay"?{name:"Relay",glyph:"R",type:"",desc:"Extends the supply network; each link carries 60 ammo/s."}:TOWERS[k],sb=el("button"),short=k==="relay"?"Relay":c.name.split(" ")[0],sc=el("small");
      sb._name=c.name;sb._desc=c.desc.replace(/\.?$/,".");sb.dataset.k=k;sb.setAttribute("aria-label",c.name);sb.appendChild(iconFor(k,null,c.type));sb.appendChild(el("span",null,short));sb.appendChild(sc);sb._c=sc;
      sb.appendChild(el("kbd",null,k==="relay"?"R":String(++n)));sb.setAttribute("aria-pressed",k===pick);sb.onclick=()=>setPick(k);
      sb.onmouseenter=()=>{hoverTip=sb.title;};sb.onmouseleave=()=>{hoverTip=null;};stripBtns[k]=sb;P.appendChild(sb);}});}
document.addEventListener("keydown",e=>{const tg=(e.target&&e.target.tagName)||"",typing=/SELECT|TEXTAREA/.test(tg)||(tg==="INPUT"&&!/checkbox|radio|button/.test(e.target.type||""));if(typing||e.ctrlKey||e.metaKey||e.altKey)return;const k=(e.key||"").toLowerCase();
  if(!$("guide").hidden){if(k==="escape"||k==="g"){e.preventDefault();closeGuide();}return;} // the game ignores its shortcuts while the guide is open
  {const vis=[...document.querySelectorAll(".modal")].filter(m=>!m.hidden),M=vis.find(m=>m.id!=="startM")||vis[0];if(M){if(k==="escape"&&M.id!=="startM"){e.preventDefault();if(M.id==="setupM")closeSetup();else closePanel(M.id);}return;}} // other popups: Esc closes the top one, game keys wait; the start screen needs a choice
  if(k==="g"){openGuide();return;}
  if(k===" "){e.preventDefault();if(sim.s.phase==="build")pending.push({t:"startWave"});}
  else if(k>="1"&&k<="9")setPick(ORDER[+k-1]);
  else if(k==="r")setPick("relay");
  else if(k==="s")toggleMode();else if(k==="n")toggleNet();else if(k==="f")cycleSpeed();
  else if(k==="p")setPause(!paused);
  else if(k==="escape"){deselect();closeMenu();if(!$("aDir").hidden)dirShow(false);if(!$("aBoss").hidden)bossShow(false);if($("side").classList.contains("open"))sideOpen(false);}});
/* ===== GUIDE: tower, enemy, faction and perk pages are built from the game tables, so they stay accurate ===== */
const GUIDE_PAGES=[["play","How to play"],["towers","Towers"],["enemies","Enemies"],["bosses","Bosses"],["factions","Factions"],["perks","Perks and draft"],["events","Weather and events"],["map","Map and supply"],["controls","Controls"]];
let guidePage="play",guidePaused=false,guideReturn=null;
const capF=x=>x.charAt(0).toUpperCase()+x.slice(1),pct=v=>Math.round(Math.abs(v-1)*100)+"%";
const ENEMY_TXT={grunt:["Grunt","The basic foot soldier. Shows up in every wave."],swarmer:["Swarmer","Fast and fragile, and arrives in tight bursts. Every run has a few from wave 1; the Swarm faction sends many more."],
  tank:["Tank","Slow and heavily armored. Attacks towers it passes. Armor is subtracted from every hit, so many small hits do little."],
  raider:["Raider","Hunts your supply network, hitting relays three times as hard as other enemies."],
  sapper:["Sapper","Only sent by the director against packed or chokepoint defenses. Runs at the nearest tower within 1.5 tiles and explodes for 45% of the HP of every tower within 1.2 tiles. Jammers weaken the blast, and a Lure decoy draws it in."],
  warlord:["Warlord","Vanguard commander from wave 18. Tough and armored, and every enemy within 1.5 tiles of it gets +3 armor. Kill it first, or use acid and armor piercing."],
  herald:["Herald","Vanguard runner from wave 18. Every enemy within 1.5 tiles of it moves 25% faster. Slows and long range buy time."],
  behemoth:["Behemoth","Vanguard heavy from wave 22. Huge HP and 5 armor, and it smashes towers within 1.5 tiles as it walks."],
  bombardier:["Bombardier","Joins every run from wave 9. Three times a second it lobs a light shell at the farthest tower within 3 tiles, so the towers behind your front row take hits too. Each shell is weak, but a pack of them adds up. Jammers weaken the shells, and a Lure decoy takes most of them."],
  splitter:["Splitter","Hive elite. Bursts into 3 swarmers when it dies, so single-target towers leave a mess behind. Splash cleans up."],
  mender:["Mender","Sanctum elite. Heals every enemy within 1.5 tiles for 3% of its max HP each second (1% for bosses). Kill it first, or burst the pack down."],
  bulwark:["Bulwark","Sanctum elite. Enemies within 1.5 tiles of it take 30% less damage (a small blue shield marks them). Long-range hits or focusing it first breaks the formation."],
  blinker:["Blinker","Phantom elite. Every 4 seconds it jumps 1.5 tiles ahead along the path, skipping past short-range towers. Cover the whole path, not one spot."],
  leech:["Leech","Phantom elite. Every second it drains 6 ammo from towers within 1.5 tiles and cuts them off from supply. Big ammo buffers, Jammers and long range help."],
  boss:["Boss","Every 10th wave ends with one of ten bosses, each with its own ability and extra affixes. Costs 5 base HP if it gets through. See the Bosses page."]};
const DIR_FOR={sappers:DIR_WHY.choke+", or "+DIR_WHY.cluster,raiders:DIR_WHY.raiders,unstoppable:DIR_WHY.unstoppable,spread:DIR_WHY.spread,swarm:DIR_WHY.swarm,runners:DIR_WHY.runners,armor:DIR_WHY.armor};
function gEl(tag,cls,txt){return el(tag,cls,txt);}
function gItem(icon,name,meta,desc){const it=gEl("div","gitem");it.appendChild(icon||gEl("span"));const b=gEl("div"),nm=gEl("div","gname");nm.appendChild(gEl("strong",null,name));if(meta)nm.appendChild(gEl("span","gmeta",meta));b.appendChild(nm);if(desc)b.appendChild(gEl("p",null,desc));it.appendChild(b);return[it,b];}
function gList(parent,items){const u=gEl("ul");for(const x of items)u.appendChild(gEl("li",null,x));parent.appendChild(u);}
function gTable(parent,head,rows){const w=gEl("div","gwrap"),t=gEl("table","gtable"),tr=gEl("tr");for(const x of head)tr.appendChild(gEl("th",null,x));const th=gEl("thead");th.appendChild(tr);t.appendChild(th);const tb=gEl("tbody");
  for(const r of rows){const row=gEl("tr");for(const x of r)row.appendChild(gEl("td",null,String(x)));tb.appendChild(row);}t.appendChild(tb);w.appendChild(t);parent.appendChild(w);}
function lockedFor(key){return Object.values(FACTIONS).filter(F=>F.lock.includes(key)||F.lockUp.includes(key)).map(F=>F.n);}
function guideBuild(page){const B=$("gBody");B.innerHTML="";const H=t=>B.appendChild(gEl("h3",null,t)),Pp=t=>B.appendChild(gEl("p",null,t));
  if(page==="play"){
    H("The goal");Pp("Enemies walk the path from the red ring to your base (the square outline). Each one that gets through costs base HP; lose all 10 and the run is over. Waves never end, so the aim is to get as far as you can.");
    H("Each wave");gList(B,["Between waves the world is frozen. Build, upgrade and sell freely; anything built since the last wave refunds in full.","Press Start wave. Check the forecast above the board to see what is coming.","When a wave is cleared you earn cash, and enemies adapt to the damage types you used most."]);
    H("Supply");Pp("Towers fire ammo. Every depot, and every relay upgraded to a Refinery, keeps its own store of supply. Link towers to them with relays: a tower draws from the nearest source that still has supply, along the shortest route with room, and ammo goes around full links on its own. Select a relay to block one of its links and force a route. Network view shows every link and how loaded it is.");
    H("Adaptation");Pp("After each wave, enemies gain resistance to each damage type in proportion to how much of your damage it dealt, up to 75%. Mixing kinetic, fire, shock and acid keeps resistances low. A Decoy Emitter can steer adaptation toward a type you do not rely on.");
    H("Towers, upgrades and perks");Pp("You start a run with 3 towers: 2 are dealt to you and you pick the third. After every third wave you choose one reward: a blueprint for a new tower, or a perk. Perks have no downsides, and they stack: each extra copy adds a smaller bonus. What you're offered is fixed by the map: on the same map, the same picks always bring the same offers and events, whatever you build. Every tower picks branch A or B, then can upgrade that branch three more times; each tier costs much more than the last. Projects (a tab beside the board) are run-wide upgrades you can keep buying, each level pricier than the last.");
    H("Bosses, weather and events");Pp("Every 10th wave ends with a boss. Two waves ahead a note appears over the board between waves, with its ability, its affixes and a counter; the Boss button in the board's corner brings it back during a wave. During the fight only a slim health bar shows along the top of the board (tap it for the details). Each map has one weather that lasts the whole run, and some waves are followed by an event: a deal you can take or leave.");
    H("The director");Pp("With the director on (set in the New run window), the enemy studies your defense every other wave and sends a counter for the next two waves: sappers against packed towers, raiders against a single supply line, and so on. A note pops up over the board saying what is coming and why, then tucks itself away; the Director button in the board's corner brings it back. Switch the director off to play without it.");
    H("Your run");Pp("When the page opens, choose today's daily challenge or set up a new run. During a run, press New run twice to open the run setup, where you pick a faction, difficulty, map size, tower mode and director. Your best wave on each map, faction and mode is saved in this browser, and Today's map gives everyone the same map each day.");
  }else if(page==="towers"){
    Pp("Range is in tiles. Fire rate is shots per second. Ammo is spent per shot. Each tower picks one branch, A or B, and upgrades it up to four times. Tier 4 is a big investment worth saving for, and each tier 4 upgrade is unique: you can have one of each (one Minigun, one Railgun and so on). Selling that tower frees the slot.");
    const C=colors();
    for(const k of Object.keys(TOWERS)){const c=TOWERS[k],L=lockedFor(k),meta=[c.cost+" cash",DMG.includes(c.type)?capF(c.type)+" damage":"Support",(c.range/1000)+" tiles range"];
      if(c.dmg)meta.push((c.dmg)+" damage per hit",(30/c.cd).toFixed(1).replace(/\.0$/,"")+" shots/s");if(c.draw)meta.push(c.draw+" ammo per "+(c.sup?"second":c.heal?"heal":"shot"));
      const [it,b]=gItem(iconFor(k,null,c.type),c.name,meta.join(", "),capF(c.desc)+"."+(L.length?" Not available to "+L.join(" or ")+".":""));
      const br=gEl("div","gbranches");for(const side of["A","B"]){const g=gEl("div","gbranch"),lk=lockedFor(k+"."+side);g.appendChild(gEl("b",null,"Branch "+side+": "+UPG[k][side].map(u=>u.n).join(", then ")));
        const ol=gEl("ol");UPG[k][side].forEach(u=>ol.appendChild(gEl("li",null,u.n+" ("+u.cost+"): "+u.d+".")));g.appendChild(ol);if(lk.length)g.appendChild(gEl("div","lock","Locked for "+lk.join(" and ")+"."));br.appendChild(g);}
      b.appendChild(br);B.appendChild(it);}
    {const ic=document.createElement("canvas");ic.width=72;ic.height=72;const g=ic.getContext("2d");g.scale(2.4,2.4);g.translate(15,15);relayArt(g,11,null,C);
     const [it,b]=gItem(ic,"Relay",RELAY+" cash (faction prices vary), links about "+Math.sqrt(LINK2).toFixed(1)+" tiles, carries 60 ammo per second","Extends the supply network from depots and refineries to your towers. Enemies near the path damage relays, so keep them back where you can. Select a relay to block any of its links.");
     const br=gEl("div","gbranches");for(const side of["A","B"]){const g=gEl("div","gbranch");g.appendChild(gEl("b",null,side+": "+RUPG[side].n+" ("+RUPG[side].cost+")"));g.appendChild(gEl("div",null,capF(RUPG[side].d)+"."));br.appendChild(g);}b.appendChild(br);B.appendChild(it);}
  }else if(page==="enemies"){
    Pp("Enemy health grows every wave. The values below are relative to a grunt in the same wave. Armor is subtracted from every hit (minimum 1 damage).");
    for(const k of Object.keys(ENEMIES)){if(k==="boss"){B.appendChild(gItem(bossIcon("warden",36),"Bosses","every 10th wave",ENEMY_TXT.boss[1])[0]);continue;}
      const E=ENEMIES[k],T=ENEMY_TXT[k],meta=["HP ×"+E.hp,"speed ×"+E.spd,"armor "+E.armor,(E.leak||1)+" base damage if it gets through",(E.reward||5)+" cash"];
      if(E.atk)meta.push("hits towers for "+E.atk);if(E.raid)meta.push("hits relays for "+E.raid);if(E.lob)meta.push("shells a tower up to 3 tiles away for "+E.lob);
      const elite=Object.keys(EFAC).find(f=>EFAC[f].elite&&EFAC[f].w[k]),first=k==="grunt"||k==="swarmer"?"wave 1":k==="sapper"?"only when the director sends them":k==="bombardier"?"wave "+MINW[k]+", in every run":EFAC.vanguard.w[k]?"wave "+MINW[k]+", with the Vanguard in every run":elite?"wave "+MINW[k]+", in runs with the "+EFAC[elite].n:"wave "+MINW[k];
      const c=document.createElement("canvas");c.width=72;c.height=72;const g=c.getContext("2d");g.scale(2,2);enemyArt(g,k,18,18,Math.min(14,10*E.r/.24),0,colors().enemy);
      B.appendChild(gItem(c,T[0],meta.join(", ")+". First seen: "+first+".",T[1])[0]);}
    H("Enemy factions");Pp("Each run draws two main enemy factions and one elite faction, shown above the board. The main factions tilt every wave toward their specialty; the elite faction joins from wave 6 with units built to break specific defenses. From wave 18 the Vanguard joins every run, with commanders that make the enemies around them tougher and faster.");
    gList(B,Object.values(EFAC).map(f=>(f.elite?"Elite: ":f.late?"From wave 18: ":"")+f.n+": more "+Object.keys(f.w).map(k=>ENEMY_TXT[k][0].toLowerCase()+"s").join(", ")+"."));
    H("Getting harder");Pp("Enemy health grows every wave, and faster after wave 20 (40% more by wave 30, 80% more by wave 40). From wave 5 enemies arrive in packs, a tenth of a second apart: 2 at a time from wave 5, 3 from wave 10, 5 from wave 20 and up to 8 from wave 35. After wave 10 the pause after each pack gets shorter, down to 60% by wave 50. Bosses always enter alone. Enemies keep getting a little quicker after wave 10, bombardiers shell your back rows from wave 9, and from wave 18 the Vanguard brings warlords, heralds and behemoths, so even a strong defense eventually needs to adapt. Kill rewards depend on the enemy: swarmers pay 2, grunts 4, tanks and bulwarks 9.");
    H("Status effects");gList(B,["Gold arc: armored up by a nearby warlord (+3 armor). Pale chevron: hurried by a nearby herald (25% faster).","Blue ring: slowed (moves at half speed; fire hits it 25% harder).","Dashed colored ring: burning or poisoned.","Green dot: corroded by acid (shock hits it 30% harder).","Thin gold ring: unstoppable, it cannot be slowed.","Blue arc around a boss: its shield."]);
  }else if(page==="bosses"){
    Pp("Every 10th wave ends with a boss: waves 10, 20, 30 and so on. Two waves before, a note appears over the board between waves with the boss, its affixes and a counter, so you have time to prepare. It gets out of the way when a wave starts (the Boss button in the corner brings it back), and during the fight a slim health bar runs along the top of the board.");
    gList(B,["Each boss has one special ability, and the same boss never comes twice in a row.","Every boss enrages below 40% HP and moves 25% faster.","Affixes stack on top: 1 on the first boss, 2 on the second, 3 on the third and 4 from the fourth on.","A boss that gets through costs 5 base HP. Killing one pays 40 cash per boss number (40, 80, 120...).","Boss health grows with the wave like every other enemy, and weather and events apply to bosses too."]);
    for(const k of Object.keys(BOSSES)){const b=BOSSES[k];B.appendChild(gItem(bossIcon(k,36),b.n,"HP ×"+b.hp+", speed ×"+b.spd+", armor "+b.armor,b.d+" Counter: "+b.tip)[0]);}
    H("Affixes");gTable(B,["Affix","Effect"],Object.values(AFFIX).map(a=>[a.n,capF(a.d)+"."]));
  }else if(page==="factions"){
    Pp("Your faction is chosen on the start screen or in the New run window. Standard has no bonuses or drawbacks. The others change what towers and upgrades cost, how hard each damage type hits, add passive modifiers and one unique rule, give up some towers or branches, and always deal you their primary tower as one of your two starting towers. Green dots are strengths, red dots weaknesses.");
    for(const key of Object.keys(FACTIONS)){const F=FACTIONS[key],[it,b]=gItem(null,F.n,F.tag,null);it.style.gridTemplateColumns="minmax(0,1fr)";facBlock(key,b);B.appendChild(it);}
  }else if(page==="perks"){
    H("Draft");Pp("In Draft mode (the default) you start with 3 towers: 2 attack towers with different damage types are dealt to you (your faction's primary tower is always one of them), and you pick the third from three blueprints (at least one of them a support tower). After every third wave (3, 6, 9 and so on) you choose one reward: usually one tower blueprint and two perks. Not keen on any of them? Reroll for three different ones. You get one reroll per run, for the starting pick or any reward, and the Field Intelligence project sells more. Rerolls are fixed by the map too, so the same picks and rerolls always bring the same choices. The Black Market event can sell you a blueprint too. Choose All towers in the New run window for a sandbox run with everything unlocked; then every reward is a perk.");
    H("Projects");Pp("Projects are run-wide upgrades for the late game, on the Projects tab beside the board. Buy them any time, as many levels as you can afford (up to 10). Each level costs about twice the last (a little more for Precision Tooling and the supply projects), so they always give you something worth saving for.");
    gTable(B,["Project","Type","Each level","First level","Price growth"],Object.values(PROJECTS).map(q=>[q.n,q.cat,capF(q.d),q.base+" cash","x"+q.g+" per level"]));
    H("Perks");Pp("Perks only help; none has a downside. The next wave waits until you pick one or skip the reward. Perks stack: you can take the same perk again whenever it is offered. Each extra copy adds 60% of the previous copy's bonus (so 1, 1.6, 1.96... times the first copy), so a second copy is strong and later ones add less. The reward card shows what your next copy gives in total.");
    gTable(B,["Perk","Type","First copy","With 3 copies"],Object.values(PERKS).map(q=>[q.n,q.cat,capF(q.fx(1)),capF(q.fx(3))]));
  }else if(page==="events"){
    H("Weather");Pp("Every run has one weather, shown above the board, and it lasts the whole run. It comes from the map, so the same map always has the same weather, and it is strong enough to plan your build around.");gTable(B,["Weather","Effect"],Object.values(WEATHER).map(w=>[w.n,w.d]));
    H("Events");Pp("After waves 4, 7, 13, 16 and so on (every third wave from 4, never right after a boss) an event offers a deal. Take it or leave it; the next wave starts after you answer. Effects on the next wave last for that wave only.");
    gTable(B,["Event","Deal"],Object.values(EVENTS).map(e=>[e.n,e.d]));
    H("The director");Pp("With the director on (set in the New run window), the enemy studies your defense after every other wave from wave 3 and sends a counter for the next 2 waves. A note pops up over the board saying what it is sending and why, and hides itself after a few seconds; the Director button in the board's corner brings it back. It picks among the patterns it sees (stronger patterns are likelier), rarely repeats a recent counter, and sends nothing if no pattern stands out.");
    gTable(B,["Counter","Sent when","What comes"],Object.keys(DIRECTOR).map(k=>[DIRECTOR[k].n,capF(DIR_FOR[k]),capF(DIRECTOR[k].d)+"."]));
  }else if(page==="map"){
    H("Terrain");gList(B,["▲ High ground: towers built there get +60% range and +25% damage; relays get +50% link reach and more HP. Rare, so worth fighting over.","$ Cache: a tower or relay on it earns +6 cash after every wave.","Green path tiles (bog): enemies move 40% slower there."]);
    H("Supply network");gList(B,["Each depot (the crates) makes 90 supply per second and stores up to 90 of its own. The bar under it shows how full it is.","A Refinery is its own small source: 30 supply per second, storing up to 60. At most 2 per depot.","A tower draws from the nearest source that has supply, along the shortest route whose relays still have room. When a link is full or a source is empty, ammo takes the next best route on its own.","Each relay passes at most 60 ammo per second (more with Logistics). A tower right next to a source draws from it directly, with no cap.","A Conduit (a relay's B upgrade) passes 150 ammo per second and links a little further, about 4.1 tiles instead of 3.6. It only links depots and relays, though: towers can't draw from it, so use Conduits for trunk lines and plain relays or Refineries next to your towers.","Select a relay to block one of its links. Blocked links show as red dashes in Network view; use them to keep a depot for one area or to force a route.","Every tower stores a few shots, so a short cut in supply does not stop it at once."]);
    H("Support effects");gList(B,["Selecting or placing a support tower tints the tiles it reaches and rings the towers and relays it would affect.","Small badges on a tower's left edge show what is helping it: blue arrow = faster fire from a Support Beacon, green plus = in a Repair Tower's range, grey shield = Bastion protection, orange dot = covered by a Lure.","Select any tower or relay to see every effect on it on the Selected tab, with dotted lines to the towers providing them. Only the strongest beacon and the strongest Bastion apply."]);
    H("Damage combos");gList(B,["Acid corrodes enemies: shock deals 30% more to them.","Slowed enemies take 25% more fire damage.","Tanks and bosses damage towers they pass; raiders damage relays. Repair Towers heal, and towers recover 25% HP after each wave."]);
    H("Difficulty");gTable(B,["Difficulty","Path","Special tiles","Depots"],Object.values(DIFF).map(d=>[d.n,d.n==="Easy"?"Curvier, longer":d.n==="Hard"?"Straighter, shorter":"Normal",d.spots===1?"Normal":d.spots>1?"More":"Fewer",d.n==="Easy"?"More":d.n==="Hard"?"Fewer":"Normal"]));
  }else if(page==="controls"){
    H("Mouse and keyboard");gTable(B,["Key","Action"],[["Click","Build on a free tile, or select a tower or relay"],["1 to 9","Pick a tower to build"],["R","Pick a relay"],["Space","Start the next wave"],["P","Pause or resume"],["F","Change speed (1x, 2x, 4x)"],["S","Toggle sell mode"],["N","Toggle network view"],["G","Open or close this guide"],["Esc","Clear the selection, or close this guide"],["Fullscreen button","Fill the screen (F11 works too)"]]);
    H("Touch");gList(B,["Pick a tower in the build bar at the bottom of the screen. Greyed-out towers need a blueprint first.","Tap a tile to preview the tower, its range and its supply links. Tap the same tile again, or press Place, to build it.","Tap a tower or relay to select it: its next upgrade and Sell appear above the build bar. Details opens everything over the board, and the same button (or Back to map) takes you back. The × button clears the selection.","The board scrolls sideways on narrow screens. Guide, My runs, Projects, Perks, Run info, Fullscreen and New run are under Menu."]);
  }
  B.scrollTop=0;}
function guideTabs(){const T=$("gTabs");T.innerHTML="";for(const[id,label]of GUIDE_PAGES){const b=gEl("button",null,label);b.setAttribute("role","tab");b.setAttribute("aria-selected",id===guidePage);b.dataset.p=id;
  b.onclick=()=>{guidePage=id;for(const x of T.children)x.setAttribute("aria-selected",x.dataset.p===id);guideBuild(id);};T.appendChild(b);}}
function openGuide(page){if(page)guidePage=page;guideReturn=document.activeElement;if(!paused&&sim.s.phase==="wave"){setPause(true);guidePaused=true;}
  guideTabs();guideBuild(guidePage);$("guide").hidden=false;try{$("gClose").focus();}catch(e){}}
function closeGuide(){$("guide").hidden=true;if(guidePaused){setPause(false);guidePaused=false;}try{guideReturn&&guideReturn.focus&&guideReturn.focus();}catch(e){}}
$("bGuide").onclick=()=>openGuide();$("bGuide2").onclick=()=>openGuide("play");$("gClose").onclick=closeGuide;
$("guide").addEventListener("click",e=>{if(e.target===$("guide"))closeGuide();});
window.SupplyLine={SIM_VERSION,checkReplay,recordOf,Sim,verifyReplay,TOWERS,UPG,RUPG,ENEMIES,PERKS,PROJECTS,FACTIONS,RULES,BOSSES,AFFIX,WEATHER,EVENTS,DIRECTOR,DIFF,costOf,upCost,relayCost,get current(){return sim;}}; // for bot authors: new SupplyLine.Sim(seed,{w,h,fac,diff,draft,dir}), then step(actions) and observe()
/* ===== RUN HISTORY, REPLAYS, SAVED MAPS AND LINKS (all work offline; the online layer adds accounts on top) ===== */
let RP=null; // replay being watched: {live, liveSpeed, rec, by, label, done}
const RUNS_KEY="supplyline-runs-v1",MAPS_KEY="supplyline-maps-v1";
function today(){const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
function lsGet(k,d){try{const v=JSON.parse(localStorage.getItem(k)||"null");return v==null?d:v;}catch(e){return d;}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true;}catch(e){return false;}}
function storeRuns(L){for(let n=L.length;n>=0;n--)if(lsSet(RUNS_KEY,L.slice(0,n)))return n;return 0;} // if storage is full, drop the oldest runs
const modeTxt=r=>(r.draft?"Draft":"All towers")+(r.dir?", director":"")+(r.daily?", daily":"");
function runEntry(sm){const s=sm.s,code=mapCodeOf(s);return{id:"L"+Date.now().toString(36)+Math.floor(Math.random()*46656).toString(36),at:new Date().toISOString(),v:SIM_VERSION,code,fac:s.fac,draft:s.draft,dir:s.dir,
  daily:sm._day&&code===dailyCode(sm._day)?sm._day:null,wave:s.wave,kills:s.stats.kills,bosses:s.stats.bosses||0,over:s.phase==="over",perks:[...new Set(s.perks)],rec:recordOf(sm)};}
function saveRun(sm){ // runs are kept when they end, or when a new run replaces one that reached wave 1
  if(!sm||sm._saved||sm._replay||sm.s.wave<1)return null;sm._saved=1;const e=runEntry(sm),L=lsGet(RUNS_KEY,[]);L.unshift(e);storeRuns(L.slice(0,40));
  if(typeof onlineSaveRun==="function")onlineSaveRun(e);return e;}
function runStats(L){if(!L.length)return null;let best=L[0];const byF={};let sum=0,bos=0;
  for(const r of L){if(r.wave>best.wave)best=r;sum+=r.wave;bos+=r.bosses||0;const f=byF[r.fac]||(byF[r.fac]={n:0,best:0,sum:0});f.n++;f.sum+=r.wave;f.best=Math.max(f.best,r.wave);}
  return{n:L.length,best,avg:sum/L.length,bos,byF};}
// Inside the Claude artifact viewer, files are saved through its downloads capability; everywhere else (GitHub Pages, a saved copy) a normal download link works
let DLS=null;try{if(window.claude&&typeof window.claude.use==="function")window.claude.use("downloads").then(d=>{DLS=d;},()=>{});}catch(e){}
function downloadRec(rec,name){if(DLS){DLS.save({filename:name,data:JSON.stringify(rec)}).then(()=>say("Replay saved."),e=>{const c=e&&e.code;if(c==="declined")return;say(c==="rate_limited"?"A save is already waiting for an answer.":"Couldn't save the replay here.");});return;}
  try{const b=new Blob([JSON.stringify(rec)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(b);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},800);}catch(e){say("Your browser blocked the download.");}}
const recName=(code,w)=>"supplyline-"+code+"-wave"+w+".json";
function statsBlock(B,st,title){B.appendChild(el("h3",null,title));
  if(!st){B.appendChild(el("p","muted","No runs yet. A run is saved when it ends, or when you start a new one after reaching wave 1."));return;}
  B.appendChild(el("p",null,st.n+" run"+(st.n===1?"":"s")+", average wave "+st.avg.toFixed(1)+", best wave "+st.best.wave+" (on "+st.best.code+" as "+FACTIONS[st.best.fac].n+"), "+st.bos+" boss"+(st.bos===1?"":"es")+" defeated."));
  gTable(B,["Faction","Runs","Best wave","Average"],Object.keys(st.byF).map(k=>[FACTIONS[k].n,st.byF[k].n,st.byF[k].best,(st.byF[k].sum/st.byF[k].n).toFixed(1)]));}
function btn(txt,fn,cls){const b=el("button",cls||null,txt);b.onclick=fn;return b;}
function renderRuns(){const B=$("rBody");B.innerHTML="";const L=lsGet(RUNS_KEY,[]);
  if(typeof onlineRunsSection==="function")onlineRunsSection(B,L);
  statsBlock(B,runStats(L),"On this device");
  if(L.length){const w=el("div","gwrap"),t=el("table","gtable rtable"),hd=el("tr");for(const x of["Date","Map","Faction","Mode","Wave",""])hd.appendChild(el("th",null,x));t.appendChild(hd);
    for(const r of L){const tr=el("tr");tr.appendChild(el("td",null,new Date(r.at).toLocaleDateString()));tr.appendChild(el("td",null,r.code));tr.appendChild(el("td",null,FACTIONS[r.fac]?FACTIONS[r.fac].n:r.fac));
      tr.appendChild(el("td",null,modeTxt(r)));tr.appendChild(el("td",null,r.wave+(r.over?"":" (ended early)")));const a=el("td"),d=el("div","acts");
      d.appendChild(btn("Watch",()=>{closePanel("runsM");startReplay(r.rec,"your run on "+r.code);}));d.appendChild(btn("Download",()=>downloadRec(r.rec,recName(r.code,r.wave))));
      d.appendChild(btn("Delete",()=>{storeRuns(lsGet(RUNS_KEY,[]).filter(x=>x.id!==r.id));renderRuns();}));a.appendChild(d);tr.appendChild(a);t.appendChild(tr);}
    w.appendChild(t);B.appendChild(w);}
  const row=el("p");row.appendChild(btn("Open a replay file",()=>$("rpFile").click()));B.appendChild(row);
  B.appendChild(el("p","small muted","Runs on this device are kept in this browser (the last 40). Download a run to keep it or send it to someone; anyone can open the file here with Open a replay file."));}
$("bRuns").onclick=()=>{renderRuns();openPanel("runsM");};$("rClose").onclick=()=>closePanel("runsM");
$("rpFile").onchange=e=>{const f=e.target.files&&e.target.files[0];if(!f)return;const rd=new FileReader();rd.onload=()=>{let rec=null;try{rec=JSON.parse(rd.result);}catch(x){}if(rec&&rec.rec)rec=rec.rec;
  closePanel("runsM");if(!rec||!startReplay(rec,"a replay file"))say(rec?msg:"That file isn't a Supply Line replay.");};rd.readAsText(f);e.target.value="";};
/* generic popups */
const panelState={};
function openPanel(id){const M=$(id);if(!M.hidden)return;panelState[id]={ret:document.activeElement,paused:false};if(!paused&&sim.s.phase==="wave"&&!RP){setPause(true);panelState[id].paused=true;}
  M.hidden=false;const b=M.querySelector(".mhead button");try{b&&b.focus({preventScroll:true});}catch(e){}}
function closePanel(id){const M=$(id);if(M.hidden)return;M.hidden=true;const st=panelState[id]||{};if(st.paused)setPause(false);try{st.ret&&st.ret.focus&&st.ret.focus();}catch(e){}}
for(const id of["runsM","lbM","authM"])$(id).addEventListener("click",e=>{if(e.target===$(id))closePanel(id);});
/* replay viewer: re-runs the recorded actions through the sim; planning time between waves is skipped */
function resetView(){moving=null;pending=[];shots=[];fx=[];leakT=-1e9;acc=0;sel=null;ghost=null;hover=null;for(const k in aimOf)delete aimOf[k];autoT=0;}
function startReplay(rec,label){
  if(!rec||!rec.opts||!Array.isArray(rec.log)){say("That isn't a Supply Line replay.");return false;}
  if(String(rec.v)!==SIM_VERSION){say("This replay was recorded on game version "+rec.v+", but this page runs version "+SIM_VERSION+". Open it on that version's page (v/"+rec.v+"/ on the game site).");return false;}
  const o=rec.opts;if(!FACTIONS[o.fac]||!DIFF[o.diff]||!Number.isInteger(o.w)||!Number.isInteger(o.h)||!Number.isInteger(o.seed)){say("That replay file is damaged.");return false;}
  closeStart();if(!RP)RP={live:sim,liveSpeed:speed};RP.rec=rec;RP.by=replayIndex(rec);RP.label=label||"a replay";RP.done=false;
  sim=new Sim(o.seed,{w:o.w,h:o.h,fac:o.fac,diff:o.diff,draft:!!o.draft,dir:!!o.dir});sim._replay=1;
  resetView();sizeBoard();setPause(false);if(speed<2)speed=2;$("bSpeed").innerHTML="Speed "+speed+"x<kbd>F</kbd>";updRpBar(true);
  say("Watching "+RP.label+". Planning time between waves is skipped.");return true;}
function stopReplay(quiet){if(!RP)return;sim=RP.live;speed=RP.liveSpeed;RP=null;resetView();sizeBoard();setPause(false);$("bSpeed").innerHTML="Speed "+speed+"x<kbd>F</kbd>";updRpBar(true);if(!quiet){if(sim===START.ph)openStart();else say("Back to your run.");}}
function rpStep(){const s=sim.s,end=RP.rec.ticks;if(s.phase==="over"||s.tick>=end){RP.done=true;return false;}
  if(s.phase==="build"&&!RP.by.has(s.tick)){let n=0;while(s.phase==="build"&&!RP.by.has(s.tick)&&s.tick<end&&n<100000){sim.step([]);n++;}if(s.tick>=end){RP.done=true;return false;}}
  sim.step(RP.by.get(s.tick)||[]);return true;}
let rpKey="";
function updRpBar(force){const B=$("rpBar");if(B.hidden===!RP||force)B.hidden=!RP;if(!RP)return;const s=sim.s,o=RP.rec.opts,
  t="Replay: "+RP.label+" · "+mapCodeOf(s)+" · "+FACTIONS[o.fac].n+" · wave "+s.wave+(RP.done?" · finished"+(s.phase==="over"?", the base fell on wave "+s.wave:""):"");
  setT("rpTxt",t);setT("rpPlay",paused?"Play":"Pause");setT("rpSpeed","Speed "+speed+"x");}
$("rpPlay").onclick=()=>setPause(!paused);
$("rpSpeed").onclick=()=>{speed={1:2,2:4,4:8,8:1}[speed]||1;$("bSpeed").innerHTML="Speed "+speed+"x<kbd>F</kbd>";};
$("rpRestart").onclick=()=>{if(RP)startReplay(RP.rec,RP.label);};
$("rpExit").onclick=()=>stopReplay();
$("rpNext").onclick=()=>{if(!RP||RP.done)return;const w0=sim.s.wave;let n=0;while(n<500000&&!(sim.s.wave>w0&&sim.s.phase==="wave")){if(!rpStep())break;n++;}shots=[];fx=[];sim.s.events=[];say("Skipped to wave "+sim.s.wave+".");};
$("bWatch").onclick=()=>startReplay(recordOf(sim),"your last run");
/* saved maps (this device; the online layer swaps in account storage when signed in) */
const MAPS={list:async()=>lsGet(MAPS_KEY,[]),add:async(code,name)=>{const L=lsGet(MAPS_KEY,[]).filter(m=>m.code!==code);L.unshift({code,name,at:new Date().toISOString()});lsSet(MAPS_KEY,L.slice(0,100));},
  remove:async code=>{lsSet(MAPS_KEY,lsGet(MAPS_KEY,[]).filter(m=>m.code!==code));},where:()=>"on this device"};
async function renderMaps(){const U=$("mapList");U.innerHTML="";let L=[];try{L=await MAPS.list();}catch(e){U.appendChild(el("li","muted","Couldn't load saved maps."));return;}
  if(!L.length){U.appendChild(el("li","muted","No saved maps "+MAPS.where()+" yet."));return;}
  for(const m of L){const li=el("li"),nm=el("span",null,(m.name?m.name+" · ":"")+m.code);nm.title=m.code;li.appendChild(nm);
    li.appendChild(btn("Play",()=>{$("code").value=m.code;loadCode();}));li.appendChild(btn("Remove",async()=>{await MAPS.remove(m.code);renderMaps();}));U.appendChild(li);}}
$("bSaveMap").onclick=async()=>{const code=$("code").value.trim()||mapCode();if(!/^\d+x\d+-[emh]-\d+$/.test(code)){say("Enter a map code like 20x12-m-123 first.");return;}
  try{await MAPS.add(code,$("smName").value.trim());$("smName").value="";say("Saved map "+code+" "+MAPS.where()+".");}catch(e){say("Couldn't save the map.");}renderMaps();};
const pageUrl=()=>location.href.split(/[?#]/)[0];
function copyText(v,done){const fb=()=>{try{const t=document.createElement("textarea");t.value=v;document.body.appendChild(t);t.select();document.execCommand("copy");t.remove();done();}catch(e){say("Copy this: "+v);}};
  try{navigator.clipboard.writeText(v).then(done,fb);}catch(e){fb();}}
$("bLink").onclick=()=>{const code=$("code").value.trim()||mapCode(),v=pageUrl()+"?map="+encodeURIComponent(code);copyText(v,()=>say("Link copied: "+v));};
const versionUrl=v=>pageUrl().replace(/[^/]*$/,"").replace(/v\/[^/]+\/$/,"")+"v/"+encodeURIComponent(v)+"/"; // the frozen page for an older game version
function applyUrl(){let q=null;try{q=new URLSearchParams(location.search);}catch(e){}const before=sim,C=window.SL_CONFIG;
  if(q&&q.get("map")){$("code").value=q.get("map");loadCode();}else if(q&&q.has("daily"))$("bDaily").click();
  else if(q&&q.get("replay")&&C&&C.supabaseUrl&&C.supabaseAnonKey)return; // the online layer opens the shared replay, or the start screen if it can't
  if(sim===before)openStart();}
// ---- start screen: today's challenge or a new run. It shows when the page opens and whenever you'd otherwise land on the unchosen placeholder run ----
const START={ph:null};
function fmtDay(ds){try{return new Date(ds+"T12:00:00Z").toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric",timeZone:"UTC"});}catch(e){return ds;}}
function miniMap(c,s){const C=colors(),cs=12,dpr=Math.min(3,window.devicePixelRatio||1);c.width=s.w*cs*dpr;c.height=s.h*cs*dpr;c.style.aspectRatio=s.w+" / "+s.h;
  const g=c.getContext("2d");g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle=C.line;g.fillRect(0,0,s.w*cs,s.h*cs);
  for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){g.fillStyle=C.cell;g.fillRect(x*cs+.5,y*cs+.5,cs-1,cs-1);}
  g.fillStyle=C.path;for(const p of s.path)g.fillRect(p[0]*cs,p[1]*cs,cs,cs);
  s.bog.forEach((b,i)=>{if(b){g.fillStyle="rgba(40,90,50,.45)";g.fillRect(s.path[i][0]*cs,s.path[i][1]*cs,cs,cs);}});
  g.font="700 8px system-ui,sans-serif";g.textAlign="center";g.textBaseline="middle";
  for(const t of s.terrain){g.globalAlpha=.45;g.fillStyle=t.k==="high"?C.muted:C.fire;g.fillRect(t.x*cs+1,t.y*cs+1,cs-2,cs-2);g.globalAlpha=.9;g.fillStyle=C.fg;g.fillText(t.k==="high"?"\u25B2":"$",t.x*cs+cs/2,t.y*cs+cs/2+.5);}g.globalAlpha=1;
  const sp=s.path[0],bs=s.path[s.path.length-1];g.strokeStyle=C.enemy;g.lineWidth=2;g.beginPath();g.arc(sp[0]*cs+cs/2,sp[1]*cs+cs/2,cs*.32,0,6.283);g.stroke();
  g.strokeStyle=C.fg;g.strokeRect(bs[0]*cs+2.5,bs[1]*cs+2.5,cs-5,cs-5);
  for(const d of s.depots){g.save();g.translate(d[0]*cs+cs/2,d[1]*cs+cs/2);depotArt(g,cs*.42,C);g.restore();}}
function renderStart(){const ds=today(),F=$("stFac");setT("stDay",fmtDay(ds));
  if(!F.options.length)F.innerHTML=$("fac").innerHTML;F.value=$("fac").value;
  let m=null;try{m=new Sim(dailySeed(ds),{w:20,h:12,fac:$("fac").value,diff:"m",draft:true,dir:false});}catch(e){}
  if(m){const s=m.s;miniMap($("stMap"),s);setT("stInfo","Enemies: "+s.efac.slice(0,2).map(f=>EFAC[f].n).join(" and ")+(s.efac[2]?", then "+EFAC[s.efac[2]].n+" from wave 6":"")+". "+s.nd+(s.nd===1?" depot":" depots")+", "+WEATHER[s.weather].n.toLowerCase()+".");}
  const mine=lsGet(RUNS_KEY,[]).filter(r=>r&&r.daily===ds&&r.v===SIM_VERSION).sort((a,b)=>b.wave-a.wave)[0];
  setT("stBest",mine?"Your best today: wave "+mine.wave+" as "+FACTIONS[mine.fac].n+".":"You haven't played today's map yet.");
  setT("stSet","Towers: "+($("tmode").value==="all"?"all (sandbox)":"draft")+" · Director: "+($("dir").checked?"on":"off")+". Change these in New run.");syncStartOnline();}
function syncStartOnline(){const a=$("bAcct"),st=$("stSign");st.hidden=a.hidden;st.textContent=(a.textContent||"").trim()||"Sign in";$("stBoard").hidden=$("bBoards").hidden;}
const anyModal=()=>[...document.querySelectorAll(".modal")].some(m=>!m.hidden); // offers behind a popup must not take the keyboard focus
function openStart(){if(RP)return;renderStart();$("startM").hidden=false;try{$("stDaily").focus({preventScroll:true});}catch(e){}}
function closeStart(){const M=$("startM");if(M)M.hidden=true;}
$("stFac").onchange=()=>{$("fac").value=$("stFac").value;savePrefs();renderStart();};
$("stDaily").onclick=()=>$("bDaily").click();
$("stNew").onclick=()=>openSetup(true);
$("stGuide").onclick=()=>openGuide();
$("stRuns").onclick=()=>$("bRuns").click();
$("stSign").onclick=()=>$("bAcct").click();
$("stBoard").onclick=()=>{try{ONLINE.boardTab="daily";}catch(e){}$("bBoards").click();};
try{const mo=new MutationObserver(()=>{if(!$("startM").hidden)syncStartOnline();});for(const id of["bAcct","bBoards"])mo.observe($(id),{attributes:true,childList:true,subtree:true,characterData:true});}catch(e){}
loadPrefs();
newRun((Math.random()*4294967296)>>>0);START.ph=sim;
applyUrl();
requestAnimationFrame(frame);
