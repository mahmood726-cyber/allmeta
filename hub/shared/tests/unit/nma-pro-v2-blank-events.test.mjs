// A count row with a blank events (or n) cell carries no effect. The data table stores a cleared cell as '', and a study
// drafted from a search record starts with all four cells ''. Until this test, OR / RR / HR / RD read a blank as 0
// events, so such a row was pooled (all four blank: log OR 0, variance 8) and moved the estimates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro, countsRow as row } from './helpers/nma-pro-vm.mjs';

const get = loadNmaPro();
const nma = get('FrequentistNMA');
const base = [row('s1', 'A', 20, 100, 'P', 10, 100), row('s2', 'B', 28, 100, 'P', 11, 100), row('s3', 'A', 33, 100, 'B', 20, 100)];
const cases = {
  'all four cells blank': row('s4', 'A', '', '', 'P', '', ''),
  'both events blank': row('s4', 'A', '', 100, 'P', '', 100),
  'events1 blank': row('s4', 'A', '', 100, 'P', 10, 100),
  'events2 blank': row('s4', 'A', 10, 100, 'P', '', 100),
  'n1 blank': row('s4', 'A', 10, '', 'P', 10, 100),
};
const estimates = (rows, effectMeasure) => {
  const r = nma.analyze(rows, { reference: 'P', effectMeasure });
  return { a: r.effects.effects.A.estimate, b: r.effects.effects.B.estimate, dropped: Array.from(r.notComputable) };
};

for (const effectMeasure of ['OR', 'RR', 'HR', 'RD']) {
  for (const [label, blankRow] of Object.entries(cases)) {
    test(`${effectMeasure}: a row with ${label} is left out and named`, () => {
      const without = estimates(base, effectMeasure), withBlank = estimates([...base, blankRow], effectMeasure);
      assert.equal(withBlank.a, without.a);
      assert.equal(withBlank.b, without.b);
      assert.deepEqual(withBlank.dropped, ['s4']);
    });
  }
}

test('zero events typed as 0 are still used', () => {
  const [r] = nma.calcEffects([row('z', 'A', 0, 100, 'P', 10, 100)], 'OR');
  assert.ok(Number.isFinite(r.yi) && r.yi < 0);
});

test('a row given as an effect and SE needs no counts', () => {
  const [r] = nma.calcEffects([row('d', 'A', '', '', 'P', '', '', { yi: 0.5, se: 0.2 })], 'OR');
  assert.equal(r.yi, 0.5);
});

test('dose-response: a row without events does not change the curve', () => {
  const dose = get('DoseResponseNMA');
  const d = (name, d1, e1, n1) => row(name, 'A', e1, n1, 'P', 10, 100, { dose1: d1, dose2: '' });
  const rows = [d('s1', 10, 20, 100), d('s2', 20, 28, 100), d('s3', 40, 33, 100), d('s4', 80, 36, 100)];
  const a = dose.analyze(rows, { effectMeasure: 'OR' }), b = dose.analyze([...rows, d('s5', 160, '', 100)], { effectMeasure: 'OR' });
  assert.equal(b.parameters.ED50, a.parameters.ED50);
  assert.equal(b.parameters.Emax, a.parameters.Emax);
});

// The left-out row must not act on its sibling rows either: a blank cell of a multi-arm study is not a zero cell, so it
// does not switch on the all-arm continuity correction.
const multi = [row('t1', 'A', 17, 83, 'P', 9, 79), row('m', 'A', 23, 91, 'P', 14, 88), row('m', 'B', 31, 90, 'P', 14, 88), row('t2', 'B', 12, 60, 'P', 7, 64)];
for (const effectMeasure of ['OR', 'RR', 'HR', 'RD']) {
  for (const [label, blankRow] of Object.entries({ 'all cells blank': row('m', 'C', '', '', 'P', '', ''), 'events blank': row('m', 'C', '', 77, 'P', 14, 88) })) {
    test(`${effectMeasure}: a left-out row of a multi-arm study (${label}) does not change the other rows`, () => {
      assert.deepEqual(estimates([...multi, blankRow], effectMeasure), { ...estimates(multi, effectMeasure), dropped: ['m'] });
    });
  }
}

test('a blank cell of a multi-arm study does not block the TACC zero-cell option', () => {
  assert.deepEqual(Array.from(nma.zeroCellOptionProblems([...multi, row('m', 'C', '', '', 'P', '', '')], 'OR', 'tacc')), []);
  assert.deepEqual(Array.from(nma.zeroCellOptionProblems([...multi, row('m', 'C', 0, 77, 'P', 14, 88)], 'OR', 'tacc')), ['m']);
});
