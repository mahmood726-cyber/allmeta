/* Optional additive interaction sensitivity, derived from the public EValue
 * manual (Mathur et al., E-values for effect modification) and the RD bias
 * bound of Ding & VanderWeele (2016). Independent of the earlier calculators.
 * Inputs are probabilities, sample sizes, and exposure prevalences, not events.
 * Oracle: EValue 4.1.4. Bisection solves the bias bound to machine precision. */
(function(root) {
 'use strict';
 const stats=typeof module==='object'&&module.exports?require('../shared/stats-qt.js'):root.AlmStats;
 const fail=(row,value,why)=>{throw new RangeError('Interaction row '+row+'='+JSON.stringify(value)+': '+why);};
 const finite=(x,k)=>{if(typeof x[k]!=='number'||!Number.isFinite(x[k])) fail(k,x[k],'expected a finite number');};
 // Normal survival approximation (absolute error < 8e-8), avoiding 1-CDF cancellation.
 function survival(z) {
  if(Number.isNaN(z)) return NaN;
  if(z<0) return 1-survival(-z);
  const t=1/(1+.2316419*z);
  return Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*t*(.319381530+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
 }
 function quantile(p) {return p<0||p>1?NaN:(stats||root.AlmStats).qnorm(p);}
 function stratum(x,z,B,negative) {
  const p=x['p'+z+'_1'],q=x['p'+z+'_0'],f=x['f'+z];
  const a=negative?f*B+1-f:f+(1-f)/B;
  const b=negative?f+(1-f)/B:f*B+1-f;
  // R's reported SE uses the downward RD bound in either bias direction,
  // including uncertainty in the exposure prevalence f (delta method).
  const u=f+(1-f)/B,v=f*B+1-f,n1=x['n'+z+'_1'],n0=x['n'+z+'_0'];
  const df=(B-1)*(p/B-q);
  return {stratum:String(z),RD:a*p-b*q,se:Math.sqrt(u*u*p*(1-p)/n1+v*v*q*(1-q)/n0+df*df*f*(1-f)/(n1+n0))};
 }
 function table(x,B,dir,alpha) {
  const a=stratum(x,1,dir==='negative'?1:B,false);
  const b=stratum(x,0,dir==='positive'?1:B,true);
  const rows=[a,b,{stratum:'effectMod',RD:a.RD-b.RD,se:Math.hypot(a.se,b.se)}];
  const z=quantile(1-alpha/2);
  return rows.map(r=>({...r,lo:r.RD-z*r.se,hi:r.RD+z*r.se,pval:2*survival(Math.abs(r.RD/r.se))}));
 }
 function interaction(input) {
  const x={true:0,alpha:.05,unidirBias:false,unidirBiasDirection:null,...input};
  for(const k of ['p1_1','p1_0','n1_1','n1_0','f1','p0_1','p0_0','n0_1','n0_0','f0','true','alpha']) finite(x,k);
  if(!['est','CI'].includes(x.stat)) fail('stat',x.stat,'expected est or CI');
  if(typeof x.unidirBias!=='boolean') fail('unidirBias',x.unidirBias,'expected true or false');
  if(x.unidirBias && x.unidirBiasDirection==null) fail('unidirBiasDirection',x.unidirBiasDirection,'required for unidirectional bias');

  if(x.unidirBiasDirection!=null&&!['positive','negative','unknown'].includes(x.unidirBiasDirection)) fail('unidirBiasDirection',x.unidirBiasDirection,'expected positive, negative or unknown');
  const observed=(x.p1_1-x.p1_0)-(x.p0_1-x.p0_0);
  // Equal risk differences can subtract to about -3e-17 in floating point: that is a contrast of zero, not a negative one.
  if(observed< -1e-12) fail('interaction contrast',observed,'recode strata so that stratum 1 minus stratum 0 is nonnegative');


  if(x.unidirBias && x.unidirBiasDirection==='unknown') {
   const results=['positive','negative'].map(d=>interaction({...x,unidirBiasDirection:d}));
   const best=results[0].evalues[0].evalue<results[1].evalues[0].evalue?0:1;
   return {...results[best],candidates:results.map(r=>({biasDir:r.evalues[0].biasDir,evalue:r.evalues[0].evalue,biasFactor:r.evalues[0].biasFactor,isMin:r.evalues[0].evalue===results[best].evalues[0].evalue}))};
  }
  const dir=x.unidirBias?x.unidirBiasDirection:'potentially multidirectional';
  const value=B=>table(x,B,dir,x.alpha)[2][x.stat==='CI'?'lo':'RD'];
  if(value(1)<=x.true) return {evalues:[{evalue:1,biasFactor:1,bound:null,biasDir:dir}]};
  let low=1,high=2;
  while(high<200&&value(high)>x.true) high=Math.min(200,high*2);
  if(!Number.isFinite(value(high))||value(high)>x.true) fail('true',x.true,'no finite bias-factor solution for these probabilities');
  for(let i=0;i<100;i++) {const mid=(low+high)/2;if(value(mid)>x.true) low=mid;else high=mid;}
  const B=(low+high)/2;
  return {evalues:[{evalue:B+Math.sqrt(B*(B-1)),biasFactor:B,bound:Math.abs(value(B)-x.true),biasDir:dir}]};
 }
 function prop(input) {
  const x={sigB:0,...input};
  for(const k of ['yr','t2','q','muB','sigB']) finite(x,k);
  if(x.muB<0) fail('muB',x.muB,'must be nonnegative');
  if(x.t2<=x.sigB*x.sigB) fail('t2',x.t2,'must exceed sigB squared');
  if(x.yr===0) fail('yr',x.yr,'EValue 4.1.4 does not define the correction at exactly zero');
  const tail=x.tail==null?(x.yr>0?'above':'below'):x.tail;
  if(!['above','below'].includes(tail)) fail('tail',tail,'expected above or below');
  const corrected=x.yr-Math.sign(x.yr)*x.muB;
  const z=(x.q-corrected)/Math.sqrt(x.t2-x.sigB*x.sigB);
  return {Prop:survival(tail==='above'?z:-z),tail,method:'parametric',q:x.q,muB:x.muB};
 }
 const api={interaction,prop};
 if(typeof module==='object'&&module.exports) module.exports=api;
 root.EValueInteraction=api;
 if(typeof document!=='undefined') {
  const get=k=>document.getElementById('ic-b5-'+k);
  // A result must not stay on screen beside inputs it was not calculated from.
  get('panel').addEventListener('input',()=>{const out=get('output');if(out.textContent) out.textContent='Inputs changed since the last result. Press the button above to calculate again.';});
  get('run').addEventListener('click',()=>{
   try {
    const direction=get('direction').value;
    const input={stat:get('stat').value,unidirBias:direction!=='multi',unidirBiasDirection:direction==='multi'?null:direction};
    for(const k of ['p1_1','p1_0','n1_1','n1_0','f1','p0_1','p0_0','n0_1','n0_0','f0','true','alpha']) {
     const raw=get(k).value.trim();if(!raw||get(k).validity.badInput) fail(k,raw,'expected a number');input[k]=Number(raw);
    }
    // EValue's IC.evalue accepts impossible values (percentages, no participants) and returns an E-value for them.
    for(const k of ['p1_1','p1_0','f1','p0_1','p0_0','f0']) if(input[k]<0||input[k]>1) fail(k,input[k],'must be a proportion between 0 and 1'+(input[k]>1&&input[k]<=100?' ('+input[k]+'% is '+Number((input[k]/100).toPrecision(12))+')':''));
    for(const k of ['n1_1','n1_0','n0_1','n0_0']) if(!(input[k]>0)) fail(k,input[k],'must be above 0');
    if(!(input.alpha>0&&input.alpha<1)) fail('alpha',input.alpha,'must be between 0 and 1');
    get('output').textContent=JSON.stringify(interaction(input),(k,v)=>typeof v==='number'&&!Number.isFinite(v)?String(v):v,2);
   } catch(e) {get('output').textContent=e.message;}
  });
  get('prop-panel').addEventListener('input',()=>{const out=get('prop-output');if(out.textContent) out.textContent='Inputs changed since the last result. Press the button above to calculate again.';});
  get('prop-run').addEventListener('click',()=>{
   try {
    const input={};
    for(const k of ['yr','t2','q','muB']) {
     const raw=get(k).value.trim();if(!raw||get(k).validity.badInput) fail(k,raw,'expected a number');input[k]=Number(raw);
    }
    get('prop-output').textContent=JSON.stringify(prop(input),null,2);
   } catch(e) {get('prop-output').textContent=e.message;}
  });
 }
})(typeof globalThis==='undefined'?this:globalThis);
