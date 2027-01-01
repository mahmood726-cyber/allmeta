// Documented difference: the page refuses multi-arm designs; netmeta fits them.
// Numeric agreement is checked ONLY for explicitly independent two-arm controls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage, text } from './helpers/page-vm.mjs';

// Entirely synthetic contrasts: [study, treatment1, treatment2, effect, SE].
// All comparisons of each multi-arm study are present and internally consistent.
const cases = [
  { id: 'three-arm', rows: [
    ['m1', 'A', 'B', 0.2, 0.2], ['m1', 'A', 'C', 0.5, 0.25], ['m1', 'B', 'C', 0.3, 0.25],
    ['s1', 'A', 'B', -0.1, 0.15], ['s2', 'A', 'C', 0.65, 0.18],
    ['s3', 'B', 'C', 0.25, 0.16], ['s4', 'A', 'B', 0.15, 0.22],
  ] },
  { id: 'three-arm-reversed', rows: [
    ['m1', 'B', 'A', -0.2, 0.2], ['m1', 'C', 'A', -0.5, 0.25], ['m1', 'C', 'B', -0.3, 0.25],
    ['s1', 'B', 'A', 0.1, 0.15], ['s2', 'C', 'A', -0.65, 0.18],
    ['s3', 'C', 'B', -0.25, 0.16], ['s4', 'B', 'A', -0.15, 0.22],
  ] },
  { id: 'four-arm', rows: [
    ['m1', 'A', 'B', 0.2, 0.2], ['m1', 'A', 'C', 0.5, 0.2], ['m1', 'A', 'D', 0.7, 0.2],
    ['m1', 'B', 'C', 0.3, 0.2], ['m1', 'B', 'D', 0.5, 0.2], ['m1', 'C', 'D', 0.2, 0.2],
    ['s1', 'A', 'B', -0.1, 0.15], ['s2', 'A', 'C', 0.65, 0.18], ['s3', 'B', 'C', 0.25, 0.16],
    ['s4', 'A', 'D', 0.9, 0.18], ['s5', 'B', 'D', 0.6, 0.16], ['s6', 'C', 'D', 0.1, 0.22],
    ['s7', 'A', 'B', 0.15, 0.22],
  ] },
];

if (process.argv.includes('--emit-inputs')) {
  // R reads these exact inputs; no duplicate fixture recipe and no R needed in CI.
  console.log(JSON.stringify(cases));
} else {
  const ref = JSON.parse(readFileSync(new URL('../../../../nma-global-inconsistency/tests/fixtures/multiarm-boundary-reference.json', import.meta.url), 'utf8'));
  assert.deepEqual(ref.inputs, cases, 'regenerate the R reference after changing inputs');
  assert.equal(ref.cases.length, cases.length);
  const tolerance = 1e-6; // absolute; deterministic common-effect GLS
  let comparisons = 0, maximumError = 0;
  const near = (actual, expected, label) => {
    assert.ok(Number.isFinite(actual) && Number.isFinite(expected), `${label}: nonfinite`);
    const error = Math.abs(actual - expected);
    maximumError = Math.max(maximumError, error); comparisons++;
    assert.ok(error <= tolerance, `${label}: page=${actual}, R=${expected}, abs error=${error}, tolerance=${tolerance}`);
  };
  for (const [i, c] of cases.entries()) {
    test(`${c.id}: independent control agrees with R; multi-arm input is explicitly refused`, () => {
      const r = ref.cases[i];
      assert.equal(r.id, c.id);
      assert.ok(Number.isFinite(r.multiarm.between.Q) && Number.isFinite(r.multiarm.between.p));
      // The grouped fit must actually use different df from the independent control.
      assert.notEqual(r.multiarm.cons.df, r.independent.cons.df);
      const p = loadPage('nma-global-inconsistency/index.html', { pick: s => s.includes('function pchi(') });
      // Removing study identity here intentionally defines a DIFFERENT, independent dataset.
      p.ctx.__almNgiLoad(c.rows.map(row => row.slice(1).join(',')).join('\n'));
      const actual = p.ctx._almLastNgi();
      assert.ok(actual, text(p.el('lr-result').innerHTML));
      if (process.env.NGI_MULTIARM_PERTURB === '1' && i === 0) actual.cons.Q += 0.01;
      for (const model of ['cons', 'full']) {
        near(actual[model].Q, r.independent[model].Q, `${c.id} ${model}.Q`);
        assert.equal(actual[model].df, r.independent[model].df);
      }
      near(actual.dQ, r.independent.between.Q, `${c.id} between.Q`);
      near(actual.p, r.independent.between.p, `${c.id} between.p`);
      assert.equal(actual.dDf, r.independent.between.df);
      for (const [trt, value] of Object.entries(r.independent.effects)) near(actual.estimates[trt], value, `${c.id} effect ${trt}`);

      // Same numerical contrasts with study identity preserved: documented refusal,
      // not equality with R's multi-arm result. A previous result must also be cleared.
      p.ctx.__almNgiLoad(c.rows.map(([study, ...row]) => [...row, study].join(',')).join('\n'));
      assert.equal(p.ctx._almLastNgi(), null, `${c.id}: must not report a multi-arm fit`);
      assert.match(text(p.el('lr-result').innerHTML), /multi-arm trial.*needs two-arm designs/i);
      for (const id of ['cmp-body', 'per-body', 'plot']) assert.equal(p.el(id).innerHTML, '');
    });
  }
  test.after(() => console.log(`Independent controls: ${comparisons} numeric comparisons; maximum absolute error ${maximumError}`));
}
