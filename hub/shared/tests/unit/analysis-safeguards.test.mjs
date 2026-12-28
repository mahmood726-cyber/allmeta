import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
require('../../../../shared/stats-qt.js'); require('../../../../shared/rve-eigen.js');
globalThis.AlmRVE=require('../../../../shared/rve.js');
const S=require('../../../../shared/analysis-safeguards.js');
const input=JSON.parse(readFileSync(new URL('../fixtures/p15-rpar-input.json',import.meta.url),'utf8'));
const ref=JSON.parse(readFileSync(new URL('../fixtures/p15-rpar-reference.json',import.meta.url),'utf8'));
const studies=input.datasets.find(d=>d.id==='intercept-unbalanced').rows.map(r=>({label:String(r[0]),yi:r[1],vi:r[2]}));

test('cluster-robust check equals the frozen robumeta CR2 numbers (intercept-only, 8 effects from 6 studies)',()=>{
  const R=ref.fits.find(f=>f.id==='intercept-unbalanced/CR2/raw/0.8').R.table[0], c=S.clusterCheck(studies);
  assert.equal(c.effects,8); assert.equal(c.studies,6);
  for(const f of c.fits){ assert.ok(Math.abs(f.est-R.estimate)<1e-9); assert.ok(Math.abs(f.lo-R.ci_lo)<1e-8); assert.ok(Math.abs(f.hi-R.ci_hi)<1e-8); assert.ok(Math.abs(f.df-R.df)<1e-8); }
});
test('one row per study: no cluster check; df warning when few studies',()=>{
  assert.equal(S.clusterCheck(studies.map((s,i)=>({...s,label:'u'+i}))),null);
  const c=S.clusterCheck(studies); assert.ok(c.notes.some(n=>/Fewer than 5/.test(n)) === false); // 6 studies, df 4.27
  const two=S.clusterCheck([{label:'a',yi:.1,vi:.04},{label:'a',yi:.2,vi:.04},{label:'b',yi:.3,vi:.05},{label:'b',yi:.4,vi:.05}]);
  assert.ok(two.notes.length>0);
});
test('few studies: z narrower than Hartung-Knapp; none from 10 studies; back-transform applies',()=>{
  const f=S.fewStudies(studies.slice(0,4)); assert.ok(f.hk.hi-f.hk.lo>f.wald.hi-f.wald.lo); assert.ok(f.hkFloor.hi-f.hkFloor.lo>=f.hk.hi-f.hk.lo-1e-12);
  assert.ok(f.pi.lo<f.hk.lo&&f.pi.hi>f.hk.hi); assert.ok(f.notes.some(n=>/wider/.test(n)));
  const ten=Array.from({length:10},(_,i)=>({label:'s'+i,yi:.1*i%.5,vi:.04})); assert.equal(S.fewStudies(ten),null);
  const e=S.fewStudies(studies.slice(0,4),{back:Math.exp}); assert.ok(Math.abs(e.hk.est-Math.exp(f.hk.est))<1e-12);
});
test('few studies: a note when the z interval excludes no effect but Hartung-Knapp does not',()=>{
  const f=S.fewStudies([0.3,0.1,0.5].map((v,i)=>({label:'s'+i,yi:v,vi:0.01})));
  assert.ok(f.wald.p.ciLo>0&&f.hk.p.ciLo<0); assert.ok(f.notes.some(n=>/conclusion depends on the interval/.test(n)));
  assert.ok(!S.fewStudies([0.3,0.1,0.5].map((v,i)=>({label:'s'+i,yi:v,vi:0.01})),{nullValue:null}).notes.some(n=>/conclusion depends/.test(n)));
});
test('few studies: when only the narrower Hartung-Knapp interval excludes no effect, the note does not blame the z interval',()=>{
  const f=S.fewStudies([0.10,0.11,0.12].map((v,i)=>({label:'s'+i,yi:v,vi:0.02})));
  assert.ok(f.wald.p.ciLo<0&&f.hk.p.ciLo>0);
  const n=f.notes.find(x=>/conclusion depends on the interval/.test(x)); assert.ok(n&&!/z interval is the one that misleads/.test(n)&&/narrower here/.test(n));
});
