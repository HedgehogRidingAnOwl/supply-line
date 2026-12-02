/* ===== CORE: no DOM, integer maths, seeded RNG. Same seed + same actions = same run. ===== */
const SIM_VERSION="6"; // bump whenever a change alters how runs play out; replays and leaderboards are kept per version
const W=20,H=12,CELL=40,TICK_MS=1000/30;
const RELAY=15,LINK2=13,CLINK2=17,FLOW=3,POOL=90,REFCAP=60,REFFLOW=1; // link range is about 3.6 tiles (a Conduit's about 4.1); a depot makes 3 supply per tick and stores 90, a refinery 1 and 60
const GLYPH={kinetic:"K",fire:"F",shock:"S",acid:"A"};
const TOWERS={ // base stats: range in milli-tiles, cd in ticks (30 per second), draw = ammo per shot
  autogun:{name:"Autogun",glyph:"K",cost:50,range:3000,cd:8,dmg:6,draw:4,type:"kinetic",desc:"Cheap, reliable kinetic gun; uses a lot of ammo"},
  flame:{name:"Flame Projector",glyph:"F",cost:70,range:2000,cd:5,dmg:5,draw:2,type:"fire",desc:"Short-range fire stream"},
  arc:{name:"Arc Coil",glyph:"S",cost:90,range:2500,cd:10,dmg:9,draw:3,type:"shock",desc:"Mid-range shock bolts"},
  acid:{name:"Acid Sprayer",glyph:"A",cost:70,range:2500,cd:8,dmg:7,draw:4,type:"acid",desc:"Acid that corrodes enemies, so they take more shock damage"},
  repair:{name:"Repair Tower",glyph:"+",cost:70,range:2000,cd:30,dmg:0,draw:2,heal:6,type:"repair",desc:"Heals towers and relays within 2 tiles"},
  mortar:{name:"Mortar",glyph:"M",cost:110,range:5000,minr:1500,cd:45,dmg:14,draw:6,aoe:1210000,splash:1,type:"kinetic",desc:"Long-range kinetic splash; cannot hit enemies within 1.5 tiles"},
  beacon:{name:"Support Beacon",glyph:"*",cost:80,range:2500,cd:30,dmg:0,draw:1,sup:1,buff:.85,drawm:1,type:"support",desc:"Towers within 2.5 tiles fire 15% faster while it has supply"},
  rig:{name:"Salvage Rig",glyph:"$",cost:90,range:2500,cd:30,dmg:0,draw:1,sup:1,inc:10,type:"support",desc:"+10 cash per wave while powered; max 2, each extra costs 50% more"},
  decoy:{name:"Decoy Emitter",glyph:"D",cost:45,range:3000,cd:15,dmg:0,draw:1,decoy:1,fake:20,type:"support",desc:"Harmless pulses that count as a damage type you pick, steering enemy adaptation"}
};

function rnd(s){ // mulberry32, state kept in s.rs so the whole state stays plain JSON
  s.rs=(s.rs+0x6D2B79F5)|0;
  let t=Math.imul(s.rs^(s.rs>>>15),1|s.rs);
  t=(t+Math.imul(t^(t>>>7),61|t))^t;
  return((t^(t>>>14))>>>0)/4294967296;
}
const rint=(s,n)=>Math.floor(rnd(s)*n);
// What the run offers you between waves (perks, blueprints, events, the black market's pick) comes from its own stream, fixed by the map and the wave.
// It never touches s.rs, so the same map, faction and picks always bring the same offers, whatever you build and whether the director is on.
function seeded(s,tag){const k=s.w+"x"+s.h+"-"+s.diff+"-"+(s.seed>>>0)+"/"+tag+"/"+s.wave;let h=0x811c9dc5;for(let i=0;i<k.length;i++){h^=k.charCodeAt(i);h=Math.imul(h,16777619);}
  const st={rs:h|0};return n=>Math.floor(rnd(st)*n);}

const DIFF={ // difficulty shapes the map only: path waypoints (curvier = more time to shoot) and how many special terrain spots appear
  e:{n:"Easy",wp:n=>Math.min(12,Math.ceil(n*1.6)),len:1,spots:1.5,dep:(w,h)=>Math.min(4,1+Math.round(w*h/200))},
  m:{n:"Medium",wp:n=>n,len:1,spots:1,dep:(w,h)=>Math.min(3,Math.max(1,Math.round(w*h/240)))},
  h:{n:"Hard",wp:n=>Math.max(1,Math.floor(n*0.4)),len:0.6,spots:0.5,dep:(w,h)=>Math.min(2,Math.max(1,Math.round(w*h/480)))}};
function genPath(s){ // random edge to random edge: BFS legs through spread-out waypoints, keeping a 1-tile gap so the path never touches itself
  const W=s.w,H=s.h,K=(x,y)=>y*W+x,DIRS=[[1,0],[0,1],[-1,0],[0,-1]];
  const edge=()=>{const k=rint(s,4);return k===0?[0,1+rint(s,H-2)]:k===1?[W-1,1+rint(s,H-2)]:k===2?[1+rint(s,W-2),0]:[1+rint(s,W-2),H-1];};
  for(let att=0;att<80;att++){
    const A=edge(),B=edge();
    if(Math.abs(A[0]-B[0])+Math.abs(A[1]-B[1])<(W+H)/2)continue;
    const wp=[],order=[],cur=A.slice(),n=DIFF[s.diff].wp(Math.min(8,Math.max(2,Math.floor(W*H/60))));
    for(let i=0;i<n;i++)wp.push([1+rint(s,W-2),1+rint(s,H-2)]);
    while(wp.length){let bi=0,bd=1e9;wp.forEach((z,i)=>{const d=Math.abs(z[0]-cur[0])+Math.abs(z[1]-cur[1]);if(d<bd){bd=d;bi=i;}});cur[0]=wp[bi][0];cur[1]=wp[bi][1];order.push(wp.splice(bi,1)[0]);}
    order.push(B);
    const p=[A],bl=new Set();let ok=true;
    const ban=c=>{bl.add(K(c[0],c[1]));for(const d of DIRS){const x=c[0]+d[0],y=c[1]+d[1];if(x>=0&&y>=0&&x<W&&y<H)bl.add(K(x,y));}};
    for(let wi=0;wi<order.length&&ok;wi++){
      const t=order[wi],last=wi===order.length-1,c=p[p.length-1],ck=K(c[0],c[1]),tk=K(t[0],t[1]);
      if(ck===tk||(bl.has(tk)&&!last))continue;
      const par=new Int32Array(W*H).fill(-2),q=[ck],r=rint(s,4);par[ck]=-1;
      let found=false;
      for(let qi=0;qi<q.length&&!found;qi++){
        const cx=q[qi]%W,cy=(q[qi]/W)|0;
        for(let j=0;j<4&&!found;j++){
          const d=DIRS[(j+r)%4],nx=cx+d[0],ny=cy+d[1];
          if(nx<0||ny<0||nx>=W||ny>=H)continue;
          const nk=K(nx,ny);
          if(par[nk]!==-2||bl.has(nk))continue;
          par[nk]=q[qi];q.push(nk);
          if(nk===tk)found=true;
        }
      }
      if(!found){if(last)ok=false;continue;}
      const seg=[];for(let k=tk;k!==ck;k=par[k])seg.push([k%W,(k/W)|0]);
      for(let i=seg.length-1;i>=0;i--){p.push(seg[i]);ban(p[p.length-2]);}
    }
    if(ok&&p.length>=Math.floor((W+H)*DIFF[s.diff].len))return p;
  }
  return genSimple(s);
}

function genSimple(s){ // fallback: left edge to right edge; x only ever increases, so it never crosses itself
  const W=s.w,H=s.h;let x=0,y=1+rint(s,H-2);
  const p=[[x,y]];
  while(x<W-1){
    const run=2+rint(s,3);
    for(let i=0;i<run&&x<W-1;i++){x++;p.push([x,y]);}
    if(x>=W-1)break;
    const dir=rint(s,2)?1:-1,len=2+rint(s,4);
    for(let i=0;i<len;i++){const ny=y+dir;if(ny<1||ny>=H-1)break;y=ny;p.push([x,y]);}
  }
  return p;
}

function posOf(s,e){ // enemy position in milli-cells along the path
  const i=Math.min((e.pos/1000)|0,s.path.length-2),f=e.pos-i*1000,a=s.path[i],b=s.path[i+1];
  return[a[0]*1000+(b[0]-a[0])*f,a[1]*1000+(b[1]-a[1])*f];
}

const ENEMIES={grunt:{hp:1,spd:1,armor:0,r:.24,reward:4},swarmer:{hp:.5,spd:1.6,armor:0,r:.16,reward:2,g:"w"},tank:{hp:3,spd:.6,armor:3,r:.34,atk:2,reward:9,g:"T"},raider:{hp:1.5,spd:1.2,armor:0,r:.24,raid:3,reward:6,g:"R"},
  splitter:{hp:1.6,spd:.8,armor:1,r:.28,reward:5,split:3},mender:{hp:1.2,spd:.9,armor:0,r:.24,reward:7,heal:1},bulwark:{hp:2,spd:.75,armor:2,r:.3,reward:9,guard:1},
  blinker:{hp:.9,spd:1,armor:0,r:.22,reward:6,blink:1},leech:{hp:1.1,spd:1.1,armor:1,r:.24,reward:7,drain:1},
  sapper:{hp:1.2,spd:1.1,armor:1,r:.22,reward:5,sap:1},
  warlord:{hp:5,spd:.7,armor:3,r:.32,reward:16,aura:"armor",g:"W"},herald:{hp:3.5,spd:1,armor:1,r:.28,reward:12,aura:"haste",g:"H"},behemoth:{hp:8,spd:.45,armor:5,r:.4,atk:4,reward:22,g:"M"},
  bombardier:{hp:1.4,spd:.8,armor:1,r:.26,reward:8,lob:2,g:"O"}, // every run from wave 9: lobs a light shell at the farthest tower within 3 tiles, so back rows take hits too // the Vanguard, from wave 18 (behemoths from 22): auras give enemies within 1.5 tiles +3 armor (warlord) or +25% speed (herald)
  boss:{hp:15,spd:.5,armor:5,r:.44,atk:6,leak:5,reward:40,g:"B"}};
const UPG={ // each branch has 4 tiers, each much pricier than the last; tier n applies the overrides of tiers 1..n in order
  autogun:{A:[{n:"Suppressor",cost:40,d:"fast shots that slow enemies",m:{cd:4,dmg:6,slow:45}},{n:"Shredder",cost:110,d:"even faster fire and a stronger slow",m:{cd:3,dmg:8,slow:60}},{n:"Minigun",cost:275,d:"a hail of bullets at longer range that shred 1 armor per hit; slowed enemies crawl",m:{cd:2,dmg:9,slow:75,range:3500,strip:1}},{n:"Bullet Storm",cost:715,d:"heavier rounds at longer range that shred 2 armor per hit",m:{dmg:13,range:4000,strip:2}}],
           B:[{n:"Slugger",cost:40,d:"slow, heavy shots that ignore armor",m:{cd:18,dmg:16,pierce:1}},{n:"Cannon",cost:110,d:"much heavier armor-piercing shells",m:{cd:16,dmg:26}},{n:"Railgun",cost:275,d:"devastating long-range armor-piercing slugs",m:{cd:14,dmg:40,range:4200}},{n:"Mass Driver",cost:715,d:"colossal slugs at extreme range",m:{cd:13,dmg:78,range:5500}}]},
  flame:{A:[{n:"Napalm",cost:55,d:"burning splash on groups",m:{dmg:5,aoe:1210000,dotD:3,dotT:90}},{n:"Firestorm",cost:150,d:"a wider splash that burns longer",m:{dmg:6,aoe:1690000,dotD:4,dotT:100}},{n:"Inferno",cost:375,d:"a huge firestorm with longer reach",m:{dmg:8,aoe:2250000,dotD:5,dotT:120,range:2500}},{n:"Hellfire",cost:975,d:"an enormous firestorm that burns far longer",m:{dmg:12,aoe:3240000,dotD:8,dotT:150,range:3000}}],
         B:[{n:"Torch",cost:55,d:"strong single-target burn, uses little ammo",m:{dmg:11,draw:1}},{n:"Blowtorch",cost:150,d:"a hotter, faster burn",m:{dmg:17,cd:4}},{n:"Plasma Cutter",cost:375,d:"cuts through armor and reaches further",m:{dmg:26,cd:4,range:2600,pierce:1}},{n:"Fusion Lance",cost:975,d:"a searing armor-piercing beam with more reach",m:{dmg:44,cd:3,range:3200}}]},
  arc:{A:[{n:"Storm Web",cost:60,d:"chains to 3 more enemies",m:{dmg:8,chain:3}},{n:"Tesla Net",cost:170,d:"chains to 5 more enemies",m:{dmg:10,chain:5}},{n:"Thunderhead",cost:410,d:"chains to 7 more enemies at longer range",m:{dmg:13,chain:7,range:3200}},{n:"Tempest",cost:1065,d:"faster bolts that chain to 10 more enemies",m:{dmg:20,chain:10,cd:8,range:3800}}],
       B:[{n:"Capacitor",cost:60,d:"huge slow bolt, double ammo buffer",m:{cd:30,dmg:33,buf:8}},{n:"Overcharger",cost:170,d:"bigger bolts, a little faster",m:{cd:28,dmg:54}},{n:"Lightning Rod",cost:410,d:"colossal long-range bolts",m:{cd:26,dmg:85,range:3500}},{n:"Sky Hammer",cost:1065,d:"titanic bolts that also arc to 2 nearby enemies",m:{cd:24,dmg:150,range:4200,chain:2}}]},
  repair:{A:[{n:"Field Medic",cost:50,d:"strong heals in a small radius, also heals itself",m:{heal:14,cd:24,range:1500,self:1}},{n:"Trauma Team",cost:135,d:"bigger, faster heals",m:{heal:22,cd:22}},{n:"Miracle Worker",cost:340,d:"huge heals with a little more reach",m:{heal:32,cd:20,range:1800}},{n:"Lifeline",cost:885,d:"massive heals over a wider radius",m:{heal:55,cd:16,range:2200}}],
          B:[{n:"Bastion",cost:50,d:"light heals in a wide radius; structures in range take 40% less damage",m:{heal:3,cd:15,range:3000,dr:.6}},{n:"Fortress",cost:135,d:"structures in range take 50% less damage",m:{heal:4,dr:.5}},{n:"Citadel",cost:340,d:"structures in range take 60% less damage, wider area",m:{heal:5,dr:.4,range:3500}},{n:"Aegis",cost:885,d:"structures in range take 65% less damage, wider area",m:{heal:8,dr:.35,range:4000}}]},
  acid:{A:[{n:"Corrosive",cost:55,d:"permanently strips enemy armor",m:{dmg:6,strip:2}},{n:"Dissolver",cost:150,d:"strips 3 armor per hit",m:{dmg:8,strip:3}},{n:"Meltdown",cost:375,d:"strips 4 armor per hit and fires faster",m:{dmg:10,strip:4,cd:6}},{n:"Annihilator",cost:975,d:"strips 6 armor per hit, faster and further",m:{dmg:15,strip:6,cd:5,range:3000}}],
        B:[{n:"Caustic Cloud",cost:55,d:"poison cloud that hurts groups",m:{dmg:3,aoe:1210000,dotD:2,dotT:80}},{n:"Toxic Fog",cost:150,d:"a bigger, stronger poison cloud",m:{dmg:4,aoe:1690000,dotD:3,dotT:100}},{n:"Plague Bloom",cost:375,d:"a vast, lingering poison cloud",m:{dmg:5,aoe:2250000,dotD:4,dotT:120}},{n:"Blight",cost:975,d:"a vast cloud that also strips 1 armor from everything it hits",m:{dmg:8,aoe:3240000,dotD:7,dotT:150,strip:1}}]},
  mortar:{A:[{n:"Frag Shells",cost:70,d:"bigger kinetic blast",m:{dmg:18,aoe:2250000}},{n:"Cluster Shells",cost:190,d:"heavier shells with a bigger blast",m:{dmg:24,aoe:2890000}},{n:"Carpet Shells",cost:475,d:"huge blasts that fire faster",m:{dmg:32,aoe:3610000,cd:38}},{n:"Earthshaker",cost:1235,d:"devastating blasts that also slow everything they hit",m:{dmg:50,aoe:4840000,cd:34,slow:40}}],
          B:[{n:"Thermite Shells",cost:70,d:"switches to fire splash plus burning",m:{type:"fire",dmg:12,dotD:3,dotT:60}},{n:"Firebomb",cost:190,d:"a wider fire blast that burns longer",m:{dmg:17,dotD:4,dotT:80,aoe:1690000}},{n:"Sunburst",cost:475,d:"massive fire blasts that come faster",m:{dmg:22,dotD:5,dotT:100,aoe:2250000,cd:38}},{n:"Nova Shells",cost:1235,d:"enormous fire blasts that burn longer",m:{dmg:36,dotD:8,dotT:130,aoe:3240000,cd:34}}]},
  beacon:{A:[{n:"Amplifier",cost:60,d:"towers in range fire 35% faster but use 50% more ammo",m:{buff:.65,drawm:1.5}},{n:"Overdrive",cost:170,d:"towers in range fire 45% faster",m:{buff:.55}},{n:"Command Post",cost:410,d:"towers fire 50% faster with less extra ammo, wider range",m:{buff:.5,drawm:1.4,range:3500}},{n:"War Room",cost:1065,d:"towers in range fire 58% faster with even less extra ammo, wider range",m:{buff:.42,drawm:1.3,range:4000}}],
          B:[{n:"Jammer",cost:60,d:"no buff; enemies within 3 tiles move 30% slower and deal 30% less damage",m:{buff:0,jam:.7,wk:.7,range:3000}},{n:"Disruptor",cost:170,d:"40% slower and 40% less damage over a wider area",m:{jam:.6,wk:.6,range:3500}},{n:"Null Field",cost:410,d:"50% slower and 50% less damage; jammed enemies take 15% more damage",m:{jam:.5,wk:.5,vuln:.15,range:4000}},{n:"Stasis Field",cost:1065,d:"60% slower; jammed enemies deal 55% less damage and take 25% more",m:{jam:.4,wk:.45,vuln:.25,range:4500}}]},
  rig:{A:[{n:"Scrapper",cost:50,d:"no wave income; +3 cash per kill in range",m:{inc:0,scrap:3}},{n:"Salvager",cost:135,d:"+5 cash per kill in range",m:{scrap:5}},{n:"Strip Miner",cost:340,d:"+7 cash per kill over a wider area",m:{scrap:7,range:3500}},{n:"Recycler",cost:885,d:"+11 cash per kill over a huge area",m:{scrap:11,range:4200}}],
       B:[{n:"Reactor",cost:50,d:"wave income starts at 10 and grows +3 per wave survived (max 40); upkeep 3 ammo/s",m:{draw:3,inc:10,grow:3,capw:10}},{n:"Generator",cost:135,d:"grows +4 per wave (max 58)",m:{grow:4,capw:12}},{n:"Fusion Core",cost:340,d:"starts at 15 and grows +5 per wave (max 85)",m:{inc:15,grow:5,capw:14}},{n:"Singularity Plant",cost:885,d:"starts at 25 and grows +7 per wave (max 137)",m:{inc:25,grow:7,capw:16}}]},
  decoy:{A:[{n:"Lure",cost:40,d:"draws 60% of the attacks of enemies within 2 tiles; +80 HP",m:{lure:2000,lsh:.6,hpb:80}},{n:"Bait Tower",cost:110,d:"draws 70% of attacks within 2.5 tiles; +160 HP",m:{lure:2500,lsh:.7,hpb:160}},{n:"Martyr",cost:275,d:"draws 80% of attacks within 3 tiles; +260 HP",m:{lure:3000,lsh:.8,hpb:260}},{n:"Sentinel",cost:715,d:"draws 85% of the attacks of enemies within 3.5 tiles; +450 HP",m:{lure:3500,lsh:.85,hpb:450}}],
         B:[{n:"Shaper",cost:40,d:"triple adaptation pressure, longer range",m:{fake:60,range:4000}},{n:"Mimic",cost:110,d:"5x adaptation pressure",m:{fake:100}},{n:"Mastermind",cost:275,d:"7.5x adaptation pressure at long range",m:{fake:150,range:5000}},{n:"Puppeteer",cost:715,d:"12x adaptation pressure over a vast area",m:{fake:240,range:6000}}]}
};
const tierOf=t=>t.up?UPG[t.type][t.up][t.tier-1]:null,nextTier=(t,b)=>{const L=UPG[t.type][t.up||b];return L&&(t.up?(t.up===b?L[t.tier]:null):L[0])||null;};
const FACTIONS={ // price shifts for towers (cost) and upgrades (upc), damage shifts, passive modifiers, one unique rule, what each faction gives up, and its primary tower (always in the starting pair)
  standard:{n:"Standard",tag:"No bonuses, no drawbacks",cost:{},upc:{},dmg:{},mods:{},rule:null,lock:[],lockUp:[],prim:null},
  ironclad:{n:"Ironclad",tag:"Kinetic fortress",cost:{autogun:.75,mortar:.85,flame:1.2,arc:1.15},upc:{autogun:.8,mortar:.8,beacon:1.25,rig:1.25,decoy:1.25},
    dmg:{kinetic:1.2,fire:.85},mods:{thp:1.3,rate:1.1},rule:"fortress",lock:["acid"],lockUp:["arc.B"],prim:"autogun"},
  pyre:{n:"Pyre Order",tag:"Fire and acid",cost:{flame:.7,acid:.85,arc:1.2,mortar:1.15},upc:{flame:.8,acid:.8,repair:1.2,beacon:1.2},
    dmg:{fire:1.25,acid:1.1,shock:.8},mods:{espd:.9},relay:1.4,rule:"wildfire",lock:["autogun"],lockUp:["arc.A","mortar.A"],prim:"flame"},
  storm:{n:"Stormcallers",tag:"Shock and supply",cost:{arc:.75,beacon:.8,mortar:1.2,repair:1.15},upc:{arc:.8,beacon:.8,mortar:1.2,acid:1.2},
    dmg:{shock:1.3,kinetic:.8},mods:{rate:.9,espd:1.1},relay:.6,rule:"livewire",lock:["flame"],lockUp:["acid.A","mortar.B"],prim:"arc"},
  nomads:{n:"Nomads",tag:"Scavenging skirmishers",cost:{autogun:.9,decoy:.7,mortar:1.25,repair:1.2},upc:{decoy:.75,beacon:.75,flame:1.1,arc:1.1,mortar:1.1},
    dmg:{kinetic:1.1,acid:1.15,fire:.9},mods:{thp:.9,income:1.2},rule:"scavenge",lock:["rig"],lockUp:["repair.B"],prim:"autogun"},
  chameleons:{n:"Chameleons",tag:"Masters of adaptation",cost:{decoy:.6,acid:.9,autogun:1.15,flame:1.15},upc:{decoy:.8,beacon:.8,arc:1.2,mortar:1.2},
    dmg:{shock:1.1,acid:1.1,kinetic:.9},mods:{adapt:1.15,start:50},rule:"exploit",lock:["mortar"],lockUp:["decoy.A"],prim:"acid"}};
const RULES={
  fortress:{n:"Fortress Doctrine",d:"Towers next to another tower (diagonals count) deal 15% more damage."},
  wildfire:{n:"Wildfire",d:"When a burning enemy dies, its burn spreads to the nearest enemy within 1.5 tiles."},
  livewire:{n:"Live Wires",d:"Every relay zaps the nearest enemy within 1.5 tiles for 4 shock damage each second."},
  scavenge:{n:"Scavengers",d:"Towers hold twice as much ammo, and every kill refills the tower that made it with two shots."},
  exploit:{n:"Exploit Weakness",d:"Towers deal more damage the less an enemy resists that damage type compared with its strongest resistance: +1% per point of difference, up to +50%."}};
const WEATHER={ // one per run, fixed by the map and lasting the whole run, so it is strong enough to shape your build
  clear:{n:"Clear skies",d:"No effects.",w:0}, // never rolled; only a fallback
  storm:{n:"Thunderstorm",d:"Shock damage +50%. Enemies move 15% faster.",dmg:{shock:1.5},espd:1.15,w:1},
  heat:{n:"Heatwave",d:"Fire damage +60%. Each depot makes 30 less supply per second.",dmg:{fire:1.6},flow:-1,w:1},
  mud:{n:"Mud season",d:"Enemies move 30% slower but have 40% more HP.",espd:.7,ehp:1.4,w:1},
  moon:{n:"Blood moon",d:"Enemies have 35% more HP, but kills pay double.",ehp:1.35,kill:2,w:1},
  acidrain:{n:"Acid rain",d:"Acid damage +50%. Relays take triple damage.",dmg:{acid:1.5},relaydmg:3,w:1},
  gale:{n:"Gale",d:"Enemies move 25% faster, and towers fire 25% faster.",espd:1.25,rate:.8,w:1},
  surge:{n:"Power surge",d:"Each depot makes 60 more supply per second, but enemies adapt 30% harder.",flow:2,adapt:1.3,w:1},
  frost:{n:"Cold snap",d:"Kinetic damage +40%. Fire damage -40%.",dmg:{kinetic:1.4,fire:.6},w:1}};
const EVENTS={ // between-wave risk and reward; the next wave waits for an answer
  convoy:{n:"Supply convoy",d:"A convoy offers 150 cash, but its trail draws 50% more enemies next wave.",yes:"Take the cash",no:"Wave it off"},
  mercs:{n:"Mercenaries",d:"Pay 100 cash and enemies in the next wave have 25% less HP.",cost:100,yes:"Hire them",no:"Decline"},
  sabotage:{n:"Saboteurs",d:"Pay 60 cash and the next wave moves 30% slower.",cost:60,yes:"Pay them",no:"Decline"},
  market:{n:"Black market",d:"Pay 100 cash for a random tower blueprint you don't have yet.",cost:100,needBp:1,yes:"Buy it",no:"Decline"},
  overtime:{n:"Overtime shift",d:"Towers fire 25% faster next wave, but every tower loses 30% of its HP now.",yes:"Work overtime",no:"Decline"},
  refugees:{n:"Refugees",d:"Shelter them for +3 base HP, but enemies adapt 15% harder for the rest of the run.",yes:"Shelter them",no:"Turn them away"},
  cache:{n:"Abandoned cache",d:"Your scouts found 60 cash. No catch.",yes:"Collect it",no:"Leave it"},
  gamble:{n:"Daring raid",d:"Send a raid: even odds of +200 cash or losing 2 base HP.",yes:"Send the raid",no:"Stay safe"}};
const BOSSES={ // a boss arrives every 10 waves; it is announced 2 waves ahead with its ability, affixes and a counter
  warden:{n:"The Warden",ab:"shield",hp:13,spd:.5,armor:3,d:"Carries a shield worth 60% of its HP that absorbs damage and regrows after 2.5 seconds without being hit.",tip:"Shock damage breaks shields three times as fast; keep constant pressure on it."},
  hydra:{n:"The Hydra",ab:"regen",hp:17,spd:.45,armor:2,d:"Regenerates 2% of its HP every second, except while it burns.",tip:"Keep it burning with fire, or bring heavy burst damage."},
  colossus:{n:"The Colossus",ab:"juggernaut",hp:20,spd:.35,armor:12,d:"Armor 12: small hits barely scratch it.",tip:"Strip armor with acid, or use armor-piercing Sluggers, Plasma Cutters and the Armor Piercing perk."},
  wraith:{n:"The Wraith",ab:"phase",hp:10,spd:.7,armor:0,d:"Phases out for 1.5 seconds every 5 seconds and can't be hit while phased.",tip:"Spread towers along the path so something is always ready when it reappears."},
  devourer:{n:"The Devourer",ab:"devour",hp:16,spd:.5,armor:3,d:"Eats relays within 2 tiles and heals as it does. Ignores towers.",tip:"Keep relays back from the path, use Jammers, or build spare supply routes."},
  brood:{n:"The Broodmother",ab:"summon",hp:12,spd:.4,armor:2,d:"Releases 3 swarmers every 4 seconds.",tip:"Splash damage (Napalm, Mortar, Caustic Cloud, Storm Web) clears the brood."},
  disruptor:{n:"The Overloader",ab:"emp",hp:16,spd:.5,armor:4,d:"Every 5 seconds an EMP shuts down towers within 2.5 tiles for 2 seconds.",tip:"Long-range towers outside the pulse keep firing; spread your defense out."},
  mimic:{n:"The Shapeshifter",ab:"adapt",hp:16,spd:.5,armor:2,d:"Every 3 seconds it becomes 75% resistant to whichever damage type hurt it most.",tip:"Hit it with several damage types so no single resistance matters."},
  comet:{n:"The Comet",ab:"sprint",hp:9,spd:1.1,armor:1,d:"Very fast, and sprints even faster below half health.",tip:"Slows, Jammers and long range buy the time you need."},
  fission:{n:"The Fission Core",ab:"split",hp:13,spd:.5,armor:3,d:"When destroyed, it splits into 4 heavy armored tanks.",tip:"Kill it early on the path so the tanks have far to walk."}};
const AFFIX={armored:{n:"Armored",d:"+5 armor"},swift:{n:"Swift",d:"30% faster"},vast:{n:"Vast",d:"40% more HP"},escort:{n:"Escorted",d:"arrives with 4 extra tanks"},
  resist:{n:"Resistant",d:"takes 75% less damage from one type"},unstoppable:{n:"Unstoppable",d:"cannot be slowed"},
  vengeful:{n:"Vengeful",d:"damages towers within 2 tiles for 40% of their HP when it dies"},siege:{n:"Siege Engine",d:"hits towers within 2 tiles for double damage"}};
const DIRECTOR={ // counters the director can send for 2 waves when it spots a pattern in your defense
  sappers:{n:"Sappers",d:"sappers that blow up packed towers"},raiders:{n:"Raid party",d:"extra raiders to cut your supply"},
  unstoppable:{n:"Unstoppable vanguard",d:"30% of enemies can't be slowed"},spread:{n:"Spread formation",d:"fewer, tougher enemies with wide gaps between them"},
  swarm:{n:"Swarm surge",d:"many extra swarmers"},runners:{n:"Fast movers",d:"enemies move 20% faster"},armor:{n:"Heavy plating",d:"half the enemies get +1 armor"}};
const DIR_WHY={choke:"most of your towers cover a single chokepoint",cluster:"your towers are packed tightly together",raiders:"most of your towers draw supply through one relay",
  unstoppable:"you rely heavily on slowing enemies",spread:"most of your towers deal splash damage",swarm:"you rely on a few heavily upgraded towers",
  runners:"your towers sit far from the path",armor:"your towers deal many small hits"};
const EFAC={swarm:{n:"Swarm",w:{swarmer:40}},raid:{n:"Raiders",w:{raider:30}},legion:{n:"Legion",w:{tank:30}}, // each run: two of these three, plus one elite faction that joins from wave 6
  hive:{n:"Hive",elite:1,w:{splitter:24,swarmer:10}},sanctum:{n:"Sanctum",elite:1,w:{mender:14,bulwark:14}},phantom:{n:"Phantoms",elite:1,w:{blinker:18,leech:14}},
  vanguard:{n:"Vanguard",late:1,w:{warlord:6,herald:8,behemoth:4}}}; // every run: the Vanguard joins from wave 18
const MINW={swarmer:1,raider:3,tank:5,splitter:6,blinker:6,mender:7,leech:7,bulwark:8,bombardier:9,warlord:18,herald:18,behemoth:22},RAMP={swarmer:2,raider:5,tank:8,splitter:6,blinker:6,mender:6,leech:6,bulwark:6,bombardier:6,warlord:6,herald:6,behemoth:8},BOSSN=10,BOSS1=10; // first wave each type can appear, how many waves its share takes to reach full weight, and boss spacing
const ATTACK=["autogun","flame","arc","acid","mortar"],DMGT=["kinetic","fire","shock","acid"];
const PKS=n=>n>0?(1-Math.pow(.6,n))/.4:0; // perks stack: each extra copy adds 60% of the previous copy's bonus (1, 1.6, 1.96, 2.18...)
const PERKS={ // fx(n) = what n copies give in total; perks have no downsides
  bounty:{n:"Bounty Hunters",cat:"Economy",fx:n=>"+"+Math.round(PKS(n))+" cash per kill"},
  learners:{n:"Slow Learners",cat:"Survival",fx:n=>"enemies adapt "+Math.round(100*Math.min(.5,.2*PKS(n)))+"% less"},
  refine:{n:"Field Refinery",cat:"Supply",fx:n=>"each depot makes +"+30*Math.round(PKS(n))+" supply/s and stores +"+Math.round(45*PKS(n))},
  lean:{n:"Efficient Rounds",cat:"Supply",fx:n=>"attack towers use "+Math.round(100*Math.min(.5,.2*PKS(n)))+"% less ammo"},
  repairs:{n:"Emergency Repairs",cat:"Survival",fx:n=>"+"+Math.max(1,Math.round(3*Math.pow(.6,n-1)))+" base HP now, and towers are fully repaired after each wave"},
  interest:{n:"Interest",cat:"Economy",fx:n=>"after each wave, earn "+Math.round(8*PKS(n))+"% of unspent cash (max "+Math.round(25*PKS(n))+")"},
  piercing:{n:"Armor Piercing",cat:"Firepower",fx:n=>"every hit ignores "+Math.round(2*PKS(n))+" armor"},
  salvage:{n:"Salvage Crews",cat:"Economy",fx:n=>"selling returns "+(70+Math.min(25,Math.round(15*PKS(n))))+"% instead of 70%"},
  chest:{n:"War Chest",cat:"Economy",fx:n=>"+"+Math.round(120*Math.pow(.6,n-1))+" cash now"},
  hardened:{n:"Hardened Relays",cat:"Supply",fx:n=>"relays take "+Math.round(100*Math.min(.75,.5*PKS(n)))+"% less damage"},
  hollow:{n:"Hollow Points",cat:"Firepower",fx:n=>"kinetic damage +"+Math.round(10*PKS(n))+"%, and kinetic towers fire "+Math.round(5*PKS(n))+"% faster"}, // the four damage-type perks replace Heavy Ordnance (+25% to everything) and Overcharge (+25% fire rate)
  accelerant:{n:"Accelerant",cat:"Firepower",fx:n=>"fire damage +"+Math.round(10*PKS(n))+"%, and fire towers fire "+Math.round(5*PKS(n))+"% faster"},
  coils:{n:"Tuned Coils",cat:"Firepower",fx:n=>"shock damage +"+Math.round(10*PKS(n))+"%, and shock towers fire "+Math.round(5*PKS(n))+"% faster"},
  concentrate:{n:"Concentrated Acid",cat:"Firepower",fx:n=>"acid damage +"+Math.round(10*PKS(n))+"%, and acid towers fire "+Math.round(5*PKS(n))+"% faster"},
  profiteer:{n:"War Profiteers",cat:"Economy",fx:n=>"kills pay "+Math.round(25*PKS(n))+"% more"},
  pressure:{n:"Pressure Cooker",cat:"Economy",fx:n=>"wave-clear income "+Math.round(20*PKS(n))+"% higher"},
  livewire:{n:"Live Wires",cat:"Supply",fx:n=>"relays zap the nearest enemy within 1.5 tiles for "+Math.round(4*PKS(n))+" shock damage each second"},
  chain:{n:"Chain Reaction",cat:"Firepower",fx:n=>"enemies killed by splash explode for "+Math.round(10*PKS(n))+"% of their max HP"},
  ricochet:{n:"Ricochet",cat:"Firepower",fx:n=>"single-target kinetic shots bounce to a second enemy for "+Math.round(100*Math.min(.75,.3*PKS(n)))+"% damage"},
  momentum:{n:"Momentum",cat:"Survival",fx:n=>"+"+Math.round(2*PKS(n))+"% damage for each leak-free wave in a row (up to 6)"}};
const TPK={kinetic:"hollow",fire:"accelerant",shock:"coils",acid:"concentrate"}; // damage type -> its perk
for(const k in PERKS){const a=PERKS[k].fx(1);PERKS[k].d=a.charAt(0).toUpperCase()+a.slice(1)+".";}
const lvl=(s,k)=>(s.pl&&s.pl[k])||0,pks=(s,k)=>PKS(lvl(s,k)),has=(s,k)=>lvl(s,k)>0;
const PROJECTS={ // run-wide projects to save up for: buy any number of levels (up to 10); each level costs about twice the last
  kinetic:{n:"Kinetic Research",cat:"Firepower",d:"kinetic damage +12%",base:250,g:2},fire:{n:"Incendiary Research",cat:"Firepower",d:"fire damage +12%",base:250,g:2},
  shock:{n:"Capacitor Research",cat:"Firepower",d:"shock damage +12%",base:250,g:2},acid:{n:"Chemical Research",cat:"Firepower",d:"acid damage +12%",base:250,g:2},
  tooling:{n:"Precision Tooling",cat:"Firepower",d:"attack towers fire 8% faster",base:400,g:2.2},
  depot:{n:"Depot Expansion",cat:"Supply",d:"every depot makes +30 supply per s and stores +60",base:300,g:2.1},
  logistics:{n:"Logistics Corps",cat:"Supply",d:"every relay carries +30 ammo per s",base:250,g:2.1},
  plating:{n:"Reinforced Plating",cat:"Survival",d:"towers and relays get +25% max HP",base:250,g:2},
  walls:{n:"Fortifications",cat:"Survival",d:"+4 base HP",base:350,g:2},
  intel:{n:"Field Intelligence",cat:"Rewards",d:"+1 reroll for reward and starting-tower picks",base:120,g:2}};
const PMAX=10,PL=(s,k)=>(s.proj&&s.proj[k])||0,projCost=(s,k)=>{let c=PROJECTS[k].base;for(let i=PL(s,k);i>0;i--)c*=PROJECTS[k].g;return Math.round(c/5)*5;}; // repeated multiplication rounds the same in every browser
const packOf=w=>Math.min(8,1+Math.floor(w/5)),gapK=w=>1-Math.min(40,Math.max(0,w-10))/100; // pack size: 1 until wave 5, then +1 every 5 waves up to 8; after wave 10 the pause after each pack shrinks, to 60% by wave 50
const ehpOf=w=>Math.round((20+8*w)*(w>20?1+.04*(w-20):1)); // linear, then 4% steeper per wave after wave 20 (x1.4 at wave 30, x1.8 at wave 40)
const Wx=s=>WEATHER[s.weather]||WEATHER.clear,fm=(s,k,d=1)=>{const v=(FACTIONS[s.fac].mods||{})[k];return v===undefined?d:v;};
const dmgMul=(s,t)=>(FACTIONS[s.fac].dmg[t]||1)*((Wx(s).dmg||{})[t]||1)*(1+.12*PL(s,t)),espdMul=s=>fm(s,"espd")*(Wx(s).espd||1),ehpMul=s=>fm(s,"ehp")*(Wx(s).ehp||1);
const rateMul=(s,dt)=>fm(s,"rate")*(Wx(s).rate||1)/(1+.05*(TPK[dt]?pks(s,TPK[dt]):0))/(1+.08*PL(s,"tooling"))*((s.wm&&s.wm.rate)||1); // dt: the tower's damage type, for its perk
const killMul=s=>(1+.25*pks(s,"profiteer"))*(Wx(s).kill||1),incomeMul=s=>fm(s,"income")*(1+.2*pks(s,"pressure"));
const adaptK=s=>Math.round(80*(1-Math.min(.5,.2*pks(s,"learners")))*fm(s,"adapt")*(Wx(s).adapt||1)*(s.am||1));
const buildMul=s=>1,relayMul=s=>1; // perks used to raise prices; kept as hooks
const thpMul=s=>fm(s,"thp")*(1+.25*PL(s,"plating")),rhpMul=s=>1+.25*PL(s,"plating"),rngMul=s=>fm(s,"range");
function perkStats(s){for(const t of s.towers){const h0=mhp(t);t.hpm=thpMul(s);t.rm=rngMul(s);const h1=mhp(t);t.hp=t.hp>0?Math.min(h1,t.hp+Math.max(0,h1-h0)):0;} // HP and range bonuses apply to what is already built; extra max HP comes already repaired
  for(const r of s.relays){const h0=rmax(r);r.hpm=rhpMul(s);r.hp=Math.min(rmax(r),r.hp+Math.max(0,rmax(r)-h0));}}
const dirOn=(s,w)=>s.dirC&&w>=s.dirC.from&&w<=s.dirC.until?s.dirC.k:null;
const costOf=(s,k)=>Math.round(TOWERS[k].cost*((FACTIONS[s.fac].cost||{})[k]||1)*(k==="rig"?1+0.5*s.towers.filter(t=>t.type==="rig").length:1)*buildMul(s)),relayCost=s=>Math.round(RELAY*(FACTIONS[s.fac].relay||1)*relayMul(s));
const upCost=(s,type,u)=>Math.round(u.cost*((FACTIONS[s.fac].upc||{})[type]||1)*buildMul(s));
const mhp=t=>Math.round((30+TOWERS[t.type].cost+(eff(t).hpb||0))*(t.hpm||1));
function dm(s,o,d,x=1){let b=1;for(const r of s.towers)if(r.type==="repair"&&r.hp>0&&r.up==="B"){const c=eff(r),q=rng(r)/1000;if(c.dr<b&&(r.x-o.x)**2+(r.y-o.y)**2<=q*q)b=c.dr;}const m=Math.max(.25,b*x);return m<1?Math.max(1,Math.floor(d*m)):d;} // Bastion line and other reductions multiply, but a hit always does at least 25% (no tower makes anything immune)
const lr=n=>(n.up==="B"?CLINK2:LINK2)*(n.hi?2.25:1),feeds=n=>n.up!=="B",isHigh=(s,x,y)=>s.terrain.some(c=>c.k==="high"&&c.x===x&&c.y===y);
const eff=t=>{const c={...TOWERS[t.type]};if(t.up)for(let i=0;i<t.tier;i++)Object.assign(c,UPG[t.type][t.up][i].m);return c;},capOf=t=>{const c=eff(t);return c.draw*(c.buf||4)*(t.bm||1);}; // bm: Nomads carry double
const srcOf=n=>!!(n.dep||n.up==="A"); // depots and refineries each keep their own supply
const dcap=s=>POOL+Math.round(45*pks(s,"refine"))+60*PL(s,"depot"),dflow=s=>Math.max(1,FLOW+Math.round(pks(s,"refine"))+(Wx(s).flow||0)+fm(s,"flow",0)+PL(s,"depot"));
const stockOf=(s,n)=>n.dep?s.dst[n.i]:(n.st||0),srcCap=(s,n)=>n.dep?dcap(s):REFCAP;
function supplyTotals(s){let p=0;for(const v of s.dst)p+=v;let c=dcap(s)*s.nd,f=dflow(s)*s.nd,nr=0;for(const r of s.relays)if(r.up==="A"){p+=r.st||0;c+=REFCAP;f+=REFFLOW;nr++;}s.pool=p;s.cap=c;s.flow=f;s.nref=nr;} // totals, for display
const lkey=(a,b)=>{const p=a.x+","+a.y,q=b.x+","+b.y;return p<q?p+"|"+q:q+"|"+p;};
function unlink(s,r){const c=r.x+","+r.y;s.blk=s.blk.filter(k=>!k.split("|").includes(c));} // a removed relay takes its blocked links with it
function refundOf(s,o){return o.fresh?o.spent:Math.floor(o.spent*(70+(has(s,"salvage")?Math.min(25,Math.round(15*pks(s,"salvage"))):0))/100);} // full refund for anything built since the last wave started
const RUPG={A:{n:"Refinery",cost:100,d:"becomes its own supply source: makes 30 supply per s and stores up to 60 (at most 2 refineries per depot)"},B:{n:"Conduit",cost:40,d:"carries 150 ammo/s instead of 60, links a little further (about 4.1 tiles instead of 3.6) and has +15 HP, but only links depots and relays: towers can't draw from it"}};
const rcap=(r,s)=>(r.up==="B"?5:2)+(s?PL(s,"logistics"):0),rmax=r=>Math.round(((r.hi?30:20)+(r.up==="B"?15:0))*(r.hpm||1)),rng=t=>Math.floor(eff(t).range*(t.hi?1.6:1)*(t.rm||1));
function jamOf(J,p){let m=1,v=0,wk=1;for(const o of J){const r=rng(o);if((o.x*1000-p[0])**2+(o.y*1000-p[1])**2<=r*r){const c=eff(o);m=Math.min(m,c.jam);v=Math.max(v,c.vuln||0);wk=Math.min(wk,c.wk||1);}}return{m,v,wk};} // wk: jammed enemies deal this share of their damage
function netOf(s){ // supply graph: depots and relays, linked when in range unless the player blocked that link. dp = hops to the nearest source, for linked nodes only
  const nodes=[...s.depots.map((d,i)=>({x:d[0],y:d[1],dep:1,i})),...s.relays],N=nodes.length,adj=nodes.map(()=>[]),edges=[],B=new Set(s.blk||[]);
  for(let i=0;i<N;i++)for(let j=i+1;j<N;j++){const a=nodes[i],b=nodes[j];if((a.x-b.x)**2+(a.y-b.y)**2<=Math.max(lr(a),lr(b))){const k=lkey(a,b),bl=B.has(k);edges.push([a,b,bl,k]);if(!bl){adj[i].push(j);adj[j].push(i);}}}
  const dist=new Array(N).fill(-1),q=[];for(let i=0;i<N;i++)if(srcOf(nodes[i])){dist[i]=0;q.push(i);}
  for(let h=0;h<q.length;h++)for(const j of adj[q[h]])if(dist[j]<0){dist[j]=dist[q[h]]+1;q.push(j);}
  const dp=new Map(),net=[];nodes.forEach((n,i)=>{if(dist[i]>=0){dp.set(n,dist[i]);net.push(n);}});
  return{nodes,adj,edges,dist,dp,net};}
const tree=netOf; // older name, kept for tools
function inReach(T,t){const r=[];for(let i=0;i<T.nodes.length;i++){const n=T.nodes[i];if(feeds(n)&&(t.x-n.x)**2+(t.y-n.y)**2<=lr(n))r.push(i);}return r;} // nodes a tower can draw from (not Conduits, which only link depots and relays)
function route(s,T,starts,left){ // shortest route from the tower's nodes to a source that has supply, only through nodes with room left this tick (left=null ignores room)
  const N=T.nodes.length,prev=new Int32Array(N).fill(-2),q=[],ok=i=>!left||left[i]>0,has=i=>srcOf(T.nodes[i])&&stockOf(s,T.nodes[i])>0;
  for(const i of starts){if(prev[i]!==-2)continue;if(has(i))return[i];if(ok(i)){prev[i]=-1;q.push(i);}}
  for(let h=0;h<q.length;h++){const i=q[h];for(const j of T.adj[i]){if(prev[j]!==-2)continue;
    if(has(j)){const p=[j];for(let k=i;k>=0;k=prev[k])p.push(k);return p.reverse();}
    if(ok(j)){prev[j]=i;q.push(j);}}}
  return null;}
function attach(T,t){let b=null,bd=0; // the in-range linked node closest to a source (then the nearest): where the tower's supply line is drawn
  for(const n of T.net){const dd=(t.x-n.x)**2+(t.y-n.y)**2;if(dd>lr(n)||!feeds(n))continue;if(!b||T.dp.get(n)<T.dp.get(b)||(T.dp.get(n)===T.dp.get(b)&&dd<bd)){b=n;bd=dd;}}return b;}
function buffOf(s,t){let cm=1,dmul=1;for(const o of s.towers)if(o!==t&&o.type==="beacon"&&o.pw>0&&o.hp>0){const c=eff(o);if(!c.buff||c.buff>=cm)continue;const r=rng(o);if((o.x-t.x)**2*1e6+(o.y-t.y)**2*1e6<=r*r){cm=c.buff;dmul=c.drawm||1;}}return{cm,dm:dmul};}
function mkWave(s,w){const q=[],pool=[["grunt",20],["swarmer",6]],D=dirOn(s,w); // every run gets a few fast swarmers from wave 1; heavy types ramp in slowly
  for(const f of s.efac)for(const k in EFAC[f].w)if(w>=MINW[k]){const wt=Math.floor(EFAC[f].w[k]*Math.min(1,(w-MINW[k]+1)/RAMP[k]));if(wt>0)pool.push([k,wt]);}
  if(w>=MINW.bombardier){const wt=Math.floor(8*Math.min(1,(w-MINW.bombardier+1)/RAMP.bombardier));if(wt>0)pool.push(["bombardier",wt]);} // bombardiers join every run
  const tot=pool.reduce((a,p)=>a+p[1],0);let n=5+3*w;if(D==="spread")n=Math.floor(n*0.75);
  for(let i=0;i<n;i++){let r=rint(s,tot),k="grunt";for(const p of pool){if(r<p[1]){k=p[0];break;}r-=p[1];}q.push(k);}
  const add=(k,c)=>{for(let i=0;i<c;i++)q.splice(rint(s,q.length+1),0,k);};
  if(D==="sappers")add("sapper",Math.max(2,Math.floor(n*0.2)));if(D==="raiders")add("raider",Math.floor(n*0.15));if(D==="swarm")add("swarmer",Math.floor(n*0.75));
  if(w%BOSSN===0){if(s.bossNext&&s.bossNext.wave===w&&s.bossNext.af.includes("escort"))for(let i=0;i<4;i++)q.push("tank");q.push("boss");}
  return q;}
function pickWeather(s){const ks=Object.keys(WEATHER).filter(k=>WEATHER[k].w>0),tot=ks.reduce((a,k)=>a+WEATHER[k].w,0);let r=seeded(s,"weather")(tot);for(const k of ks){if(r<WEATHER[k].w)return k;r-=WEATHER[k].w;}return"clear";} // fixed by the map, like the offers
function rollBoss(s,wave){const keys=Object.keys(BOSSES).filter(k=>!s.bossLast||k!==s.bossLast.k),k=keys[rint(s,keys.length)],nb=Math.max(1,Math.floor(wave/BOSSN));
  const pool=Object.keys(AFFIX).filter(a=>!(BOSSES[k].ab==="devour"&&a==="siege")),af=[];while(af.length<Math.min(4,nb)&&pool.length)af.push(pool.splice(rint(s,pool.length),1)[0]);
  s.bossNext={wave,k,af,rt:af.includes("resist")?DMGT[rint(s,4)]:null};s.events.push({k:"bossWarn",wave});}
function rollOffer(s,ex){if(!ex)s.rri=0; // ex: the offer being rerolled, whose picks are left out; each reroll has its own stream, so rerolls are fixed by the map too
  const F=FACTIONS[s.fac],perks=Object.keys(PERKS).filter(k=>!ex||!ex.includes(k)),bps=Object.keys(TOWERS).filter(k=>!F.lock.includes(k)&&!s.avail.includes(k)&&(!ex||!ex.includes("bp:"+k))),o=[],ri=seeded(s,ex?"offer-r"+s.rri:"offer");
  if(bps.length)o.push("bp:"+bps.splice(ri(bps.length),1)[0]);
  while(o.length<3&&perks.length)o.push(perks.splice(ri(perks.length),1)[0]);
  while(o.length<3&&bps.length)o.push("bp:"+bps.splice(ri(bps.length),1)[0]);
  if(o.length>1){const i=ri(o.length);[o[0],o[i]]=[o[i],o[0]];}
  if(o.length)s.offer=o;}
function rerollDraft(s,ex){const F=FACTIONS[s.fac],ri=seeded(s,"draft-r"+s.rri),allowed=Object.keys(TOWERS).filter(k=>!F.lock.includes(k)&&!s.avail.includes(k)); // the starting pick, rerolled: three other blueprints, at least one of them support if possible
  let left=allowed.filter(k=>!ex.includes("bp:"+k));if(left.length<3)left=left.concat(allowed.filter(k=>!left.includes(k)).slice(0,3-left.length));
  const ls=left.filter(k=>!ATTACK.includes(k)),o=[];if(ls.length){const k=ls[ri(ls.length)];o.push("bp:"+k);left.splice(left.indexOf(k),1);}
  while(o.length<3&&left.length)o.push("bp:"+left.splice(ri(left.length),1)[0]);
  const i=ri(o.length);[o[0],o[i]]=[o[i],o[0]];s.offer=o;}
function rollEvent(s){const F=FACTIONS[s.fac],left=Object.keys(TOWERS).filter(k=>!F.lock.includes(k)&&!s.avail.includes(k)).length,ks=Object.keys(EVENTS).filter(k=>!EVENTS[k].needBp||left);s.event={k:ks[seeded(s,"event")(ks.length)]};s.events.push({k:"eventOffer",e:s.event.k});}
function spawn(s,k,pos){const E=ENEMIES[k],wm=s.wm||{},D=dirOn(s,s.wave);
  let hp=s.ehp*E.hp*ehpMul(s)*(wm.hp||1)*(D==="spread"?1.25:1),spd=s.espd*E.spd*espdMul(s)*(wm.spd||1)*(D==="runners"?1.2:1);
  const e={id:s.nextId++,k,pos:pos||0,hp:0,max:0,spd:0,armor:E.armor};
  if(k==="boss"){if(!s.bossNext||s.bossNext.wave!==s.wave)rollBoss(s,s.wave);const bn=s.bossNext,B=BOSSES[bn.k];
    hp=s.ehp*B.hp*ehpMul(s)*(wm.hp||1)*(bn.af.includes("vast")?1.4:1);spd=s.espd*B.spd*espdMul(s)*(wm.spd||1)*(bn.af.includes("swift")?1.3:1);
    Object.assign(e,{armor:B.armor+(bn.af.includes("armored")?5:0),bk:bn.k,af:bn.af.slice(),rt:bn.rt,nb:Math.max(1,Math.floor(s.wave/BOSSN)),t:0});
    if(bn.af.includes("unstoppable"))e.noslow=1;if(B.ab==="adapt"){e.rs={};e.tk={};}
    s.bossLast=bn;s.bossNext=null;s.events.push({k:"bossSpawn",bk:bn.k});}
  else if(D==="unstoppable"&&rint(s,100)<30)e.noslow=1;
  else if(D==="armor"&&rint(s,2))e.armor++;
  e.hp=e.max=Math.max(1,Math.floor(hp));e.spd=Math.max(1,Math.floor(spd));
  if(e.bk&&BOSSES[e.bk].ab==="shield"){e.shm=Math.floor(e.max*.6);e.sh=e.shm;e.shT=0;}
  return e;}
function bossTick(s,e){const B=BOSSES[e.bk];e.t++;
  if(!e.enr&&e.hp<e.max*.4){e.enr=1;e.spd=Math.floor(e.spd*1.25);s.events.push({k:"enrage",bk:e.bk});} // every boss enrages below 40% HP
  if(B.ab==="shield"){e.shT++;if(e.shT>75&&e.t%10===0&&e.sh<e.shm)e.sh=Math.min(e.shm,e.sh+Math.ceil(e.shm/10));}
  else if(B.ab==="regen"){if(e.t%30===0&&!(e.dot&&e.dot.type==="fire"))e.hp=Math.min(e.max,e.hp+Math.floor(e.max/50));}
  else if(B.ab==="phase")e.ph=e.t%150>=105?1:0;
  else if(B.ab==="summon"){if(e.t%120===60)for(let i=0;i<3;i++)s.pend.push(spawn(s,"swarmer",Math.max(0,e.pos-300-i*150)));}
  else if(B.ab==="emp"){if(e.t%150===75){const p=posOf(s,e);let n=0;for(const t of s.towers)if((t.x*1000-p[0])**2+(t.y*1000-p[1])**2<=6250000){t.stun=60;n++;}s.events.push({k:"emp",x:p[0]/1000,y:p[1]/1000,r:2.5,n});}}
  else if(B.ab==="adapt"){if(e.t%90===0){let top=null,v=0;for(const k in e.tk)if(e.tk[k]>v){v=e.tk[k];top=k;}if(top){e.rs={[top]:75};s.events.push({k:"mimic",type:top});}e.tk={};}}
  else if(B.ab==="sprint"){if(!e.spr&&e.hp<e.max/2){e.spr=1;e.spd=Math.floor(e.spd*1.6);}}}
function unitTick(s,e,J){const E=ENEMIES[e.k];e.t=(e.t||0)+1; // menders heal, blinkers jump ahead, leeches drain tower ammo
  if(E.heal&&e.t%30===0){const p=posOf(s,e);let n=0;for(const o of s.enemies){if(o.dead||o.hp>=o.max)continue;const a=posOf(s,o);if((a[0]-p[0])**2+(a[1]-p[1])**2<=2250000){o.hp=Math.min(o.max,o.hp+Math.max(1,Math.floor(o.max*(o.k==="boss"?.01:.03))));n++;}}if(n)s.events.push({k:"mend",x:p[0]/1000,y:p[1]/1000});}
  else if(E.blink&&e.t%120===0){const a=posOf(s,e);e.pos=Math.min((s.path.length-1)*1000-1,e.pos+1500);const b=posOf(s,e);s.events.push({k:"blink",x:a[0]/1000,y:a[1]/1000,tx:b[0]/1000,ty:b[1]/1000});}
  else if(E.drain&&e.t%30===15){const p=posOf(s,e),dr=Math.max(1,Math.round(6*(J.length?jamOf(J,p).wk:1)));const ts=[];for(const t of s.towers){if(t.hp<=0||t.ammo<=0)continue;if((t.x*1000-p[0])**2+(t.y*1000-p[1])**2<=2250000){t.ammo=Math.max(0,t.ammo-dr);t.cut=31;ts.push([t.x,t.y]);}}if(ts.length)s.events.push({k:"drain",x:p[0]/1000,y:p[1]/1000,ts});}}
let CHAIN=0,XM=1; // CHAIN stops chain-reaction explosions from setting each other off; XM is the firing tower's own damage bonus (high ground, fortress)
function hit(s,e,dmg,type,pierce,src){if(e.dead||e.ph)return;
  const ex=FACTIONS[s.fac].rule==="exploit"?1+Math.min(50,Math.max(s.res.kinetic,s.res.fire,s.res.shock,s.res.acid)-s.res[type])/100:1; // Chameleons hit hardest where the enemy has adapted least
  let m=ex*dmgMul(s,type)*(type==="shock"&&e.cor?1.3:1)*(type==="fire"&&e.slow>0?1.25:1)*(1+.1*pks(s,TPK[type]))*(1+.02*pks(s,"momentum")*Math.min(6,s.streak||0))*(1+(e.jv||0))*(e.gd?.7:1)*XM;
  if(type==="acid")e.cor=1;dmg=Math.floor(dmg*m+1e-9); // the epsilon keeps 100 x 1.1 at 110 despite float rounding
  let dd=Math.max(1,Math.floor(dmg*(100-s.res[type])/100)-(pierce?0:Math.max(0,e.armor+(e.aa||0)-Math.round(2*pks(s,"piercing")))));
  if(e.k==="boss"){if(e.rt===type)dd=Math.max(1,dd>>2);if(e.rs&&e.rs[type])dd=Math.max(1,Math.floor(dd*(100-e.rs[type])/100));if(e.tk)e.tk[type]=(e.tk[type]||0)+dd;
    if(e.sh>0){const mu=type==="shock"?3:1,ab=dd*mu;e.shT=0;if(ab<=e.sh){e.sh-=ab;dd=0;}else{dd=Math.ceil((ab-e.sh)/mu);e.sh=0;}}}
  e.hp-=dd;s.dealt[type]+=dmg;if(src)src.dmg+=dd;
  if(e.hp<=0){e.dead=true;const p=posOf(s,e);let c=Math.floor(Math.max(1,(e.k==="boss"?40*(e.nb||1):(ENEMIES[e.k].reward||5))+Math.round(pks(s,"bounty")))*killMul(s));
    for(const o of s.towers)if(o.type==="rig"&&o.up==="A"&&o.hp>0&&o.pw>0){const r=rng(o);if((o.x*1000-p[0])**2+(o.y*1000-p[1])**2<=r*r)c+=eff(o).scrap;}
    s.cash+=c;s.stats.kills++;s.stats.earned+=c;if(src){src.kills++;if(FACTIONS[s.fac].rule==="scavenge"&&src.hp>0)src.ammo=Math.min(capOf(src),src.ammo+2*eff(src).draw);} /* Scavengers reload from what they kill */s.events.push({k:"kill",x:p[0]/1000,y:p[1]/1000,c,boss:e.k==="boss"});
    if(ENEMIES[e.k].split)for(let i=0;i<ENEMIES[e.k].split;i++)s.pend.push(spawn(s,"swarmer",Math.max(0,e.pos-i*200)));
    if(e.k==="boss"){s.stats.bosses=(s.stats.bosses||0)+1;s.events.push({k:"bossDown",bk:e.bk});
      if(BOSSES[e.bk].ab==="split")for(let i=0;i<4;i++){const t=spawn(s,"tank",Math.max(0,e.pos-i*250));t.hp=t.max=Math.floor(t.max*2);s.pend.push(t);}
      if(e.af.includes("vengeful")){for(const t of s.towers)if(t.hp>0&&(t.x*1000-p[0])**2+(t.y*1000-p[1])**2<=4000000)t.hp=Math.max(0,t.hp-Math.floor(mhp(t)*0.4));s.events.push({k:"blast",x:p[0]/1000,y:p[1]/1000,r:2});}}
    if(FACTIONS[s.fac].rule==="wildfire"&&e.dot&&e.dot.type==="fire"){let b=null,bd=2250001;for(const o of s.enemies){if(o.dead||o===e||(o.dot&&o.dot.type==="fire"))continue;const a=posOf(s,o),d=(a[0]-p[0])**2+(a[1]-p[1])**2;if(d<bd){bd=d;b=o;}}
      if(b){b.dot={d:e.dot.d,t:Math.max(e.dot.t,60),type:"fire",src:e.dot.src};const a=posOf(s,b);s.events.push({k:"spread",x:p[0]/1000,y:p[1]/1000,tx:a[0]/1000,ty:a[1]/1000});}}
    if(has(s,"chain")&&src&&!CHAIN){const sc=eff(src);if(sc.aoe){CHAIN=1;for(const o of s.enemies)if(!o.dead&&o!==e){const a=posOf(s,o);if((a[0]-p[0])**2+(a[1]-p[1])**2<=1440000)hit(s,o,Math.floor(e.max*0.1*pks(s,"chain")),sc.type,1,null);}CHAIN=0;s.events.push({k:"blast",x:p[0]/1000,y:p[1]/1000,r:1.2});}}}}
function fire(s,t,c,e){
  const eb=posOf(s,e),near=r2=>s.enemies.filter(o=>{if(o.dead||o===e)return false;const a=posOf(s,o);return(a[0]-eb[0])**2+(a[1]-eb[1])**2<=r2;});
  const area=c.aoe?[e,...near(c.aoe)]:[e];
  hit(s,e,c.dmg,c.type,c.pierce,t);
  if(c.splash)for(const o of near(c.aoe))hit(s,o,c.dmg,c.type,c.pierce,t);
  if(c.slow)for(const o of c.aoe?area:[e])if(!o.noslow)o.slow=c.slow;
  if(c.strip)for(const o of c.aoe?area:[e])o.armor=Math.max(0,o.armor-c.strip);
  if(c.dotT)for(const o of area)o.dot={d:c.dotD,t:c.dotT,type:c.type,src:t.id};
  const chs=[];if(c.chain)for(const o of near(2250000).slice(0,c.chain)){hit(s,o,Math.max(1,c.dmg>>1),c.type,0,t);const q=posOf(s,o);chs.push([q[0]/1000,q[1]/1000]);}
  if(has(s,"ricochet")&&c.type==="kinetic"&&!c.aoe&&!c.chain){let b=null,bd=2250001;for(const o of s.enemies){if(o.dead||o===e||o.ph)continue;const a=posOf(s,o),d=(a[0]-eb[0])**2+(a[1]-eb[1])**2;if(d<bd){bd=d;b=o;}}
    if(b){hit(s,b,Math.max(1,Math.floor(c.dmg*Math.min(.75,.3*pks(s,"ricochet")))),c.type,c.pierce,t);const q=posOf(s,b);chs.push([q[0]/1000,q[1]/1000]);}}
  return chs;
}
function adapt(s){ // next wave resistance = each type's share of damage dealt this wave, scaled by adaptK (80 by default), capped at 75%
  const tot=Object.values(s.dealt).reduce((a,b)=>a+b,0),k=adaptK(s);
  if(tot>0)for(const t in s.res)s.res[t]=Math.min(75,Math.floor(Math.floor(s.dealt[t]*100/tot)*k/100));
  for(const t in s.dealt)s.dealt[t]=0;
  s.events.push({k:"adapt"});
}
function director(s){ // reads the defense and picks one counter for the next 2 waves
  const A=s.towers.filter(t=>ATTACK.includes(t.type));if(A.length<3){s.dirC=null;return;}
  const sig={},why={};let best=0;
  for(const c of s.path){let n=0;for(const t of A){const r=rng(t)/1000;if((t.x-c[0])**2+(t.y-c[1])**2<=r*r)n++;}if(n>best)best=n;}
  let adj=0;for(const t of s.towers)for(const o of s.towers)if(o!==t&&Math.abs(o.x-t.x)<=1&&Math.abs(o.y-t.y)<=1)adj++;
  const choke=A.length>=4?(best/A.length-0.6)*2.5:0,clus=(adj/s.towers.length-1.5)/2;sig.sappers=Math.max(choke,clus)*0.6;why.sappers=choke>=clus?"choke":"cluster";
  const T=netOf(s),thru=new Map();for(const t of s.towers){const p=route(s,T,inReach(T,t),null);if(p)for(let k=0;k<p.length-1;k++){const n=T.nodes[p[k]];if(!n.dep)thru.set(n,(thru.get(n)||0)+1);}}
  let mx=0;for(const v of thru.values())mx=Math.max(mx,v);sig.raiders=s.towers.length>=4?(mx/s.towers.length-0.5)*2:0;why.raiders="raiders";
  sig.unstoppable=(s.towers.filter(t=>eff(t).slow||(t.type==="beacon"&&t.up==="B")).length/A.length-0.25)*2;why.unstoppable="unstoppable";
  sig.spread=(A.filter(t=>{const c=eff(t);return c.aoe||c.chain;}).length/A.length-0.4)*2;why.spread="spread";
  sig.swarm=A.length<=6?(A.reduce((a,t)=>a+(t.tier||0),0)/A.length-1.5)/1.5:0;why.swarm="swarm";
  let far=0;for(const t of A){let d=1e9;for(const c of s.path)d=Math.min(d,(t.x-c[0])**2+(t.y-c[1])**2);far+=Math.sqrt(d);}sig.runners=(far/A.length-2.2)/2;why.runners="runners";
  sig.armor=A.length>=4?(6.5-A.reduce((a,t)=>a+eff(t).dmg,0)/A.length)/3:0;why.armor="armor";
  const recent=s.dirHist||[],cand=Object.keys(sig).map(key=>[key,Math.round(100*sig[key]*(recent.includes(key)?0.35:1))]).filter(c=>c[1]>=15); // weighted pick among clear patterns; recent counters are less likely
  if(!cand.length){s.dirC=null;return;}
  let r=rint(s,cand.reduce((a,c)=>a+c[1],0)),k=cand[0][0];for(const c of cand){if(r<c[1]){k=c[0];break;}r-=c[1];}
  s.dirC={k,from:s.wave+1,until:s.wave+2,why:why[k]};s.dirLast=k;s.dirHist=[k].concat(recent).slice(0,2);s.next=mkWave(s,s.wave+1);s.events.push({k:"director",d:k});}

class Sim{
  constructor(seed,o={w:W,h:H,depots:1}){
    this.log=[];
    const nd0=Math.max(1,(o.depots|0)||DIFF[DIFF[o.diff]?o.diff:"m"].dep(o.w,o.h)),fac=Object.prototype.hasOwnProperty.call(FACTIONS,o.fac)?o.fac:"standard"; // depot count comes from difficulty and map size unless given explicitly
    this.s={seed,tick:0,rs:seed>>>0,diff:DIFF[o.diff]?o.diff:"m",path:[],towers:[],enemies:[],cash:200+((FACTIONS[fac].mods||{}).start||0),hp:10,wave:0,
      phase:"build",queue:[],spawnCd:0,pk:0,rr:1,rri:0,ehp:0,espd:0,nextId:1,events:[],
      res:{kinetic:0,fire:0,shock:0,acid:0},dealt:{kinetic:0,fire:0,shock:0,acid:0},relays:[],pool:POOL*nd0,depots:[],dst:[],blk:[],proj:{},elw:{},els:{},fin:0,fout:0,rin:0,rout:0,fac,efac:[],terrain:[],bog:[],next:[],want:nd0,nd:nd0,w:o.w,h:o.h,perks:[],pl:{},offer:null,stats:{kills:0,earned:0,leaks:{},bosses:0},
      draft:o.draft!==false,dir:!!o.dir,avail:[],weather:"clear",am:1,streak:0,wleak:0,wm:{},nx:null,event:null,bossNext:null,bossLast:null,dirC:null,dirLast:null,dirHist:[],pend:[]};
    this.s.path=genPath(this.s);
    const w=o.w,h=o.h;let tries=0;
    while(this.s.depots.length<this.s.nd&&tries++<500){const d=[Math.floor(w*0.3)+rint(this.s,Math.floor(w*0.4)+1),Math.floor(h*0.2)+rint(this.s,Math.floor(h*0.6)+1)];
      if(!this.onPath(d[0],d[1])&&this.s.depots.every(e=>(e[0]-d[0])**2+(e[1]-d[1])**2>=9))this.s.depots.push(d);}
    for(let y=0;y<h&&!this.s.depots.length;y++)for(let x=0;x<w&&!this.s.depots.length;x++)if(!this.onPath(x,y))this.s.depots.push([x,y]);
    this.s.nd=this.s.depots.length;this.s.dst=this.s.depots.map(()=>POOL);this.s.pool=POOL*this.s.nd;this.s.flow=FLOW*this.s.nd;this.s.cap=POOL*this.s.nd;this.s.nref=0;
    const S=this.s,pk=rint(S,3),ks=Object.keys(EFAC);S.efac=[ks[pk],ks[(pk+1+rint(S,2))%3]];
    S.bog=S.path.map(()=>0);
    const free=(x,y)=>!this.onPath(x,y)&&!S.depots.some(d=>d[0]===x&&d[1]===y)&&!S.terrain.some(c=>c.x===x&&c.y===y);
    const put=(k,n)=>{for(let i=0,tr=0;i<n&&tr<300;tr++){const x=rint(S,w),y=rint(S,h);if(free(x,y)){S.terrain.push({x,y,k});i++;}}};
    const sm=DIFF[S.diff].spots;put("high",Math.max(S.diff==="h"?1:2,Math.round(w*h/75*sm)));put("cache",Math.round(w*h/70*sm));
    for(let n=Math.max(1,Math.round(w*h/90*sm));n>0;n--){const i=rint(S,S.path.length);for(let j=i;j<i+3&&j<S.path.length;j++)S.bog[j]=1;}
    S.next=mkWave(S,1);
    // everything below is drawn after the map, so the same map code always gives the same map
    S.weather=pickWeather(S);
    {const el=Object.keys(EFAC).filter(k=>EFAC[k].elite);S.efac.push(el[rint(S,el.length)]);S.efac.push("vanguard");}
    const allowed=Object.keys(TOWERS).filter(k=>!FACTIONS[fac].lock.includes(k));
    if(S.draft){ // deal two attack towers with different damage types (the faction's primary tower first), so adaptation can't lock a run out on wave 2; then pick a third from three blueprints
      const atk=ATTACK.filter(k=>allowed.includes(k)),pr=FACTIONS[fac].prim,a1=pr&&atk.includes(pr)?pr:atk[rint(S,atk.length)],a2s=atk.filter(k=>TOWERS[k].type!==TOWERS[a1].type),a2=a2s[rint(S,a2s.length)];S.avail=[a1,a2];
      const left=allowed.filter(k=>!S.avail.includes(k)),ls=left.filter(k=>!ATTACK.includes(k)),o3=[];
      if(ls.length){const k=ls[rint(S,ls.length)];o3.push("bp:"+k);left.splice(left.indexOf(k),1);}
      while(o3.length<3&&left.length)o3.push("bp:"+left.splice(rint(S,left.length),1)[0]);
      const i=rint(S,o3.length);[o3[0],o3[i]]=[o3[i],o3[0]];S.offer=o3;}
    else S.avail=allowed.slice();
  }
  onPath(x,y){return this.s.path.some(p=>p[0]===x&&p[1]===y);}
  taken(x,y){const s=this.s;return s.depots.some(d=>d[0]===x&&d[1]===y)||s.towers.some(t=>t.x===x&&t.y===y)||s.relays.some(r=>r.x===x&&r.y===y);}
  apply(a){
    const s=this.s,W=s.w,H=s.h,no=why=>s.events.push({k:"reject",why});
    if(!a||typeof a!=="object")return;
    for(const k of["x","y","tx","ty"])if(k in a&&!Number.isInteger(a[k]))return no("Bad coordinates."); // replays come from outside, so only whole tiles are accepted
    if(a.t==="startWave"){
      if(s.phase!=="build")return no("A wave is already running.");
      if(s.offer)return no(s.wave===0?"Choose a starting tower first.":"Choose a reward first.");
      if(s.event)return no("Answer the event first.");
      for(const o of s.towers.concat(s.relays))o.fresh=false;
      s.wave++;s.phase="wave";s.wleak=0;s.wm=s.nx||{};s.nx=null;s.queue=s.next;
      if(s.wm.cnt){const base=s.queue.filter(k=>k!=="boss"),extra=Math.floor(s.queue.length*(s.wm.cnt-1));for(let i=0;i<extra&&base.length;i++)s.queue.splice(rint(s,s.queue.length),0,base[rint(s,base.length)]);}
      s.next=mkWave(s,s.wave+1);s.spawnCd=1;s.pk=0;
      s.ehp=ehpOf(s.wave);s.espd=30+2*Math.min(s.wave,10)+Math.min(20,Math.floor(Math.max(0,s.wave-10)/2)); // speed keeps creeping up after wave 10
    }else if(a.t==="place"){
      const cfg=TOWERS[a.tower];
      if(!cfg||!Object.prototype.hasOwnProperty.call(TOWERS,a.tower)||a.x<0||a.y<0||a.x>=W||a.y>=H)return no("Out of bounds.");
      if(FACTIONS[s.fac].lock.includes(a.tower))return no("Your faction cannot build that.");
      if(!s.avail.includes(a.tower))return no("You haven't unlocked that tower yet.");
      if(a.tower==="rig"&&s.towers.filter(t=>t.type==="rig").length>=2)return no("At most 2 Salvage Rigs.");
      if(this.onPath(a.x,a.y))return no("Towers cannot go on the path.");
      if(this.taken(a.x,a.y))return no("That tile is taken.");
      if(s.cash<costOf(s,a.tower))return no("Not enough cash.");
      const pc=costOf(s,a.tower);s.cash-=pc;const t={id:s.nextId++,spent:pc,fresh:s.phase==="build",dmg:0,kills:0,tier:0,x:a.x,y:a.y,type:a.tower,cd:0,ammo:0,on:false,up:null,fu:0,ru:0,pw:0,age:0,dt:"kinetic",lim:0,hp:0,
        hpm:thpMul(s),rm:rngMul(s),hi:s.terrain.some(c=>c.k==="high"&&c.x===a.x&&c.y===a.y)};if(FACTIONS[s.fac].rule==="scavenge")t.bm=2;t.hp=mhp(t);s.towers.push(t);
    }else if(a.t==="relay"){
      if(a.x<0||a.y<0||a.x>=W||a.y>=H)return no("Out of bounds.");
      if(this.onPath(a.x,a.y))return no("Relays cannot go on the path.");
      if(this.taken(a.x,a.y))return no("That tile is taken.");
      if(s.cash<relayCost(s))return no("Not enough cash.");
      const pc=relayCost(s);s.cash-=pc;const r={spent:pc,fresh:s.phase==="build",x:a.x,y:a.y,hi:isHigh(s,a.x,a.y),hp:0,up:null,ld:0,lds:0,hpm:rhpMul(s)};r.hp=rmax(r);s.relays.push(r);
    }else if(a.t==="upgrade"){
      if(a.b!=="A"&&a.b!=="B")return no("Cannot upgrade that.");
      const rl=s.relays.find(r=>r.x===a.x&&r.y===a.y);
      if(rl){const u=RUPG[a.b];if(!u||rl.up)return no("Cannot upgrade that.");if(a.b==="A"&&s.relays.filter(r=>r.up==="A").length>=2*s.nd)return no("At most 2 refineries per depot.");if(s.cash<u.cost)return no("Not enough cash.");
        const h0=rmax(rl);s.cash-=u.cost;rl.spent+=u.cost;rl.up=a.b;rl.hp+=rmax(rl)-h0;if(a.b==="A")rl.st=0;return;}
      const t=s.towers.find(t=>t.x===a.x&&t.y===a.y);
      if(t&&t.up&&t.up!==a.b)return no("This tower is already on its "+t.up+" branch.");
      const u=t&&nextTier(t,a.b);
      if(!u||FACTIONS[s.fac].lockUp.includes(t.type+"."+a.b))return no(t&&t.tier>=4?"That tower is fully upgraded.":"Cannot upgrade that.");
      if(t.tier===3&&s.towers.some(o=>o!==t&&o.type===t.type&&o.up===a.b&&o.tier>=4))return no("You can only have one "+u.n+"."); // each tier 4 tower is unique
      const uc=upCost(s,t.type,u);if(s.cash<uc)return no("Not enough cash.");
      const hb=mhp(t);s.cash-=uc;t.spent+=uc;t.up=a.b;t.tier=(t.tier||0)+1;t.hp+=mhp(t)-hb;
    }else if(a.t==="decoy"){
      const t=s.towers.find(t=>t.type==="decoy"&&t.x===a.x&&t.y===a.y);
      if(!t||!Object.prototype.hasOwnProperty.call(GLYPH,a.k))return no("Cannot do that.");
      t.dt=a.k;
    }else if(a.t==="project"){
      const P=Object.prototype.hasOwnProperty.call(PROJECTS,a.k)&&PROJECTS[a.k];if(!P)return no("No such project.");
      if(PL(s,a.k)>=PMAX)return no("That project is complete.");
      const c=projCost(s,a.k);if(s.cash<c)return no("Not enough cash.");
      s.cash-=c;s.proj[a.k]=PL(s,a.k)+1;if(a.k==="walls")s.hp+=4;if(a.k==="plating")perkStats(s);if(a.k==="intel")s.rr=(s.rr||0)+1;
      s.events.push({k:"project",p:a.k,l:s.proj[a.k]});
    }else if(a.t==="block"){ // toggle a supply link between two nodes (depot or relay) so ammo can't use it
      const T=netOf(s),f=(x,y)=>T.nodes.find(n=>n.x===x&&n.y===y),A=f(a.x,a.y),B=f(a.tx,a.ty);
      if(!A||!B||A===B||(A.x-B.x)**2+(A.y-B.y)**2>Math.max(lr(A),lr(B)))return no("There is no supply link there.");
      const k=lkey(A,B),i=s.blk.indexOf(k);if(i>=0)s.blk.splice(i,1);else s.blk.push(k);s.events.push({k:"link",blocked:i<0,x:A.x,y:A.y,tx:B.x,ty:B.y});
    }else if(a.t==="sell"){
      const i=s.towers.findIndex(t=>t.x===a.x&&t.y===a.y);
      if(i<0){const j=s.relays.findIndex(r=>r.x===a.x&&r.y===a.y);if(j<0)return no("Nothing to sell there.");s.cash+=refundOf(s,s.relays[j]);unlink(s,s.relays[j]);s.relays.splice(j,1);return;}
      s.cash+=refundOf(s,s.towers[i]);s.towers.splice(i,1);
    }else if(a.t==="reroll"){ // swap the offer on the table for a fresh one; one reroll per run, more from the Field Intelligence project
      if(!s.offer)return no("There is nothing to reroll.");
      if((s.rr||0)<1)return no("No rerolls left. The Field Intelligence project adds more.");
      const old=s.offer;s.rr--;s.rri=(s.rri||0)+1;if(s.wave===0)rerollDraft(s,old);else rollOffer(s,old);s.events.push({k:"reroll",left:s.rr});
    }else if(a.t==="perk"){
      if(a.k==="skip"&&s.offer&&s.wave>0){s.offer=null;s.events.push({k:"perk",p:"skip"});return;} // rewards after a wave can be skipped; the starting tower pick can't
      if(!s.offer||!s.offer.includes(a.k))return no("That is not on offer.");
      s.offer=null;
      if(a.k.startsWith("bp:")){s.avail.push(a.k.slice(3));s.events.push({k:"perk",p:a.k});return;}
      s.perks.push(a.k);const n=s.pl[a.k]=(s.pl[a.k]||0)+1;
      if(a.k==="chest")s.cash+=Math.round(120*Math.pow(.6,n-1));if(a.k==="repairs")s.hp+=Math.max(1,Math.round(3*Math.pow(.6,n-1)));
      perkStats(s);
      s.events.push({k:"perk",p:a.k});
    }else if(a.t==="event"){
      if(!s.event)return no("There is no event to answer.");
      const k=s.event.k,ev=EVENTS[k];let r=null;
      if(a.c==="yes"){
        if(ev.cost&&s.cash<ev.cost)return no("Not enough cash.");if(ev.cost)s.cash-=ev.cost;
        const nx=s.nx||(s.nx={});
        if(k==="convoy"){s.cash+=150;nx.cnt=1.5;}else if(k==="mercs")nx.hp=.75;else if(k==="sabotage")nx.spd=.7;
        else if(k==="market"){const F=FACTIONS[s.fac],left=Object.keys(TOWERS).filter(x=>!F.lock.includes(x)&&!s.avail.includes(x));if(left.length){r=left[seeded(s,"market")(left.length)];s.avail.push(r);}else s.cash+=ev.cost;}
        else if(k==="overtime"){nx.rate=.8;for(const t of s.towers)t.hp=Math.max(1,t.hp-Math.floor(mhp(t)*0.3));}
        else if(k==="refugees"){s.hp+=3;s.am=(s.am||1)*1.15;}else if(k==="cache")s.cash+=60;
        else if(k==="gamble"){if(rint(s,2)){s.cash+=200;r="won";}else{s.hp=Math.max(1,s.hp-2);r="lost";}}
      }
      s.events.push({k:"eventDone",e:k,c:a.c==="yes"?"yes":"no",r});s.event=null;
    }
  }
  step(actions=[]){
    const s=this.s;
    if(s.phase==="over")return;
    s.events=[];
    for(const a of actions){this.log.push([s.tick,a]);this.apply(a);}
    if(s.phase==="build"){ // between waves the world is frozen: no supply made or used, no upkeep, healing or cooldowns; links are refreshed so status stays right
      const T=netOf(s),dc=dcap(s);for(let i=0;i<s.nd;i++)s.dst[i]=Math.min(s.dst[i],dc);supplyTotals(s);
      for(const t of s.towers){t.on=inReach(T,t).some(i=>T.dist[i]>=0);t.lim=0;t.fu=t.ru=0;}for(const r of s.relays)r.ld=r.lds=0;s.fin=s.fout=s.rin=s.rout=0;s.elw={};s.els={};
      s.tick++;return;}
    if(s.queue.length&&--s.spawnCd<=0){ // enemies come in packs a tenth of a second apart; a boss always enters alone, and a spread formation never packs
      const k=s.queue.shift(),sp=dirOn(s,s.wave)==="spread",P=sp?1:packOf(s.wave),nk=s.queue[0];s.enemies.push(spawn(s,k,0));s.pk=(s.pk||0)+1;
      if(s.pk<P&&k!=="boss"&&nk&&nk!=="boss")s.spawnCd=3;
      else{s.spawnCd=Math.max(3,Math.round((k==="swarmer"?6:14)*(s.pk+1)/2*gapK(s.wave)))*(sp?2:1);s.pk=0;}
    }
    for(const e of s.enemies)if(e.bk&&!e.dead)bossTick(s,e);
    const J=s.towers.filter(o=>o.type==="beacon"&&o.up==="B"&&o.pw>0&&o.hp>0);for(const e of s.enemies)e.jv=0;
    for(const e of s.enemies){const E=ENEMIES[e.k];if(!e.dead&&(E.heal||E.blink||E.drain))unitTick(s,e,J);}
    {const B=s.enemies.filter(e=>!e.dead&&ENEMIES[e.k].guard);for(const e of s.enemies)if(e.gd)e.gd=0; // bulwarks shield the enemies around them
     for(const b of B){const p=posOf(s,b);for(const e of s.enemies)if(e!==b&&!e.dead){const a=posOf(s,e);if((a[0]-p[0])**2+(a[1]-p[1])**2<=2250000)e.gd=1;}}}
    {const L=s.enemies.filter(e=>!e.dead&&ENEMIES[e.k].aura);for(const e of s.enemies){if(e.aa)e.aa=0;if(e.hs)e.hs=0;} // warlords armor up and heralds hurry the enemies around them
     for(const b of L){const p=posOf(s,b),A=ENEMIES[b.k].aura;for(const e of s.enemies)if(e!==b&&!e.dead){const a=posOf(s,e);if((a[0]-p[0])**2+(a[1]-p[1])**2<=2250000){if(A==="armor")e.aa=3;else e.hs=1;}}}}
    if(s.tick%10===0)for(const e of s.enemies){ // enemy attacks on relays and towers, 3 times a second
      if(e.dead||e.ph)continue;const p=posOf(s,e),jw=J.length?jamOf(J,p).wk:1; // jammed enemies still attack, for less
      const E=ENEMIES[e.k],dev=e.bk&&BOSSES[e.bk].ab==="devour";let atk=E.atk||0,raid=E.raid||1,reach=2250000;
      if(e.bk){if(dev){atk=0;raid=6;reach=4000000;}if(e.af.includes("siege")){atk*=2;reach=4000000;}}
      const lu=(atk||E.raid||E.sap||E.lob)&&s.towers.find(o=>{if(o.type!=="decoy"||o.up!=="A"||o.hp<=0)return false;const L=eff(o).lure;return(o.x*1000-p[0])**2+(o.y*1000-p[1])**2<=L*L;});
      if(E.sap){let tg=lu||null,bd=2250001;if(!tg)for(const t of s.towers){if(t.hp<=0)continue;const d=(t.x*1000-p[0])**2+(t.y*1000-p[1])**2;if(d<bd){bd=d;tg=t;}}
        if(tg){const cx=lu?lu.x*1000:p[0],cy=lu?lu.y*1000:p[1];for(const t of s.towers)if(t.hp>0&&(t===tg||(t.x*1000-cx)**2+(t.y*1000-cy)**2<=1440000))t.hp=Math.max(0,t.hp-dm(s,t,Math.floor(mhp(t)*0.45),jw));
          e.dead=true;s.events.push({k:"blast",x:p[0]/1000,y:p[1]/1000,r:1.2});}continue;}
      if(E.lob){let tg=null,bd=-1;for(const t of s.towers){if(t.hp<=0)continue;const d=(t.x*1000-p[0])**2+(t.y*1000-p[1])**2;if(d<=9000000&&d>bd){bd=d;tg=t;}} // bombardiers lob at the farthest tower within 3 tiles
        if(tg){let mul=jw;if(lu&&lu!==tg){const sh=eff(lu).lsh||.6;lu.hp=Math.max(0,lu.hp-dm(s,lu,Math.max(1,Math.round(E.lob*sh)),jw));mul*=1-sh;} // a lure takes its share, or all of it when it is the target
          tg.hp=Math.max(0,tg.hp-dm(s,tg,E.lob,mul));s.events.push({k:"lob",x:p[0]/1000,y:p[1]/1000,tx:tg.x,ty:tg.y});}continue;}
      let mul=jw;if(lu){const sh=eff(lu).lsh||.6;lu.hp=Math.max(0,lu.hp-dm(s,lu,Math.max(1,Math.round((atk||E.raid)*sh)),jw));mul*=1-sh;} // a lure takes its share; the rest still lands
      const hr=has(s,"hardened")?1-Math.min(.75,.5*pks(s,"hardened")):1;
      for(const r of s.relays){const dx=r.x*1000-p[0],dy=r.y*1000-p[1];if(dx*dx+dy*dy<=reach){const rd=dm(s,r,raid,mul*hr)*(Wx(s).relaydmg||1);r.hp-=rd;if(dev)e.hp=Math.min(e.max,e.hp+Math.floor(e.max*0.015));}}
      if(atk)for(const t of s.towers)if(t.hp>0){const dx=t.x*1000-p[0],dy=t.y*1000-p[1];if(dx*dx+dy*dy<=reach)t.hp=Math.max(0,t.hp-dm(s,t,atk,mul));}}
    const zap=(FACTIONS[s.fac].rule==="livewire"?4:0)+Math.round(4*pks(s,"livewire"));
    if(zap&&s.tick%30===15)for(const r of s.relays){let b=null,bd=2250001;for(const e of s.enemies){if(e.dead||e.ph)continue;const p=posOf(s,e),d=(r.x*1000-p[0])**2+(r.y*1000-p[1])**2;if(d<bd){bd=d;b=e;}}
      if(b){const p=posOf(s,b);hit(s,b,zap,"shock",0,null);s.events.push({k:"zap",x:r.x,y:r.y,tx:p[0]/1000,ty:p[1]/1000});}}
    if(s.relays.some(r=>r.hp<=0)){for(const r of s.relays)if(r.hp<=0)unlink(s,r);s.relays=s.relays.filter(r=>r.hp>0);s.events.push({k:"relayLost"});}
    const T=netOf(s); // each source fills its own store; towers pull from the nearest source that has supply, along a route with room, so full or blocked links are routed around
    {let made=0;const dc=dcap(s),df=dflow(s);for(let i=0;i<s.nd;i++){const v=Math.min(dc,s.dst[i]+df);made+=v-s.dst[i];s.dst[i]=v;}
     for(const r of s.relays)if(r.up==="A"){const v=Math.min(REFCAP,(r.st||0)+REFFLOW);made+=v-(r.st||0);r.st=v;}s.fin+=made;}
    {const left=T.nodes.map(n=>n.dep?1e9:rcap(n,s)),nT=s.towers.length,off=nT?s.tick%nT:0; // each relay passes at most rcap ammo per tick; the starting tower rotates so no tower always goes first
     for(let ii=0;ii<nT;ii++){const t=s.towers[(ii+off)%nT],A=inReach(T,t);t.on=A.some(i=>T.dist[i]>=0);t.lim=0;if(t.cut>0)t.cut--; // a leech nearby cuts the tower off from supply
      if(!t.on||t.hp<=0||t.cut>0)continue;let want=Math.min(capOf(t)-t.ammo,4);
      for(let g=0;want>0&&g<4;g++){const p=route(s,T,A,left);
        if(!p){t.lim=route(s,T,A,null)?1:2;break;} // 1 = every route with supply is full, 2 = every source it can reach is empty
        const src=T.nodes[p[p.length-1]];let take=Math.min(want,stockOf(s,src));for(let k=0;k<p.length-1;k++)take=Math.min(take,left[p[k]]);if(take<=0)break;
        if(src.dep)s.dst[src.i]-=take;else src.st-=take;
        for(let k=0;k<p.length-1;k++){left[p[k]]-=take;const n=T.nodes[p[k]];if(!n.dep)n.ld+=take;}
        for(let k=0;k+1<p.length;k++){const key=lkey(T.nodes[p[k]],T.nodes[p[k+1]]);s.elw[key]=(s.elw[key]||0)+take;}
        t.ammo+=take;want-=take;s.fout+=take;t.fu+=take;}}}
    supplyTotals(s);
    const END=(s.path.length-1)*1000;
    for(const e of s.enemies){if(e.dot&&s.tick%10===0){hit(s,e,e.dot.d,e.dot.type,1,s.towers.find(o=>o.id===e.dot.src));if(e.dot&&(e.dot.t-=10)<=0)e.dot=null;}if(e.dead)continue;
      if(e.slow>0){if(e.noslow)e.slow=0;else e.slow--;}let v=e.slow>0?e.spd>>1:e.spd;if(s.bog[(e.pos/1000)|0]&&!e.noslow)v=Math.floor(v*0.6);if(e.hs)v=Math.floor(v*1.25);
      if(J.length){const jo=jamOf(J,posOf(s,e));if(jo.m<1&&!e.noslow)v=Math.floor(v*jo.m);e.jv=jo.v;}
      e.pos+=v;if(e.pos>=END){e.dead=true;const lk=ENEMIES[e.k].leak||1;s.hp-=lk;s.wleak+=lk;s.stats.leaks[e.k]=(s.stats.leaks[e.k]||0)+lk;s.events.push({k:"leak",n:lk});}}
    for(const t of s.towers){
      if(t.pw>0)t.pw--;if(t.hp<=0)continue;if(t.stun>0){t.stun--;continue;}if(t.cd>0){t.cd--;continue;}
      const cfg=eff(t),rr=rng(t);let best=null,bp=null;
      if(cfg.sup){if(t.ammo>=cfg.draw){t.ammo-=cfg.draw;t.pw=cfg.cd+2;t.cd=cfg.cd;if(t.type==="beacon")s.events.push({k:"pulse",x:t.x,y:t.y,r:rr/1000,jam:!!cfg.jam});}continue;}
      if(cfg.decoy){let tg=null;for(const e of s.enemies){if(e.dead||e.ph)continue;const p=posOf(s,e);if((t.x*1000-p[0])**2+(t.y*1000-p[1])**2<=rr*rr){tg=p;break;}}
        if(tg&&t.ammo>=cfg.draw){t.ammo-=cfg.draw;t.cd=cfg.cd;s.dealt[t.dt]+=cfg.fake;s.events.push({k:"shot",x:t.x,y:t.y,tx:tg[0]/1000,ty:tg[1]/1000,dmg:t.dt,tw:"decoy"});}continue;}
      if(cfg.heal){if(t.ammo>=cfg.draw){const hs=[];for(const o of s.towers.concat(s.relays)){if(o===t&&!cfg.self)continue;const mx=o.type?mhp(o):rmax(o);if(o.hp<mx&&(o.x-t.x)**2+(o.y-t.y)**2<=(rr/1000)**2){o.hp=Math.min(mx,o.hp+cfg.heal);hs.push([o.x,o.y]);}}if(hs.length){t.ammo-=cfg.draw;t.cd=cfg.cd;s.events.push({k:"heal",x:t.x,y:t.y,r:rr/1000,hs});}}continue;}
      for(const e of s.enemies){
        if(e.dead||e.ph)continue;
        const p=posOf(s,e),dx=t.x*1000-p[0],dy=t.y*1000-p[1];
        const d2=dx*dx+dy*dy;if(d2<=rr*rr&&(!cfg.minr||d2>=cfg.minr*cfg.minr)&&(!best||e.pos>best.pos)){best=e;bp=p;}
      }
      const bu=buffOf(s,t);let d0=has(s,"lean")?Math.max(1,Math.round(cfg.draw*(1-Math.min(.5,.2*pks(s,"lean"))))):cfg.draw;
      const dr=bu.dm>1?Math.ceil(d0*bu.dm):d0,cm=bu.cm*rateMul(s,cfg.type);
      if(best&&t.ammo>=dr){
        const fort=FACTIONS[s.fac].rule==="fortress"&&s.towers.some(o=>o!==t&&Math.abs(o.x-t.x)<=1&&Math.abs(o.y-t.y)<=1),dmul=(t.hi?1.25:1)*(fort?1.15:1);
        t.cd=cm!==1?Math.max(1,Math.floor(cfg.cd*cm)):cfg.cd;t.ammo-=dr;XM=dmul;const ch=fire(s,t,cfg,best);XM=1;
        s.events.push({k:"shot",x:t.x,y:t.y,tx:bp[0]/1000,ty:bp[1]/1000,dmg:cfg.type,tw:t.type,br:t.up,tr:t.tier,aoe:cfg.aoe||0,ch});
      }
    }
    if(s.pend.length){s.enemies.push(...s.pend);s.pend=[];}
    s.enemies=s.enemies.filter(e=>!e.dead);
    if(s.hp<=0)s.phase="over";
    else if(s.phase==="wave"&&!s.queue.length&&!s.enemies.length)this.waveEnd();
    if(s.tick%30===29){s.rin=s.fin;s.rout=s.fout;s.fin=0;s.fout=0;for(const t of s.towers){t.ru=t.fu;t.fu=0;}for(const r of s.relays){r.lds=r.ld;r.ld=0;}s.els=s.elw;s.elw={};}s.tick++;
  }
  waveEnd(){const s=this.s,W0=s.wave,onCache=c=>s.towers.some(o=>o.x===c.x&&o.y===c.y)||s.relays.some(o=>o.x===c.x&&o.y===c.y),caches=s.terrain.filter(c=>c.k==="cache"&&onCache(c)).length;
    s.phase="build";s.cash+=Math.floor((25+3*W0)*incomeMul(s))+6*caches;
    for(const t of s.towers){if(t.cut)t.cut=0;if(has(s,"repairs"))t.hp=mhp(t);else if(t.hp>0)t.hp=Math.min(mhp(t),t.hp+Math.floor(mhp(t)/4));}
    if(has(s,"interest")){const q=pks(s,"interest");s.cash+=Math.min(Math.round(25*q),Math.floor(s.cash*.08*q));}
    for(const o of s.towers)if(o.type==="rig"&&o.hp>0&&o.pw>0){const c=eff(o);s.cash+=(c.inc||0)+(c.grow||0)*Math.min(c.capw||0,o.age);if(c.grow)o.age++;}
    s.streak=s.wleak?0:(s.streak||0)+1;
    if(W0%3===0)rollOffer(s);
    adapt(s);

    if(!s.offer&&W0>=4&&W0%3===1&&W0%BOSSN!==0)rollEvent(s);
    if((W0+2)%BOSSN===0)rollBoss(s,W0+2);
    if(s.dir&&W0>=3&&W0%2===1)director(s);else if(s.dirC&&s.dirC.until<=W0)s.dirC=null;
    s.wm={};
    s.events.push({k:"cache",n:caches});}
  act(actions=[]){const s=this.s;if(s.phase==="over")return;s.events=[];for(const a of actions){this.log.push([s.tick,a]);this.apply(a);}} // apply actions while paused, without advancing time
  observe(){return JSON.parse(JSON.stringify(this.s));}
}

function verifyReplay(sim){ // rebuild the run from seed + action log and compare final state
  const s=sim.s,r=new Sim(s.seed,{w:s.w,h:s.h,depots:s.want,fac:s.fac,diff:s.diff,draft:s.draft,dir:s.dir}),by={};
  for(const[t,a]of sim.log)(by[t]??=[]).push(a);
  for(let t=0;t<s.tick;t++)r.step(by[t]);if(by[s.tick])r.act(by[s.tick]);
  return JSON.stringify(r.observe())===JSON.stringify(sim.observe());
}

/* ===== SHARED HELPERS: map codes, the daily map, and replay records (used by the page, the server check and bots) ===== */
function mapCodeOf(s){return s.w+"x"+s.h+"-"+s.diff+"-"+s.seed;}
function dailySeed(day){let h=2166136261;for(const ch of "supplyline-daily-"+day){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;} // day = "YYYY-MM-DD"
const dailyCode=day=>"20x12-m-"+dailySeed(day);
function recordOf(sim){const s=sim.s;return{v:SIM_VERSION,opts:{seed:s.seed,w:s.w,h:s.h,fac:s.fac,diff:s.diff,draft:s.draft,dir:s.dir},ticks:s.tick,log:sim.log.map(e=>[e[0],e[1]]),
  result:{wave:s.wave,phase:s.phase,hp:s.hp,kills:s.stats.kills,bosses:s.stats.bosses||0}};}
function replayIndex(rec){const by=new Map();for(const[t,a]of rec.log){if(!by.has(t))by.set(t,[]);by.get(t).push(a);}return by;}
function checkReplay(rec,lim={}){ // rebuilds a recorded run from its settings and actions, and reports what it really reached
  const bad=reason=>({ok:false,reason});
  try{
    if(!rec||typeof rec!=="object")return bad("not a replay");
    if(String(rec.v)!==SIM_VERSION)return bad("recorded on version "+rec.v+"; this is version "+SIM_VERSION);
    const o=rec.opts||{},int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
    if(!int(o.seed,0,4294967295)||!int(o.w,10,50)||!int(o.h,6,30)||!Object.prototype.hasOwnProperty.call(FACTIONS,o.fac)||!Object.prototype.hasOwnProperty.call(DIFF,o.diff)||typeof o.draft!=="boolean"||typeof o.dir!=="boolean")return bad("bad settings");
    if(!int(rec.ticks,0,lim.maxTicks||3000000))return bad("bad length");
    if(!Array.isArray(rec.log)||rec.log.length>(lim.maxLog||30000))return bad("bad action log");
    let last=0;for(const e of rec.log){if(!Array.isArray(e)||e.length!==2||!int(e[0],last,rec.ticks)||!e[1]||typeof e[1]!=="object"||typeof e[1].t!=="string")return bad("bad action log entry");last=e[0];}
    const by=replayIndex(rec),sim=new Sim(o.seed,{w:o.w,h:o.h,fac:o.fac,diff:o.diff,draft:o.draft,dir:o.dir});
    for(let t=0;t<rec.ticks&&sim.s.phase!=="over";t++)sim.step(by.get(t)||[]);
    if(sim.s.phase!=="over"&&by.has(rec.ticks))sim.act(by.get(rec.ticks));
    const s=sim.s;return{ok:true,sim,wave:s.wave,phase:s.phase,hp:s.hp,kills:s.stats.kills,bosses:s.stats.bosses||0,code:mapCodeOf(s)};
  }catch(e){return bad("replay crashed: "+(e&&e.message||e));}}
if(typeof module!=="undefined"&&module.exports)module.exports={SIM_VERSION,Sim,verifyReplay,checkReplay,recordOf,replayIndex,mapCodeOf,dailySeed,dailyCode,
  TOWERS,UPG,RUPG,ENEMIES,PERKS,TPK,PROJECTS,FACTIONS,RULES,BOSSES,AFFIX,WEATHER,EVENTS,DIRECTOR,EFAC,DIFF,GLYPH,costOf,upCost,relayCost,projCost,packOf,gapK,rateMul,lr,feeds,LINK2,CLINK2,posOf,eff,rng,tree,netOf,route,inReach,attach,capOf,rcap,rmax,dcap,dflow,lkey,tierOf,nextTier,lvl};
