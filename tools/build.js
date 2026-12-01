#!/usr/bin/env node
/* Builds the site from src/:
     index.html            the game, with the sim, UI and online code inlined; loads config.js for the online features
     sim/sim-v<N>.js       the simulation on its own, for the run checker, bots and anyone reading the rules
     v/<N>/index.html      a frozen copy of this version, so replays recorded on it keep working after updates
   Usage:  node tools/build.js                       build the site
           node tools/build.js --standalone out.html  also write a single file with no config.js (offline / preview copy) */
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),src=f=>fs.readFileSync(path.join(root,'src',f),'utf8');
const page=src('page.html'),sim=src('sim.js'),ui=src('ui.js'),online=src('online.js');
const m=/const SIM_VERSION="([^"]+)"/.exec(sim);if(!m)throw new Error('SIM_VERSION not found in src/sim.js');
const V=m[1];
for(const[name,code]of[['sim.js',sim],['ui.js',ui],['online.js',online]])if(/<\/script/i.test(code))throw new Error(name+' contains "</script", which would break the inlined page');
const fill=(cfgTag)=>page.replace('<!--CONFIG-->',()=>cfgTag).replace('<script>/*SIM*/</script>',()=>'<script>\n'+sim+'</script>')
  .replace('<script>/*UI*/</script>',()=>'<script>\n'+ui+'</script>').replace('<script>/*ONLINE*/</script>',()=>'<script>\n'+online+'</script>');
const write=(rel,text)=>{const f=path.join(root,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,text);console.log('wrote',rel,(text.length/1024).toFixed(0)+' KB');};
write('index.html',fill('<script src="config.js"></script>'));
write('sim/sim-v'+V+'.js',sim);
write('v/'+V+'/index.html',fill('<script src="../../config.js"></script>'));
if(!fs.existsSync(path.join(root,'.nojekyll')))write('.nojekyll','');
const i=process.argv.indexOf('--standalone');if(i>0&&process.argv[i+1]){const out=path.resolve(process.argv[i+1]);fs.writeFileSync(out,fill(''));console.log('wrote',out);}
console.log('Sim version '+V+'. Bump SIM_VERSION in src/sim.js whenever a change alters how runs play out.');
