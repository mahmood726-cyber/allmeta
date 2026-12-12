// shared/km-fusion-v1.js parsePoints accepts survival as a proportion (0..1) or a percent
// (0..100). It decided the scale for each row on its own (s > 1 -> s/100), so in a
// percent-scale list a late anchor of 1% or less was read as a proportion: "24, 0.8"
// (0.8%) became 80% survival. In fusion that anchor then lifted earlier digitized points
// up to 0.8 (monotone repair). The scale is now decided once for the whole list.
// Users: km-reconstructor (registry anchors, and its fusion mode).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const F = createRequire(import.meta.url)('../../../../shared/km-fusion-v1.js');
const s = text => F.parsePoints(text).map(p => [p.t, +p.s.toFixed(6)]);

test('a percent list keeps its small late values on the percent scale', () => {
  assert.deepEqual(s('0, 100\n6, 42\n12, 9\n18, 1\n24, 0.8'),
    [[0, 1], [6, 0.42], [12, 0.09], [18, 0.01], [24, 0.008]]);
});

test('fusion: a 0.8% anchor does not lift earlier digitized points to 80%', () => {
  const dig = F.parsePoints('0,1\n6,0.45\n12,0.10\n21,0.02');
  const anc = F.parsePoints('0,100\n12,9\n24,0.8');
  const fz = F.fuseCurve(dig, anc).curve;
  const at = t => fz.find(p => p.t === t).s;
  assert.ok(at(21) <= 0.09 + 1e-12 && at(21) >= 0.008, 'S(21) = ' + at(21));
  assert.equal(at(24), 0.008);
  for (let i = 1; i < fz.length; i++) assert.ok(fz[i].s <= fz[i - 1].s + 1e-12);
});

test('proportion lists and plain percent lists are unchanged', () => {
  assert.deepEqual(s('0,1.00\n6,0.88\n12,0.75'), [[0, 1], [6, 0.88], [12, 0.75]]);
  assert.deepEqual(s('0,100\n6,88'), [[0, 1], [6, 0.88]]);
  assert.deepEqual(s('6, 0.5\n0, 1'), [[0, 1], [6, 0.5]]);
  assert.deepEqual(s('0, 1\n6, 88\n12, 75'), [[0, 1], [6, 0.88], [12, 0.75]]);   // S(0)=1 then percent
  assert.deepEqual(s('# header\n\n0 100\n6 50'), [[0, 1], [6, 0.5]]);
});

test('a row that is skipped anyway (survival above 100, or a negative time) does not switch the list to percent', () => {
  // Main skipped these rows and kept 0.88 and 0.75; they must not turn the valid proportions into 0.88% and 0.75%.
  assert.deepEqual(s('0, 1\n6, 0.88\n12, 0.75\n18, 101'), [[0, 1], [6, 0.88], [12, 0.75]]);
  assert.deepEqual(s('0, 1\n6, 0.88\n12, 0.75\n-6, 80'), [[0, 1], [6, 0.88], [12, 0.75]]);
  assert.deepEqual(s('0, 100\n6, 88\n12, 75\n18, 101'), [[0, 1], [6, 0.88], [12, 0.75]]);
});
