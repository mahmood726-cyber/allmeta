import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const require=createRequire(import.meta.url);
const B=require('../../../../bayesian-ma/bayes-full.js');
const P=require('../../../../bayesian-ma/parity-b1.js');
const X=require('../../../../bayesian-ma/parity-b2.js');
const html=readFileSync(new URL('../../../../bayesian-ma/index.html',import.meta.url),'utf8');
const start=html.indexOf('function posterior(studies,');
assert.ok(start>0);
const main=vm.runInNewContext(`(function(){const Z975=1.959963984540054;${html.slice(start,html.indexOf('// Standard normal CDF',start))};return posterior;})()`);
const close=(a,b,label)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(b)),`${label}: ${a} != ${b}`);
const rows=[-.6,-.2,.1,.3,.8,.4].map((est,i)=>({est,se:[.12,.21,.15,.3,.23,.18][i]}));
const scaled=(r,c)=>r.map(s=>({...s,est:s.est*c,se:s.se*Math.abs(c)}));
test('Bayesian full and conditional engines are page script targets',()=>{
  for(const f of ['bayes-full.js','parity-b1.js','parity-b2.js'])assert.ok(html.includes(`src="${f}"`));
});
test('Bayesian main conditional posterior: permutation, prior-aware units and sign',()=>{
  const fit=(r,c=1)=>main(r.map(s=>({...s,v:s.se**2})),.1*c,.7*Math.abs(c),.2*c*c);
  const a=fit(rows);
  for(const c of [1,-1,7,.001]) {
    const b=fit(scaled([...rows].reverse(),c),c);
    close(b.mu/c,a.mu,'posterior mean');close(b.sd/Math.abs(c),a.sd,'posterior SD');
  }
});
test('Bayesian optional conditional posterior: flat-prior FE duplication and zero tau',()=>{
  const a=P.posterior(rows,{flat:true,tau:0}),b=P.posterior(rows.concat(rows),{flat:true,tau:0});
  close(b.sd**2,a.sd**2/2,'variance halves');
  const sw=rows.reduce((n,s)=>n+1/s.se**2,0);
  close(a.mean,rows.reduce((n,s)=>n+s.est/s.se**2,0)/sw,'common effect');
  for(const c of [1,-1,7,.001]) {
    const r=P.posterior(scaled([...rows].reverse(),c),{flat:true,tau:0});
    close(r.mean/c,a.mean,'mean');close(r.sd/Math.abs(c),a.sd,'SD');
  }
});
for(const method of ['DL','HE','HS','SJ','ML','REML','EB']) {
  // Only methods actually exported by the shipped optional panel.
  if(typeof X[method]!=='function')continue;
  test(`Bayesian optional ${method}: tau2 unit and order invariance`,()=>{
    const a=X[method](rows);
    for(const c of [1,-1,7,.001])close(X[method](scaled([...rows].reverse(),c))/c**2,a,'tau2');
  });
}
const priors=[{type:'halfnormal',scale:.5},{type:'halfcauchy',scale:.5},{type:'halft',scale:.5,df:4},{type:'uniform',upper:2},{type:'exponential',rate:2},{type:'lognormal',meanlog:-1,sdlog:.7},{type:'jeffreys'},{type:'dumouchel'},{type:'conventional'}];
function priorScale(p,c){const q={...p};if(q.scale)q.scale*=Math.abs(c);if(q.upper)q.upper*=Math.abs(c);if(q.rate)q.rate/=Math.abs(c);if('meanlog'in q)q.meanlog+=Math.log(Math.abs(c));return q;}
for(const prior of priors) {
  test(`Bayesian full ${prior.type}: order, sign, units with transformed priors and predictive width`,()=>{
    const options=(c=1)=>({tauPrior:priorScale(prior,c),muPrior:{type:'normal',mean:.1*c,sd:.7*Math.abs(c)}});
    const a=B.fit(rows,options());
    for(const c of [1,-1,7,.001]) {
      const b=B.fit(scaled([...rows].reverse(),c),options(c));
      close(b.mu.mean/c,a.mu.mean,'mean');close(b.mu.sd/Math.abs(c),a.mu.sd,'SD');
      close(b.tau.mean/Math.abs(c),a.tau.mean,'tau mean');
      close(b.mu.lower/c,c>0?a.mu.lower:a.mu.upper,'credible endpoint');
      close(b.pred.sd/Math.abs(c),a.pred.sd,'predictive SD');
    }
    assert.ok(a.pred.upper-a.pred.lower >= a.mu.upper-a.mu.lower,'predictive interval >= credible interval');
  });
}
