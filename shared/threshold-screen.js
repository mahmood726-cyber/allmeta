/* Spearman threshold screen: exact two-sided permutations for n <= 9 (including
 * tied midranks); Student-t approximation for larger samples. */
(function (global) {
  'use strict';
  function ranks(x) {
    const order = x.map((v, i) => ({v, i})).sort((a,b) => a.v-b.v), r = [];
    for (let i=0; i<order.length;) {
      let j=i+1; while (j<order.length && order[j].v===order[i].v) j++;
      for (let k=i; k<j; k++) r[order[k].i]=(i+j-1)/2;
      i=j;
    }
    return r;
  }
  function compute(x,y) {
    const n=x.length;
    if (n!==y.length || n<3 || !x.concat(y).every(Number.isFinite))
      return {n, rho:null, p:null, method:'unavailable'};
    const a=ranks(x).map(v=>v-(n-1)/2), b=ranks(y).map(v=>v-(n-1)/2);
    const den=Math.sqrt(a.reduce((s,v)=>s+v*v,0)*b.reduce((s,v)=>s+v*v,0));
    if (!den) return {n, rho:null, p:null, method:'undefined (no rank variation)'};
    const dot=()=>a.reduce((s,v,i)=>s+v*b[i],0), observed=dot(), rho=observed/den;
    if (n<=9) {
      let total=0, extreme=0;
      function permute(i) {
        if (i===n) { total++; if (Math.abs(dot())>=Math.abs(observed)-1e-12) extreme++; return; }
        for (let j=i;j<n;j++) { [b[i],b[j]]=[b[j],b[i]]; permute(i+1); [b[i],b[j]]=[b[j],b[i]]; }
      }
      permute(0);
      return {n,rho,p:extreme/total,method:'exact permutation, two-sided'};
    }
    const t=Math.abs(rho)*Math.sqrt((n-2)/Math.max(0,1-rho*rho));
    return {n,rho,p:global.AlmTail.p2t(t,n-2),method:'t approximation, two-sided, df='+ (n-2)};
  }
  function describe(r) {
    const p=r.p===null ? '= unavailable' : r.p<1e-6 ? '< 1e-6' : '= '+(r.p<.0001 ? r.p.toExponential(3) : r.p.toFixed(4));
    return 'Spearman rho = '+(r.rho===null?'undefined':r.rho.toFixed(3))+', n = '+r.n+', p '+p+
      ' ('+r.method+'). '+(r.rho>0 && r.p!==null && r.p<.05 ? 'The association is consistent with a threshold effect. ' : 'This screen does not establish a threshold effect. ')+
      'This is a low-powered screen, not a test of the threshold.';
  }
  const api={compute,describe}; global.AlmThresholdScreen=api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
