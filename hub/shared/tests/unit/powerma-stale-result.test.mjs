// powerma: inputs that give no sample size must not leave the previous answer on screen.
//
// run() returned without touching the table when sampleSize() gave nothing, so "25" typed for a
// relative risk reduction of 25% kept the table (and the export) for the earlier RRR of 0.20: RIS
// 5416. R (pwr::pwr.2p.test on ES.h, control risk 0.15, power 0.80) needs 2031 per arm for RRR 0.20 and
// has no answer for p1 = 0.15 * (1 - 25). Other impossible inputs printed NaN, Infinity or a size of 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const DEF = { outcome: 'binary', p0: 0.15, rrr: 0.2, 'binary-method': 'arcsine', md: 0.4, 'sd-c': 1,
  alpha: 0.05, power: 0.8, ratio: 1, i2: 25, d2: 25 };

function page() {
  const p = loadPage('powerma/index.html', { pick: s => s.includes('__almPowerMA') });
  for (const [k, v] of Object.entries(DEF)) p.el(k).value = String(v);
  p.fire('btn-run');
  return { p, set: (k, v) => { p.el(k).value = String(v); }, run: () => p.fire('btn-run'),
    out: () => text(p.el('tbl-body').innerHTML), last: () => p.ctx.__almLastPowerMA() };
}

test('powerma: the valid default still gives R\'s size (2031 per arm, RIS 5416)', () => {
  const t = page();
  assert.match(t.out(), /2031 4062 548/);
  assert.equal(t.last().ris_total_n, 5416);
});

const IMPOSSIBLE = [
  ['RRR typed as a percentage', { rrr: 25 }, /relative risk reduction/i],
  ['RRR of zero', { rrr: 0 }, /relative risk reduction/i],
  ['RRR blank', { rrr: '' }, /relative risk reduction/i],
  ['control risk typed as a percentage', { p0: 15 }, /control event rate/i],
  ['control risk of zero', { p0: 0 }, /control event rate/i],
  ['alpha typed as a percentage', { alpha: 5 }, /alpha|α/i],
  ['power typed as a percentage', { power: 80 }, /power/i],
  ['power at or below alpha/2', { power: 0.02 }, /power/i],
  ['ratio blank', { ratio: '' }, /ratio/i],
  ['ratio zero', { ratio: 0 }, /ratio/i],
  ['negative diversity', { d2: -5 }, /D²/],
  ['negative I2', { i2: -5 }, /I²/],
  ['mean difference of zero', { outcome: 'continuous', md: 0 }, /mean difference/i],
  ['SD of zero', { outcome: 'continuous', 'sd-c': 0 }, /SD/],
];
for (const [name, vals, why] of IMPOSSIBLE) {
  test('powerma: ' + name + ' is refused, with no number, plot or export left', () => {
    const t = page();
    for (const [k, v] of Object.entries(vals)) t.set(k, v);
    t.run();
    assert.doesNotMatch(t.out(), /2031|5416|NaN|Infinity/, t.out());
    assert.match(t.out(), /^Not computed: /, t.out());
    assert.match(t.out(), why, t.out());
    assert.equal(t.last(), null);
    assert.equal(t.p.el('plot').innerHTML, '');
  });
}

test('powerma: a refused run recovers on the next valid one', () => {
  const t = page();
  t.set('rrr', 25); t.run(); t.set('rrr', 0.2); t.run();
  assert.match(t.out(), /2031 4062 548/);
  assert.equal(t.last().ris_total_n, 5416);
  assert.notEqual(t.p.el('plot').innerHTML, '');
});

test('powerma: a relative risk increase, and D² of 100% or blank, are still accepted', () => {
  const t = page();
  t.set('rrr', -0.2); t.run();
  assert.ok(t.last().single_study_n_per_arm > 0);
  for (const d of [100, '']) { t.set('d2', d); t.run(); assert.equal(t.last().ris_total_n, null); assert.equal(t.last().single_study_n_per_arm > 0, true); }
});

test('powerma: editing an input clears the result computed from the old inputs', () => {
  const t = page();
  t.set('outcome', 'continuous'); t.p.fire('outcome', 'input');
  assert.doesNotMatch(t.out(), /2031|5416/);
  assert.equal(t.last(), null);
  t.set('outcome', 'binary'); t.run();
  t.set('p0', 0.3); t.p.fire('p0', 'input');
  assert.doesNotMatch(t.out(), /2031|5416/);
  assert.equal(t.last(), null);
});

test('powerma: a control event rate of 1 (every control patient has the event) is still computed', () => {
  // Same numbers as main, and as the formulas evaluated with R's qnorm: arcsine 19/37/RIS 50, pooled 36/71/RIS 95.
  const t = page();
  t.set('p0', 1); t.run();
  assert.match(t.out(), /19 37/, t.out());
  assert.equal(t.last().ris_total_n, 50);
  t.set('binary-method', 'pooled'); t.run();
  assert.match(t.out(), /36 71/, t.out());
  assert.equal(t.last().ris_total_n, 95);
  t.set('rrr', -0.2); t.run();
  assert.match(t.out(), /^Not computed: .*relative risk reduction/i, t.out());
});
