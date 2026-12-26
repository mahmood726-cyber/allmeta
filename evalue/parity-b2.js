/* Independent equal-strength selection bounds: Smith & VanderWeele (2019).
 * General: [x^2/(2x-1)]^2 = observed/true; selected or monotone:
 * x^2/(2x-1) = observed/true; S=U: x^2 (or x if monotone).
 * R is a numerical oracle, not the implementation source. */
(function(root) {
 'use strict';
 function calculate(measure,a) {
  function fail(k,v,why) { throw new RangeError('Selection row '+k+'='+v+': '+why); }
  function numeric(k,v) { if(typeof v!=='number'||!Number.isFinite(v)) fail(k,v,'expected a finite number'); return v; }
  if(!['RR','OR','HR'].includes(measure)) fail('measure',measure,'unsupported measure');
  const est=numeric('est',a.est), tv=a.true==null?1:numeric('true',a.true);
  const lo=a.lo==null?null:numeric('lo',a.lo), hi=a.hi==null?null:numeric('hi',a.hi);
  if(est<0) fail('est',est,'cannot be negative');
  if(tv<0) fail('true',tv,'cannot be negative');
  if(lo!=null && lo>est) fail('lo',lo,'exceeds est='+est);
  if(hi!=null && hi<est) fail('hi',hi,'below est='+est);
  if(measure==='OR' && typeof a.rare!=='boolean') fail('rare',a.rare,'specify rare outcome true or false');
  if(measure==='HR' && typeof a.rare!=='boolean') fail('rare',a.rare,'specify rare outcome true or false');
  if(a.risk_inc && a.risk_dec) fail('risk_inc/risk_dec',true,'incompatible risk assumptions');
  function convert(x) {
   if(x==null) return null;
   if(measure==='OR' && !a.rare) return Math.sqrt(x);
   if(measure==='HR' && !a.rare) return -Math.expm1(-Math.LN2*Math.sqrt(x)) / -Math.expm1(-Math.LN2/Math.sqrt(x));
   return x;
  }
  const r=convert(est),t=convert(tv),l=convert(lo),h=convert(hi);
  function bound(x) {
   if(x==null || Number.isNaN(x)) return null;
   const q=Math.max(x/t,t/x);
   if(q===Infinity) return Infinity;
   if(a.sel_pop) return q+Math.sqrt(q)*Math.sqrt(q-1);
   if(a.S_eq_U) return (a.risk_inc||a.risk_dec)?q:Math.sqrt(q);
   if(a.risk_inc||a.risk_dec) return q+Math.sqrt(q)*Math.sqrt(q-1);
   const b=Math.sqrt(q);
   return b+Math.sqrt(b)*Math.sqrt(b-1);
  }
  let lower=null,upper=null;
  if(r===t && (lo!=null||hi!=null)) lower=1;
  else if(r>t && l!=null && !Number.isNaN(l)) lower=l<=t?1:bound(l);
  else if(r<t && h!=null && !Number.isNaN(h)) upper=h>=t?1:bound(h);
  return {point:bound(r),lower,upper};
 }
 function bundle(measure,args) {
  const result=calculate(measure,args);
  const assumptions={sel_pop:!!args.sel_pop,S_eq_U:!!args.S_eq_U,risk_inc:!!args.risk_inc,risk_dec:!!args.risk_dec,true:args.true==null?1:args.true,rare:measure==='RR'?null:args.rare};
  let parameters;
  const notes=[];
  if(assumptions.sel_pop) {
   parameters=['RR_UY|S=1','RR_AU|S=1'];
   if(assumptions.S_eq_U||assumptions.risk_inc||assumptions.risk_dec) notes.push('Selected-population inference: additional assumptions are ignored in this bound.');
  } else {
   const groups=assumptions.risk_inc?[1]:assumptions.risk_dec?[0]:[0,1];
   parameters=groups.flatMap(g=>assumptions.S_eq_U?['RR_UY|A='+g]:['RR_UY|A='+g,'RR_SU|A='+g]);
  }
  if(measure!=='RR'&&!args.rare) notes.push('Common-outcome approximation converts estimate, limits and true value to the RR scale.');
  if(assumptions.true!==1) notes.push('Non-null target: sensitivity is relative to the specified true value.');
  notes.push('Equal-strength threshold for the listed associations; see Smith and VanderWeele (2019) for parameter definitions.');
  return JSON.parse(JSON.stringify({oracleVersion:'EValue 4.1.4',measure,inputs:{...args},assumptions,parameters,notes,result},
   (k,v)=>typeof v==='number'&&!Number.isFinite(v)?String(v):v));
 }
 const api={calculate,bundle};
 if(typeof module!=='undefined' && module.exports) module.exports=api;
 root.EValueSelection=api;
 if(typeof document!=='undefined') {
  const get=id=>document.getElementById('selection-'+id);
  // A result must not stay on screen beside inputs it was not calculated from.
  get('panel').addEventListener('input',()=>{const out=get('output');if(out.textContent) out.textContent='Inputs changed since the last result. Press the button above to calculate again.';});
  get('run').addEventListener('click',()=>{
   try {
    const args={};
    for(const k of ['est','lo','hi','true']) {
     if(get(k).validity && get(k).validity.badInput) throw new RangeError('Selection row '+k+'='+get(k).value+': invalid numeric input');
     const text=get(k).value.trim();
     if(text!=='' || k==='est') args[k]=text===''?NaN:Number(text);
    }
    args.rare=get('rare').checked;
    args.sel_pop=get('sel_pop').checked;
    args.S_eq_U=get('S_eq_U').checked;
    args.risk_inc=get('risk_inc').checked;
    args.risk_dec=get('risk_dec').checked;
    const report=bundle(get('measure').value,args);
    // EValue calculates with a negative limit, and the parity result keeps its answer: say that it means nothing.
    const warnings=['lo','hi'].filter(k=>args[k]<0).map(k=>k+'='+args[k]+' is below 0, which a ratio cannot be. If it is on the log scale, enter its exponential. Do not use this result.');
    if(warnings.length) report.warnings=warnings;
    get('output').textContent=JSON.stringify(report,null,2);
   } catch(e) { get('output').textContent='Input error: '+e.message; }
  });
 }
})(typeof window==='undefined'?globalThis:window);
