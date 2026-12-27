/* Independent equal-strength bounds: product of x^2/(2x-1) factors.
 * Confounding: one factor; general selection: two; their combination: three.
 * Selected-population selection with confounding is a joint, single factor.
 * EValue 4.1.4 is a black-box oracle, not an implementation source. */
(function(root) {
 'use strict';
 function calculate(measure,a,set='combined') {
  const fail=(k,v,why)=>{throw new RangeError('Multiple-bias row '+k+'='+v+': '+why);};
  const num=(k,v)=>{if(typeof v!=='number'||!Number.isFinite(v)) fail(k,v,'expected a finite number');return v;};
  if(!["RR", "OR", "HR"].includes(measure)) fail('measure',measure,'unsupported measure');
  const powers={"combined": 3, "confounding": 1, "general": 2, "selected": 1, "joint": 1};
  if(!Object.hasOwn(powers,set)) fail('bias set',set,'unsupported bias set');
  const est=num('est',a.est),t0=a.true==null?1:num('true',a.true);
  const lo=a.lo==null?null:num('lo',a.lo),hi=a.hi==null?null:num('hi',a.hi);
  if(est<=0) fail('est',est,'must be positive (R root is undefined at zero)');
  if(t0<=0) fail('true',t0,'must be positive (R root is undefined at zero)');
  if(lo!=null && lo>est) fail('lo',lo,'exceeds est='+est);
  if(hi!=null && hi<est) fail('hi',hi,'below est='+est);
  if(lo===0) fail('lo',lo,'R multiple-bias root is undefined at zero');
  if(measure!=='RR' && typeof a.rare!=='boolean') fail('rare',a.rare,'specify true or false');
  function convert(x) {
   if(x==null) return null;
   if(measure==='OR'&&!a.rare) return Math.sqrt(x);
   if(measure==='HR'&&!a.rare) return -Math.expm1(-Math.LN2*Math.sqrt(x))/-Math.expm1(-Math.LN2/Math.sqrt(x));
   return x;
  }
  const r=convert(est),t=convert(t0),l=convert(lo),h=convert(hi);
  if(set==='general' && l<0) fail('lo',lo,'R general-selection root has no solution for this negative limit');
  function bound(x) {
   if(x==null||Number.isNaN(x)) return null;
   const q=Math.max(x/t,t/x);
   const b=Math.exp(Math.log(q)/powers[set]);
   return b+Math.sqrt(b)*Math.sqrt(b-1);
  }
  let lower=null,upper=null;
  if(r===t && (lo!=null||hi!=null)) lower=1;
  else if(r>t && l!=null && !Number.isNaN(l)) lower=l<=t?1:bound(l);
  else if(r<t && h!=null && !Number.isNaN(h)) upper=h>=t?1:bound(h);
  return {point:bound(r),lower,upper};
 }
 const api={calculate};
 if(typeof module!=='undefined'&&module.exports) module.exports=api;
 root.EValueMultiple=api;
 if(typeof document!=='undefined') {
  const get=k=>document.getElementById('multi-'+k);
  // A result must not stay on screen beside inputs it was not calculated from.
  get('panel').addEventListener('input',()=>{const out=get('output');if(out.textContent) out.textContent='Inputs changed since the last result. Press the button above to calculate again.';});
  get('run').addEventListener('click',()=>{
   try {
    const a={};
    for(const k of ["est", "lo", "hi", "true"]) {const el=get(k);if(el.validity.badInput) throw new RangeError('Multiple-bias row '+k+'='+el.value+': invalid number');if(el.value.trim()!=='') a[k]=Number(el.value);}
    a.rare=get('rare').checked;
    const set=get('set').value,measure=get('measure').value;
    const result=calculate(measure,a,set);
    // EValue calculates with a negative limit, and the parity result keeps its answer: say that it means nothing.
    const warnings=['lo','hi'].filter(k=>a[k]<0).map(k=>k+'='+a[k]+' is below 0, which a ratio cannot be. If it is on the log scale, enter its exponential. Do not use this result.');
    get('output').textContent=JSON.stringify({measure,inputs:a,biasSet:set,result,...(warnings.length?{warnings}:{})},null,2);
   } catch(e) {get('output').textContent=e.message;}
  });
 }
})(typeof globalThis!=='undefined'?globalThis:this);
