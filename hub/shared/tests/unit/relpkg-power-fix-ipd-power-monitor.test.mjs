// Neighbour of related-package register row 113 (a power whose noncentrality has the wrong dependence on the number
// of studies k). IPD-Meta-Pro, "Real-Time Power Monitoring Dashboard" (PowerMonitor in ipd-meta-pro.html):
//   effectSize = |pooled| / sqrt(pooledSE^2 + tau2);  ncp = effectSize * sqrt(k)
// pooledSE is already the standard error of the pooled estimate (it shrinks with sqrt(k)), so multiplying by sqrt(k)
// counts the studies twice: with 10 equal studies and a pooled z of 1.58 the dashboard showed 98.9% power.
// The noncentrality of the pooled test is |pooled| / SE(pooled); with heterogeneity SE^2 = (vbar + tau2) / k,
// vbar = k * pooledSE^2 the typical within-study variance, i.e. ncp = |pooled| sqrt(k) / sqrt(k pooledSE^2 + tau2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..', '..', '..');
function load(file) {
  const src = readFileSync(join(root, file), 'utf8'), at = src.indexOf('const PowerMonitor = {'); assert.ok(at >= 0, file);
  let i = src.indexOf('{', at), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; }
  const ctx = { Math, Number, Array, Object, console }; vm.createContext(ctx);
  vm.runInContext(readFileSync(join(root, 'shared', 'upper-tail.js'), 'utf8'), ctx);
  // Student t through the shared tail functions (the page's jStat is a large vendored library)
  vm.runInContext('this.jStat = { studentt: { cdf: (x, df) => 1 - AlmTail.ptUpper(x, df), inv: (p, df) => { let lo = -1e3, hi = 1e3; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (1 - AlmTail.ptUpper(m, df) < p) lo = m; else hi = m; } return (lo + hi) / 2; } } };', ctx);
  ctx.IPD_STUDY_MEASURES = { continuous: 'MD' }; ctx.EST = []; ctx.ipdConfiguredStudyEstimates = () => ({ estimates: ctx.EST });
  vm.runInContext(src.slice(at, i + 1) + '; this.PowerMonitor = PowerMonitor;', ctx);
  return ctx;
}
// two-sided power of the z test, the upper bound for a t test with the same noncentrality
function Phi(z) { if (z < -12) return 0; if (z > 12) return 1; const n = 20000, a = -12, h = (z - a) / n; let s = 0; const f = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * f(a + i * h); return s * h / 3; }
const zPower = (ncp) => 1 - Phi(1.959963984540054 - ncp) + Phi(-1.959963984540054 - ncp);
const cfg = { outcomeType: 'continuous' };
const FILES = ['IPD-Meta-Pro/ipd-meta-pro.html', 'IPD-Meta-Pro/dev/modules/02_20_virtual-scroller.js'];

for (const file of FILES) {
  const html = file.endsWith('.html');
  const current = (ctx, est, n) => { ctx.EST = est; return html ? ctx.PowerMonitor.calculateCurrentPower(new Array(n).fill(0), cfg) : null; };

  test(`${file}: 10 equal studies, pooled z = 1.58: power is at most that of the z test (35%), not 98.9%`, { skip: !html && 'the module copy takes raw rows; its formula is checked through the projection below' }, () => {
    const ctx = load(file), s = current(ctx, Array.from({ length: 10 }, () => ({ effect: 0.1, se: 0.2 })), 1000);
    assert.ok(Math.abs(s.pooledSE - 0.2 / Math.sqrt(10)) < 1e-12); assert.equal(s.tau2, 0);
    const bound = zPower(0.1 / s.pooledSE);                                    // 0.3526
    assert.ok(Math.abs(bound - 0.3526) < 0.0005);
    assert.ok(s.currentPower <= bound + 1e-9 && s.currentPower > 0.2, 'current power ' + s.currentPower);
  });

  test(`${file}: studies needed for 80% power and the projection use the same noncentrality`, () => {
    const ctx = load(file);
    // z test: k >= ((1.96 + 0.8416) * 0.2 / 0.1)^2 = 31.4, so at least 32 studies of this size; a t test needs a few more
    const stats = { currentStudies: 10, totalParticipants: 1000, pooledEffect: 0.1, pooledSE: 0.2 / Math.sqrt(10), tau2: 0, currentPower: 0.26 };
    const need = ctx.PowerMonitor.calculateStudiesFor80Power(stats);
    assert.ok(need.studiesNeeded >= 32 && need.studiesNeeded <= 36, 'studies needed ' + need.studiesNeeded);
    const proj = ctx.PowerMonitor.projectFuturePower(stats, 30, 100);
    for (const p of proj) { const b = zPower(0.1 / (0.2 / Math.sqrt(p.totalStudies))); assert.ok(p.projectedPower <= Math.min(0.99, b) + 1e-9, `k = ${p.totalStudies}: ${p.projectedPower} above the z-test power ${b}`); }
    for (let i = 1; i < proj.length; i++) assert.ok(proj[i].projectedPower >= proj[i - 1].projectedPower - 1e-12, 'rises with studies');
    // heterogeneity: tau2 = 0.04 = the within-study variance, so the SE of the pooled estimate is sqrt(2) times larger
    const het = ctx.PowerMonitor.projectFuturePower({ ...stats, tau2: 0.04 }, 30, 100);
    for (const p of het) { const b = zPower(0.1 / Math.sqrt(0.08 / p.totalStudies)); assert.ok(p.projectedPower <= Math.min(0.99, b) + 1e-9, `tau2: k = ${p.totalStudies}: ${p.projectedPower} above ${b}`); }
    assert.ok(het[30].projectedPower > 0.3, 'and it is not far below: ' + het[30].projectedPower);         // z-test power at k = 40: 0.61
  });

  test(`${file}: the result does not depend on the unit of the outcome`, () => {
    const ctx = load(file), a = { currentStudies: 6, totalParticipants: 600, pooledEffect: 0.3, pooledSE: 0.15, tau2: 0.02, currentPower: 0.1 };
    const b = { ...a, pooledEffect: 300, pooledSE: 150, tau2: 0.02e6 };
    const pa = ctx.PowerMonitor.projectFuturePower(a, 5, 100), pb = ctx.PowerMonitor.projectFuturePower(b, 5, 100);
    pa.forEach((p, i) => assert.ok(Math.abs(p.projectedPower - pb[i].projectedPower) < 1e-9));
  });
}

// With the corrected noncentrality the search for "studies needed" reaches its limit of 100 studies far more often.
// The result then has achievedPower < 0.80, and the dashboard must say "more than", not state the limit as the answer.
test('IPD-Meta-Pro/ipd-meta-pro.html: a search that stops at 100 studies below 80% power is shown as "more than"', () => {
  const ctx = load('IPD-Meta-Pro/ipd-meta-pro.html');
  const need = ctx.PowerMonitor.calculateStudiesFor80Power({ currentStudies: 10, totalParticipants: 1000, pooledEffect: 0.03, pooledSE: 0.2 / Math.sqrt(10), tau2: 0, currentPower: 0.06 });
  assert.equal(need.studiesNeeded, 100); assert.ok(need.achievedPower < 0.80 && need.achievedPower <= zPower(0.03 / (0.2 / 10)) + 1e-9);   // z test at k = 100: 0.323
  const src = readFileSync(join(root, 'IPD-Meta-Pro/ipd-meta-pro.html'), 'utf8');
  assert.match(src, /\$\{PowerMonitor\.target80Text\(target80\)\.studies\}/);
  assert.match(ctx.PowerMonitor.target80Text(need).studies, /^more than \+90 studies needed \(search stops at 100 studies; power there \d+\.\d%\)$/);
});

// Second review (reviewer A), nit 3: with 100 or more studies already and power below 80% no search is made
// (the loop runs only while k < 100). The card then read "more than +0 studies needed (search stops at 150 studies; ...)".
for (const file of FILES) test(`${file}: 150 studies already and power below 80%: the card says that no search was made, not "+0 studies"`, () => {
  const ctx = load(file), PM = ctx.PowerMonitor;
  // 150 studies of effect 0.01, SE 0.2: pooled SE 0.2 / sqrt(150), z = 0.61, power below 10%
  const need = PM.calculateStudiesFor80Power({ currentStudies: 150, totalParticipants: 15000, pooledEffect: 0.01, pooledSE: 0.2 / Math.sqrt(150), tau2: 0, currentPower: 0.093 });
  assert.equal(need.additionalStudies, 0); assert.ok(need.achievedPower < 0.80);
  assert.equal(typeof PM.target80Text, 'function', 'PowerMonitor.target80Text is missing');
  const t = PM.target80Text(need);
  assert.doesNotMatch(t.studies, /\+0 studies/); assert.match(t.studies, /no search|not searched/i); assert.match(t.studies, /150/); assert.match(t.studies, /9\.3%/);
  assert.doesNotMatch(t.participants, /\b0 additional/);
  // the ordinary cases keep their wording
  assert.equal(PM.target80Text({ studiesNeeded: 34, additionalStudies: 24, additionalParticipants: 2400, achievedPower: 0.803 }).studies, '+24 studies needed');
  assert.equal(PM.target80Text({ studiesNeeded: 34, additionalStudies: 24, additionalParticipants: 2400, achievedPower: 0.803 }).participants, '≈ 2400 additional participants');
  assert.equal(PM.target80Text({ studiesNeeded: 100, additionalStudies: 90, additionalParticipants: 9000, achievedPower: 0.323 }).participants, 'more than 9000 additional participants');
  const src = readFileSync(join(root, file), 'utf8');
  assert.match(src, /\$\{PowerMonitor\.target80Text\(target80\)\.studies\}/); assert.match(src, /\$\{PowerMonitor\.target80Text\(target80\)\.participants\}/);
});

// Third review, 26 Dec 2026: tau2 / k is the between-study part of the variance only when the studies have equal weight.
test('IPD-Meta-Pro/ipd-meta-pro.html: one precise study among nine small ones: the power uses sum(a_i^2 (v_i + tau2)), not tau2 / k', () => {
  const ctx = load('IPD-Meta-Pro/ipd-meta-pro.html');
  const est = [{ effect: 0.3, se: 0.02 }, ...[0.8, -0.3, 0.9, -0.2, 0.7, -0.4, 1, -0.1, 0.6].map((effect) => ({ effect, se: 0.2 }))];
  ctx.EST = est; const s = ctx.PowerMonitor.calculateCurrentPower(new Array(1000).fill(0), cfg);
  const w = est.map((e) => 1 / e.se ** 2), W = w.reduce((a, b) => a + b), se = Math.sqrt(est.reduce((a, e, i) => a + (w[i] / W) ** 2 * (e.se ** 2 + s.tau2), 0));
  assert.ok(s.tau2 > 0.02, 'tau2 ' + s.tau2);
  const bound = zPower(s.pooledEffect / se), old = zPower(s.pooledEffect / Math.sqrt((10 * s.pooledSE ** 2 + s.tau2) / 10));
  assert.ok(bound < 0.2 && old > 0.7, `z-test power ${bound}, with tau2 / k ${old}`);
  assert.ok(s.currentPower <= bound + 1e-9 && s.currentPower > bound - 0.12, 'current power ' + s.currentPower);
  // the projection starts at the same number and the search does not say that 80% is already reached
  const proj = ctx.PowerMonitor.projectFuturePower(s, 10, 100); assert.ok(Math.abs(proj[0].projectedPower - s.currentPower) < 1e-9);
  assert.ok(proj[10].projectedPower <= zPower(s.pooledEffect / (se / Math.sqrt(2))) + 1e-9);
  assert.ok(ctx.PowerMonitor.calculateStudiesFor80Power(s).additionalStudies > 10);
});
