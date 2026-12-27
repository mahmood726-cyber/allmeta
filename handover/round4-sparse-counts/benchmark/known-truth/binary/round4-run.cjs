'use strict';
const fs=require('fs'),path=require('path'),{Worker,isMainThread,workerData}=require('worker_threads');
const {GRID,dataset}=require('./sim.cjs'),grid=require('./round4-grid.cjs');
const scratch=path.resolve(__dirname,'../../../.codex-scratch/round4');
const sets={dev:grid,first:GRID,fresh:require('./fresh-conditions.json'),last:require('./last-conditions.json')};
const groups={mh:['mh_mult_t','mh_dl_t','mh_pm_t','mh_sandwich_t','mh_sandwich_floor_t','mh_mult_z','mh_pm_z','round3','mh','iv_reml_wald','emu_metabin_common','emu_metabin_random','emu_metabin_random_hk'],cmel:['cmel_profile','cmel_bartlett'],umfs:['umfs_profile','umfs_bartlett'],beta:['betabin_profile']};
function valid(f){return f&&[f.est,f.lo,f.hi].every(Number.isFinite)&&f.lo<=f.est&&f.est<=f.hi;}
function mainWorker({set,group,worker,workers,to}) {
  const {METHODS}=require('./methods.cjs'),MH=require('./round4-mh.cjs');
  const PR=group==='mh'?null:require('./round4-profile.cjs');
  const out=path.join(scratch,set,group);fs.mkdirSync(out,{recursive:true});
  for(const [idx,c] of sets[set].entries()){
    if(idx%workers!==worker)continue;
    const file=path.join(out,c.id+'.json');if(fs.existsSync(file))continue;
    const acc=Object.fromEntries(groups[group].map(n=>[n,{n:to,ok:0,cover:0,sb:0,sq:0,width:[],errors:{},fallback:0}]));
    const answers=Object.fromEntries(groups[group].map(n=>[n,[]]));
    const start=Date.now();
    for(let rep=1;rep<=to;rep++){
      const rows=dataset(c,rep,20261226);let result={},error={};
      if(rows.every(r=>r.e1+r.e0===0)){for(const n of groups[group])error[n]='no events';}
      else if(group==='mh'){
        try{Object.assign(result,MH.intervals(rows));}catch(e){for(const n of groups[group].slice(0,7))error[n]=e.message;}
        for(const n of groups[group].slice(7))try{result[n]=n==='round3'?MH.round3(rows):METHODS[n](rows);}catch(e){error[n]=e.message;}
      } else {
        try{
          if(group==='beta')result.betabin_profile=PR.beta(rows);
          else{const p=PR.profiles(rows,group==='cmel'?'CM.EL':'UM.FS');result[group+'_profile']=p.plain;result[group+'_bartlett']=p.bartlett;}
        }catch(e){for(const n of groups[group])error[n]=e.message;}
      }
      for(const n of groups[group]){
        const a=acc[n],f=result[n];
        if(!valid(f)){const key=error[n]||'non-finite or unordered result';a.errors[key]=(a.errors[key]||0)+1;answers[n].push(null);continue;}
        a.ok++;a.cover+=+(f.lo<=c.theta&&c.theta<=f.hi);a.sb+=f.est-c.theta;a.sq+=(f.est-c.theta)**2;a.width.push(f.hi-f.lo);
        if(f.fallback)a.fallback++;answers[n].push([f.est,f.lo,f.hi]);
      }
    }
    const stats={};
    for(const [n,a] of Object.entries(acc)){a.width.sort((x,y)=>x-y);stats[n]={n:a.n,ok:a.ok,cover:a.cover,fail:(a.n-a.ok)/a.n,coverage:a.ok?a.cover/a.ok:null,coverageAll:a.cover/a.n,bias:a.ok?a.sb/a.ok:null,rmse:a.ok?Math.sqrt(a.sq/a.ok):null,width:a.width[a.width.length>>1]??null,errors:a.errors,fallback:a.fallback};}
    fs.writeFileSync(file,JSON.stringify({cell:c,seedBase:20261226,from:1,to,stats,answers,ms:Date.now()-start}));
    console.log(set,group,c.id,Date.now()-start);
  }
}
if(!isMainThread)mainWorker(workerData);
else{
  const arg=(n,d)=>{const i=process.argv.indexOf('--'+n);return i<0?d:process.argv[i+1];};
  const set=arg('set','dev'),group=arg('group','mh'),workers=+arg('workers','6'),to=+arg('reps','500');
  if(!sets[set]||!groups[group]||to<1||to>500)throw Error('Only the authorized development sets, up to 500 repetitions, are supported');
  Promise.all(Array.from({length:workers},(_,worker)=>new Promise((resolve,reject)=>{const w=new Worker(__filename,{workerData:{set,group,workers,worker,to}});w.on('error',reject);w.on('exit',code=>code===0?resolve():reject(Error('worker exit '+code)));}))).catch(e=>{console.error(e);process.exitCode=1;});
}
module.exports={sets,groups,valid};
