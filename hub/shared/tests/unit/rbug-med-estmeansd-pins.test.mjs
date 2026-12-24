// Audit lane "med" (24 Dec 2026): faults found in estmeansd 1.0.1, metaBLUE, metamedian 1.2.2 and meta 9.0-0, mapped to
// median-to-mean and quantile-ma. This file pins what the pages do on the audited inputs.
// R reference values: estmeansd 1.0.1 / metaBLUE / metamedian 1.2.2 CRAN source run in R 4.5.1 (cloud webR) and
// meta 9.0-0 mean-sd-internal.R; scripts and outputs in project files, r-package-bug-registers/csmed-evidence/med/.
// "avoided" = the page does not show this fault on the tested inputs; "shared" = the page copies R on purpose
// (the unit caution for QE and MLN is open PR #1586; this file only pins the copied values).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const M = require(path.join(root, 'median-to-mean', 'fivenum-estmeansd.js'));
const E = require(path.join(root, 'median-to-mean', 'fivenum-engine.js'));
const PM = require(path.join(root, 'quantile-ma', 'pool-medians.js'));
const full = (s) => Object.assign({ min: NaN, q1: NaN, q3: NaN, max: NaN }, s);
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const near = (a, b, tol, msg) => assert.ok(rel(a, b) <= tol, `${msg || ''} ${a} vs ${b}`);

test('avoided: Box-Cox is not a Monte Carlo draw. Same input twice gives the same value, equal to estmeansd avoid.mc = TRUE', () => {
  // estmeansd default: 200 calls for q 1/3/12, n = 20 gave means 15.0 to 63.7 and SDs 42 to 1463.
  const ref = [[{ n: 50, q1: 2, median: 3, q3: 5 }, 3.97683306, 3.158933881, 0],
    [{ n: 20, q1: 1, median: 3, q3: 12 }, 23.74574757, 167.802449, 0],
    [{ n: 100, q1: 10, median: 17, q3: 20 }, 15.85036742, 3.811137141, 2.999921971]];
  for (const [s, mean, sd, shape] of ref) {
    const a = M.bc(full(s)), b = M.bc(full(s));
    assert.equal(a.mean, b.mean); assert.equal(a.sd, b.sd);
    near(a.mean, mean, 1e-8, 'mean'); near(a.sd, sd, 1e-8, 'sd');
    assert.ok(Math.abs(a.shape - shape) < 1e-8, `lambda ${a.shape}`);
  }
});

test('avoided: a quantile of 0 in QE gives what estmeansd gives (its zero replacement never runs unless all quantiles are 0)', () => {
  // qe.fit: if (min(quants == 0)) quants[quants == 0] <- 0.01 -- true only when every quantile is 0.
  const ref = [[{ n: 50, min: 0, median: 2, max: 10 }, 'gamma', 2.720397896, 2.537373714, [6, 0.139033937, 0.00748437567, null, null]],
    [{ n: 50, q1: 0, median: 2, q3: 5 }, 'normal', 2.333333333, 3.706505546, [0.166666667, 0.415582265, 0.221798868, 0.272831952, 29]],
    [{ n: 50, min: 0, q1: 1, median: 2, q3: 4, max: 10 }, 'gamma', 2.814891634, 2.53099647, [8.73644995, 0.506474479, 0.0360959129, null, null]]];
  const FAM = ['normal', 'log-normal', 'gamma', 'weibull', 'beta'];
  for (const [s, dist, mean, sd, values] of ref) {
    const r = M.qe(full(s));
    assert.equal(r.dist, dist);
    near(r.mean, mean, 2e-3, 'mean'); near(r.sd, sd, 2e-3, 'sd');      // gamma: the page warns of about 0.1%
    values.forEach((v, i) => {
      const got = r.S[FAM[i]];
      if (v === null) assert.ok(got === undefined || got === null || got !== got, `${FAM[i]}: R has no fit, page ${got}`);
      else near(got, v, 1e-5, FAM[i]);
    });
  }
});

test('shared (as estmeansd; caution in PR #1586): QE on negative data cannot return an SD above 50', () => {
  // qe.mean.sd(q1 = -300, med = -100, q3 = 100, n = 100): normal, mean -100, sd 50 (sigma bound). Wan's SD: 300.88.
  const r = M.qe(full({ n: 100, q1: -300, median: -100, q3: 100 }));
  assert.equal(r.dist, 'normal'); near(r.mean, -100, 1e-9); assert.equal(r.sd, 50);
  const small = M.qe(full({ n: 100, q1: -30, median: -10, q3: 10 }));
  near(small.sd, 29.652044, 1e-6, 'same data in a unit ten times larger');
  near(M.wanSD([-300, -100, 100], 100, 'S2'), 300.88197, 1e-7, 'Wan');
});

test('shared (as estmeansd; caution in PR #1586): MLN lambda follows the size of the numbers, not the shape of the data', () => {
  // mln.mean.sd(q1 = 8s, med = 10s, q3 = 12s, n = 50): symmetric quartiles in five units.
  const ref = [[0.01, 9.99933893], [0.1, 0.724830387], [1, 0.000661069614], [10, 0.000661069614], [100, 0.000661069614]];
  const out = ref.map(([s, shape]) => { const r = M.mln(full({ n: 50, q1: 8 * s, median: 10 * s, q3: 12 * s })); assert.ok(Math.abs(r.shape - shape) < 1e-6, `x${s}: lambda ${r.shape} vs ${shape}`); return { s, mean: r.mean / s, sd: r.sd / s, degenerate: r.degenerate }; });
  assert.ok(out[0].degenerate, 'lambda at the search bound is flagged');
  assert.ok(out[0].sd < 1 && out[2].sd > 3, `SD in units of the data: ${out[0].sd} at x0.01, ${out[2].sd} at x1`);
  // C-reactive protein 0.5 / 1.5 / 4, n = 40: mg/L against mg/dL
  const mgL = M.mln(full({ n: 40, q1: 0.5, median: 1.5, q3: 4 })), mgdL = M.mln(full({ n: 40, q1: 0.05, median: 0.15, q3: 0.4 }));
  assert.ok(Math.abs(mgL.shape - 0.000661069614) < 1e-6 && Math.abs(mgdL.shape - 1.15257077) < 1e-6);
  assert.ok(mgL.mean > 4 && mgdL.mean * 10 < 2.1, `mean ${mgL.mean} mg/L against ${mgdL.mean * 10} mg/L after conversion`);
});

test('MLN with tied quartiles fails on the page as it does in R (R: "attempt to apply non-function")', () => {
  const r = M.estimate('mln', full({ n: 50, q1: 3, median: 3, q3: 5 }));
  assert.ok(r.failed && r.mean !== r.mean);
  assert.ok(Number.isFinite(M.estimate('qe', full({ n: 50, q1: 3, median: 3, q3: 5 })).mean), 'QE still estimates');
});

test('avoided: the five-number skewness test takes the absolute value of the quartile part', () => {
  // metamedian 1.2.2 describe_studies(): max(c * |T1|, T2) without abs() on T2 -> quartiles 10/17/20 give 0, no flag;
  // the mirror image 14/17/24 gives 0.4 and a flag. Shi et al. (2023) and metafor::conv.fivenum use |T2|.
  const left = E.oneStudy({ min: 0, q1: 10, median: 17, q3: 20, max: 34, n: 100 }, {});
  const right = E.oneStudy({ min: 0, q1: 14, median: 17, q3: 24, max: 34, n: 100 }, {});
  near(left.tval, 0.4, 1e-12); near(right.tval, 0.4, 1e-12); near(left.crit, 0.29996, 1e-9);
  assert.equal(left.sig, true); assert.equal(right.sig, true);
});

test('closed forms equal the published formulas; small n uses Wan\'s formula, not a table step', () => {
  const n = [10, 60, 300];
  const luoIqr = [4.3695, 4.35325, 4.35065], luoRange = [4.6234794, 4.2347579, 4.0788599], luoBoth = [4.670349, 4.451027, 4.3787965], shi = [3.2125827, 2.7783949, 3.0395576];
  n.forEach((k, i) => {
    near(E.oneStudy({ q1: 2, median: 4, q3: 7, n: k }, { test: false }).mean, luoIqr[i], 1e-7);
    near(E.oneStudy({ min: 1, median: 4, max: 10, n: k }, { test: false }).mean, luoRange[i], 1e-7);
    const b = E.oneStudy({ min: 1, q1: 2, median: 4, q3: 7, max: 10, n: k }, { test: false });
    near(b.mean, luoBoth[i], 1e-7); near(b.sd, shi[i], 1e-7);
  });
  // meta 9.0-0 uses Wan's table for n <= 201 and takes the next entry for n not of the form 4Q + 1:
  // n = 6, q 2/4/7 -> 4.37063 (table) against 4.76735 (Wan's formula). Normal data, n = 6: table -7.0%, formula +1.4%.
  near(E.oneStudy({ q1: 2, median: 4, q3: 7, n: 6 }, { test: false }).sd, 4.76735, 1e-5);
  near(E.oneStudy({ q1: 2, median: 4, q3: 7, n: 10 }, { test: false }).sd, 4.30002, 1e-5);
});

test('n above 1,000,000: estmeansd methods refuse (as R), the closed forms still answer', () => {
  assert.match(M.estimate('qe', full({ n: 2e6, q1: 2, median: 3, q3: 5 })).failed, /between 3 and 1,000,000/);
  const r = E.oneStudy({ q1: 2, median: 3, q3: 5, n: 2e6 }, { test: false });
  near(r.mean, 3.3500001, 1e-7); near(r.sd, 2.2239049, 1e-7);
});

test('quantile-ma median of medians: a study with both a median and a mean enters by its median', () => {
  const sv = PM.studyValues([{ med: 3, mean: 4.4, n: 50 }, { med: 5, n: 80 }, { mean: 6, n: 30 }], true);
  assert.deepEqual(Array.from(sv.yi), [3, 5, 6]); assert.deepEqual(Array.from(sv.source), ['median', 'median', 'mean']);
});

test('avoided: Box-Cox with integration is unit-free on the page (estmeansd avoid.mc = TRUE is 0.9% off at x0.0001)', () => {
  // bc.mean.sd(min 0.5, q1 2, median 3, q3 5, max 14, n = 400, avoid.mc = TRUE), every value times s, result over s:
  // SD 2.535855 at s = 0.01 .. 1e6 but 2.558827 at s = 1e-4 (n = 30: 3.517897 against 3.525792). estmeansd calls
  // integrate() with its default absolute tolerance 1.2e-4, which is large against values of size 1e-4.
  for (const [n, sd] of [[400, 2.535855], [30, 3.517897]]) for (const s of [1e-6, 1e-4, 1, 1e4]) {
    const r = M.bc({ n, min: 0.5 * s, q1: 2 * s, median: 3 * s, q3: 5 * s, max: 14 * s });
    near(r.sd / s, sd, 1e-6, `n ${n}, x${s}`);
  }
});
