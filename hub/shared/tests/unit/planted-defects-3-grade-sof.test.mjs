// Artificial mathematical inputs and explicit dependency contracts; no clinical findings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const Ma = require('../../../../shared/ma-core.js');
const TF = require('../../../../shared/trimfill.js');
const SC = require('../../../../shared/spec-collapse.js');
const Eg = require('../../../../shared/egger.js');
const EV = require('../../../../shared/evalue.js');
const P = require('../../../../shared/integrity-panel-v1.js');
const rows = (effects, se = 0.2) => effects.map(est => ({est, se}));

test('PD3 GRADE: exactly four studies run the grid; three cannot', () => {
  assert.equal(P.specCollapseCheck(rows([1, 1, 1])).status, 'na');
  const r = P.specCollapseCheck(rows([1, 1, 1, 1]));
  assert.equal(r.status, 'ok', r.verdict);
});

test('PD3 GRADE: multiverse verdict uses the actual standard errors and both robustness judgements', () => {
  // Broad uncertainty, clear null, and a strongly separated signal exercise each judgement.
  for (const effects of [[0.001,0.001,0.001,0.001], [0.15,0.15,0.15,0.15], [1,1,1,1]]) {
    const r = P.specCollapseCheck(rows(effects));
    const sc = SC.analyze(rows(effects));
    const expected = sc.naive.verdict !== 'robust' ? 'warn' : sc.weighted.verdict === 'fragile' ? 'flag' : 'ok';
    assert.equal(r.status, expected, JSON.stringify({effects, r, naive:sc.naive.verdict, weighted:sc.weighted.verdict}));
    assert.ok(r.detail.includes('naive IV-RE ' + sc.naive.verdict + ' vs weighted-likelihood ' + sc.weighted.verdict));
  }
});

test('PD3 GRADE: exact Egger p=0.10 is not flagged and ten studies do not carry the k<10 caution', () => {
  // A dependency double isolates the panel's declared threshold from floating-point t-tail evaluation.
  const c = {AlmEgger:{eggerTest: () => ({p:0.10,intercept:0,k:10})}};
  vm.runInNewContext(readFileSync(new URL('../../../../shared/integrity-panel-v1.js', import.meta.url), 'utf8'), c);
  const r = c.AlmIntegrityPanel.eggerCheck([]);
  assert.equal(r.status, 'ok');
  assert.doesNotMatch(r.detail, /low power/);
});

test('PD3 GRADE: missing nearest E-value limit is available as point-only, while a null-touching CI includes the null', () => {
  const missing = P.eValueCheck({measure:'RR',pointEstimate:2,ciHi:3});
  assert.equal(missing.status, 'ok');
  assert.match(missing.verdict, /nearest-CI-bound not available/);
  const touching = P.eValueCheck({measure:'RR',pointEstimate:2,ciLo:1,ciHi:3});
  assert.match(touching.detail, /CI already includes the null/);
});

test('PD3 GRADE: invalid SE is removed, valid zero effects retained, and summary counts describe executed checks', () => {
  const input = rows([0,0,0,0]);
  input.push({est:1,se:0}, {est:NaN,se:1}, null);
  const r = P.assess({studies:input});
  assert.equal(r.summary.k, 4);
  assert.equal(r.summary.flags, 0);
  assert.equal(r.summary.warns, 1);
  assert.equal(r.summary.ran, 1); // equal SE cannot identify Egger; no pooled estimate for E-value
  assert.equal(r.checks.find(c => c.key === 'spec-collapse').status, 'warn');
  const empty = P.assess();
  assert.deepEqual([empty.summary.k,empty.summary.flags,empty.summary.warns,empty.summary.ran],[0,0,0,0]);
});

test('PD3 GRADE: flags include a real Egger signal, and successful E-value checks count as run', () => {
  const studies = Array.from({length:10}, (_,i) => {
    const se = 0.1 + i*0.03;
    return {se, est:0.2 + 2*se + (i%2 ? 0.002 : -0.002)};
  });
  assert.ok(Eg.eggerTest(studies.map(s => ({y:s.est,se:s.se}))).p < 0.10);
  const r = P.assess({studies, pooled:{measure:'RR',pointEstimate:2,ciLo:1.2,ciHi:3}});
  assert.equal(r.summary.ran, 3);
  assert.equal(r.summary.flags, r.checks.filter(c => c.status === 'flag').length);
  assert.ok(r.summary.flags >= 1);
});

test('PD3 GRADE: effect signs are preserved when equal-SE trim-and-fill fixes the missing side to left', () => {
  // Artificial case 18 of the archived seeded differential battery. Sign reflection is NOT
  // equivalent here: buildSpecs deliberately selects the left side when all SEs are equal.
  const studies=rows([-0.30655704499222336,-0.12436127734836191,-0.21422387883067132,
    -0.2609562198864296,0.08904794403351843,-0.23000320445280523,-0.3429374023340642]);
  const sc=SC.analyze(studies);
  assert.ok(sc.naive.ciHi<0 && sc.weighted.ciHi<0);
  assert.equal(P.specCollapseCheck(studies).status,'ok');
});
