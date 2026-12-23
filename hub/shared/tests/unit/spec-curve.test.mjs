import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
global.AlmMaCore=require('../../../../shared/ma-core.js'); global.AlmTrimFill=require('../../../../shared/trimfill.js');
const M=require('../../../../shared/multiverse-view.js');
const ref=require('../../../../benchmark/beyond-r/spec-curve/reference.json');   // produced by run-webr.cjs: real R, metafor 4.8-0
const mk=(name)=>ref.datasets[name].map(s=>({...s}));
const minN=(name)=>name.startsWith('Artificial')?ref.minN.artificial:ref.minN.other;

test('every specification equals metafor in real R (1e-6; trim-and-fill with PM/REML 5e-5, see README)',()=>{
  let n=0,worstPlain=0,worstTf=0;
  for(const name of Object.keys(ref.datasets)){
    const f=M.enumerateFull(mk(name),{minN:minN(name)});
    f.specs.forEach((s,i)=>{
      const r=ref.r[name][i]; assert.ok(r,`${name} spec ${i} has an R result`);
      const d=Math.max(Math.abs(r[0]-s.est),Math.abs(r[1]-s.lo),Math.abs(r[2]-s.hi));
      if(s.adjust==='trimfill'){ assert.equal(r[3],s.k0,`${name} #${i} number of filled studies`); worstTf=Math.max(worstTf,d); } else worstPlain=Math.max(worstPlain,d);
      n++;
    });
    assert.equal(Object.keys(ref.r[name]).length,f.specs.length);
  }
  assert.ok(n>=900,'n='+n); assert.ok(worstPlain<=1e-6,'plain worst '+worstPlain); assert.ok(worstTf<=5e-5,'trim-and-fill worst '+worstTf);
});
test('four datasets, BCG among them, cover every adjustment and inclusion rule',()=>{
  assert.ok(Object.keys(ref.datasets).length>=4);
  const seen=new Set(),inc=new Set();
  for(const name of Object.keys(ref.datasets)){ const f=M.enumerateFull(mk(name),{minN:minN(name)}); f.specs.forEach(s=>{seen.add(s.adjust);inc.add(s.inclusion.replace(/ \d+$/,''));}); }
  for(const a of ['none','trimfill','PET','PEESE']) assert.ok(seen.has(a),a);
  for(const i of ['all','low risk of bias only','n at least','outliers removed (leave-one-out |z| > 3.5)']) assert.ok(inc.has(i),i);
});
test('rob and n inclusion rules only appear when the data have them',()=>{
  const s=mk('BCG, risk ratio (13 trials)').map(x=>({label:x.label,yi:x.yi,vi:x.vi}));
  const f=M.enumerateFull(s,{minN:5000}); assert.deepEqual(f.inclusions.filter(x=>x!=='all'&&!/^outliers/.test(x)),[]);
});
test('a leave-one-out outlier is flagged and removed; the clean data are not touched',()=>{
  const art=mk(Object.keys(ref.datasets).find(n=>n.startsWith('Artificial')));
  const fl=M.outlierFlags(art,3.5); assert.equal(fl.filter(Boolean).length,1); assert.ok(fl[5]);
  const bcg=mk('BCG, risk ratio (13 trials)'); assert.equal(M.outlierFlags(bcg,3.5).filter(Boolean).length,0);
});
test('summariseFull orders factors by how far they move the estimate, counts significant specs, and never pools',()=>{
  const name='BCG, risk ratio (13 trials)', f=M.enumerateFull(mk(name),{minN:5000}), S=M.summariseFull(f,{nullValue:0});
  for(let i=1;i<S.factors.length;i++) assert.ok(S.factors[i-1].moves>=S.factors[i].moves);
  assert.equal(S.significantCount,f.specs.filter(s=>s.lo>0||s.hi<0).length); assert.equal(S.n,f.specs.length);
  assert.ok(S.factors.some(x=>x.name==='Bias adjustment'));
});
test('measures are compared by direction and significance only (different scales)',()=>{
  const c=M.compareMeasures({OR:mk('BCG, odds ratio (13 trials)'),RR:mk('BCG, risk ratio (13 trials)')});
  assert.equal(c.length,2); c.forEach(x=>{assert.ok(x.sameDirectionShare>0&&x.n>0);});
});
