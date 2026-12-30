// Supporting finite differential evidence, run serially after mutation work.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const here=new URL('./',import.meta.url),root=new URL('../../',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('mutants.json',here),'utf8'));
function load(id,mutation){
  const p=manifest.pages[id],text=readFileSync(new URL(p.file,root),'utf8').replace(/\r\n?/g,'\n');
  assert.equal(createHash('sha256').update(text).digest('hex'),p.sourceSha256);
  const lines=text.split('\n');
  if(mutation){const m=p.mutants.find(m=>m.id===mutation);assert.equal(lines[m.line-1],m.context);lines[m.line-1]=m.context.replace(m.from,m.to);}
  const c={module:{exports:{}},require:createRequire(new URL(p.file,root))};vm.runInNewContext(lines.join('\n'),c,{filename:p.file});return c.module.exports;
}
const page='exact-rare-events',id='M07',a=load(page),b=load(page,id),differences=[];
let seed=20261229,cases=0;
const u=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
function equal(x,y,label){
  if(typeof x==='number' && typeof y==='number'){if(!Object.is(x,y))differences.push({label,original:String(x),mutant:String(y)});return;}
  if(x && typeof x==='object'){assert.deepEqual(Object.keys(x),Object.keys(y));for(const k of Object.keys(x))equal(x[k],y[k],label+'/'+k);return;}
  if(x!==y)differences.push({label,original:x,mutant:y});
}
for(let i=0;i<80;i++){
  const rows=Array.from({length:1+i%5},()=>{const n=2+Math.floor(u()*12),m=2+Math.floor(u()*12);return {n,m,x:Math.floor(u()*(n+1)),y:Math.floor(u()*(m+1))};});
  // Ensure at least one informative study, retaining lower-support offsets in other rows.
  rows[0]={n:5,m:7,x:i%6,y:1+i%5};
  for(const measure of ['OR','RR'])for(const level of [0.8,0.95]){
    equal(a.fit(rows,{measure,level}),b.fit(rows,{measure,level}),`${i}/${measure}/${level}`);cases++;
    for(const theta of [-8,-1,0,1,8])equal(a.cdf(rows,theta,measure),b.cdf(rows,theta,measure),`${i}/${measure}/${theta}`);
  }
}
const result=[{page,id,sourceSha256:manifest.pages[page].sourceSha256,cases,cdfComparisons:cases*5,domain:'80 deterministic artificial tables/sets, k=1..5, OR/RR, levels .8/.95, theta -8,-1,0,1,8; every returned field compared exactly, including infinities',differences}];
writeFileSync(new URL('results/comparison.json',here),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result.map(({page,id,cases,cdfComparisons,differences})=>({page,id,cases,cdfComparisons,differences:differences.length}))));
