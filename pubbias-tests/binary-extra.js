/* More small-study tests for 2x2 data, as meta::metabias(method.bias = "Schwarzer" | "Macaskill").
 *
 * The main table has Egger, Begg, Peters, Harbord and Thompson-Sharp. meta::metabias() also offers, for binary data:
 *  - Schwarzer et al. (2007): a rank correlation test for sparse 2x2 data. For each study, the observed treatment-arm
 *    events n11 are compared with their mean and variance under the noncentral hypergeometric distribution given the
 *    table margins and the Mantel-Haenszel common odds ratio. Kendall's score between (n11 - E)/sqrt(V) and 1/V,
 *    normal test without continuity correction (metabias correct = FALSE). Port of meta 8.3 metabias.meta(),
 *    kentau() and hypergeometric().
 *  - Macaskill et al. (2001): weighted regression of the log odds ratio on total sample size, weights 1/SE^2,
 *    multiplicative dispersion, t test of the slope on k - 2 df: metafor regtest(predictor = "ni", model = "lm"),
 *    which metabias calls.
 * As metabias (k.min = 10), a test needs at least 10 studies after the page's study-set rule (double-zero and
 * all-event studies left out, as metabin allstudies = FALSE).
 * Validated against meta 8.3.0 / metafor 4.8.0 (hub/shared/tests/unit/b3-pubbias-schwarzer-macaskill.test.mjs). */
(function (g) {
  'use strict';
  const K_MIN = 10;
  // Upper tail of N(0, 1): NR erfccheb (relative error ~1e-16), as shared/gsdesign.js.
  const COF = [-1.3026537197817094, 6.4196979235649026e-1, 1.9476473204185836e-2, -9.561514786808631e-3, -9.46595344482036e-4,
    3.66839497852761e-4, 4.2523324806907e-5, -2.0278578112534e-5, -1.624290004647e-6, 1.303655835580e-6, 1.5626441722e-8,
    -8.5238095915e-8, 6.529054439e-9, 5.059343495e-9, -9.91364156e-10, -2.27365122e-10, 9.6467911e-11, 2.394038e-12,
    -6.886027e-12, 8.94487e-13, 3.13092e-13, -1.12708e-13, 3.81e-16, 7.106e-15, -1.523e-15, -9.4e-17, 1.21e-16, -2.8e-17];
  function erfccheb(z) {
    let d = 0, dd = 0, tmp; const t = 2 / (2 + z), ty = 4 * t - 2;
    for (let j = COF.length - 1; j > 0; j--) { tmp = d; d = ty * d - dd + COF[j]; dd = tmp; }
    return t * Math.exp(-z * z + 0.5 * (COF[0] + ty * d) - dd);
  }
  const p2norm = (z) => erfccheb(Math.abs(z) / Math.SQRT2);
  // Two-sided t p-value via the regularised incomplete beta (Lentz continued fraction).
  function lnGamma(x) {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, tmp = x + 5.5; tmp -= (x + 0.5) * Math.log(tmp); let ser = 1.000000000190015;
    for (let j = 0; j < 6; j++) ser += c[j] / ++y;
    return -tmp + Math.log(2.5066282746310005 * ser / x);
  }
  function betacf(a, b, x) {
    const FPMIN = 1e-300; let c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; let h = d;
    for (let m = 1; m <= 1000; m++) {
      const m2 = 2 * m; let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d; h *= d * c;
      aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d;
      const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  function p2t(t, df) {   // 2 * pt(|t|, df, lower = FALSE) = I_{df/(df+t^2)}(df/2, 1/2)
    const x = df / (df + t * t), a = df / 2, b = 0.5;
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function needK(rows, name) {
    if (rows.length < K_MIN) throw Error(name + ' needs at least ' + K_MIN + ' studies after excluding tables with no events or all events (meta::metabias k.min = 10); ' + rows.length + ' remain.');
  }

  // Mantel-Haenszel common odds ratio as meta::metabin(sm = "OR", method = "MH"): 0.5 added to every cell of a table
  // with a zero cell; tables with no events or all events in both groups are already left out by the study-set rule.
  function mhOR(rows) {
    let num = 0, den = 0;
    for (const r of rows) {
      let a = r.e1, b = r.n1 - r.e1, c = r.e2, d = r.n2 - r.e2;
      if (a === 0 || b === 0 || c === 0 || d === 0) { a += 0.5; b += 0.5; c += 0.5; d += 0.5; }
      const n = a + b + c + d; num += a * d / n; den += b * c / n;
    }
    return num / den;
  }
  // Mean and variance of the noncentral hypergeometric distribution of n11 given n1. (row), m1 (= n.1) and N, odds psi.
  function hyper(n1, m1, N, psi) {
    const n2 = N - n1, ll = Math.max(0, m1 - n2), uu = Math.min(n1, m1);
    // log probabilities up to a constant: log C(n1, x) + log C(n2, m1 - x) + x log psi, by the ratio recursion.
    const lp = [0];
    for (let x = ll + 1; x <= uu; x++) lp.push(lp[lp.length - 1] + Math.log((n1 - x + 1) * (m1 - x + 1) / x / (n2 - m1 + x) * psi));
    const mx = Math.max(...lp); let s = 0, s1 = 0, s2 = 0;
    lp.forEach((l, i) => { const p = Math.exp(l - mx), x = ll + i; s += p; s1 += p * x; s2 += p * x * x; });
    const mean = s1 / s; return { mean, v: s2 / s - mean * mean };
  }
  // meta:::kentau(x, y, correct = FALSE): Kendall score with tie-corrected variance.
  function kentau(x, y) {
    const n = x.length; let ks = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) ks += Math.sign(x[i] - x[j]) * Math.sign(y[i] - y[j]);
    const runs = (a) => { const s = [...a].sort((p, q) => p - q), out = []; let c = 1; for (let i = 1; i <= s.length; i++) { if (i < s.length && s[i] === s[i - 1]) c++; else { out.push(c); c = 1; } } return out; };
    const t = runs(x), u = runs(y), sum = (a, f) => a.reduce((acc, v) => acc + f(v), 0);
    const v = 1 / 18 * (n * (n - 1) * (2 * n + 5) - sum(t, (q) => q * (q - 1) * (2 * q + 5)) - sum(u, (q) => q * (q - 1) * (2 * q + 5))) +
      1 / (9 * n * (n - 1) * (n - 2)) * sum(t, (q) => q * (q - 1) * (q - 2)) * sum(u, (q) => q * (q - 1) * (q - 2)) +
      1 / (2 * n * (n - 1)) * sum(t, (q) => q * (q - 1)) * sum(u, (q) => q * (q - 1));
    return { ks, se: Math.sqrt(v) };
  }
  function schwarzer(rows) {
    needK(rows, 'The Schwarzer test');
    const psi = mhOR(rows);
    if (!(psi > 0) || !Number.isFinite(psi)) throw Error('The Mantel-Haenszel odds ratio is not finite and positive, so the Schwarzer test is undefined.');
    const x = [], y = [];
    for (const r of rows) {
      const h = hyper(r.n1, r.e1 + r.e2, r.n1 + r.n2, psi);
      if (!(h.v > 0)) throw Error('A study has zero hypergeometric variance, so the Schwarzer test is undefined.');
      x.push((r.e1 - h.mean) / Math.sqrt(h.v)); y.push(1 / h.v);
    }
    const k = kentau(x, y), z = k.ks / k.se;
    return { name: 'Schwarzer (rank correlation, 2×2)', statistic: z, statName: 'z', p: p2norm(z), ks: k.ks, seKs: k.se, k: rows.length, orMH: psi,
      r: 'metabias(metabin(e1, n1, e2, n2, sm = "OR"), method.bias = "Schwarzer")' };
  }
  function macaskill(rows) {
    needK(rows, 'The Macaskill test');
    const k = rows.length, x = rows.map((r) => r.total), yv = rows.map((r) => r.te), w = rows.map((r) => 1 / (r.se * r.se));
    if (x.every((v) => v === x[0])) throw Error('All studies have the same total sample size, so the Macaskill slope is not identified.');
    let sw = 0, sx = 0, sy = 0; for (let i = 0; i < k; i++) { sw += w[i]; sx += w[i] * x[i]; sy += w[i] * yv[i]; }
    const xb = sx / sw, yb = sy / sw; let sxx = 0, sxy = 0;
    for (let i = 0; i < k; i++) { sxx += w[i] * (x[i] - xb) ** 2; sxy += w[i] * (x[i] - xb) * (yv[i] - yb); }
    const b1 = sxy / sxx, b0 = yb - b1 * xb; let rss = 0;
    for (let i = 0; i < k; i++) rss += w[i] * (yv[i] - b0 - b1 * x[i]) ** 2;
    const sigma2 = rss / (k - 2), se = Math.sqrt(sigma2 / sxx), t = b1 / se;
    return { name: 'Macaskill (log OR on total sample size)', statistic: t, statName: 't', df: k - 2, p: p2t(t, k - 2), bias: b1, seBias: se, k,
      r: 'metabias(metabin(e1, n1, e2, n2, sm = "OR"), method.bias = "Macaskill")' };
  }

  // ---- panel ----
  const el = (id) => document.getElementById(id);
  const fmt = (v) => (Number.isFinite(v) ? Number(v).toPrecision(6) : '—');
  const fmtP = (p) => (!Number.isFinite(p) ? '—' : p < 1e-4 ? '< 0.0001' : p.toFixed(4));
  let last = null;
  function clear(msg) { last = null; if (el('pbx-body')) { el('pbx-body').innerHTML = ''; el('pbx-status').textContent = msg; } }
  function run() {
    last = null; el('pbx-body').innerHTML = '';
    if (el('format').value !== 'binary') { el('pbx-status').textContent = 'Not calculated: these tests need 2×2 counts. Choose the 2×2 input format.'; return; }
    let set;
    try { set = g.__almPubBiasEngine.analysisSet(true, el('src').value); } catch (e) { el('pbx-status').textContent = 'Not calculated: ' + e.message; return; }
    const out = [];
    for (const f of [schwarzer, macaskill]) {
      try { out.push(f(set.rows)); } catch (e) { out.push({ name: f === schwarzer ? 'Schwarzer (rank correlation, 2×2)' : 'Macaskill (log OR on total sample size)', refused: e.message }); }
    }
    el('pbx-body').innerHTML = out.map((t) => t.refused
      ? '<tr><th scope="row">' + t.name + '</th><td colspan="3">Not calculated: ' + t.refused.replace(/</g, '&lt;') + '</td></tr>'
      : '<tr><th scope="row">' + t.name + '</th><td>' + t.statName + ' = ' + fmt(t.statistic) + (t.df ? ' (df ' + t.df + ')' : '') + '</td><td>' + fmtP(t.p) + '</td><td><code>' + t.r + '</code></td></tr>').join('');
    el('pbx-status').textContent = 'k = ' + set.rows.length + (set.excluded.length ? ' (' + set.excluded.length + ' table(s) with no events or all events left out, as metabin)' : '') + '.';
    last = out;
  }
  function attach() {
    if (!el('pbx-run')) return;
    el('pbx-run').addEventListener('click', run);
    el('src').addEventListener('input', () => clear('Not calculated for the current input.'));
    el('format').addEventListener('change', () => clear('Not calculated for the current input.'));
  }
  g.AlmPubbiasExtra = { schwarzer, macaskill, mhOR, hyper, kentau, K_MIN, run, last: () => last };
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach); else attach(); }
  if (typeof module !== 'undefined') module.exports = g.AlmPubbiasExtra;
})(typeof window !== 'undefined' ? window : globalThis);
