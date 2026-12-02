#!/usr/bin/env node
/* JSON-lines interface to the Supply Line simulation, so a bot in any language can play by talking to this process.
   Start:   node tools/sim-cli.js [--sim sim/sim-v1.js]      (defaults to the newest sim/sim-v*.js)
   Protocol: write one JSON command per line to stdin; each command gets exactly one JSON line back on stdout.
   See BOTS.md for the commands, the actions and the state. */
const fs=require('fs'),path=require('path'),readline=require('readline');
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i>0?process.argv[i+1]:d;};
function newestSim(){const dir=path.join(__dirname,'..','sim'),f=fs.readdirSync(dir).filter(x=>/^sim-v.+\.js$/.test(x))
  .sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));if(!f.length)throw new Error('no sim/sim-v*.js found; run node tools/build.js');return path.join(dir,f[f.length-1]);}
const S=require(path.resolve(arg('sim',newestSim())));
let game=null,rejects=[];
const need=()=>{if(!game)throw new Error('start a game first with {"cmd":"new"}');};
const brief=()=>{const s=game.s;return{tick:s.tick,phase:s.phase,wave:s.wave,cash:s.cash,hp:s.hp,offer:s.offer,rr:s.rr||0,event:s.event,avail:s.avail,res:s.res,next:s.next,
  weather:s.weather,bossNext:s.bossNext,director:s.dirC,towers:s.towers.length,relays:s.relays.length,enemies:s.enemies.length,rejects:rejects.splice(0)};};
const stepOnce=a=>{game.step(a||[]);for(const e of game.s.events)if(e.k==='reject')rejects.push(e.why);};
const out=(full)=>({ok:true,state:full?game.observe():brief()});
const H={
  new:c=>{game=new S.Sim((c.seed>>>0)||0,{w:c.w||20,h:c.h||12,fac:c.fac||'standard',diff:c.diff||'m',draft:c.draft!==false,dir:!!c.dir});rejects=[];
    return{ok:true,version:S.SIM_VERSION,code:S.mapCodeOf(game.s),state:game.observe()};},
  daily:c=>H.new({...c,seed:S.dailySeed(c.day),w:20,h:12,diff:'m'}),
  step:c=>{need();const n=Math.max(1,Math.min(1e6,c.ticks|0||1));stepOnce(c.actions);for(let i=1;i<n&&game.s.phase!=='over';i++)stepOnce();return out(c.full);},
  act:c=>{need();game.act(c.actions||[]);for(const e of game.s.events)if(e.k==='reject')rejects.push(e.why);return out(c.full);},
  until:c=>{need();const want=c.phase||'build',max=Math.min(5e6,c.max||200000);let n=0;if(c.actions)stepOnce(c.actions),n++;
    while(game.s.phase!==want&&game.s.phase!=='over'&&n<max){stepOnce();n++;}return{...out(c.full),ticks:n};},
  observe:()=>{need();return{ok:true,state:game.observe()};},
  replay:()=>{need();return{ok:true,replay:S.recordOf(game)};},
  check:c=>{const r=S.checkReplay(c.replay);delete r.sim;return{ok:true,result:r};},
  tables:()=>({ok:true,version:S.SIM_VERSION,towers:S.TOWERS,upgrades:S.UPG,relayUpgrades:S.RUPG,projects:S.PROJECTS,enemies:S.ENEMIES,factions:S.FACTIONS,perks:Object.fromEntries(Object.entries(S.PERKS).map(([k,p])=>[k,{n:p.n,cat:p.cat,d:p.d}])),
    bosses:S.BOSSES,affixes:S.AFFIX,weather:S.WEATHER,events:S.EVENTS,director:S.DIRECTOR}),
  quit:()=>{process.exit(0);}};
const rl=readline.createInterface({input:process.stdin});
rl.on('line',line=>{if(!line.trim())return;let r;
  try{const c=JSON.parse(line),h=H[c.cmd];r=h?h(c):{ok:false,error:'unknown command '+c.cmd+'; try new, daily, step, act, until, observe, replay, check, tables, quit'};}
  catch(e){r={ok:false,error:String(e&&e.message||e)};}
  process.stdout.write(JSON.stringify(r)+'\n');});
