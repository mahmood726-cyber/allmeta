/* Opt-in diagnostics and rank correlation; existing fits and plots are untouched. */
(function(root){
 'use strict';
 const node=typeof module!=='undefined'&&module.exports;
 const B=node?require('./parity-b2.js'):root.AlmRareParityB2;
 const P={};
 let latest=null;
 const A=node?null:root.AlmRareParity;
 if(A)A.outputs.push(f=>{latest=P.diagnostics(f);return {};});
 P.diagnostics=function(f){
  return {status:f.ok?'The engine reports success; this is not a certified gradient check.':`Fit refused: ${f.error||'unknown reason'}`,
   theta:f.theta??null,se:f.se_theta??null,tau2:f.tau2??null,k:f.k??null,
   iterations:f.iterations??null,boundary:f.boundary??null,seMethod:f.se_method??null,
   gradientCertified:false,note:'Iterations and SE method describe this page engine, not the R optimizer. Boundary means a variance parameter reached the engine boundary threshold. Missing metadata is unavailable, never inferred from finite output.'};
 };
 function tail(z){
  if(z===0)return 1;
  const x=Math.abs(z)/Math.SQRT2,t=1/(1+.5*x);
  return Math.min(1,t*Math.exp(-x*x-1.26551223+t*(1.00002368+t*(.37409196+t*(.09678418+t*(-.18628806+t*(.27886807+t*(-1.13520398+t*(1.48851587+t*(-.82215223+t*.17087277))))))))));
 }
 function groups(a){const m=new Map();a.forEach(x=>m.set(x,(m.get(x)||0)+1));return [...m.values()];}
 P.ranktest=function(rows,exact=true){
  let effects;
  try{effects=B.studyEffects(rows);}catch(e){throw Error(e.message);}
  const usable=effects.filter(r=>r.yi!==null&&r.vi!==null),omitted=effects.filter(r=>r.yi===null||r.vi===null);
  const n=usable.length;if(n<2)throw Error(`Rank test requires at least 2 usable rows; got ${n}`);
  const sw=usable.reduce((s,r)=>s+1/r.vi,0),mean=usable.reduce((s,r)=>s+r.yi/r.vi,0)/sw;
  // Begg-Mazumdar standardized fixed-effect residuals, compared with sampling variances.
  const x=usable.map(r=>(r.yi-mean)/Math.sqrt(r.vi-1/sw)),y=usable.map(r=>r.vi);
  let score=0;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)score+=Math.sign(x[i]-x[j])*Math.sign(y[i]-y[j]);
  const gx=groups(x),gy=groups(y),pairs=n*(n-1)/2;
  const sum=(g,fn)=>g.reduce((s,t)=>s+fn(t),0),tx=sum(gx,t=>t*(t-1)/2),ty=sum(gy,t=>t*(t-1)/2);
  const denom=Math.sqrt((pairs-tx)*(pairs-ty));
  if(!denom)return {tau:null,p:null,k:n,method:'undefined (constant ranks)',omitted};
  const tau=score/denom,ties=tx>0||ty>0;let p,method;
  if(!exact&&n===2)return {tau,p:null,k:n,method:'undefined normal approximation for two studies (R)',omitted};
  if(exact&&!ties){
   // Inversion-count probabilities for permutations; avoids factorial overflow.
   let dist=[1];
   for(let m=2;m<=n;m++){const next=Array(dist.length+m-1).fill(0);for(let i=0;i<dist.length;i++)for(let j=0;j<m;j++)next[i+j]+=dist[i]/m;dist=next;}
   p=dist.reduce((s,v,i)=>s+(Math.abs(pairs-2*i)>=Math.abs(score)?v:0),0);method='exact';
  }else{
   let variance=(n*(n-1)*(2*n+5)-sum(gx,t=>t*(t-1)*(2*t+5))-sum(gy,t=>t*(t-1)*(2*t+5)))/18;
   variance+=sum(gx,t=>t*(t-1))*sum(gy,t=>t*(t-1))/(2*n*(n-1));
   if(n>2)variance+=sum(gx,t=>t*(t-1)*(t-2))*sum(gy,t=>t*(t-1)*(t-2))/(9*n*(n-1)*(n-2));
   p=tail(score/Math.sqrt(variance));method=ties?'asymptotic (ties)':'asymptotic';
  }
  return {tau,p:Math.min(1,p),k:n,method,omitted};
 };
 function mount(){
  const doc=root.document,section=doc.createElement('section');section.className='panel';section.setAttribute('aria-label','Optional GLMM batch 4 tools');
  function el(tag,text,parent){const e=doc.createElement(tag);e.textContent=text||'';parent.appendChild(e);return e;}
  const details=el('details','',section);el('summary','Optional rank-correlation asymmetry test',details);
  el('p','Begg-Mazumdar two-sided Kendall test of standardized fixed-effect residuals against sampling variances. Exact without ties (metafor default); tied ranks use a tie-adjusted normal approximation without continuity correction. This is not proof of publication bias. No GLMM is refitted.',details);
  const ta=el('textarea','',el('label','Rank-test data: label, events_T, n_T, events_C, n_C ',details));ta.rows=8;
  el('p','Study effects use +0.5 in all four cells only for zero-cell studies. Double-zero and double-full studies are excluded. Fractional counts and NA are accepted; omissions retain row numbers and labels.',details);
  const copy=el('button','Copy current Studies',details);copy.type='button';
  const mode=el('select','',el('label','Rank-test inference ',details));
  el('option','Exact when no ties (R default)',mode).value='exact';el('option','Normal approximation',mode).value='asymptotic';
  const run=el('button','Run rank-correlation test',details);run.type='button';
  const out=el('pre','',details);out.style.whiteSpace='pre-wrap';out.setAttribute('role','status');
  function clear(){out.textContent='Inputs changed. Run rank-correlation test to refresh.';}
  copy.addEventListener('click',()=>{ta.value=doc.getElementById('src').value;clear();});details.addEventListener('input',clear);details.addEventListener('change',clear);
  run.addEventListener('click',()=>{try{out.textContent=JSON.stringify(P.ranktest(B.parse(ta.value),mode.value==='exact'),null,2);}catch(e){out.textContent=e.message;}});
  const diagnostic=el('details','',section);el('summary','Optional iteration and convergence diagnostics',diagnostic);
  el('p','Run the batch-1 optional analysis, then display its engine metadata here. No fit runs automatically. UM.RS remains R-only.',diagnostic);
  const show=el('button','Show latest batch-1 diagnostics',diagnostic);show.type='button';
  const report=el('pre','',diagnostic);report.style.whiteSpace='pre-wrap';report.setAttribute('role','status');
  show.addEventListener('click',()=>{report.textContent=latest?JSON.stringify(latest,null,2):'Run a successful batch-1 optional analysis first.';});
  const first=doc.querySelector('section[aria-label="Optional GLMM parity tools"]');
  if(first)for(const event of ['input','change','click'])first.addEventListener(event,()=>{latest=null;report.textContent='Batch-1 inputs or analysis changed. Display diagnostics again after a successful run.';},true);
  doc.body.appendChild(section);
 }
 if(node)module.exports=P;else{root.AlmRareParityB4=P;if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',mount);else mount();}
})(typeof window!=='undefined'?window:globalThis);
