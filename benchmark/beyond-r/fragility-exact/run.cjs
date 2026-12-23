// Greedy (fragility::frag.ma procedure) vs exact minimum fragility index.
// usage: node run.cjs [nSim=200] [maxEvals=400000]
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.resolve(__dirname,'../../..');
const ctx={console,Math};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
for(const f of ['shared/ma-core.js','shared/fragility.js','fragility/parity-engine.js','fragility/exact-fi.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),ctx);
const nSim=+process.argv[2]||200,maxEvals=+process.argv[3]||4e5;
let seed=20261221;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
const binom=(n,p)=>{let x=0;for(let i=0;i<n;i++)if(rnd()<p)x++;return x;};
const sets=[];
const fx=JSON.parse(fs.readFileSync(path.join(root,'fragility/tests/fixtures/B3.json'),'utf8'));
for(const c of fx.cases)sets.push({id:'fixture '+c.id,studies:c.studies,options:c.options||{}});
for(let s=0;s<nSim;s++){const k=3+Math.floor(rnd()*6),base=0.05+rnd()*0.25,or=0.45+rnd()*0.35,st=[];
 for(let i=0;i<k;i++){const n=40+Math.floor(rnd()*160),p0=Math.min(.9,base*(0.7+0.6*rnd())),odds=p0/(1-p0)*or,p1=odds/(1+odds);st.push({e1:binom(n,p1),n1:n,e0:binom(n,p0),n0:n});}
 sets.push({id:'sim '+s,studies:st,options:{measure:'OR'}});}
const rows=[];let sig=0,proven=0,smaller=0,unproven=0,sumG=0,sumE=0,overs=[];
for(const c of sets){let r;try{r=ctx.FragilityExact.exactFI(c.studies,c.options,{maxEvals});}catch(e){continue;}
 if(r.greedyFI===null)continue;sig++;
 if(r.proven){proven++;sumG+=r.greedyFI;sumE+=r.exactFI;if(r.exactFI<r.greedyFI){smaller++;overs.push(r.greedyFI-r.exactFI);}}else unproven++;
 rows.push({id:c.id,k:c.studies.length,greedy:r.greedyFI,exact:r.proven?r.exactFI:null,searchedUpTo:r.searchedUpTo,evals:r.evaluations});}
const sum={maxEvals,datasets:sets.length,significant:sig,proven,unproven,greedyAboveExact:smaller,
 pctGreedyAboveExact:+(100*smaller/Math.max(1,proven)).toFixed(1),meanGreedy:+(sumG/Math.max(1,proven)).toFixed(2),meanExact:+(sumE/Math.max(1,proven)).toFixed(2),
 medianOverstatement:overs.sort((a,b)=>a-b)[Math.floor(overs.length/2)]||0,maxOverstatement:overs[overs.length-1]||0};
fs.writeFileSync(path.join(__dirname,'results.json'),JSON.stringify({summary:sum,rows},null,1));
console.log(JSON.stringify(sum,null,1));
