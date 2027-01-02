// mcid: entries that are possible but do not mean what the row label says were printed with no remark.
// - "somewhat improved" 0.5 and "no change" 6.5 printed "Anchor (Juniper) -6.00": a negative minimal important
//   difference beside distribution rows that are sizes without a sign.
// - SEM 15 with SD 12 printed 1.SEM = 15.00 although SEM = SD sqrt(1 - reliability) cannot exceed the SD.
// - the historical effect is used as a difference, M2 = (1 - f) M1: an odds ratio of 0.70 typed as it stands gives
//   a "margin" of 0.35, where the margin on the log scale is (1 - 0.5) log 0.70 = -0.178, a ratio of 0.837.
// The values are unchanged (mcid-impossible-inputs.test.mjs pins that a negative effect is accepted); notes are added.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

function page(vals) {
  const p = loadPage('mcid/index.html', { pick: s => s.includes('function run()') });
  const all = Object.assign({ 'd-sd': 12, 'd-sem': 5, 'a-somewhat': 6.5, 'a-none': 0.5, 'ni-hist': 8, 'ni-frac': 0.5 }, vals);
  for (const [k, v] of Object.entries(all)) p.el(k).value = String(v);
  p.fire('btn-run');
  return { body: p.el('tbody').innerHTML, out: text(p.el('tbody').innerHTML + ' ' + p.el('mcid-foot').innerHTML), last: p.ctx.__almLastMcid() };
}
const val = (t, re) => t.last.thresholds.find(r => re.test(r.method)).value;

test('a negative anchor difference keeps its value and gets a note that names its size', () => {
  const t = page({ 'a-somewhat': 0.5, 'a-none': 6.5 });
  assert.equal(val(t, /Anchor/), -6);
  assert.match(t.out, /anchor difference is negative \(-6\.00\)/);
  assert.match(t.out, /use its size, 6\.00/);
});

test('equal anchor means: 0.00 is not presented as a threshold without a note', () => {
  const t = page({ 'a-somewhat': 3, 'a-none': 3 });
  assert.match(t.out, /anchor gives no threshold/);
});

test('an SEM above the SD is named', () => {
  const t = page({ 'd-sem': 15 });
  assert.equal(val(t, /^1·SEM/), 15);
  assert.match(t.out, /SEM \(15\) is larger than the baseline SD \(12\)/);
  assert.doesNotMatch(page({ 'd-sem': 12 }).out, /larger than the baseline SD/);
});

test('the margin row says the historical effect is read as a difference; a negative one is explained', () => {
  const ratio = page({ 'ni-hist': 0.7 });
  assert.equal(val(ratio, /NI margin/), 0.35);           // unchanged: (1 - 0.5) x 0.70
  assert.match(ratio.out, /treats the historical effect as a difference/);
  assert.match(ratio.out, /enter its logarithm/);
  const neg = page({ 'ni-hist': -8 });
  assert.equal(val(neg, /NI margin/), -4);
  assert.match(neg.out, /historical effect is negative/);
});

test('default entries: no sign or SEM note, seven thresholds unchanged', () => {
  const t = page({});
  assert.equal(t.last.n_thresholds, 7);
  // the notes sit in the table foot: each body row stays one threshold (the methods panel reads them so)
  assert.equal((t.body.match(/<tr/g) || []).length, 7);
  assert.doesNotMatch(t.body, /Note:/);
  assert.doesNotMatch(t.out, /anchor difference is negative|larger than the baseline SD|historical effect is negative/);
  assert.equal(val(t, /Anchor/), 6); assert.equal(val(t, /NI margin/), 4);
});
