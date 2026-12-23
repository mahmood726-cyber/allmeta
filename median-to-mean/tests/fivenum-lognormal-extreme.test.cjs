// B8 review (Codex, #850): the log-normal SD (Shi et al. 2020b) was formed as sqrt(e^(2mu+s2) * ...), and e^(2mu+s2)
// underflows to 0 for quantiles near 1e-170 (2mu ~ -783), so the SD shown was 0. Log-normal mean and SD scale exactly
// with the unit (mu shifts by log k, s is unchanged), so the reference is the same input in units x1 times k.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
const close=(a,b,tol=1e-10)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol*Math.abs(b),a+' vs '+b);
const blank={a:'',q1:'',m:'',q3:'',b:''};
function lnorm(c,k){
 const p=page(); const v={scenario:c.scenario,n:String(c.n)};
 for(const key of ['a','q1','m','q3','b']) v[key]=c[key]==null?'':String(c[key]*k);
 p.set(Object.assign({},blank,v)); const r=p.ctx.__almM2MFivenum(); assert.ok(r&&r.lnorm,'computed at x'+k); return r.lnorm;
}
const C1={scenario:'C1',n:60,a:2,q1:8,m:12,q3:19,b:55};
const C2={scenario:'C2',n:60,a:2,m:12,b:55};
const C3={scenario:'C3',n:60,q1:8,m:12,q3:19};
for(const c of [C1,C2,C3]) for(const k of [1e-170,1e-300,1e150]) test('log-normal mean and SD scale with the unit: '+c.scenario+' x'+k,()=>{
 const a=lnorm(c,1), b=lnorm(c,k);
 close(b.mean,a.mean*k); close(b.sd,a.sd*k);
});
