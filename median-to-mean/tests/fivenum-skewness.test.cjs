// B8: the Shi et al. (2023) test for skewness that metafor::conv.fivenum runs before estimating.
// R reference: tests/fixtures/fivenum-oracle.json, written by tests/fixtures/fivenum-oracle.R (Rscript, metafor conv.fivenum).
// metafor's default (test = TRUE) gives NO estimate for a study whose reported quantiles are significantly skewed;
// this page showed the normal-theory Wan/Luo/Shi estimates for such data with no word about skewness.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
const oracle=require('./fixtures/fivenum-oracle.json');
const close=(a,b,tol=1e-12)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' vs '+b);
const blank={a:'',q1:'',m:'',q3:'',b:''};
const set=(p,c)=>{const v={scenario:c.scenario,n:String(c.n)};for(const k of ['a','q1','m','q3','b'])v[k]=c[k]==null?'':String(c[k]);p.set(Object.assign({},blank,v));};

for(const c of oracle.cases) test('skewness test matches metafor::conv.fivenum: '+c.id,()=>{
 const p=page(); set(p,c);
 assert.equal(typeof p.ctx.__almM2MFivenum,'function','the page exposes its conv.fivenum diagnostics');
 const r=p.ctx.__almM2MFivenum();
 close(r.skew.tval,c.norm.tval); close(r.skew.crit,c.norm.crit);
 assert.equal(r.skew.sig,c.norm.sig);
 const text=p.document.getElementById('fivenum-check').textContent;
 if(c.norm.sig){
  assert.match(text,/significant skewness/i);
  assert.match(text,/conv\.fivenum[^.]*would not estimate/i);
 } else assert.match(text,/no significant skewness/i);
 // The normal-theory estimates are still shown (metafor's test = FALSE), so the table matches R's values.
 const est=p.ctx.__almLastM2M().estimates;
 close(est[est.length-1].mean,c.norm.mean,1e-9); close(est[est.length-1].sd,c.norm.sd,1e-9);
 // The exports carry the test, so a saved analysis says what the screen says.
 const ex=p.ctx.M2MWorkflow.exportResult();
 assert.equal(ex.fivenum.skew.sig,c.norm.sig); close(ex.fivenum.skew.tval,c.norm.tval);
});

test('skewness test: refused analysis and n < 5 are not assessed (metafor needs n >= 5)',async()=>{
 const p=page(); p.set({n:'4'});
 assert.equal(p.ctx.__almM2MFivenum().skew,null);
 assert.match(p.document.getElementById('fivenum-check').textContent,/n of at least 5/);
 p.set({n:'50',m:'99'});   // unordered: refused
 assert.equal(p.ctx.__almM2MFivenum(),null);
 assert.equal(p.document.getElementById('fivenum-check').textContent,'');
});

test('skewness test travels in the checksummed analysis bundle',async()=>{
 const p=page(); const c=oracle.cases.find(x=>x.id==='C2-skewed'); set(p,c);
 const b=await p.ctx.M2MWorkflow.bundle();
 assert.equal(b.payload.fivenum.skew.sig,true);
 close(b.payload.fivenum.skew.crit,c.norm.crit);
});
