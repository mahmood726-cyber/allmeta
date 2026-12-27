'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {GRID}=require('./sim.cjs'),grid=require('./round4-grid.cjs');
const root=path.resolve(__dirname,'../../../.codex-scratch/round4');
const SETS={dev:grid,first:GRID,fresh:require('./fresh-conditions.json'),last:require('./last-conditions.json')};
const GROUPS=['mh','cmel','umfs','beta'];
const median=x=>{const z=x.filter(Number.isFinite).sort((a,b)=>a-b);return z[z.length>>1]??null;};
const band=s=>s.ok/s.n>=.99&&s.coverage>=.93&&s.coverage<=.97;
function score(a,truth){
 let ok=0,cov=0,sb=0,sq=0;const w=[];
 for(const f of a){if(!f||!f.every(Number.isFinite))continue;ok++;cov+=+(f[1]<=truth&&truth<=f[2]);sb+=f[0]-truth;sq+=(f[0]-truth)**2;w.push(f[2]-f[1]);}
 return {n:a.length,ok,cover:cov,coverage:ok?cov/ok:null,coverageAll:cov/a.length,fail:(a.length-ok)/a.length,bias:ok?sb/ok:null,rmse:ok?Math.sqrt(sq/ok):null,width:median(w)};
}
function summarize(cs){
 const valid=cs.filter(s=>Number.isFinite(s.coverage));
 return {settings:cs.length,inBand:cs.filter(band).length,minCoverage:valid.length?Math.min(...valid.map(s=>s.coverage)):null,
 below90:valid.filter(s=>s.coverage<.9).length,above99:valid.filter(s=>s.coverage>.99).length,
 meanBias:valid.reduce((s,x)=>s+x.bias,0)/valid.length,meanAbsBias:valid.reduce((s,x)=>s+Math.abs(x.bias),0)/valid.length,
 medianWidth:median(cs.map(s=>s.width)),meanFail:cs.reduce((s,x)=>s+x.fail,0)/cs.length,maxFail:Math.max(...cs.map(s=>s.fail))};
}
function load(set,groups=GROUPS,allowPartial=false){
 const all={};
 for(const c of SETS[set]){
  const x={cell:c,stats:{},answers:{}};
  for(const g of groups){const file=path.join(root,set,g,c.id+'.json');if(!fs.existsSync(file)){if(allowPartial)continue;throw Error('Missing '+file);}
   const r=JSON.parse(fs.readFileSync(file,'utf8'));if(r.to!==500||r.from!==1||r.seedBase!==20261226)throw Error('Run contract '+file);
   Object.assign(x.stats,r.stats);Object.assign(x.answers,r.answers);}
  all[c.id]=x;
 }
 return all;
}
function totals(all,names){
 const out={};
 for(const n of names){
  const cells=Object.values(all).filter(x=>x.stats[n]),part=alloc=>cells.filter(x=>x.cell.alloc===alloc).map(x=>x.stats[n]);
  out[n]={all:summarize(cells.map(x=>x.stats[n])),oneToFour:summarize(part(4)),fourToOne:summarize(part(.25))};
 }
 return out;
}
function native(js){
 const all=Object.fromEntries(grid.map(c=>[c.id,{cell:c,stats:{},answers:{}}])),versions=new Set(),files=[];
 for(const f of fs.readdirSync(root).filter(f=>/^native-\d+\.txt$/.test(f))){
  const data=fs.readFileSync(path.join(root,f),'utf8');files.push({file:f,sha256:crypto.createHash('sha256').update(data).digest('hex')});
  for(const line of data.split(/\r?\n/)){
   if(!line.trim())continue;
   const a=line.trim().split(/\s+/);if(a[0]==='VERSIONS'){versions.add(a.slice(1).join(' '));continue;}
   if(a.length!==6||!all[+a[0]]||!(+a[1]>=1&&+a[1]<=100))throw Error('Invalid native row: '+line);
   const x=all[+a[0]],arr=x.answers[a[2]]??(x.answers[a[2]]=Array(100).fill(undefined)),i=+a[1]-1;
   if(arr[i]!==undefined)throw Error('Duplicate native row: '+line);
   const vals=a.slice(3).map(Number);arr[i]=vals.every(Number.isFinite)?vals:null;
  }
 }
 if(versions.size!==1)throw Error('Native VERSIONS missing or inconsistent');
 const map={rma_default:'iv_reml_wald',metabin_common:'emu_metabin_common',metabin_random:'emu_metabin_random',metabin_random_hk:'emu_metabin_random_hk'};
 const agreement={};
 for(const [r,j]of Object.entries(map)){
  const ag=agreement[r]={datasets:0,bothAnswer:0,bothFail:0,rOnly:0,jsOnly:0,over1e3:0,over1e4:0,maxAbs:[0,0,0],worst:null};
  for(const c of grid){
   const a=all[c.id].answers[r];if(!a||a.some(x=>x===undefined))throw Error('Incomplete native run '+c.id+' '+r);
   all[c.id].stats[r]=score(a,c.theta);
   for(let i=0;i<100;i++){
    ag.datasets++;const x=a[i],y=js[c.id].answers[j][i];
    if(!x&&!y){ag.bothFail++;continue;}if(!x){ag.jsOnly++;continue;}if(!y){ag.rOnly++;continue;}
    ag.bothAnswer++;const d=x.map((v,k)=>Math.abs(v-y[k])),mx=Math.max(...d);
    if(mx>.001)ag.over1e3++;if(mx>.0001)ag.over1e4++;
    if(mx>Math.max(...ag.maxAbs))ag.worst={id:c.id,rep:i+1,r:x,js:y};
    d.forEach((v,k)=>ag.maxAbs[k]=Math.max(ag.maxAbs[k],v));
   }
  }
 }
 return {all,versions:[...versions],files,agreement,summary:totals(all,Object.keys(map))};
}
if(require.main===module){
 const partial=process.argv.includes('--partial'),sets={};
 for(const set of Object.keys(SETS)){
  const all=load(set,partial?['mh']:GROUPS,partial),names=[...new Set(Object.values(all).flatMap(x=>Object.keys(x.stats)))];
  sets[set]={summary:totals(all,names),cells:Object.values(all).map(({cell,stats})=>({cell,stats}))};
 }
 const out={seedBase:20261226,repetitions:[1,500],allocationConvention:'control:treatment; alloc=nTreatment/nControl',sets};
 if(!partial){
  const js=load('dev'),r=native(js);out.native={versions:r.versions,files:r.files,agreement:r.agreement,summary:r.summary,cells:Object.values(r.all).map(({cell,stats})=>({cell,stats}))};
  const matched=Object.fromEntries(Object.entries(js).map(([id,x])=>[id,{cell:x.cell,stats:Object.fromEntries(Object.entries(x.answers).map(([n,a])=>[n,score(a.slice(0,100),x.cell.theta)]))}]));
  out.matched100=totals(matched,Object.keys(matched[5001].stats));
  fs.writeFileSync(path.join(__dirname,'round4-results.json'),JSON.stringify(out)+'\n');
 }
 if(partial)fs.writeFileSync(path.join(__dirname,'round4-mh-results.json'),JSON.stringify(out)+'\n');
 for(const [set,s] of Object.entries(sets))for(const [n,t]of Object.entries(s.summary))console.log(set,n,t.all.inBand,t.oneToFour.inBand,t.fourToOne.inBand);
}
module.exports={score,summarize,load,totals,native,band,SETS};
