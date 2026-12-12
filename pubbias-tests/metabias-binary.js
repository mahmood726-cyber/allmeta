/* pubbias-tests/metabias-binary.js -- the meta::metabias() tests for two-by-two (odds-ratio) data that the
 * page did not offer: Schwarzer (rank correlation on the non-central hypergeometric scale), Macaskill
 * (total sample size), Deeks (effective sample size), Pustejovsky (modified SE) and Rucker's arcsine test
 * (Egger's test on the arcsine difference, meta::metabin(sm = "ASD")).
 *
 * Reference (meta 8.3-0; see validate/b3-metabias-binary.R):
 *   m <- metabin(e1, n1, e2, n2, sm = "OR", method = "Inverse")
 *   Macaskill: lm(log OR ~ total N, weights = 1 / (1/events + 1/non-events)), the published FPV weights; meta 8.3-0
 *   used inverse-variance weights there, which its development NEWS lists as a bug (validate/b3-macaskill-fpv.R).
 *   metabias(m, method.bias = "Schwarzer" | "Deeks" | "Pustejovsky", k.min = 3)
 *   metabias(metabin(e1, n1, e2, n2, sm = "ASD"), method.bias = "Egger", k.min = 3)   # Rucker arcsine
 * Rows are the page's analysis set (double-zero and all-event studies already excluded, as everywhere on the
 * page); te/se are the page's log odds ratios (0.5 added to every cell of a study with a zero cell, as metabin).
 *
 * Pure functions, no DOM; Node-testable (pubbias-tests/tests/metabias-binary.test.cjs). Existing tests on the
 * page are not touched; the panel is rendered by metabias-binary-ui.js. */
(function (g) {
  'use strict';
  const MIN_K = 3;
  const refusal = reason => ({ status: 'refused', reason });

  // ---- distributions ----
  function lg(z) { // Lanczos log-gamma
    const c = [676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
    if (z < .5) return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * z)) - lg(1 - z);
    z--; let x = .99999999999980993; for (let i = 0; i < c.length; i++) x += c[i] / (z + i + 1);
    const t = z + 7.5; return .5 * Math.log(2 * Math.PI) + (z + .5) * Math.log(t) - t + Math.log(x);
  }
  function betacf(a, b, x) {
    let c = 1, d = 1 - (a + b) * x / (a + 1); const floor = 1e-300;
    if (Math.abs(d) < floor) d = floor; d = 1 / d; let h = d;
    for (let m = 1; m < 10000; m++) {
      for (const aa of [m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)), -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))]) {
        d = 1 + aa * d; if (Math.abs(d) < floor) d = floor; c = 1 + aa / c; if (Math.abs(c) < floor) c = floor; d = 1 / d; h *= d * c;
      }
      if (Math.abs(d * c - 1) < 2e-15) return h;
    }
    throw Error('beta-convergence');
  }
  function ibeta(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const v = Math.exp(lg(a + b) - lg(a) - lg(b) + a * Math.log(x) + b * Math.log1p(-x));
    return x < (a + 1) / (a + b + 2) ? v * betacf(a, b, x) / a : 1 - v * betacf(b, a, 1 - x) / b;
  }
  // Two-sided p of a t statistic with df degrees of freedom: 2 * pt(|t|, df, lower.tail = FALSE).
  function pt2(t, df) { return ibeta(df / 2, .5, df / (df + t * t)); }
  // Two-sided p of a z statistic: 2 * pnorm(|z|, lower.tail = FALSE) = Q(1/2, z^2/2).
  function pz2(z) {
    const x = z * z / 2, a = .5;
    if (x === 0) return 1; if (!Number.isFinite(x)) return 0;
    const fac = Math.exp(-x + a * Math.log(x) - .5 * Math.log(Math.PI));
    if (x < a + 1) {
      let sum = 1 / a, term = sum, ap = a;
      for (let j = 1; j < 1000; j++) { ap++; term *= x / ap; sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-16) break; }
      return 1 - fac * sum;
    }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let j = 1; j < 1000; j++) {
      const an = -j * (j - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return fac * h;
  }

  // ---- weighted least squares, as lm(y ~ x, weights = w): slope test with k - 2 df ----
  // Equal up to rounding: 1/n1 + 1/n2 that are the same number in exact arithmetic can differ in the last bit.
  const allSame = v => v.every(q => Math.abs(q - v[0]) <= 1e-12 * Math.abs(v[0]));
  function wlm(x, y, w) {
    const k = x.length;
    if (k < MIN_K) return refusal('k-below-3');
    if (allSame(x)) return refusal('singular-design');
    let sw = 0, sx = 0, sy = 0;
    for (let i = 0; i < k; i++) { sw += w[i]; sx += w[i] * x[i]; sy += w[i] * y[i]; }
    const mx = sx / sw, my = sy / sw;
    let sxx = 0, sxy = 0;
    for (let i = 0; i < k; i++) { const dx = x[i] - mx; sxx += w[i] * dx * dx; sxy += w[i] * dx * (y[i] - my); }
    if (!(sxx > 0)) return refusal('singular-design');
    const b1 = sxy / sxx, b0 = my - b1 * mx;
    let rss = 0, sse0 = 0;
    for (let i = 0; i < k; i++) { const e = y[i] - b0 - b1 * x[i]; rss += w[i] * e * e; sse0 += w[i] * Math.max(1, y[i] * y[i]); }
    // Residuals of 1e-12 or less (effects are of order 1) are rounding error, so t would be a ratio of rounding errors.
    if (rss <= 1e-24 * sse0) return refusal('perfect-fit');
    const df = k - 2, s2 = rss / df, seB1 = Math.sqrt(s2 / sxx), seB0 = Math.sqrt(s2 * (1 / sw + mx * mx / sxx));
    if (!(seB1 > 0) || !Number.isFinite(seB1)) return refusal('perfect-fit');
    const t = b1 / seB1;
    return { status: 'ok', values: { statistic: t, df, p: pt2(t, df), bias: b1, seBias: seB1, intercept: b0, seIntercept: seB0, tau: Math.sqrt(s2), k } };
  }

  // ---- Kendall's S with tie-corrected variance, as meta:::kentau(x, y, correct = FALSE) ----
  function tieCounts(v) {
    const s = v.slice().sort((a, b) => a - b), out = [];
    for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j] === s[i]) j++; out.push(j - i); i = j; }
    return out;
  }
  // Values that differ only by rounding are one value: neighbours in sorted order within 1e-10 (relative, or absolute
  // for the standardised residuals near 0) get the same number, so rounding noise is never ranked.
  function tied(v, floor) {
    const o = v.map((q, i) => i).sort((i, j) => v[i] - v[j]), out = v.slice();
    for (let j = 1; j < o.length; j++) if (v[o[j]] - v[o[j - 1]] <= 1e-10 * Math.max(Math.abs(v[o[j]]), floor)) out[o[j]] = out[o[j - 1]];
    return out;
  }
  function kentau(x, y) {
    const n = x.length; let S = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) S += Math.sign(x[i] - x[j]) * Math.sign(y[i] - y[j]);
    const t = tieCounts(x), u = tieCounts(y);
    const sum = (a, f) => a.reduce((s, q) => s + f(q), 0);
    const v0 = n * (n - 1) * (2 * n + 5);
    const se = Math.sqrt(1 / 18 * (v0 - sum(t, q => q * (q - 1) * (2 * q + 5)) - sum(u, q => q * (q - 1) * (2 * q + 5)))
      + 1 / (9 * n * (n - 1) * (n - 2)) * sum(t, q => q * (q - 1) * (q - 2)) * sum(u, q => q * (q - 1) * (q - 2))
      + 1 / (2 * n * (n - 1)) * sum(t, q => q * (q - 1)) * sum(u, q => q * (q - 1)));
    const N = n * (n - 1) / 2, N1 = N - sum(t, q => q * (q - 1) / 2), N2 = N - sum(u, q => q * (q - 1) / 2);
    return { ks: S, seKs: se, tauB: S / Math.sqrt(N1 * N2) };
  }

  // Mean and variance of the non-central hypergeometric count of the (1,1) cell:
  // margins n1 (group 1 size), m1 (events), N (total), odds ratio psi. As meta:::hypergeometric().
  function hyperMoments(n1, m1, N, psi) {
    const n2 = N - n1, ll = Math.max(0, m1 - n2), uu = Math.min(n1, m1), lp = Math.log(psi), lw = [];
    let mx = -Infinity;
    for (let i = ll; i <= uu; i++) {
      const v = lg(n1 + 1) - lg(i + 1) - lg(n1 - i + 1) + lg(n2 + 1) - lg(m1 - i + 1) - lg(n2 - m1 + i + 1) + i * lp;
      lw.push(v); if (v > mx) mx = v;
    }
    let s = 0, s1 = 0, s2 = 0;
    const p = lw.map((v) => Math.exp(v - mx));
    for (let j = 0; j < p.length; j++) { s += p[j]; s1 += p[j] * (ll + j); }
    const mean = s1 / s;
    // Central second moment, not E[X^2] - mean^2: the difference lost the last digits, so equal variances (e.g.
    // complementary tables with OR 1) differed by 1e-10 relative and were ranked apart (Codex #864).
    for (let j = 0; j < p.length; j++) { const d = ll + j - mean; s2 += p[j] * d * d; }
    return { mean, variance: s2 / s };
  }

  // Mantel-Haenszel log odds ratio as metabin(method = "MH"): 0.5 added to every cell of a study with a zero cell.
  function logOrMH(rows) {
    let A = 0, B = 0;
    for (const r of rows) {
      let a = r.e1, b = r.n1 - r.e1, c = r.e2, d = r.n2 - r.e2;
      if (a === 0 || b === 0 || c === 0 || d === 0) { a += .5; b += .5; c += .5; d += .5; }
      const n = a + b + c + d; A += a * d / n; B += b * c / n;
    }
    return Math.log(A / B);
  }

  function schwarzer(rows) {
    const k = rows.length;
    if (k < MIN_K) return refusal('k-below-3');
    const psi = Math.exp(logOrMH(rows)), x = [], y = [];
    for (const r of rows) {
      const h = hyperMoments(r.n1, r.e1 + r.e2, r.n1 + r.n2, psi);
      if (!(h.variance > 0)) return refusal('degenerate-table');
      x.push((r.e1 - h.mean) / Math.sqrt(h.variance)); y.push(1 / h.variance);
    }
    const kt = kentau(tied(x, 1), tied(y, 0)), z = kt.ks / kt.seKs;
    // All x or all y tied: the variance is 0 in exact arithmetic (tau-b has no denominator).
    if (!Number.isFinite(z) || !Number.isFinite(kt.tauB)) return refusal('rank-correlation-undefined');
    return { status: 'ok', values: { statistic: z, p: pz2(z), ks: kt.ks, seKs: kt.seKs, tauB: kt.tauB, logOrMH: Math.log(psi), k } };
  }

  const sameSE = rows => allSame(rows.map(r => r.se));
  function macaskill(rows) {
    return wlm(rows.map(r => r.n1 + r.n2), rows.map(r => r.te), rows.map(r => 1 / (1 / (r.e1 + r.e2) + 1 / (r.n1 + r.n2 - r.e1 - r.e2))));
  }
  function deeks(rows) {
    const ess = rows.map(r => 4 * r.n1 * r.n2 / (r.n1 + r.n2));
    return wlm(ess.map(e => 1 / Math.sqrt(e)), rows.map(r => r.te), ess);
  }
  function pustejovsky(rows) {
    if (rows.length >= MIN_K && sameSE(rows)) return refusal('same-precision');
    return wlm(rows.map(r => Math.sqrt(1 / r.n1 + 1 / r.n2)), rows.map(r => r.te), rows.map(r => 1 / (r.se * r.se)));
  }
  // Arcsine difference (metabin sm = "ASD", no continuity correction) and Egger's test on it.
  function arcsine(rows) {
    const y = rows.map(r => Math.asin(Math.sqrt(r.e1 / r.n1)) - Math.asin(Math.sqrt(r.e2 / r.n2)));
    const se = rows.map(r => Math.sqrt(.25 / r.n1 + .25 / r.n2));
    if (rows.length >= MIN_K && allSame(se)) return refusal('same-precision');
    return wlm(se, y, se.map(s => 1 / (s * s)));
  }

  const TESTS = [
    ['rucker', 'Rücker arcsine (Egger on arcsine difference)', arcsine],
    ['schwarzer', 'Schwarzer (rank correlation, hypergeometric)', schwarzer],
    ['macaskill', 'Macaskill (total sample size)', macaskill],
    ['deeks', 'Deeks (effective sample size)', deeks],
    ['pustejovsky', 'Pustejovsky (modified SE)', pustejovsky]
  ];
  function validRows(rows) {
    return Array.isArray(rows) && rows.every(r => [r.e1, r.n1, r.e2, r.n2].every(Number.isInteger) && r.n1 > 0 && r.n2 > 0
      && r.e1 >= 0 && r.e2 >= 0 && r.e1 <= r.n1 && r.e2 <= r.n2 && Number.isFinite(r.te) && r.se > 0);
  }
  function attempt(fn, rows) { try { return fn(rows); } catch (e) { return refusal('numerical-failure: ' + e.message); } }
  // rows: the page's two-by-two analysis set ({e1, n1, e2, n2, te, se}).
  // allRows (optional): every input study. metabin(sm = "ASD") keeps double-zero and all-events studies by default, so
  // when the analysis set leaves some out the arcsine test is also run on all of them (tests.ruckerAll).
  function compute(rows, allRows) {
    if (!validRows(rows)) throw Error('Every study needs whole-number counts with 0 <= events <= group size and a positive SE.');
    const out = { k: rows.length, tests: {} };
    for (const [key, , fn] of TESTS) out.tests[key] = rows.length < MIN_K ? refusal('k-below-3') : attempt(fn, rows);
    if (allRows && allRows.length > rows.length && validRows(allRows)) out.tests.ruckerAll = allRows.length < MIN_K ? refusal('k-below-3') : attempt(arcsine, allRows);
    return out;
  }

  const api = { compute, schwarzer, macaskill, deeks, pustejovsky, arcsine, hyperMoments, kentau, logOrMH, wlm, pt2, pz2,
                TESTS: TESTS.map(([key, label]) => ({ key, label })), MIN_K };
  g.AlmMetabiasBinary = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
