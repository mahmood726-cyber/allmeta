// B8: log-normal mean and SD (Shi et al. 2020b), as metafor::conv.fivenum(dist = "lnorm") gives them.
// The page offered only normal-theory estimators and its README listed "no Shi log-normal" as a boundary.
// R reference: tests/fixtures/fivenum-oracle.json, written by tests/fixtures/fivenum-oracle.R
// (conv.fivenum(..., dist = "lnorm", transf = TRUE, test = FALSE) and its skewness attributes on the log scale).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
const oracle=require('./fixtures/fivenum-oracle.json');
const close=(a,b,tol=1e-12)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' vs '+b);
const blank={a:'',q1:'',m:'',q3:'',b:''};
const set=(p,c)=>{const v={scenario:c.scenario,n:String(c.n)};for(const k of ['a','q1','m','q3','b'])v[k]=c[k]==null?'':String(c[k]);p.set(Object.assign({},blank,v));};

for(const c of oracle.cases) test('log-normal mean and SD match conv.fivenum(dist = "lnorm"): '+c.id,()=>{
 const p=page(); set(p,c);
 const r=p.ctx.__almM2MFivenum();
 assert.ok(r && r.lnorm,'log-normal estimates are computed for positive quantiles');
 close(r.lnorm.mean,c.lnorm.mean); close(r.lnorm.sd,c.lnorm.sd);
 close(r.lnorm.skew.tval,c.lnorm.tval); close(r.lnorm.skew.crit,c.lnorm.crit);
 assert.equal(r.lnorm.skew.sig,c.lnorm.sig);
 const text=p.document.getElementById('fivenum-check').textContent;
 assert.match(text,/log-normal/i);
 assert.ok(text.includes(r.lnorm.mean.toFixed(3)) && text.includes(r.lnorm.sd.toFixed(3)),'the estimates are shown');
 const ex=p.ctx.M2MWorkflow.exportResult();
 close(ex.fivenum.lnorm.mean,c.lnorm.mean); close(ex.fivenum.lnorm.sd,c.lnorm.sd);
 // The original normal-theory rows are unchanged.
 assert.ok(p.ctx.__almLastM2M().estimates.every(e=>!/log-normal/i.test(e.source)));
});

test('log-normal estimates are refused for a non-positive quantile, as conv.fivenum',()=>{
 const c=oracle.lnorm_nonpositive;
 assert.match(c.error,/non-positive/);
 const p=page(); set(p,c);
 const r=p.ctx.__almM2MFivenum();
 assert.equal(r.lnorm,null);
 assert.match(r.lnormRefusal,/non-positive|positive/);
 assert.match(p.document.getElementById('fivenum-check').textContent,/Log-normal model.*not estimated.*positive/i);
});

test('the page R script checks the skewness test and log-normal values against metafor::conv.fivenum',{skip:require('node:child_process').spawnSync('Rscript',['-e','quit(status = if (requireNamespace("metafor", quietly = TRUE)) 0 else 1)']).status===0?false:'Rscript with metafor not available'},()=>{
 const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 for(const c of oracle.cases.filter(x=>['C1-skewed','C2-skewed','C3-skewed'].includes(x.id))){
  const p=page(); set(p,c);
  const f=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'m2m-')),'check.R'); fs.writeFileSync(f,p.ctx.__almM2MRScript());
  const out=cp.spawnSync('Rscript',['--vanilla',f],{encoding:'utf8'}).stdout;
  for(const label of ['skewness T','skewness critical value','log-normal mean','log-normal SD','log-scale skewness T'])
   assert.match(out,new RegExp('conv\\.fivenum '+label+'\\s+R .* ok\\r?\\n'),label);
  assert.doesNotMatch(out,/DIFFERS|MISMATCH/);
 }
});

// Review round (agy): a narrow spread on a large scale. The log values differ by 2e-8, so log(q3) - log(q1) and the
// back-transform e^(2mu+2s2)/D2 - e^(2mu+s2)/D1 cancelled and the SD came out as 0. Reference: the same formulas in
// 60-digit decimal arithmetic (Python decimal, eta from qnorm in double) give mean 100000000.00000001,
// SD 1.492664028899954. metafor 4.8 conv.fivenum(q1 = 99999999, med = 1e8, q3 = 100000001, n = 100,
// dist = "lnorm") returns sd = 0 (webR, R 4.5.1): the page now does better than R here.
test('log-normal SD does not collapse to 0 for a narrow spread on a large scale (cancellation)',()=>{
 const p=page(); set(p,{scenario:'C3',n:100,q1:99999999,m:100000000,q3:100000001});
 const r=p.ctx.__almM2MFivenum();
 assert.ok(r && r.lnorm, r && r.lnormRefusal);
 close(r.lnorm.sd,1.492664028899954,1e-12);
 close(r.lnorm.mean,100000000.00000001,1e-14);
 // the same on scenarios C1 and C2 (min/max carry the spread)
 set(p,{scenario:'C2',n:100,a:99999990,m:100000000,b:100000010});
 const r2=p.ctx.__almM2MFivenum();
 assert.ok(r2.lnorm && r2.lnorm.sd>1, 'C2 sd '+(r2.lnorm&&r2.lnorm.sd));
 set(p,{scenario:'C1',n:100,a:99999990,q1:99999999,m:100000000,q3:100000001,b:100000010});
 const r1=p.ctx.__almM2MFivenum();
 assert.ok(r1.lnorm && r1.lnorm.sd>1, 'C1 sd '+(r1.lnorm&&r1.lnorm.sd));
});
