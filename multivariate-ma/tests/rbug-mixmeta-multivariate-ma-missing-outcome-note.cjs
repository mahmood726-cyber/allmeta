'use strict';
// mixmeta 1.2.2 fault register rows 2-3 (a missing outcome), the analogue on this page. The page never reads a missing
// outcome as 0 (pinned elsewhere): it leaves the whole row out and lists it. But the row's reported outcome is lost
// too, and the page did not say so, while it describes its model as mvmeta's. mvmeta and mixmeta keep the study.
// Berkey 1998 with AL of trial 2 missing (R 4.5.1 under webR, mixmeta 1.2.2 and mvmeta, reltol 1e-14):
//   study kept (mixmeta = mvmeta): PD 0.36693283 (SE 0.06233210), AL -0.26450776 (SE 0.06560311)
//   complete rows only (this page): PD 0.40523331 (SE 0.06310988), AL -0.26223149 (SE 0.06527011)
// The PD estimates differ by 0.038 (0.6 standard errors). Partial-missing fitting is not added here; the page now says
// what it leaves out.
const { test } = require('node:test'), assert = require('node:assert/strict');
const input = require('../input.js');
require('../../shared/multivariate-ma.js');
const { page } = require('./page-harness.cjs');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, what + ': ' + a + ' vs ' + b);
function run(p, data, mode, o1, o2) {
  p.w.AlmMvPage.load(data, mode || 'cov', o1 || 'PD', o2 || 'AL');
  const note = p.d.getElementById('omitted-partial');
  return { last: p.w._almLastMultivariate(), omitted: p.d.getElementById('omitted').textContent, note: note.textContent, hidden: note.hidden, methods: p.d.getElementById('plus-methods').value, interp: p.d.getElementById('plus-interpretation').textContent };
}
const FULL = 'Trial 2, 0.20, 0.0057, -0.60, 0.0008, 0.0009';

test('parser: an omitted row records which outcome it does report', () => {
  const g = (line) => input.parse('Trial 1, 0.47, 0.0075, -0.32, 0.0077, 0.0030\n' + line + '\nTrial 3, 0.40, 0.0021, -0.12, 0.0014, 0.0007', 'cov').omitted[0];
  assert.deepEqual(g('Trial 2, 0.20, 0.0057, NA, NA, NA').observed, [0]);
  assert.deepEqual(g('Trial 2, 0.20, 0.0057, , 0.0008, 0.0009').observed, [0]);       // variance typed, value blank
  assert.deepEqual(g('Trial 2, NA, NA, -0.60, 0.0008, NA').observed, [1]);
  assert.deepEqual(g('Trial 2, NA, 0.0057, NA, 0.0008, 0.0009').observed, []);        // nothing usable
  assert.deepEqual(g('Trial 2, 0.20, 0.0057, -0.60, 0.0008, NA').observed, [0, 1]);   // both reported, covariance missing
  assert.deepEqual(g('Trial 2, 0.20, -1, NA, NA, NA').observed, []);                  // a non-positive variance is not a report
});

test('page: a study with one reported outcome is left out whole, and the page now says that its reported outcome is not used', () => {
  const p = page(), B = p.w.AlmMvPage.EXAMPLE;
  let r = run(p, B);
  assert.equal(r.note, ''); assert.equal(r.hidden, true); assert.doesNotMatch(r.methods, /complete-case/);
  for (const miss of ['Trial 2, 0.20, 0.0057, NA, NA, NA', 'Trial 2, 0.20, 0.0057, , 0.0008, 0.0009', 'Trial 2, 0.20, 0.0057, NA, 0.0008, 0.0009']) {
    r = run(p, B.replace(FULL, miss));
    assert.equal(r.omitted, 'k used = 4; 1 row omitted: line 3 (missing or non-numeric value).');
    assert.equal(r.hidden, false, miss);
    assert.match(r.note, /^Information not used: line 3 \(Trial 2\) reports PD but not AL\. This page fits only studies that report both outcomes, so the reported outcome of this study is left out as well \(complete-case analysis\)\. mvmeta and mixmeta keep such a study/);
    assert.match(r.methods, /1 input row was omitted \(line 3: missing or non-numeric value\)\. 1 of the omitted rows reported one of the two outcomes; that outcome was not used \(complete-case analysis\)\./);
    assert.match(r.interp, /complete-case analysis/);
    // the fit is the complete-case fit, not mvmeta's fit with the study kept, and not a fit with AL = 0
    assert.equal(r.last.k, 4);
    near(r.last.mu[0], 0.40523331, 2e-7, 'PD, complete rows'); near(r.last.mu[1], -0.26223149, 2e-7, 'AL, complete rows');
    near(r.last.muSE[0], 0.06310988, 2e-7, 'SE PD'); near(r.last.muSE[1], 0.06527011, 2e-7, 'SE AL');
    assert.ok(Math.abs(r.last.mu[0] - 0.36693283) > 0.03, 'the page does not claim the fit that keeps the study');
  }
  r = run(p, B.replace(FULL, 'Trial 2, NA, NA, -0.60, 0.0008, NA'));
  assert.match(r.note, /line 3 \(Trial 2\) reports AL but not PD/);
  // two such studies; outcome names are the user's
  r = run(p, B.replace(FULL, 'Trial 2, 0.20, 0.0057, NA, NA, NA').replace('Trial 5, 0.56, 0.0148, -0.39, 0.0304, 0.0072', 'Trial 5, NA, NA, -0.39, 0.0304, NA'), 'cov', 'Depth', 'Level');
  assert.match(r.note, /line 3 \(Trial 2\) reports Depth but not Level; line 6 \(Trial 5\) reports Level but not Depth\. .* of these studies is left out as well/);
  assert.match(r.methods, /2 of the omitted rows reported one of the two outcomes/);
});

test('page: no such note when the omitted row reports nothing usable, both outcomes, or the data are complete again', () => {
  const p = page(), B = p.w.AlmMvPage.EXAMPLE;
  for (const miss of ['Trial 2, NA, NA, NA, NA, NA', 'Trial 2, 0.20, 0.0057, -0.60, 0.0008, NA', 'Trial 2, 0.20, 0, -0.60, 0.0008, 0.0009', 'Trial 2, 0.20, 0.0057']) {
    const r = run(p, B.replace(FULL, miss));
    assert.equal(r.last.k, 4); assert.equal(r.note, '', miss); assert.equal(r.hidden, true); assert.doesNotMatch(r.methods, /complete-case/);
  }
  run(p, B.replace(FULL, 'Trial 2, 0.20, 0.0057, NA, NA, NA'));
  const back = run(p, B); assert.equal(back.note, ''); assert.equal(back.hidden, true); assert.equal(back.last.k, 5);
  near(back.last.mu[0], 0.35342817, 2e-7, 'default PD unchanged'); near(back.last.mu[1], -0.33921518, 2e-7, 'default AL unchanged');
});

// ---- Decision applied 24 Dec 2026 (second): the page's behaviour is kept (complete rows only) and the note now
// names the size of the difference on the user's own data. kept-fit.js fits the same model with the study kept,
// for the note only. References: mvmeta 1.0.3 and mixmeta 1.2.2, method = "reml", reltol 1e-14 (R 4.5.1, webR,
// 24 Dec 2026); the two packages agree to 1e-8 on every case below.
const kept = require('../kept-fit.js');
const BERKEY = [[0.47, 0.0075, -0.32, 0.0077, 0.0030], [0.20, 0.0057, -0.60, 0.0008, 0.0009], [0.40, 0.0021, -0.12, 0.0014, 0.0007], [0.26, 0.0029, -0.31, 0.0015, 0.0009], [0.56, 0.0148, -0.39, 0.0304, 0.0072]];
// miss: study index -> the outcome that is NOT reported
const split = (data, miss) => {
  const rows = [], partial = [];
  data.forEach((d, i) => { if (miss[i] == null) rows.push({ y: [d[0], d[2]], v: [d[1], d[3]], cov: d[4] }); else { const j = 1 - miss[i]; partial.push({ j, y: d[2 * j], v: d[2 * j + 1] }); } });
  return [rows, partial];
};

test('kept-fit: the "study kept" fit equals mvmeta and mixmeta on five missing patterns of the Berkey data', () => {
  const ref = [
    [{ 1: 1 }, [0.3669328352, -0.2645077603], [0.06233210232, 0.06560310946]],          // trial 2, AL missing
    [{ 1: 0 }, [0.4092664697, -0.3553438376], [0.06120356558, 0.08858911893]],          // trial 2, PD missing
    [{ 4: 1 }, [0.3502386347, -0.2964312843], [0.05915385822, 0.10457826914]],          // trial 5, AL missing
    [{ 1: 1, 4: 0 }, [0.3242174645, -0.2713847104], [0.05536109916, 0.06363784502]],    // trial 2 AL and trial 5 PD missing
    [{ 0: 1, 2: 1 }, [0.3602450892, -0.4270149658], [0.06013696637, 0.10188729464]],    // trials 1 and 3, AL missing
  ];
  for (const [miss, mu, se] of ref) {
    const f = kept.fit(...split(BERKEY, miss));
    assert.equal(f.status, 'ok', JSON.stringify(miss));
    for (let j = 0; j < 2; j++) { near(f.mu[j], mu[j], 2e-7, 'mu ' + JSON.stringify(miss)); near(f.muSE[j], se[j], 2e-7, 'SE ' + JSON.stringify(miss)); }
  }
});

test('kept-fit: no numbers unless the routine reproduces the page fit on the complete rows; nothing to do without a partial study', () => {
  const [rows, partial] = split(BERKEY, { 1: 1 });
  assert.equal(kept.fit(rows, partial, { mu: [0.40523331, -0.26223149], muSE: [0.06310988, 0.06527011] }).status, 'ok');
  const off = kept.fit(rows, partial, { mu: [0.41, -0.26223149], muSE: [0.06310988, 0.06527011] });
  assert.equal(off.status, 'unstable'); assert.match(off.reason, /does not reproduce the page fit/);
  assert.equal(kept.fit(rows, []).status, 'not applicable');
  assert.equal(kept.fit(rows.slice(0, 1), partial).status, 'not applicable');
});

test('page: the note states the size on the user\'s data (Berkey, AL of trial 2 missing: PD 0.4052 here, 0.3669 with the study kept)', () => {
  const p = page(), B = p.w.AlmMvPage.EXAMPLE;
  let r = run(p, B.replace(FULL, 'Trial 2, 0.20, 0.0057, NA, NA, NA'));
  assert.match(r.note, /On these data: with that study kept, the same model gives pooled PD 0\.3669 \(SE 0\.0623\) and AL -0\.2645 \(SE 0\.0656\); this page gives 0\.4052 \(SE 0\.0631\) and -0\.2622 \(SE 0\.0653\) below\./);
  assert.match(r.note, /Keeping it would change PD by -0\.0383 \(0\.61 of its standard error here\) and AL by -0\.0023 \(0\.03\)\./);
  assert.match(r.note, /computed by this page for this note only; the results below are not changed\.$/);
  assert.match(r.methods, /With that study kept in the same model \(as mvmeta and mixmeta do\), the pooled estimates would be 0\.3669 for PD and -0\.2645 for AL, against 0\.4052 and -0\.2622 here\./);
  // the page's own result is still the complete-case fit
  assert.equal(r.last.k, 4); near(r.last.mu[0], 0.40523331, 2e-7, 'PD shown'); near(r.last.mu[1], -0.26223149, 2e-7, 'AL shown');
  // two studies, the user's outcome names (mvmeta: 0.3242174645, -0.2713847104)
  r = run(p, B.replace(FULL, 'Trial 2, 0.20, 0.0057, NA, NA, NA').replace('Trial 5, 0.56, 0.0148, -0.39, 0.0304, 0.0072', 'Trial 5, NA, NA, -0.39, 0.0304, NA'), 'cov', 'Depth', 'Level');
  assert.match(r.note, /with those 2 studies kept, the same model gives pooled Depth 0\.3242 \(SE 0\.0554\) and Level -0\.2714 \(SE 0\.0636\)/);
  assert.match(r.note, /Keeping them would change Depth by -0\.0416 /);
  // the other direction: PD of trial 2 missing (mvmeta 0.4092664697, -0.3553438376)
  r = run(p, B.replace(FULL, 'Trial 2, NA, NA, -0.60, 0.0008, NA'));
  assert.match(r.note, /gives pooled PD 0\.4093 \(SE 0\.0612\) and AL -0\.3553 \(SE 0\.0886\)/);
  assert.match(r.note, /change PD by \+0\.0040 /);
  // back to the default example: no note, no kept sentence, default numbers
  r = run(p, B);
  assert.equal(r.note, ''); assert.equal(r.hidden, true); assert.doesNotMatch(r.methods, /kept in the same model/);
  near(r.last.mu[0], 0.35342817, 2e-7, 'default PD'); near(r.last.mu[1], -0.33921518, 2e-7, 'default AL');
});

test('page: when the page gives no fit (one complete study left) the note stays in general words', () => {
  const p = page();
  const r = run(p, 'Trial 1, 0.47, 0.0075, -0.32, 0.0077, 0.0030\nTrial 2, 0.20, 0.0057, NA, NA, NA\nTrial 3, 0.40, 0.0021, NA, NA, NA');
  assert.match(r.note, /^Information not used: line 2 \(Trial 2\) reports PD but not AL; line 3 \(Trial 3\) reports PD but not AL\./);
  assert.doesNotMatch(r.note, /On these data/);
});
