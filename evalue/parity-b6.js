/* Opt-in parametric sensitivity: normal-distribution tail, inverse-tail bias
 * and delta method. Model: Mathur & VanderWeele (2020), EValue public manual.
 * Independent equations; EValue 4.1.4 oracle fixtures document compatibility.
 * No study data or precomputed results are embedded in this module. */
(function(root){
 'use strict';
 const stats=typeof module==='object'&&module.exports?require('../shared/stats-qt.js'):root.AlmStats;
 const fail=(k,v,why)=>{throw new RangeError('Meta row '+k+'='+JSON.stringify(v)+': '+why);};
 const quantile=p=>p<0||p>1?NaN:(stats||root.AlmStats).qnorm(p);
 function survival(z) {
  if(z<0) return 1-survival(-z);
  const t=1/(1+.2316419*z);
  return Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*t*(.319381530+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
 }
 const encode=v=>typeof v==='number'&&!Number.isFinite(v)?(Number.isNaN(v)?'NaN':v>0?'Inf':'-Inf'):v;
 function calculate(input) {
  const x={r:null,muB:null,sigB:0,tail:null,'CI.level':.95,'muB.toward.null':false,...input};
  for(const k of ['yr','t2','q','sigB','CI.level']) if(typeof x[k]!=='number'||!Number.isFinite(x[k])) fail(k,x[k],'expected a finite number');
  for(const k of ['r','muB','vyr','vt2']) if(x[k]!=null&&(typeof x[k]!=='number'||!Number.isFinite(x[k]))) fail(k,x[k],'expected a finite number or blank');
  if(x.r!=null&&(x.r<0||x.r>1)) fail('r',x.r,'must be between 0 and 1');
  if(x.muB!=null&&x.muB<0) fail('muB',x.muB,'must be nonnegative; use bias toward null instead');
  for(const k of ['vyr','vt2']) if(x[k]!=null&&x[k]<0) fail(k,x[k],'variance must be nonnegative');
  if(x.yr===0) fail('yr',x.yr,'EValue 4.1.4 correction is undefined at zero');
  if(x.sigB<0) fail('sigB',x.sigB,'must be nonnegative');
  if(x.t2<=x.sigB*x.sigB) fail('t2',x.t2,'must exceed sigB squared (sigB='+x.sigB+')');
  const tail=x.tail==null?(x.yr>0?'above':'below'):x.tail;
  if(!['above','below'].includes(tail)) fail('tail',tail,'expected above, below, or default');
  const sign=tail==='above'?1:-1, variance=x.t2-x.sigB*x.sigB, sd=Math.sqrt(variance);
  const corrected=x.yr-Math.sign(x.yr)*(x.muB||0)*(x['muB.toward.null']?-1:1);
  const prop=x.muB==null?'NA':survival(sign*(x.q-corrected)/sd);
  const z=x.r==null?NaN:(tail==='above'?quantile(1-x.r):-quantile(x.r));
  const t=x.r==null?'NA':Math.max(1,Math.exp(sign*(x.yr-x.q)+sd*z));
  const g=x.r==null?'NA':t+Math.sqrt(t*t-t);
  const results=[['Prop',prop],['Tmin',t],['Gmin',g]].map(([Value,Est])=>({Value,Est,SE:'NA','CI.lo':'NA','CI.hi':'NA'}));
  const warnings=[];
  if(x.vyr!=null&&x.vt2!=null) {
   // Delta propagation for exp(log Tmin), followed by g(T)=T+sqrt(T*T-T).
   const w=quantile((1-x['CI.level'])/2);
   const interval=(row,se,min,max)=>{row.SE=se;row['CI.lo']=Math.max(min,row.Est+w*se);row['CI.hi']=Math.min(max,row.Est-w*se);};
   if(x.muB!=null) {
    // Compatibility: R 4.1.4 uses a tail-based numerator for Prop SE,
    // even when its point correction uses a different bias direction.
    const numerator=x.q+sign*x.muB-x.yr;
    if(Math.abs(numerator-(x.q-corrected))>1e-12) warnings.push('Prop SE uses the EValue 4.1.4 tail-based bias direction, which differs from this point correction. Interpret this compatibility CI with caution.');
    const se=Math.sqrt(x.vyr/variance+x.vt2*numerator*numerator/(4*variance**3))*Math.exp(-numerator*numerator/(2*variance))/Math.sqrt(2*Math.PI);
    interval(results[0],se,0,1);
    if(prop<.15||prop>.85) warnings.push('Prop outside [0.15, 0.85]: parametric inference is not recommended; consider calibrated analysis.');
   }
   if(x.r!=null&&t!==1) {
    const se=t*Math.sqrt(x.vyr+x.vt2*z*z/(4*variance));
    interval(results[1],se,1,Infinity);
    interval(results[2],se*(1+(2*t-1)/(2*Math.sqrt(t*t-t))),1,Infinity);
   }
   if(x['CI.level']<0||x['CI.level']>1) warnings.push('CI.level='+x['CI.level']+': R accepts this input, but these are not valid confidence intervals.');
  } else warnings.push('Inference unavailable: provide both vyr and vt2.');
  for(const row of results) for(const k of Object.keys(row)) row[k]=encode(row[k]);
  return {method:'parametric',oracle:'EValue 4.1.4',input:{...x,tail},results,warnings};
 }
 const api={calculate};
 if(typeof module==='object'&&module.exports) module.exports=api;
 root.EValueMetaB6=api;
 if(typeof document!=='undefined') {
  const get=k=>document.getElementById('meta-b6-'+k);
  // A result must not stay on screen beside inputs it was not calculated from.
  get('panel').addEventListener('input',()=>{const out=get('output');if(out.textContent) out.textContent='Inputs changed since the last result. Press the button above to calculate again.';});
  get('run').addEventListener('click',()=>{
   try {
    const input={tail:get('tail').value||null,'muB.toward.null':get('toward').checked};
    for(const k of ['yr','t2','q','muB','r','sigB','vyr','vt2','CI.level']) {
     const raw=get(k).value.trim();
     if(raw===''&&['muB','r','vyr','vt2'].includes(k)) {input[k]=null;continue;}
     if(!raw||get(k).validity.badInput||!Number.isFinite(Number(raw))) fail(k,raw,'expected a number');
     input[k]=Number(raw);
    }
    get('output').textContent=JSON.stringify(calculate(input),null,2);
   } catch(e) {get('output').textContent=e.message;}
  });
 }
})(globalThis);
