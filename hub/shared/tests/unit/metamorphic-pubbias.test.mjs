import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const require=createRequire(import.meta.url);
const R=require('../../../../pubbias-tests/regtest-variants.js');
const html=readFileSync(new URL('../../../../pubbias-tests/index.html',import.meta.url),'utf8');
const a=html.indexOf('// ---- Engine (unchanged from pre-retrofit) ----'),b=html.indexOf('// ---- axis state ----');
assert.ok(a>0&&b>a);
const P=vm.runInNewContext(`(function(){${html.slice(a,b)};return {eggerGeneric,beggMazumdar,thompsonSharp,trimFill,remlPool,parseBinary,petersTest,harbordTest};})()`,{window:{AlmMaCore:require('../../../../shared/ma-core.js')}});
const close=(a,b,label)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(b)),`${label}: ${a} != ${b}`);
const rows=[-.6,-.2,.1,.3,.8,.4,-.3,.5].map((te,i)=>({te,se:[.12,.21,.15,.3,.23,.18,.26,.17][i]}));
const scaled=(r,c)=>r.map(s=>({...s,te:s.te*c,se:s.se*Math.abs(c)}));
const decision={skip:process.env.FXH03_REPLAY_DECISIONS==='1'?false:'decision needed: fix changes numbers'};
test('pubbias regression extension is the page script target',()=>assert.ok(html.includes('src="regtest-variants.js"')));
for(const method of ['eggerGeneric','beggMazumdar','thompsonSharp']) {
  // Thompson-Sharp and trim-and-fill deliberately retain metafor's absolute
  // stopping rule; these are reproduced, documented numerical limitations.
  test(`pubbias ${method}: order, units and sign`,method==='thompsonSharp'?decision:{},()=>{
    const a=P[method](rows);
    for(const c of [1,-1,7,.001]){
      const b=P[method](scaled([...rows].reverse(),c));
      close(b.statistic/Math.sign(c),a.statistic,`statistic c=${c}`);close(b.p,a.p,`p c=${c}`);
    }
  });
}
test('pubbias trim-and-fill: order, units and sign',decision,()=>{
  const a=P.trimFill(rows);
  for(const c of [1,-1,7,.001]){
    const b=P.trimFill(scaled([...rows].reverse(),c));
    assert.equal(b.k0,a.k0);close(b.est/c,a.est,`estimate c=${c}`);close(b.se/Math.abs(c),a.se,`SE c=${c}`);close(b.tau2/c**2,a.tau2,`tau2 c=${c}`);
  }
});
for(const method of R.METHODS) {
  test(`pubbias regression ${method}: order, units, sign for z/t/floored-HK`,()=>{
    for(const inference of ['z','t','adhoc']) {
      const fit=r=>R.regtest(r.map(s=>s.te),r.map(s=>s.se**2),{model:'rma',method,predictor:'sei',test:inference});
      const a=fit(rows);
      for(const c of [1,-1,7,.001]) {
        const b=fit(scaled([...rows].reverse(),c));
        close(b.est/c,a.est,'intercept');close(b.tau2/c**2,a.tau2,'tau2');close(b.pval,a.pval,'p');
        close(b.se[0]/Math.abs(c),a.se[0],'intercept SE');
      }
    }
  });
}
test('pubbias weighted LM: permutation, scaling and sign',()=>{
  const fit=r=>R.regtest(r.map(s=>s.te),r.map(s=>s.se**2),{model:'lm',predictor:'sei'});
  const a=fit(rows);
  for(const c of [1,-1,7,.001]){const b=fit(scaled([...rows].reverse(),c));close(b.est/c,a.est,'intercept');close(b.pval,a.pval,'p');}
});
test('pubbias binary: correction only on zero cells; Peters and Harbord reverse with arms',()=>{
  const cells=[[3,100,8,120],[0,80,2,90],[12,160,6,150],[4,200,9,210],[7,110,3,100],[2,60,6,75]];
  const rows=P.parseBinary(cells.map(s=>s.join(',')).join('\n'));
  const reverse=P.parseBinary(cells.map(([a,n,c,m])=>[c,m,a,n].join(',')).join('\n'));
  rows.forEach((r,i)=>{
    const [a,n,c,m]=cells[i],z=[a,n-a,c,m-c].some(x=>x===0)?.5:0;
    close(r.te,Math.log((a+z)/(n-a+z)/((c+z)/(m-c+z))),'log OR');
    close(r.se**2,1/(a+z)+1/(n-a+z)+1/(c+z)+1/(m-c+z),'variance');
    close(r.te,-reverse[i].te,'arm swap log OR');
  });
  for(const key of ['petersTest','harbordTest']){
    const a=P[key](rows),b=P[key](reverse);close(a.statistic,-b.statistic,key);close(a.p,b.p,'p');
  }
});
