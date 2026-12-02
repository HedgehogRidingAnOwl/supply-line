/* ===== ONLINE: sign-in, cloud runs, public replays, saved maps and leaderboards.
   Dormant until config.js sets window.SL_CONFIG with a Supabase project; guests and offline copies never touch it. ===== */
const ONLINE={cfg:null,sb:null,user:null,profile:null,ready:false,boardTab:"daily",boardF:null};
const SB_LIB="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js";
const MAPS_LOCAL={...MAPS};
const PROVIDERS={"custom:discord":"Discord",discord:"Discord",github:"GitHub",google:"Google"}; // custom:discord is Discord set up to share only an account ID (tools/setup-discord-login.js)
function onlineCfg(){const c=window.SL_CONFIG;return c&&c.supabaseUrl&&c.supabaseAnonKey?c:null;}
function loadScript(src){return new Promise((ok,bad)=>{const s=document.createElement("script");s.src=src;s.onload=ok;s.onerror=()=>bad(new Error("couldn't load "+src));document.head.appendChild(s);});}
const pubDefault=()=>lsGet("supplyline-public",ONLINE.cfg?ONLINE.cfg.publicByDefault!==false:true);
const userName=()=>ONLINE.profile&&ONLINE.profile.display_name||"Player"; // only the name the player chose; nothing is taken from the sign-in provider
const defaultName=n=>/^Player(-[0-9a-f]{4})?$/.test(n||"");
async function onlineInit(){
  ONLINE.cfg=onlineCfg();if(!ONLINE.cfg)return;
  $("bBoards").hidden=false;$("bAcct").hidden=false;updAcct();
  try{
    if(!(window.supabase&&window.supabase.createClient))await loadScript(SB_LIB);
    ONLINE.sb=window.supabase.createClient(ONLINE.cfg.supabaseUrl,ONLINE.cfg.supabaseAnonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    const {data}=await ONLINE.sb.auth.getSession();await setUser(data&&data.session?data.session.user:null);
    ONLINE.sb.auth.onAuthStateChange((ev,session)=>{setUser(session?session.user:null);});
    ONLINE.ready=true;updAcct();
    if(location.hash&&/access_token|error_description/.test(location.hash))try{history.replaceState(null,"",location.pathname+location.search);}catch(e){}
    let q=null;try{q=new URLSearchParams(location.search);}catch(e){}
    if(q&&q.get("replay"))openSharedReplay(q.get("replay"));
  }catch(e){console.warn("Supply Line online features unavailable:",e);ONLINE.sb=null;updAcct();say("Online features are unavailable right now. You can keep playing as a guest.");
    if(/[?&]replay=/.test(location.search)&&!RP&&typeof openStart==="function")openStart();}}
async function setUser(u){const was=ONLINE.user&&ONLINE.user.id;ONLINE.user=u||null;
  if((u&&u.id)===was)return;ONLINE.profile=null;
  if(u){Object.assign(MAPS,{list:acctMaps.list,add:acctMaps.add,remove:acctMaps.remove,where:()=>"in your account"});
    try{const {data}=await ONLINE.sb.from("profiles").select("display_name").eq("id",u.id).single();ONLINE.profile=data||null;}catch(e){}
    if(defaultName(userName()))say("Signed in. Pick the name shown on leaderboards: click "+userName()+" at the top.");}
  else Object.assign(MAPS,MAPS_LOCAL);
  updAcct();}
function updAcct(){const b=$("bAcct");if(!ONLINE.cfg){b.hidden=true;return;}b.hidden=false;
  const t=ONLINE.user?userName().slice(0,18):"Sign in";if(b.textContent!==t)b.textContent=t;b.title=ONLINE.user?"Signed in as "+userName():"Sign in to save runs to your account";}
/* account storage for saved maps */
const acctMaps={
  list:async()=>{const {data,error}=await ONLINE.sb.from("saved_maps").select("code,name,created_at").eq("user_id",ONLINE.user.id).order("created_at",{ascending:false});if(error)throw error;return data||[];},
  add:async(code,name)=>{const {error}=await ONLINE.sb.from("saved_maps").upsert({user_id:ONLINE.user.id,code,name:name||""},{onConflict:"user_id,code"});if(error)throw error;},
  remove:async code=>{const {error}=await ONLINE.sb.from("saved_maps").delete().eq("user_id",ONLINE.user.id).eq("code",code);if(error)throw error;}};
/* sign-in popup */
function renderAuth(){const B=$("aBody");B.innerHTML="";
  if(!ONLINE.sb){setT("aTitle","Sign in");B.appendChild(el("p",null,"Online features couldn't load. You can keep playing as a guest; your runs stay in this browser."));return;}
  if(ONLINE.user){setT("aTitle","Your account");B.appendChild(el("p",null,"Signed in as "+userName()+". Your runs are saved to your account and checked for the leaderboards."+(defaultName(userName())?" Pick a name below; it's the only name Supply Line shows.":"")));
    const row=el("div","code"),inp=el("input");inp.id="dispName";inp.maxLength=24;inp.value=userName();inp.setAttribute("aria-label","Display name");row.appendChild(inp);
    row.appendChild(btn("Save name",async()=>{const v=inp.value.trim().slice(0,24);if(!v)return;const {error}=await ONLINE.sb.from("profiles").update({display_name:v}).eq("id",ONLINE.user.id);
      if(error){say("Couldn't save the name.");return;}ONLINE.profile={...(ONLINE.profile||{}),display_name:v};updAcct();say("Display name saved.");renderAuth();}));
    B.appendChild(el("p","small muted","Display name shown on leaderboards:"));B.appendChild(row);B.appendChild(el("p"));
    B.appendChild(btn("Sign out",async()=>{await ONLINE.sb.auth.signOut();await setUser(null);closePanel("authM");say("Signed out. You're playing as a guest.");}));return;}
  setT("aTitle","Sign in");
  B.appendChild(el("p",null,"Sign in to keep your run history and stats in your account, share replays, and show up on the leaderboards. Guests can play everything; their runs stay in this browser."));
  const PV=ONLINE.cfg.providers||["custom:discord"];for(const p of PV)if(PROVIDERS[p])B.appendChild(btn("Continue with "+PROVIDERS[p],()=>signIn(p),"primary"));
  if(PV.includes("custom:discord"))B.appendChild(el("p","small muted","Discord only tells Supply Line your account's ID number: not your email, username or picture. You choose the name shown on leaderboards."));
  B.appendChild(btn("Keep playing as a guest",()=>closePanel("authM")));
  B.appendChild(el("p","small muted","Signing in leaves this page for a moment; your current run is saved to My runs first. Replays of your runs are "+(pubDefault()?"public":"private")+" by default; change that in My runs."));}
async function signIn(provider){if(sim&&!RP)saveRun(sim);
  const {error}=await ONLINE.sb.auth.signInWithOAuth({provider,options:{redirectTo:pageUrl()}});if(error)say("Couldn't start sign-in: "+error.message);}
$("bAcct").onclick=()=>{renderAuth();openPanel("authM");};$("aClose").onclick=()=>closePanel("authM");
/* uploading runs */
async function uploadEntry(e){const row={sim_version:String(e.v),map_code:e.code,fac:e.fac,draft:e.draft,dir:e.dir,daily:e.daily||null,claimed_wave:e.wave,kills:e.kills,bosses:e.bosses,finished:!!e.over,replay:e.rec,public:!!pubDefault()};
  const {data,error}=await ONLINE.sb.from("runs").insert(row).select("id").single();if(error)throw error;
  const L=lsGet(RUNS_KEY,[]);const x=L.find(r=>r.id===e.id);if(x){x.sid=data.id;storeRuns(L);}return data.id;}
function onlineSaveRun(e){if(!ONLINE.sb||!ONLINE.user)return;
  uploadEntry(e).then(()=>{say((msg?msg+" ":"")+"Saved to your account; it joins the leaderboards once it's checked.");},err=>{console.warn(err);say((msg?msg+" ":"")+"Couldn't upload this run; it's still in My runs on this device.");});}
/* My runs: account section */
function chip(st){return el("span","chip"+(st==="verified"?" ok":st==="rejected"?" no":""),st==="verified"?"checked":st==="rejected"?"failed check":"waiting for check");}
function onlineRunsSection(B,local){if(!ONLINE.cfg)return;
  if(!ONLINE.sb){B.appendChild(el("p","muted","Online features are unavailable right now."));return;}
  if(!ONLINE.user){const p=el("p",null,"Sign in to keep your runs in your account and on the leaderboards. ");p.appendChild(btn("Sign in",()=>{closePanel("runsM");renderAuth();openPanel("authM");}));B.appendChild(p);return;}
  const box=el("div");box.appendChild(el("p","muted","Loading your account runs…"));B.appendChild(box);
  const pend=local.filter(r=>!r.sid&&String(r.v)===SIM_VERSION);
  ONLINE.sb.from("runs").select("id,created_at,map_code,fac,draft,dir,daily,claimed_wave,wave,kills,bosses,finished,status,public,reason").eq("user_id",ONLINE.user.id).order("created_at",{ascending:false}).limit(200).then(({data,error})=>{
    box.innerHTML="";if(error){box.appendChild(el("p","muted","Couldn't load your account runs."));return;}
    const rows=(data||[]).map(r=>({id:r.id,at:r.created_at,code:r.map_code,fac:r.fac,draft:r.draft,dir:r.dir,daily:r.daily,wave:r.status==="verified"?r.wave:r.claimed_wave,bosses:r.bosses||0,over:r.finished,status:r.status,public:r.public,reason:r.reason}));
    statsBlock(box,runStats(rows),"Your account ("+userName()+")");
    const prefRow=el("label","chk"),cb=el("input");cb.type="checkbox";cb.id="pubPref";cb.checked=!!pubDefault();cb.onchange=()=>lsSet("supplyline-public",cb.checked);prefRow.appendChild(cb);prefRow.appendChild(document.createTextNode(" Make replays of my new runs public"));box.appendChild(prefRow);
    if(pend.length){const p=el("p");p.appendChild(btn("Upload "+pend.length+" run"+(pend.length===1?"":"s")+" from this device",async ev=>{ev.target.disabled=true;let n=0;for(const e of pend){try{await uploadEntry(e);n++;}catch(x){}}say("Uploaded "+n+" run"+(n===1?"":"s")+".");renderRuns();},"upl"));box.appendChild(p);}
    if(rows.length){const w=el("div","gwrap"),t=el("table","gtable rtable acct"),hd=el("tr");for(const x of["Date","Map","Faction","Mode","Wave","Status","Public",""])hd.appendChild(el("th",null,x));t.appendChild(hd);
      for(const r of rows){const tr=el("tr");tr.appendChild(el("td",null,new Date(r.at).toLocaleDateString()));tr.appendChild(el("td",null,r.code));tr.appendChild(el("td",null,FACTIONS[r.fac]?FACTIONS[r.fac].n:r.fac));tr.appendChild(el("td",null,modeTxt(r)));
        tr.appendChild(el("td",null,r.wave+(r.over?"":" (ended early)")));const sc=el("td");sc.appendChild(chip(r.status));if(r.status==="rejected"&&r.reason){sc.title=r.reason;sc.appendChild(el("div","why",r.reason.length>90?r.reason.slice(0,88)+"…":r.reason));}tr.appendChild(sc);
        const pc=el("td"),pb=el("input");pb.type="checkbox";pb.checked=!!r.public;pb.setAttribute("aria-label","Public replay");pb.onchange=async()=>{const {error}=await ONLINE.sb.from("runs").update({public:pb.checked}).eq("id",r.id);if(error){pb.checked=!pb.checked;say("Couldn't change that.");}else r.public=pb.checked;};pc.appendChild(pb);tr.appendChild(pc);
        const a=el("td"),d=el("div","acts");d.appendChild(btn("Watch",()=>{closePanel("runsM");watchServerRun(r.id,"your run on "+r.code);}));
        d.appendChild(btn("Copy link",()=>{if(!r.public){say("Tick Public first so others can open the link.");return;}const v=pageUrl()+"?replay="+r.id;copyText(v,()=>say("Replay link copied: "+v));}));
        d.appendChild(btn("Delete",async()=>{const {error}=await ONLINE.sb.from("runs").delete().eq("id",r.id);if(error)say("Couldn't delete that run.");renderRuns();}));a.appendChild(d);tr.appendChild(a);t.appendChild(tr);}
      w.appendChild(t);box.appendChild(w);}
    else box.appendChild(el("p","muted","No runs in your account yet. Runs upload automatically while you're signed in."));});}
async function watchServerRun(id,label){if(!ONLINE.sb)return false;const {data,error}=await ONLINE.sb.from("runs").select("replay,map_code,profiles(display_name)").eq("id",id).single();
  if(error||!data){say("That replay isn't public, or it no longer exists.");return false;}
  const v=data.replay&&String(data.replay.v);if(v&&v!==SIM_VERSION&&/^[0-9A-Za-z._-]{1,20}$/.test(v)){say("Opening this replay on the game version it was recorded on…");location.href=versionUrl(v)+"?replay="+id;return true;}
  return startReplay(data.replay,label||("a run by "+(data.profiles&&data.profiles.display_name||"a player")+" on "+data.map_code));}
async function openSharedReplay(id){let ok=false;if(!/^\d+$/.test(id))say("That replay link isn't valid.");else{try{ok=await watchServerRun(+id);}catch(e){}}if(!ok&&typeof openStart==="function")openStart();}
/* leaderboards */
function boardFilters(){const live=RP?RP.live:sim;return ONLINE.boardF||(ONLINE.boardF={draft:live.s.draft,dir:live.s.dir,fac:""});}
async function fetchBoard(f){let q=ONLINE.sb.from("board").select("id,user_id,display_name,fac,draft,dir,wave,kills,public,created_at,map_code,daily").eq("sim_version",SIM_VERSION).eq("draft",f.draft).eq("dir",f.dir);
  q=f.daily?q.eq("daily",f.daily):q.eq("map_code",f.code);if(f.fac)q=q.eq("fac",f.fac);
  const {data,error}=await q.order("wave",{ascending:false}).order("kills",{ascending:false}).order("created_at",{ascending:true}).limit(300);if(error)throw error;
  const seen=new Set(),out=[];for(const r of data||[]){if(seen.has(r.user_id))continue;seen.add(r.user_id);out.push(r);if(out.length>=50)break;}return out;} // best run per player
function renderBoards(){const B=$("lBody");B.innerHTML="";const f=boardFilters(),live=RP?RP.live:sim,code=mapCodeOf(live.s),day=today();
  const tabs=el("div","lbtabs");for(const[id,label]of[["daily","Today's map"],["map","This map ("+code+")"]]){const b=btn(label,()=>{ONLINE.boardTab=id;renderBoards();});b.setAttribute("aria-selected",ONLINE.boardTab===id);tabs.appendChild(b);}B.appendChild(tabs);
  const fl=el("div","lbf"),sel=(lab,opts,val,on)=>{const l=el("label",null,lab+" "),s=el("select");for(const[v,t]of opts){const o=el("option",null,t);o.value=v;s.appendChild(o);}s.value=val;s.onchange=()=>{on(s.value);renderBoards();};l.appendChild(s);fl.appendChild(l);};
  sel("Towers",[["1","Draft"],["0","All towers"]],f.draft?"1":"0",v=>f.draft=v==="1");sel("Director",[["1","On"],["0","Off"]],f.dir?"1":"0",v=>f.dir=v==="1");
  sel("Faction",[["","Any"]].concat(Object.keys(FACTIONS).map(k=>[k,FACTIONS[k].n])),f.fac,v=>f.fac=v);B.appendChild(fl);
  const isDaily=ONLINE.boardTab==="daily";
  B.appendChild(el("p","small muted",isDaily?"Today's map ("+dailyCode(day)+", "+day+"): best checked run per player. Everyone gets the same map today, so watch a public replay to see how others tackled it.":"Best checked run per player on "+code+". Share this map with Copy link in the New run window."));
  const go=el("p");go.appendChild(btn(isDaily?"Play today's map":"Play this map again",()=>{closePanel("lbM");if(isDaily)$("bDaily").click();else{$("code").value=code;loadCode();}}));B.appendChild(go);
  const box=el("div");box.appendChild(el("p","muted","Loading…"));B.appendChild(box);
  if(!ONLINE.sb){box.innerHTML="";box.appendChild(el("p","muted","Leaderboards are unavailable right now."));return;}
  fetchBoard({...f,daily:isDaily?day:null,code}).then(rows=>{box.innerHTML="";
    if(!rows.length){box.appendChild(el("p","muted","No checked runs here yet. Runs from signed-in players appear a few minutes after they end."));return;}
    const w=el("div","gwrap"),t=el("table","gtable rtable board"),hd=el("tr");for(const x of["#","Player","Faction","Wave","Kills","Date",""])hd.appendChild(el("th",null,x));t.appendChild(hd);
    rows.forEach((r,i)=>{const tr=el("tr");if(ONLINE.user&&r.user_id===ONLINE.user.id)tr.style.fontWeight="600";for(const x of[i+1,r.display_name||"Player",FACTIONS[r.fac]?FACTIONS[r.fac].n:r.fac,r.wave,r.kills,new Date(r.created_at).toLocaleDateString()])tr.appendChild(el("td",null,String(x)));
      const a=el("td");if(r.public)a.appendChild(btn("Watch",()=>{closePanel("lbM");watchServerRun(r.id,"#"+(i+1)+" "+(r.display_name||"Player")+" on "+r.map_code);}));else a.appendChild(el("span","small muted","private"));tr.appendChild(a);t.appendChild(tr);});
    w.appendChild(t);box.appendChild(w);}).catch(e=>{console.warn(e);box.innerHTML="";box.appendChild(el("p","muted","Couldn't load the leaderboard."));});}
$("bBoards").onclick=()=>{renderBoards();openPanel("lbM");};$("lClose").onclick=()=>closePanel("lbM");
onlineInit();
