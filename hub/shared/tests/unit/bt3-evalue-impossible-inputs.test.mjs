// The optional E-value panels calculated with impossible inputs and said nothing: percentages typed as probabilities
// gave an interaction E-value of 2.58, and a log-scale lower limit gave "lower": 1. R does the same, so the engines
// (pinned to EValue 4.1.4) stay as they are and the panels refuse or warn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const load = require('../../../../evalue/tests/page-harness.cjs');

function panel(prefix) {
  const page = load(), get = (k) => page.els.get(prefix + k);
  return (values) => {
    for (const [k, v] of Object.entries(values)) get(k).value = String(v);
    get('run').listeners.click[0]();
    return get('output').textContent;
  };
}

test('interaction panel refuses percentages, impossible prevalences, empty groups and alpha outside 0 to 1', () => {
  const base = { p1_1: 0.3, p1_0: 0.1, p0_1: 0.15, p0_0: 0.1, f1: 0.5, f0: 0.5, n1_1: 1000, n1_0: 1000, n0_1: 1000, n0_0: 1000, alpha: 0.05, true: 0, stat: 'est', direction: 'multi' };
  const run = panel('ic-b5-');
  assert.ok(JSON.parse(run(base)).evalues[0].evalue > 2);
  assert.match(run({ ...base, p1_1: 30, p1_0: 10, p0_1: 15, p0_0: 10 }), /row p1_1=30: must be a proportion between 0 and 1 \(30% is 0\.3\)/);
  assert.match(run({ ...base, f1: 50 }), /row f1=50: must be a proportion/);
  assert.match(run({ ...base, p0_0: -0.1 }), /row p0_0=-0\.1: must be a proportion/);
  assert.match(run({ ...base, n1_1: 0 }), /row n1_1=0: must be above 0/);
  assert.match(run({ ...base, alpha: 5 }), /row alpha=5: must be between 0 and 1/);
  assert.ok(JSON.parse(run({ ...base, p0_0: 0, f1: 1 })).evalues, 'the limits 0 and 1 themselves stay accepted');
});

test('ratio panels warn about a negative limit and keep the R result', () => {
  const cases = [
    ['parity-', { function: 'evalues.RR', est: 2, lo: -0.5 }],
    ['parity-', { function: 'evalues.OR', est: 0.5, lo: -0.1, hi: 0.8 }],
    ['selection-', { measure: 'RR', est: 2, lo: -0.5 }],
    ['multi-', { measure: 'RR', set: 'confounding', est: 2, lo: -0.5 }],
  ];
  for (const [prefix, values] of cases) {
    const out = JSON.parse(panel(prefix)(values));
    assert.ok(out.result, prefix);
    assert.match((out.warnings || []).join(' '), /lo=-0\.\d is below 0, which a ratio cannot be/, prefix);
    assert.equal(JSON.parse(panel(prefix)({ ...values, lo: values.est / 2 })).warnings, undefined, prefix + ' valid input');
  }
});

test('counts panel warns about a negative count and an alpha outside 0 to 1', () => {
  const run = panel('parity-'), base = { function: 'twoXtwoRR', n11: 40, n10: 60, n01: 20, n00: 80 };
  assert.equal(JSON.parse(run(base)).warnings, undefined);
  assert.match(JSON.parse(run({ ...base, n10: -10 })).warnings[0], /below 0, which is impossible/);
  assert.match(JSON.parse(run({ ...base, alpha: 1.5 })).warnings[0], /alpha=1\.5 is not between 0 and 1/);
});
