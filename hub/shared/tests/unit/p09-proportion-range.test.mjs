import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './p09-proportion-harness.mjs';

const MAX = Number.MAX_SAFE_INTEGER;
const methods = ['PM', 'DL', 'FE'];
function finiteFit(h, result) {
  assert.ok(result, 'fit must succeed');
  for (const [key, value] of Object.entries(result)) {
    if (typeof value === 'number') assert.ok(Number.isFinite(value), `${key} must be finite; got ${value}`);
  }
  assert.ok(result.seRE > 0);
  assert.equal(h.get('analysis-status').hidden, false);
  const details = h.details();
  assert.ok(details.yi.every(Number.isFinite));
  assert.ok(details.vi.every(v => Number.isFinite(v) && v > 0));
  assert.doesNotMatch(h.get('forest').innerHTML, /NaN|Infinity/);
}
function refused(h) {
  assert.equal(h.context._almLastPropMA(), null, 'refused analysis must not remain exportable');
  assert.equal(h.details(), null, 'refused analysis must not have a validation snapshot');
  assert.equal(h.get('analysis-status').hidden, true, 'refused analysis must not announce success');
  assert.match(h.get('res-body').innerHTML, /unsupported numeric range|counts must be safe integers/i); // main's parser (since #314) refuses unsafe integers with its own message
  assert.equal(h.get('forest').innerHTML, '', 'previous forest must be cleared');
  assert.equal(h.get('het').innerHTML, '', 'previous heterogeneity must be cleared');
}

// [B1] The logit and raw transforms are left byte-identical to main (metafor
// parity in proportion-rpar and the P09 archive); #320's re-expressed formulas are
// NOT ported (its raw change broke proportion-rpar large-counts Q parity). At
// MAX_SAFE_INTEGER full cells the corrected p rounds to 1, giving an infinite logit
// or a zero raw variance, so the page must REFUSE rather than report success.
for (const trans of ['logit', 'raw']) for (const method of methods) {
  test(`P09-R5 plant: huge full-cell ${trans}/${method} refuses instead of a nonfinite success`, () => {
    const h = harness();
    finiteFit(h, h.run(undefined, trans, method));
    h.run(`${MAX},${MAX},A\n${MAX},${MAX},B`, trans, method);
    refused(h);
  });
}

for (const trans of ['logit', 'ft', 'raw']) for (const method of methods) {
  test(`P09-R5 control: ordinary zero/full cells and recovery ${trans}/${method}`, () => {
    const h = harness();
    finiteFit(h, h.run(undefined, trans, method));
    assert.ok(h.context._almLastPropMA().poolPiLo !== null);
    finiteFit(h, h.run('0,10,A\n10,10,B', trans, method));
    assert.equal(h.context._almLastPropMA().poolPiLo, null);
  });
}

test('P09-R5 control: huge zero and FT boundary fits remain finite', () => {
  for (const trans of ['logit', 'ft', 'raw']) for (const method of methods) {
    const h = harness();
    finiteFit(h, h.run(`0,${MAX},A\n0,${MAX},B`, trans, method));
    if (trans === 'ft') finiteFit(h, h.run(`${MAX},${MAX},A\n${MAX},${MAX},B`, trans, method));
  }
});

for (const count of ['9007199254740992', '9'.repeat(310)]) {
  test(`P09-R5 plant: ${count.length > 30 ? 'overflowing' : 'unsafe-integer'} counts refuse the whole analysis`, () => {
    for (const trans of ['logit', 'ft', 'raw']) {
      const h = harness();
      finiteFit(h, h.run(undefined, trans));
      h.run(`1,10,A\n2,10,B\n0,${count},C`, trans);
      refused(h);
      assert.equal(h.context.__propMaBusStudies().length, 0, 'unsupported inputs must not export a partial bus dataset');
      finiteFit(h, h.run(undefined, trans));
    }
  });
}

const faults = [
  ['nonfinite effect', 'transform', { y: Infinity, v: 1 }],
  ['nonfinite variance', 'transform', { y: 0, v: Infinity }],
  ['zero variance', 'transform', { y: 0, v: 0 }],
  ['negative variance', 'transform', { y: 0, v: -1 }],
  ...['mu_re', 'seRE', 'tau2', 'Q', 'i2'].map(key => [`nonfinite pooled ${key}`, 'pool', { [key]: Infinity }]),
  ['nonfinite weight', 'pool', { weights: [Infinity, 1, 1] }],
  ['nonfinite back-transform', 'back', NaN],
  ['nonfinite study CI', 'ci', [NaN, 1]]
];
for (const [name, stage, value] of faults) {
  test(`P09-R5 plant: ${name} refuses instead of storing or rendering success`, () => {
    const h = harness();
    finiteFit(h, h.run());
    h.engine.fault(stage, value);
    h.run();
    refused(h);
  });
}

test('P09-R5 plant: nonfinite prediction limits refuse even when logit back-transform hides infinity', () => {
  const h = harness();
  finiteFit(h, h.run());
  h.context.AlmMaCore.predictionInterval = () => ({ lo: -Infinity, hi: Infinity });
  h.run();
  refused(h);
});

// Codex/agy review of #755 (9 Dec 2026): run() refused a dataset with a nonfinite
// logit row, but __propMaBusStudies dropped that row and exported the other two,
// so "Send to bus" and "Verify in R" carried a partial dataset. Any unrepresentable
// row now empties the bus export for every display transform.
for (const trans of ['logit', 'ft', 'raw']) {
  test(`P09-R5 plant: a nonfinite logit row empties the bus export (${trans})`, () => {
    const h = harness();
    finiteFit(h, h.run(undefined, trans));
    assert.ok(h.context.__propMaBusStudies().length >= 2);
    h.run(`1,10,A\n2,10,B\n${MAX},${MAX},C`, trans);
    assert.equal(h.context.__propMaBusStudies().length, 0, 'no partial bus dataset');
    assert.match(String(h.context.__propMaBusStudies.reason || ''), /Study 3|C/);
    finiteFit(h, h.run(undefined, trans));
    assert.ok(h.context.__propMaBusStudies().length >= 2);
  });
}
