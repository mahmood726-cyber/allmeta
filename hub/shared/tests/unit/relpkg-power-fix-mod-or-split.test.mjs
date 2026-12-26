// Related-package register row 121 (metapower mod_power): for d and r every study counts whole at its moderator
// level, but for odds ratios the 2x2 table of each level must add up to study_size / n_groups, i.e. each study is
// treated as if split between the levels. The power page copies this (values pinned against R) while its note says
// "the k studies are divided equally over the levels". Kept; this test asks for a visible note with the power when
// every study is whole (tables with the same proportions and all of the study's participants: variance / groups).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const M = createRequire(import.meta.url)(join(here, '..', '..', '..', '..', 'powerma', 'metapower.js'));
function Phi(z) { if (z < -12) return 0; if (z > 12) return 1; const n = 20000, a = -12, h = (z - a) / n; let s = 0; const f = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * f(a + i * h); return s * h / 3; }
const powerChi1 = (lambda) => 1 - Phi(1.959963984540054 - Math.sqrt(lambda)) + Phi(-1.959963984540054 - Math.sqrt(lambda));   // chi-square(1, lambda)
const t1 = [10, 10, 5, 15], t2 = [12, 8, 6, 14], l = [Math.log(3), Math.log(3.5)];
const vbar = ((1 / 10 + 1 / 10 + 1 / 5 + 1 / 15) + (1 / 12 + 1 / 8 + 1 / 6 + 1 / 14)) / 2, ss = (l[0] - l[1]) ** 2 / 2;
const call = (k, i2 = 0) => M.modPower({ nGroups: 2, studySize: 80, k, i2, esType: 'or', conTables: [t1, t2] });

test('row 121: for d the whole study counts at its level; for odds ratios the page (as metapower) uses tables of half a study', () => {
  // d: variance of one estimate is that of a study of 80: 4 / 80 + mean(d)^2 / 160
  const d = M.modPower({ nGroups: 2, studySize: 80, k: 60, i2: 0, esType: 'd', effectSizes: [0.1, 0.5] });
  assert.ok(Math.abs(d.exact.variance - (4 / 80 + 0.09 / 160)) < 1e-15);
  // odds ratios: a study of 80 must be entered as tables of 40
  assert.throws(() => M.modPower({ nGroups: 2, studySize: 40, k: 60, i2: 0, esType: 'or', conTables: [t1, t2] }), (e) => e.refusal === true && /must add up to 20/.test(e.message));
  const r = call(600);                                                             // 300 studies per level
  assert.ok(Math.abs(r.exact.variance - vbar) < 1e-15);
  assert.ok(Math.abs(r.exact.fixed - powerChi1(300 / vbar * ss)) < 1e-6);           // kept: 0.80
});

test('row 121: a note says so and gives the power with whole studies (variance halves with two levels)', () => {
  for (const [k, i2] of [[600, 0], [600, 0.5], [24, 0]]) {
    const r = call(k, i2), note = r.notes.find((t) => /split between the levels/.test(t));
    assert.ok(note, 'note present: ' + JSON.stringify(r.notes));
    assert.ok(r.wholeStudy, 'result carries the whole-study power');
    // the same proportions with 80 per table: variance vbar / 2; I2 fixed, so tau2 = I2 v / (1 - I2) halves too
    const lamF = (k / 2) / (vbar / 2) * ss, lamR = lamF * (1 - i2);
    assert.ok(Math.abs(r.wholeStudy.fixed - powerChi1(lamF)) < 1e-6, `k = ${k}: ${r.wholeStudy.fixed} vs ${powerChi1(lamF)}`);
    assert.ok(Math.abs(r.wholeStudy.random - powerChi1(lamR)) < 1e-6);
    assert.ok(r.wholeStudy.fixed > r.exact.fixed);
    assert.ok(note.includes((100 * powerChi1(lamF)).toFixed(1) + '%'), note);
  }
  // 600 studies: lambda = 300 / 0.4565 * 0.01188 = 7.81 -> 79.8% as shown; lambda = 15.6 -> 97.7% with whole studies
  assert.ok(Math.abs(call(600).exact.fixed - 0.798) < 0.002); assert.ok(Math.abs(call(600).wholeStudy.fixed - 0.977) < 0.002);
  // not for subgroups inside studies (there the split is the model), nor for d and r
  assert.equal(M.subgroupPower({ nGroups: 2, studySize: 80, k: 24, i2: 0, esType: 'or', conTables: [t1, t2] }).notes.some((t) => /split between the levels/.test(t)), false);
  assert.equal(M.modPower({ nGroups: 2, studySize: 80, k: 24, i2: 0, esType: 'd', effectSizes: [0.1, 0.5] }).notes.some((t) => /split between the levels/.test(t)), false);
});

// Second review (reviewer A), nits 1 and 2: the whole-study random-effects value keeps I2 fixed (so tau2 shrinks with
// the variance), and the table "Power by number of studies" still shows the split-study power. The note must say both.
test('row 121: the note says the whole-study random-effects value is at the same I² and that the table by number of studies follows metapower', () => {
  const note = call(600, 0.5).notes.find((t) => /split between the levels/.test(t));
  assert.match(note, /at the same I²/); assert.match(note, /Power by number of studies/);
});
