import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {cases, columns, run, sweep, denseLogLik} from '../fixtures/cmel-likelihood-cases.mjs';
const require = createRequire(import.meta.url);
const G = require('../../../../shared/rate-glmm.js');
const refused = /CM\.EL.*(?:not identifiable|likelihood accuracy)/i;
function check(d, f) {
  const accurate = denseLogLik(d, f.estimate, f.tau2);
  assert.ok(Math.abs(accurate-f.logLik) <= .05, `claimed ${f.logLik}; independent ${accurate}`);
  assert.ok(f.likelihoodCheck, 'mandatory final-parameter likelihood check');
  assert.ok(Math.abs(accurate-f.likelihoodCheck.logLik) < 1e-6);
  assert.equal(f.likelihoodCheck.claimedLogLik, f.logLik);
  assert.equal(f.likelihoodCheck.tolerance, .05);
}
for (const [name,d] of Object.entries(cases)) test(`CM.EL final likelihood: ${name}`, () => {
  for (const quadratureCheck of [true,false]) {
    const f = run(G,d,{quadratureCheck});
    if (['single','ratio 1.2','eight varying ratios'].includes(name)) { assert.ok(!f.error, f.error); check(d,f); }
    else { assert.match(f.error || '', refused); }
  }
});
test('rounding tolerance is relative, including very small and large exposure ratios', () => {
  for (const scale of [1e-100, 1, 1e100]) {
    const d = cases.rounding.map(([a,ta,b,tb]) => [a,ta*scale,b,tb]);
    assert.match(run(G,d).error || '', /not identifiable/);
  }
  // A 0.1% difference must reach the numerical guard, not the design guard.
  assert.match(run(G,cases['ratio 1.001']).error || '', /likelihood accuracy/);
});
test('mandatory check also applies at 1 and 31 fit nodes', () => {
  for (const nAGQ of [1,31]) {
    const d = cases['ratio 1.2'], f=run(G,d,{nAGQ,quadratureCheck:false});
    if (f.error) assert.match(f.error,refused); else check(d,f);
  }
});
test('adaptive and dense integrals agree with independent R at the pre-repair parameters', () => {
  const ref=JSON.parse(readFileSync(new URL('../fixtures/cmel-likelihood-reference.json',import.meta.url),'utf8'));
  assert.equal(ref.R,'4.6.0');
  for (const c of ref.cases) {
    assert.deepEqual(c.d,cases[c.name]);
    assert.ok(Math.abs(G.logLikConditional(...columns(c.d),c.theta,c.tau2)-c.logLik)<1e-6,c.name);
    assert.ok(Math.abs(denseLogLik(c.d,c.theta,c.tau2)-c.logLik)<1e-6,c.name);
  }
});
test('seed 6: 400 sparse and 400 ordinary fits; no inaccurate acceptance or new ordinary refusal', () => {
  const baseline=JSON.parse(readFileSync(new URL('../fixtures/cmel-main-sweep.json',import.meta.url),'utf8'));
  const counts={}; let pos=0;
  for (const {kind,index,d} of sweep()) {
    const old=baseline.rows[pos++], f=run(G,d);
    assert.equal(old.kind,kind); assert.equal(old.index,index);
    if (!old.error) assert.ok(Math.abs(G.logLikConditional(...columns(d),old.estimate,old.tau2)-old.accurateLogLik)<1e-6, `${kind}/${index}: independent R at baseline parameters`);
    const c=counts[kind] ||= {beforeAccepted:0,beforeRefused:0,afterAccepted:0,afterRefused:0,changed:0};
    c[old.error?'beforeRefused':'beforeAccepted']++;
    c[f.error?'afterRefused':'afterAccepted']++;
    if (Boolean(old.error)!==Boolean(f.error) || (!f.error && ['estimate','se','tau2','logLik'].some(k=>f[k]!==old[k]))) c.changed++;
    if (kind==='ordinary' && !old.error) assert.ok(!f.error, `ordinary ${index}: ${f.error}`);
    if (!f.error) check(d,f);
    else assert.match(f.error, /CM\.EL.*(?:not identifiable|likelihood accuracy)|no events|no study has an event/i);
  }
  assert.equal(pos,800);
  console.log('CM.EL sweep counts',JSON.stringify(counts));
  assert.equal(counts.ordinary.changed,0);
});
