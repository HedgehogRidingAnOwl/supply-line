#!/usr/bin/env node
/* Run checker: re-plays every uploaded run that is still pending, using the sim file for the version it was
   recorded on, and writes back what the run really reached. Only checked runs appear on the leaderboards.
   Runs on a schedule in GitHub Actions (.github/workflows/verify-runs.yml), or by hand:
     SUPABASE_URL=https://xyz.supabase.co SUPABASE_SERVICE_KEY=... node tools/verify-runs.js [--minutes 8] [--batch 25] [--dry]
   SUPABASE_SERVICE_KEY is the secret key (sb_secret_... or the legacy service_role key). It bypasses row-level
   security, so keep it in GitHub secrets only: never in config.js or anywhere on the website. */
const fs=require('fs'),path=require('path');
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i>0?process.argv[i+1]:d;};
const ROOT=path.join(__dirname,'..'),BASE=(process.env.SUPABASE_URL||'').replace(/\/+$/,''),KEY=process.env.SUPABASE_SERVICE_KEY||'';
const MINUTES=+arg('minutes',8),BATCH=Math.max(1,Math.min(100,+arg('batch',25))),DRY=process.argv.includes('--dry');
const sims={};
function loadSim(v){if(!/^[0-9A-Za-z._-]{1,20}$/.test(String(v)))return null;if(v in sims)return sims[v];
  const f=path.join(ROOT,'sim','sim-v'+v+'.js');sims[v]=fs.existsSync(f)?require(f):null;return sims[v];}
function checkRow(r){ // returns {ok, wave, kills, bosses, reason}
  const no=reason=>({ok:false,reason});
  const S=loadSim(r.sim_version);if(!S)return no('unknown game version '+r.sim_version);
  const rec=r.replay;if(!rec||String(rec.v)!==String(r.sim_version))return no('replay version does not match the run');
  const res=S.checkReplay(rec);if(!res.ok)return no(res.reason);
  const o=rec.opts;if(res.code!==r.map_code||o.fac!==r.fac||o.draft!==r.draft||o.dir!==r.dir)return no('run settings do not match the replay');
  if(r.daily){if(S.dailyCode(String(r.daily).slice(0,10))!==r.map_code)return no('not the daily map for '+r.daily);
    const hrs=(new Date(r.created_at)-new Date(String(r.daily).slice(0,10)+'T00:00:00Z'))/3.6e6;if(!(hrs>-36&&hrs<60))return no('uploaded outside the daily window');}
  if(res.wave!==r.claimed_wave)return no('claimed wave '+r.claimed_wave+' but the replay reaches wave '+res.wave);
  if(r.finished&&res.phase!=='over')return no('marked finished but the replay is still running');
  return{ok:true,wave:res.wave,kills:res.kills,bosses:res.bosses};}
async function api(method,url,body){const h={apikey:KEY,'Content-Type':'application/json',Prefer:'return=minimal'};if(!KEY.startsWith('sb_'))h.Authorization='Bearer '+KEY; // new secret keys go in apikey only; legacy JWT keys in both
  const res=await fetch(BASE+url,{method,headers:h,body:body?JSON.stringify(body):undefined});
  if(!res.ok)throw new Error(method+' '+url.split('?')[0]+' failed: '+res.status+' '+(await res.text()).slice(0,300));
  return method==='GET'?res.json():null;}
async function main(){
  if(!BASE||!KEY){console.error('Set SUPABASE_URL and SUPABASE_SERVICE_KEY.');process.exit(1);}
  const end=Date.now()+MINUTES*60000,seen=new Set();let n=0,good=0;
  while(Date.now()<end){
    const rows=await api('GET','/rest/v1/runs?status=eq.pending&select=id,user_id,sim_version,map_code,fac,draft,dir,daily,claimed_wave,finished,replay,created_at&order=created_at.asc&limit='+BATCH);
    const todo=rows.filter(r=>!seen.has(r.id));if(!todo.length)break;
    for(const r of todo){if(Date.now()>end)break;seen.add(r.id);const t0=Date.now();let res;
      try{res=checkRow(r);}catch(e){res={ok:false,reason:'checker error: '+(e&&e.message||e)};}
      const patch={status:res.ok?'verified':'rejected',wave:res.ok?res.wave:null,reason:res.ok?null:String(res.reason).slice(0,300),checked_at:new Date().toISOString()};
      if(res.ok){patch.kills=res.kills;patch.bosses=res.bosses;}
      if(!DRY)await api('PATCH','/rest/v1/runs?id=eq.'+r.id,patch);
      n++;if(res.ok)good++;console.log('run '+r.id+': '+(res.ok?'verified, wave '+res.wave:'rejected, '+res.reason)+' ('+(Date.now()-t0)+' ms)'+(DRY?' [dry run]':''));}}
  console.log('Checked '+n+' run'+(n===1?'':'s')+', '+good+' verified.');}
if(require.main===module)main().catch(e=>{console.error(e.message||e);process.exit(1);});
else module.exports={checkRow,loadSim};
