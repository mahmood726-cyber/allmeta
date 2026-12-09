/* Random-effects summary beside the Mantel-Haenszel / Peto results, as meta::metabin(method = "MH") reports it.
 *
 * metabin() always gives a random-effects estimate next to the MH common effect: inverse-variance pooling of the
 * study log OR / log RR / RD with a tau^2 estimator (default REML) and a classic or Hartung-Knapp CI, plus a
 * prediction interval. The page gave only the common-effect MH and Peto estimates. This panel adds the random-effects
 * summary for OR, RR or RD with DL, REML, PM, ML, HS, SJ, HE or EB tau^2 and classic or HK intervals, reproducing
 * metabin(e1, n1, e2, n2, sm, method = "MH", method.tau, method.random.ci, prediction = TRUE).
 * Study effects follow metabin's defaults: 0.5 added to every cell of a table with a zero cell (method.incr = "only0"),
 * and tables with no events or all events in both groups left out of the ratio measures (allstudies = FALSE).
 * tau^2 comes from the audited shared/ma-core.js. Validated against meta 8.3.0 / metafor 4.8.0
 * (hub/shared/tests/unit/b1-mh-peto-random-effects.test.mjs). */
(function (g) {
  'use strict';
  const METHODS = ['DL', 'REML', 'PM', 'ML', 'HS', 'SJ', 'HE', 'EB'], MEASURES = ['OR', 'RR', 'RD'];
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
  // Standard-normal quantile to full double precision: Acklam's start refined by Newton steps on erfc.
  function qnorm(p) {
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    const pl = 0.02425; let x;
    if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p <= 1 - pl) { const q = p - 0.5, r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    else { const q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    for (let i = 0; i < 3; i++) { const lower = x < 0 ? 0.5 * erfccheb(-x / Math.SQRT2) : 1 - 0.5 * erfccheb(x / Math.SQRT2); x -= (lower - p) / (Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI)); }
    return x;
  }
  function lnGamma(x) {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, tmp = x + 5.5; tmp -= (x + 0.5) * Math.log(tmp); let ser = 1.000000000190015;
    for (let j = 0; j < 6; j++) ser += c[j] / ++y;
    return -tmp + Math.log(2.5066282746310005 * ser / x);
  }
  function betacf(a, b, x) {
    const FPMIN = 1e-300; let c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; let h = d;
    for (let m = 1; m <= 2000; m++) {
      const m2 = 2 * m; let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d; h *= d * c;
      aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d;
      const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  function p2t(t, df) {
    const x = df / (df + t * t), a = df / 2, b = 0.5;
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function qt975(df) {   // t quantile by bisection on the two-sided p (p2t is monotone)
    let lo = 0, hi = 1; while (p2t(hi, df) > 0.05) hi *= 2;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (p2t(m, df) > 0.05) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  // metabin's study effects (sm OR / RR / RD), with the rows each measure keeps.
  function studyEffects(rows, sm) {
    const out = [];
    rows.forEach((r, i) => {
      const dz = r.e1 + r.e2 === 0, ae = r.e1 === r.n1 && r.e2 === r.n2;
      if (sm !== 'RD' && (dz || ae)) return;
      let a = r.e1, b = r.n1 - r.e1, c = r.e2, d = r.n2 - r.e2;
      const zero = a === 0 || b === 0 || c === 0 || d === 0;
      let te, v;
      if (sm === 'OR') {
        if (zero) { a += 0.5; b += 0.5; c += 0.5; d += 0.5; }
        te = Math.log(a * d / (b * c)); v = 1 / a + 1 / b + 1 / c + 1 / d;
      } else if (sm === 'RR') {
        // metabin RR.Cochrane = FALSE: 0.5 added to the events and to the group size (not 2 x 0.5).
        let n1 = r.n1, n2 = r.n2;
        if (zero) { a += 0.5; c += 0.5; n1 += 0.5; n2 += 0.5; }
        te = Math.log((a / n1) / (c / n2)); v = 1 / a - 1 / n1 + 1 / c - 1 / n2;
      }
      else {
        te = a / (a + b) - c / (c + d);
        if (zero) { a += 0.5; b += 0.5; c += 0.5; d += 0.5; }   // metabin: the RD variance uses the corrected counts
        v = a * b / Math.pow(a + b, 3) + c * d / Math.pow(c + d, 3);
      }
      out.push({ index: i, te, v });
    });
    return out;
  }

  // Mantel-Haenszel common effect on the analysis scale (log OR, log RR or RD), as metabin(method = "MH") with
  // MH.exact = FALSE: tables with a zero cell get 0.5 in every cell.
  function mhCommon(rows, sm) {
    let num = 0, den = 0;
    for (const r of rows) {
      if (sm !== 'RD' && (r.e1 + r.e2 === 0 || (r.e1 === r.n1 && r.e2 === r.n2))) continue;
      let a = r.e1, b = r.n1 - r.e1, c = r.e2, d = r.n2 - r.e2;
      if (sm !== 'RD' && (a === 0 || b === 0 || c === 0 || d === 0)) { a += 0.5; b += 0.5; c += 0.5; d += 0.5; }
      const n1 = a + b, n2 = c + d, N = n1 + n2;
      if (sm === 'OR') { num += a * d / N; den += b * c / N; }
      else if (sm === 'RR') { num += a * n2 / N; den += c * n1 / N; }
      else {
        // RD: weights n1 n2 / N on the corrected group sizes (n + 1 for a table with a zero cell), the study RD uncorrected.
        const zero = r.e1 === 0 || r.e1 === r.n1 || r.e2 === 0 || r.e2 === r.n2, m1 = r.n1 + (zero ? 1 : 0), m2 = r.n2 + (zero ? 1 : 0), w = m1 * m2 / (m1 + m2);
        num += w * (r.e1 / r.n1 - r.e2 / r.n2); den += w;
      }
    }
    return sm === 'RD' ? num / den : Math.log(num / den);
  }

  function fit(rows, opts) {
    opts = opts || {};
    const sm = opts.sm || 'OR', method = opts.method || 'REML', hk = opts.ci === 'HK';
    if (!MEASURES.includes(sm)) throw Error('Unknown effect measure ' + sm + '.');
    if (!METHODS.includes(method)) throw Error('Unknown tau^2 estimator ' + method + '.');
    const st = studyEffects(rows, sm), k = st.length;
    if (k < 2) throw Error('A random-effects summary needs at least two studies with an estimable effect (' + k + ' remain).');
    if (!st.every((s) => Number.isFinite(s.te) && s.v > 0 && Number.isFinite(s.v))) throw Error('A study effect or its variance is not finite.');
    const yi = st.map((s) => s.te), vi = st.map((s) => s.v);
    // meta's hetcalc() centres the DerSimonian-Laird Q on the Mantel-Haenszel common effect (TE.tau), not on the
    // inverse-variance mean; the other estimators are metafor's, which ignore TE.tau.
    let tau2;
    if (method === 'DL') {
      const mh = mhCommon(rows, sm);
      let sw = 0, sw2 = 0, Q = 0;
      for (let i = 0; i < k; i++) { const w = 1 / vi[i]; sw += w; sw2 += w * w; Q += w * (yi[i] - mh) ** 2; }
      tau2 = Math.max(0, (Q - (k - 1)) / (sw - sw2 / sw));
    } else tau2 = g.AlmMaCore.pool(yi, vi, { method: method === 'EB' ? 'PM' : method }).tau2;
    let sw = 0, swy = 0; for (let i = 0; i < k; i++) { const w = 1 / (vi[i] + tau2); sw += w; swy += w * yi[i]; }
    const mu = swy / sw, seClassic = Math.sqrt(1 / sw);
    let se = seClassic, crit = qnorm(0.975), p;
    if (hk) {
      let q = 0; for (let i = 0; i < k; i++) q += (yi[i] - mu) ** 2 / (vi[i] + tau2);
      se = Math.sqrt(q / (k - 1) / sw); crit = qt975(k - 1); p = p2t(mu / se, k - 1);
    } else p = p2norm(mu / se);
    // Prediction interval (meta 8 default method.predict = "V"): t_{k-1} with sqrt(tau^2 + SE^2) of the summary.
    let pred = null;
    if (k >= 3) { const sp = Math.sqrt(tau2 + seClassic * seClassic), tq = qt975(k - 1); pred = { lower: mu - tq * sp, upper: mu + tq * sp, se: sp }; }
    return { sm, method, ci: hk ? 'HK' : 'classic', k, tau2, te: mu, se, lower: mu - crit * se, upper: mu + crit * se, p, predict: pred, studies: st };
  }

  // ---- panel ----
  const el = (id) => document.getElementById(id);
  let last = null;
  function show(v, sm) { return Number.isFinite(v) ? (sm === 'RD' ? v.toFixed(4) : Math.exp(v).toFixed(3)) : '—'; }
  function clear(msg) { last = null; if (el('mhre-body')) { el('mhre-body').innerHTML = ''; el('mhre-status').textContent = msg; } }
  function run() {
    last = null; el('mhre-body').innerHTML = '';
    const sm = el('measure').value, method = el('mhre-tau').value, ci = el('mhre-ci').value;
    try {
      const rows = g.__mhValidation.parse(el('src').value);
      if (!rows.length) throw Error('the input has no valid rows (fix the lines reported above).');
      const r = fit(rows, { sm, method, ci });
      const pFmt = r.p < 1e-4 ? '< 0.0001' : r.p.toFixed(4);
      el('mhre-body').innerHTML = '<tr><th scope="row">Random effects (' + method + ' τ², ' + (ci === 'HK' ? 'Hartung–Knapp' : 'normal') + ' CI)</th><td>' + show(r.te, sm) +
        '</td><td>' + show(r.lower, sm) + ' to ' + show(r.upper, sm) + '</td><td>' + pFmt + '</td><td>' + (r.predict ? show(r.predict.lower, sm) + ' to ' + show(r.predict.upper, sm) : 'needs ≥ 3 studies') + '</td></tr>';
      el('mhre-status').textContent = 'k = ' + r.k + ', τ² = ' + r.tau2.toPrecision(6) + ' (' + (sm === 'RD' ? 'risk difference' : 'log ' + sm) + ' scale). R: metabin(e1, n1, e2, n2, sm = "' + sm +
        '", method = "MH", method.tau = "' + method + '", method.random.ci = "' + ci + '", prediction = TRUE).';
      last = r;
    } catch (e) { el('mhre-status').textContent = 'Not calculated: ' + e.message; }
  }
  function attach() {
    if (!el('mhre-run')) return;
    el('mhre-run').addEventListener('click', run);
    el('src').addEventListener('input', () => clear('Not calculated for the current input.'));
    for (const id of ['measure', 'mhre-tau', 'mhre-ci']) el(id).addEventListener('change', () => clear('Not calculated for the current input.'));
  }
  g.AlmMhRandom = { fit, studyEffects, METHODS, MEASURES, run, last: () => last };
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach); else attach(); }
  if (typeof module !== 'undefined') module.exports = g.AlmMhRandom;
})(typeof window !== 'undefined' ? window : globalThis);
