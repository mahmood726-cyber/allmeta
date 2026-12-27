'use strict';
const fs=require('fs'),path=require('path'),cp=require('child_process');
const {dataset}=require('./sim.cjs'),grid=require('./round4-grid.cjs');
const root=path.resolve(__dirname,'../../../.codex-scratch/round4');fs.mkdirSync(root,{recursive:true});
const rscript=process.env.RSCRIPT;
if(!rscript||!fs.existsSync(rscript))throw Error('Set RSCRIPT to installed native R 4.6.0 Rscript');
const workers=+(process.env.R4_WORKERS||1);
if(!Number.isInteger(workers)||workers<1)throw Error('Invalid R4_WORKERS');
const names=['rma_default','metabin_common','metabin_random','metabin_random_hk'];
// Preserve complete four-arm datasets; discard only interrupted partial records.
const complete=new Set(),old=fs.readdirSync(root).filter(f=>/^native-\d+\.txt$/.test(f));
let next=0;
for(const name of old){
 next=Math.max(next,+name.match(/\d+/)[0]+1);
 const file=path.join(root,name),text=fs.readFileSync(file,'utf8'),records=new Map(),headers=[];
 if(!text.trim())continue;
 const lines=text.split(/\r?\n/);if(!text.endsWith('\n'))lines.pop();
 for(const line of lines){
  const a=line.trim().split(/\s+/);if(a[0]==='VERSIONS'){headers.push(line);continue;}
  if(!line.trim())continue;
  if(a.length!==6||!grid.some(c=>c.id===+a[0])||!Number.isInteger(+a[1])||+a[1]<1||+a[1]>100||!names.includes(a[2])){
   throw Error('Invalid native record in '+name+': '+line);
  }
  const key=a[0]+'_'+a[1],r=records.get(key)||{};
  if(r[a[2]])throw Error('Duplicate native row '+key+' '+a[2]);
  r[a[2]]=line;records.set(key,r);
 }
 if(headers.length!==1)throw Error('Expected one VERSIONS line in '+name);
 const clean=headers.slice();
 for(const [key,r]of records)if(names.every(n=>r[n])){
  if(complete.has(key))throw Error('Duplicate native dataset '+key);
  complete.add(key);clean.push(...names.map(n=>r[n]));
 }
 const cleaned=clean.join('\n')+'\n';
 if(cleaned!==text){fs.writeFileSync(file+'.tmp',cleaned);fs.renameSync(file+'.tmp',file);}
}
console.log('Resuming native R:',complete.size,'complete datasets retained; workers',workers);
async function run(w){
 const shard=next+w;
 const csv=path.join(root,'native-'+shard+'.csv'),out=path.join(root,'native-'+shard+'.txt'),err=path.join(root,'native-'+shard+'.err');
 let lines=['key,id,rep,e1,n1,e0,n0'];
 for(const c of grid.filter((_,i)=>i%workers===w))for(let rep=1;rep<=100;rep++){
  if(complete.has(c.id+'_'+rep))continue;
  for(const r of dataset(c,rep,20261226))lines.push(c.id+'_'+String(rep).padStart(3,'0')+','+c.id+','+rep+','+r.e1+','+r.n1+','+r.e0+','+r.n0);
 }
 if(lines.length===1)return;
 fs.writeFileSync(csv,lines.join('\n')+'\n');lines=null;
 const fd=fs.openSync(out,'w'),fe=fs.openSync(err,'w');
 await new Promise((resolve,reject)=>{const p=cp.spawn(rscript,['--vanilla',path.join(__dirname,'round4-native.R'),csv],
 {cwd:root,windowsHide:true,env:{...process.env,TMPDIR:root,TMP:root,TEMP:root,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1'},stdio:['ignore',fd,fe]});
 console.log('R worker',w,'pid',p.pid);p.on('error',reject);p.on('exit',c=>c===0?resolve():reject(Error('R worker '+w+' exit '+c)));});
 fs.closeSync(fd);fs.closeSync(fe);console.log('R worker complete',w);
}
Promise.all(Array.from({length:workers},(_,w)=>run(w))).catch(e=>{console.error(e);process.exitCode=1;});
