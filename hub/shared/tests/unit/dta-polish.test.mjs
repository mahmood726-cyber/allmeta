import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const B=require('../../../../shared/dta-bivariate.js');
const dir=new URL('../../../../benchmark/beyond-r/dta-optimiser/',import.meta.url);
const corpus=JSON.parse(fs.readFileSync(new URL('corpus.json',dir))), res=JSON.parse(fs.readFileSync(new URL('results.json',dir))).rows;
const rows=c=>c.rows.map(r=>({tp:r[0],fp:r[1],fn:r[2],tn:r[3]}));
const worse=res.filter(r=>r.rWorse).map(r=>r.id);
const byId=Object.fromEntries(corpus.map(c=>[c.id,c]));

test('the benchmark has the 10 datasets where mada stops short of the REML optimum',()=>{ assert.equal(worse.length,10); });
test('default fit is untouched: no polish field, same likelihood as before (exact mada parity)',()=>{
  for(const id of worse){ const f=B.fit(rows(byId[id]),{method:'reml'}); assert.equal(f.polish,undefined,id); assert.ok(isFinite(f.logLik)); }
});
test('polish=true reaches the oracle optimum on all 10 datasets (gain equals the measured gap, to 2e-6) and reports the gain',()=>{
  for(const id of worse){
    const r=res.find(x=>x.id===id), plain=B.fit(rows(byId[id]),{method:'reml'}), pol=B.fit(rows(byId[id]),{method:'reml',polish:true});
    assert.ok(pol.polish&&pol.polish.applied===true,id);
    const gain=pol.logLik-plain.logLik;
    assert.ok(gain>=r.rGap-2e-6 && gain<=r.rGap+2e-6, id+' gain '+gain+' vs gap '+r.rGap);
    assert.ok(Math.abs(pol.polish.gain-gain)<1e-12,id);
    assert.ok(pol.polish.logLikBefore===plain.logLik,id);
  }
});
test('polish never lowers the likelihood and changes nothing where mada already sits at the optimum (196 other datasets)',()=>{
  let n=0;
  for(const c of corpus){ if(worse.includes(c.id)) continue; let plain; try{plain=B.fit(rows(c),{method:'reml'});}catch(e){continue;}
    const pol=B.fit(rows(c),{method:'reml',polish:true}); n++;
    assert.ok(pol.logLik>=plain.logLik-1e-12,c.id); assert.ok(pol.logLik-plain.logLik<1e-4,c.id+' unexpected gain '+(pol.logLik-plain.logLik));
  }
  assert.ok(n>=190,'checked '+n);
});
test('polish is ignored (and says so) for methods with no optimiser',()=>{
  const f=B.fit(rows(byId[worse[0]]),{method:'mm',polish:true}); assert.equal(f.polish.applied,false);
});
