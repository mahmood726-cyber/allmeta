import vm from 'node:vm';
import {moduleAt,read,extract,context,load,core,piUpper} from './stat-rule-harness.mjs';
export const largeDfCases=[];
const cache=new Map();
function engine(file){
 if(cache.has(file))return cache.get(file);
 const c=context({sum:a=>a.reduce((s,x)=>s+x,0),CONFIG:{},AppState:{settings:{}}}),src=read(file);
 vm.runInContext(read('shared/stats-qt.js'),c);
 for(const name of ['lgamma','betainc','regularizedBeta','erf','dnorm','pnorm','qnorm','dt','pt','qt','interpretPredictionInterval']){
  const matches=[...src.matchAll(new RegExp('function\\s+'+name+'\\(', 'g'))];
  if(!matches.length)continue;
  // Do not extract pnorm text embedded in a worker Blob string. Use the page's real declaration.
  const occurrence=name==='pnorm'?matches.findLastIndex(m=>/^\s*$/.test(src.slice(src.lastIndexOf('\n',m.index)+1,m.index))):0;
  if(occurrence>=0)c[name]=vm.runInContext(extract(file,name,{occurrence}).expression,c);
 }
 cache.set(file,c);return c;
}
for(const r of moduleAt('hub/shared/tests/unit/helpers/stat-rule-large-df.json')){
 const hk=r.name==='calculateHKSJ',standard=r.name==='predictionInterval_Standard';
 largeDfCases.push({...r,id:r.file+':'+r.name+':large-df',rule:hk?'c':'b',
  documented:'No page statement of normal substitution above df=10000 found; pt() source comment only',
  input:standard?'mu=.2,se=.3,tau2=.1,k=10002,95%':'10002 effects=.2,variances=1,tau2=0,95%',
  note:'Original qt solves a CDF that substitutes the normal above df=10000. Difference exceeds 1e-6.',
  evaluate(){const c=engine(r.file),fn=vm.runInContext(extract(r.file,r.name).expression,c),k=10002,y=Array(k).fill(.2),v=Array(k).fill(1);
   const f=hk?fn(y,v,.2,0):standard?fn(.2,.3,.1,k):fn(y,v,0);
   return {now:hk?f.ci_upper:f.upper,expected:standard?piUpper(.2,.3,.1,k):.2+core._qt(.975,k-1)/Math.sqrt(k)};
  }});
}
largeDfCases.push({id:'hta-nma-large-df-normal',file:'HTA/src/engine/nma.js',line:1795,rule:'b',
 documented:'No page statement of normal substitution above df=1000 found',input:'1003 effect summaries with mean=.2,se=.3,tauSquared=.1',
 note:'Internal method counts effect summaries, not source studies; changes df and normal substitution together.',
 evaluate(){const {NetworkMetaAnalysis}=load(['HTA/src/engine/nma.js'],['NetworkMetaAnalysis']);const f=new NetworkMetaAnalysis();
  f.results={tau:Math.sqrt(.1),tauSquared:.1,I2:0,effects:Array.from({length:1003},()=>({mean:.2,se:.3}))};
  return {now:f.calculateHeterogeneity().predictionInterval.upper,expected:piUpper(.2,.3,.1,1003)};
 }});
