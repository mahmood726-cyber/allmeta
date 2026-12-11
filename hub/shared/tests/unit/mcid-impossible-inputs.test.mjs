// mcid: inputs that cannot be what they say must be refused, not turned into a margin.
//
// The preservation fraction is a fraction, and the field says 0 to 1, but nothing checked it: "50" for
// 50% printed "NI margin (preserve 5000% of active effect)  -392.00" (M1 = 8; the margin is 4), and -0.2
// printed 9.60, a margin wider than the whole effect of the active comparator. A negative SD or SEM
// printed a negative MCID.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

function page() {
  const p = loadPage('mcid/index.html', { pick: s => s.includes('function run()') });
  const set = vals => { for (const [k, v] of Object.entries(vals)) p.el(k).value = String(v); };
  set({ 'd-sd': 12, 'd-sem': 5, 'a-somewhat': 6.5, 'a-none': 0.5, 'ni-hist': 8, 'ni-frac': 0.5 });
  p.fire('btn-run');
  return { p, set, run: () => p.fire('btn-run'), out: () => text(p.el('tbody').innerHTML), last: () => p.ctx.__almLastMcid() };
}

const IMPOSSIBLE = [
  ['preservation typed as a percentage', { 'ni-frac': 50 }, /fraction/i],
  ['preservation just above 1', { 'ni-frac': 1.01 }, /fraction/i],
  ['negative preservation', { 'ni-frac': -0.2 }, /fraction/i],
  ['negative SD', { 'd-sd': -12 }, /SD/],
  ['SD of zero', { 'd-sd': 0 }, /SD/],
  ['negative SEM', { 'd-sem': -5 }, /SEM/],
];
for (const [name, vals, why] of IMPOSSIBLE) {
  test('mcid: ' + name + ' is refused, with no estimate, plot or export left', () => {
    const t = page();
    t.set(vals); t.run();
    assert.match(t.out(), /^Not computed: /, t.out());
    assert.match(t.out(), why);
    assert.equal(t.last(), null);
    assert.equal(t.p.el('plot').innerHTML, '');
    t.set({ 'd-sd': 12, 'd-sem': 5, 'ni-frac': 0.5 }); t.run();
    assert.match(t.out(), /preserve 50% of active effect\) 4\.00/);
    assert.equal(t.last().n_thresholds, 7);
  });
}

test('mcid: the ends of the range, a perfectly reliable scale and negative effects are still accepted', () => {
  const t = page();
  const value = re => t.last().thresholds.find(x => re.test(x.method)).value;
  t.set({ 'ni-frac': 0 }); t.run(); assert.equal(value(/NI margin/), 8);
  t.set({ 'ni-frac': 1 }); t.run(); assert.equal(value(/NI margin/), 0);
  t.set({ 'ni-frac': 0.5, 'ni-hist': -8, 'd-sem': 0, 'a-somewhat': -6.5, 'a-none': -0.5 }); t.run();
  assert.equal(value(/NI margin/), -4);
  assert.equal(value(/^1·SEM/), 0);
  assert.equal(value(/Anchor/), -6);
});

test('mcid: a blank field still only drops its own rows', () => {
  const t = page();
  t.set({ 'ni-frac': '' }); t.run(); assert.equal(t.last().n_thresholds, 6);
  t.set({ 'ni-frac': 0.5, 'd-sd': '' }); t.run(); assert.equal(t.last().n_thresholds, 5);
});
