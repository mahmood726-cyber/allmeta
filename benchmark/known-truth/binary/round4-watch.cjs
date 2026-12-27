'use strict';
// Finish remaining beta sets and score only after all authorized runs complete.
// Never selects/freezes, invokes Git or accesses the network.
const fs=require('fs'),path=require('path'),cp=require('child_process');
const root=path.resolve(__dirname,'../../../.codex-scratch/round4'),repo=path.resolve(__dirname,'../../..');
const expected={dev:720,first:144,fresh:48,last:48},groups=['mh','cmel','umfs','beta'];
const count=(set,g)=>{const d=path.join(root,set,g);return fs.existsSync(d)?fs.readdirSync(d).filter(f=>/^\d+\.json$/.test(f)).length:0;};
function nativeCount(){let n=0;for(const f of fs.readdirSync(root).filter(x=>/^native-\d+\.txt$/.test(x)))n+=fs.readFileSync(path.join(root,f),'utf8').split(/\r?\n/).filter(x=>/^\d+ \d+ /.test(x)).length;return n;}
function run(args){return new Promise((resolve,reject)=>{const p=cp.spawn(process.execPath,args,{cwd:repo,windowsHide:true,stdio:'inherit'});p.on('error',reject);p.on('exit',c=>c===0?resolve():reject(Error('child exit '+c)));});}
(async()=>{
 fs.writeFileSync(path.join(root,'watcher.pid'),String(process.pid));
 let betaStarted=false,betaDone=false,betaJob=null;
 for(;;){
  const status={at:new Date().toISOString(),nativeRows:nativeCount(),requiredNativeRows:288000,sets:{}};
  for(const set in expected)status.sets[set]=Object.fromEntries(groups.map(g=>[g,{complete:count(set,g),required:expected[set]}]));
  fs.writeFileSync(path.join(root,'status.json'),JSON.stringify(status,null,2)+'\n');
  if(!betaStarted&&count('dev','beta')===720){
   betaStarted=true;
   betaJob=(async()=>{for(const set of ['first','fresh','last'])await run([path.join(__dirname,'round4-run.cjs'),'--set',set,'--group','beta','--workers','2']);betaDone=true;})();
  }
  if(betaDone&&status.nativeRows===288000&&Object.entries(status.sets).every(([,s])=>groups.every(g=>s[g].complete===s[g].required))){
   await betaJob;await run([path.join(__dirname,'round4-score.cjs')]);
   fs.writeFileSync(path.join(root,'READY-FOR-REVIEW.txt'),'All development scores complete. Review results and native agreement before selecting and freezing; no rule has been frozen.\n');break;
  }
  await new Promise(resolve=>setTimeout(resolve,30000));
 }
})().catch(e=>{fs.writeFileSync(path.join(root,'WATCHER-FAILED.txt'),e.stack+'\n');console.error(e);process.exitCode=1;});
