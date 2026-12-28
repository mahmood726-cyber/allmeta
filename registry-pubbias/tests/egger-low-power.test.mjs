import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

// Synthetic inputs from the draft; exercise the shipped page, including its verdict.
const published = [[-12, .3], [-11.5, .35], [-13, .4], [-9, .8], [-8, .9], [-7.5, 1]];
const ghost = [[-10.5, .7]];
const lines = rows => rows.map(([y, se], i) => `S${i}, ${y}, ${se}`).join('\n');
function assess(pub, ghosts = []) {
  const p = loadPage('registry-pubbias/index.html', {
    shared: ['shared/ma-core.js', 'shared/egger.js', 'shared/registry-pubbias-v1.js'],
  });
  p.el('f-pub').value = lines(pub);
  p.el('f-ghost').value = lines(ghosts);
  p.fire('btn-run');
  return { p, r: p.ctx.__almRegistryPubbias.run(), out: text(p.el('result').innerHTML) };
}

test('draft: six published studies with a ghost show the low-power caution', () => {
  const { r, out } = assess(published, ghost);
  assert.equal(r.egger.k, 6);
  assert.equal(r.eggerLowPower, true);
  assert.equal(r.eggerMinK, 10);
  assert.equal(r.classification, 'spurious-asymmetry');
  assert.match(r.verdict, /low power with fewer than 10 published studies \(k = 6\)/);
  assert.match(out, /this asymmetry flag is unreliable/);
  assert.equal((out.match(/Caution:/g) || []).length, 1);
});

test('draft: six published studies without ghosts also show the caution', () => {
  const { r, out } = assess(published);
  assert.equal(r.classification, 'inference-only');
  assert.equal(r.eggerLowPower, true);
  assert.match(out, /fewer than 10 published studies \(k = 6\)/);
});

// Unlike the draft's perfectly linear fixture, these have residual scatter so Egger is available.
const noisy = k => Array.from({ length: k }, (_, i) => [-1 + .2 * Math.sin(i * 7), .2 + .03 * i]);
test('draft boundary: caution below ten, absent at ten and above', () => {
  for (const k of [9, 10, 11]) {
    const { r, out } = assess(noisy(k), [[-1, .5]]);
    assert.equal(r.egger.k, k);
    assert.equal(r.eggerLowPower, k < 10);
    assert.equal(out.includes('low power'), k < 10);
  }
});

test('unflagged low-k results explain that non-significance does not rule out asymmetry', () => {
  const { r, out } = assess(noisy(6), [[-1, .5]]);
  assert.equal(r.classification, 'no-bias');
  assert.equal(r.eggerAsymmetry, false);
  assert.match(out, /a non-significant p does not rule out funnel asymmetry/);
});

test('measured bias still gets the Egger caution, based only on published k', () => {
  const { r, out } = assess(published, Array.from({ length: 5 }, () => [-1, .3]));
  assert.equal(r.classification, 'measured-bias');
  assert.equal(r.complete.k, 11);
  assert.equal(r.eggerLowPower, true);
  assert.match(out, /k = 6/);
});

test('unavailable Egger tests keep their explanation without a non-significance caution', () => {
  for (const pub of [published.slice(0, 2), noisy(6).map(([y]) => [y, .2])]) {
    const { r, out } = assess(pub);
    assert.equal(r.egger, null);
    assert.equal(r.eggerLowPower, false);
    assert.match(out, /Egger's test is not available/);
    assert.doesNotMatch(out, /low power|non-significant/);
  }
});

test('caution leaves every existing result field and classification unchanged', () => {
  for (const ghosts of [[], ghost, [[-2, .3], [-1, .3]]]) {
    const { p, r } = assess(published, ghosts);
    const rows = values => values.map(([est, se]) => ({ est, se }));
    const original = p.ctx.AlmRegistryPubbias.assess({ published: rows(published), ghosts: rows(ghosts) });
    for (const key of Object.keys(original).filter(k => k !== 'verdict')) {
      assert.deepEqual(r[key], original[key], key);
    }
    assert.ok(r.verdict.startsWith(original.verdict + ' Caution:'));
  }
});

test('native R verifies the displayed caution count and existing Egger p', {
  skip: process.env.RPB_R_CHECK ? false : 'set RPB_R_CHECK to the output of egger-low-power.R',
}, () => {
  const { r, out } = assess(published, ghost);
  const [k, p] = process.env.RPB_R_CHECK.trim().split(/\s+/).map(Number);
  assert.equal(r.egger.k, k);
  assert.match(out, new RegExp(`k = ${k}`));
  assert.ok(Math.abs(r.egger.p - p) < 1e-12);
  assert.ok(out.includes(p.toFixed(3)));
});
