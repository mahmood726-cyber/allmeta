import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { page } = createRequire(import.meta.url)('../../../../IPD-Meta-Pro/tests/lane-harness.cjs');
const p = page();
const ref = JSON.parse(fs.readFileSync(new URL('./fxc-ipd-reference.json', import.meta.url)));
const call = (code, data) => { p.sandbox.__d = data; return p.run(code); };
// Absolute tolerances in normalized units: 1e-6 deterministic, 1e-4 iterative.
const near = (a, b, tol = 1e-6) => assert.ok(Number.isFinite(a) && Math.abs(a-b) <= tol, `${a} vs reference ${b}`);
const rows = r => r.time.map((time,i) => ({time,event:r.event[i],treatment:r.x[i]}));
test('H011: identifiable small Cox fits use the Efron engine', () => {
  for (const r of ref.survival) {
    const g = call("Statistics.coxRegression(__d,'time','event','treatment')", rows(r));
    for (const k of ['beta','hr','se','p','lower','upper']) near(g[k],r[k],1e-4);
  }
});
test('H011: no events, constant covariate, empty or failed fits are refused', () => {
  for (const data of [[], rows(ref.survival[2]).map(r=>({...r,event:0})), rows(ref.survival[2]).map(r=>({...r,treatment:0}))]) {
    const g = call("Statistics.coxRegression(__d,'time','event','treatment')",data);
    assert.match(g.error, /not computed/i);
    for (const k of ['beta','hr','se','p']) assert.equal(g[k],undefined);
  }
  p.run('var __coxOriginal = SurvivalAnalysis.coxPH; SurvivalAnalysis.coxPH = () => { throw Error("test failure"); };');
  try { assert.match(call("Statistics.coxRegression(__d,'time','event','treatment')",rows(ref.survival[2])).error,/test failure/); }
  finally { p.run('SurvivalAnalysis.coxPH = __coxOriginal'); }
});
test('H011: flexible-survival caller displays a refusal without rendering a null HR', () => {
  p.sandbox.__d = rows(ref.survival[2]).map(r=>({...r,event:0}));
  p.run(`APP.data=__d; Object.assign(APP.config,{outcomeType:'survival',timeVar:'time',eventVar:'event',treatmentVar:'treatment'});
    var __displayed=false, __displayOriginal=displayFlexibleParametricResults;
    displayFlexibleParametricResults=()=>{__displayed=true;}; __notes=[];`);
  try {
    p.run('fitFlexibleParametricModel()');
    assert.equal(p.run('__displayed'),false);
    assert.match(p.run('JSON.stringify(__notes)'),/Not computed: Cox regression/);
  } finally { p.run('displayFlexibleParametricResults=__displayOriginal'); }
});
test('H013: ML and REML agree with profile roots across units', () => {
  for (const r of ref.pool) for (const scale of [1,1e10,1e-4]) {
    const g = call(`MetaAnalysis.randomEffects${r.method}(__d.y,__d.v)`,{y:r.y.map(y=>y*scale),v:r.v.map(v=>v*scale*scale)});
    near(g.tau2/(scale*scale),r.tau2,1e-4);
    near(g.pooled/scale,r.pooled,1e-4); near(g.se/scale,r.se,1e-4);
  }
});
test('H014: H squared is computed directly without a cap', () => {
  const g = call('MetaAnalysis.randomEffectsDL(__d.y,__d.v)',ref.h2);
  near(g.H2/ref.h2.H2,1); near(g.tau2,ref.h2.tau2);
  near(g.pooled,.5); near(g.se,.5);
});
test('H021: Begg adjusted residuals and tie-corrected Kendall inference match R', () => {
  for (const r of ref.begg) {
    const g = call('PublicationBias.beggTest(__d.y,__d.v)',r);
    for (const k of ['tau','z','p']) near(g[k],r[k]);
  }
});
test('H021: undefined rank correlation is flagged, never replaced by p=1', () => {
  const g = call('PublicationBias.beggTest([1,2,3],[1,1,1])');
  assert.match(g.error,/not computed/i); assert.ok(!Number.isFinite(g.p));
});
test('H022: Egger centered regression preserves nearly equal precisions', () => {
  assert.deepEqual(ref.egger[0].y,[0,2.4999999375000016e-8,9.999999500000026e-8]);
  assert.deepEqual(ref.egger[0].se,[2.5e-8,2.4999999375000016e-8,2.499999875000006e-8]);
  for (const r of ref.egger) {
    const g = call('PublicationBias.eggerTest(__d.y,__d.se)',r);
    near(g.intercept/r.intercept,1); near(g.se/r.seIntercept,1); near(g.t,r.t); near(g.p,r.p);
  }
});
test('H022: weighted regression retains ordinary results and flags a singular predictor', () => {
  const g = call('Stats.linearRegression(__d.x,__d.y,__d.w)',ref.weighted);
  for (const k of ['intercept','slope','seIntercept','seSlope']) near(g[k],ref.weighted[k]);
  const bad = call('PublicationBias.eggerTest([1,2,3],[1,1,1])');
  assert.match(bad.error,/not computed/i); assert.ok(!Number.isFinite(bad.p));
});
