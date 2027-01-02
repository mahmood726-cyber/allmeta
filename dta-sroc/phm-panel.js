/* dta-sroc/phm-panel.js -- the Lehmann (proportional hazards) summary ROC model of mada::phm(), with the crosshair
 * plot (mada::crosshair) and the forest plots of per-study accuracy (mada::forest on a madad object).
 *
 * Model (Holling, Boehning & Boehning 2012): sensitivity = FPR^theta, one curve for all studies. With
 *   z = log(TP/(TP+FN)), s2 = 1/TP - 1/(TP+FN), w = log(FP/(FP+TN)), t2 = 1/FP - 1/(FP+TN)
 * (after the continuity correction), theta is estimated by the adjusted profile maximum likelihood equations of
 * mada::phm(), with a between-study variance tau^2 of the study-level theta = z/w ("heterogeneity", the default) or
 * without it ("homogeneity"). AUC = 1/(theta + 1); the partial AUC is taken over the observed range of the FPR.
 *
 * Where this differs from mada 0.5.12 on purpose (result.mada holds what R prints, so each can be seen and tested):
 *   - Solution. mada's equations are the score equations of the log-likelihood it reports, so the estimate is the
 *     maximum of that likelihood with tau^2 >= 0. R runs a fixed-point iteration that stops when theta moves by less
 *     than 1e-8 or after 100 steps; near tau^2 = 0 it oscillates and never settles (R then prints its 100th step
 *     with a warning), and when it settles on a negative tau^2 R sets tau^2 to 0 but keeps the theta that belonged
 *     to the negative value. Here the likelihood is maximised directly (theta solved for each tau^2, then tau^2 by
 *     root finding on its score, or 0 when the score is negative there). Where R's iteration settles on tau^2 > 0
 *     the two agree to 1e-10; elsewhere the value here has the higher likelihood.
 *   - Two studies with heterogeneity: two parameters from two studies; R's standard errors are then a division by
 *     rounding noise (it prints values like 4e6). Refused here. A study with no false negatives and no continuity
 *     correction makes the likelihood unbounded (R prints negative variances); refused here with the reason.
 *   - Goodness-of-fit test. R prints "df = 1" or "df = 2" (the number of parameters) next to a p-value computed on
 *     k - 1 or k - 2 degrees of freedom, and prints p = 0 when there are no degrees of freedom left. Here the degrees
 *     of freedom shown are the ones used, and no test is given when there are none.
 *   - AUC interval. R computes 1/(limit + 1) from a Wald interval for theta that can go below 0, which gives an AUC
 *     limit above 1 (or negative). theta cannot be negative in this model, so its lower limit is cut at 0 (AUC 1).
 *   - Log-likelihood. R's value for the heterogeneity model is on the scale of z/w and for the homogeneity model on
 *     the scale of z, so their AICs cannot be compared. Both are also given here on the scale of z (logLikZ).
 *   - plot.phm() draws its confidence band at 95% whatever level is asked for; here the band uses the chosen level.
 * Kept as R with a note: the interval for tau^2 is R's Wald interval, which can reach below 0 (four of mada's six example
 *   datasets). The table shows it; tau2LowerCut (0 in that case) and a note under the table say how to read it.
 */
(function (root) {
  'use strict';
  const CONTROLS = ['all', 'single', 'none'];
  const CI_METHODS = ['wilson', 'clopper-pearson', 'wald', 'agresti-coull', 'jeffreys', 'modified wilson', 'modified jeffreys', 'arcsine', 'logit'];
  const FOREST = ['paired', 'DOR', 'posLR', 'negLR'];
  function fail(msg) { const e = new Error(msg); e.refusal = true; throw e; }
  const sum = (a) => { let s = 0, c = 0; for (const x of a) { const t = s + x; c += Math.abs(s) >= Math.abs(x) ? (s - t) + x : (x - t) + s; s = t; } const r = s + c; return Number.isFinite(r) ? r : a.reduce((p, q) => p + q, 0); };

  // ---- distributions ----------------------------------------------------------------------------------------
  function lgamma(x) {
    const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
      12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
    x -= 1; let a = c[0]; const t = x + g + 0.5;
    for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function pchisqUpper(x, df) {
    if (!(x > 0)) return 1;
    const a = df / 2, z = x / 2;
    if (z < a + 1) {
      let s = 1 / a, term = s;
      for (let n = 1; n < 100000; n++) { term *= z / (a + n); s += term; if (Math.abs(term) < Math.abs(s) * 1e-17) break; }
      return Math.max(0, 1 - s * Math.exp(-z + a * Math.log(z) - lgamma(a)));
    }
    let b = z + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
    for (let i = 1; i < 100000; i++) {
      const an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; const del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return Math.exp(-z + a * Math.log(z) - lgamma(a)) * h;
  }
  function qchisqLower(p, df) {   // qchisq(p, df)
    let lo = 0, hi = Math.max(1, df);
    while (1 - pchisqUpper(hi, df) < p) hi *= 2;
    for (let i = 0; i < 300; i++) { const m = lo + (hi - lo) / 2; if (m === lo || m === hi) break; if (pchisqUpper(m, df) > 1 - p) lo = m; else hi = m; }
    return lo + (hi - lo) / 2;
  }
  function pnormUpper(z) {
    const x = Math.abs(z) / Math.SQRT2; let v;
    if (x < 2.5) { let s = x, term = x; for (let n = 1; n < 200; n++) { term *= -x * x / n; const add = term / (2 * n + 1); s += add; if (Math.abs(add) < 1e-17 * Math.abs(s)) break; } v = 0.5 - s / Math.sqrt(Math.PI); }
    else { let f = 0; for (let n = 60; n >= 1; n--) f = (n / 2) / (x + f); v = Math.exp(-x * x) / ((x + f) * Math.sqrt(Math.PI)) / 2; }
    return z >= 0 ? v : 1 - v;
  }
  function qnorm(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00],
      b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01],
      c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00],
      d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    let x;
    if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p > 1 - 0.02425) { const q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else { const q = p - 0.5, r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    for (let i = 0; i < 3; i++) {   // Halley steps on the upper tail
      const e = (x <= 0 ? 1 - pnormUpper(x) - p : (1 - p) - pnormUpper(x)), u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
      x -= u / (1 + x * u / 2);
    }
    return x;
  }
  // regularised incomplete beta I_x(a, b) (continued fraction, Lentz)
  function pbeta(x, a, b) {
    if (!(x > 0)) return 0;
    if (x >= 1) return 1;
    const front = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log1p(-x));
    const cf = (xx, aa, bb) => {
      const tiny = 1e-300; let c = 1, d = 1 - (aa + bb) * xx / (aa + 1); if (Math.abs(d) < tiny) d = tiny; d = 1 / d; let h = d;
      for (let m = 1; m < 100000; m++) {
        const m2 = 2 * m; let an = m * (bb - m) * xx / ((aa + m2 - 1) * (aa + m2));
        d = 1 + an * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + an / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; h *= d * c;
        an = -(aa + m) * (aa + bb + m) * xx / ((aa + m2) * (aa + m2 + 1));
        d = 1 + an * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + an / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; const del = d * c; h *= del;
        if (Math.abs(del - 1) < 1e-16) break;
      }
      return h;
    };
    return x < (a + 1) / (a + b + 2) ? front * cf(x, a, b) / a : 1 - front * cf(1 - x, b, a) / b;
  }
  function qbeta(p, a, b) {   // qbeta(p, a, b); a = 0 gives 0 and b = 0 gives 1, as R
    if (a === 0) return 0;
    if (b === 0) return 1;
    let lo = 0, hi = 1;
    for (let i = 0; i < 400; i++) { const m = lo + (hi - lo) / 2; if (m === lo || m === hi) break; if (pbeta(m, a, b) < p) lo = m; else hi = m; }
    return lo + (hi - lo) / 2;
  }

  // ---- data -------------------------------------------------------------------------------------------------
  /** mada's checks and continuity correction. studies: [{TP, FN, FP, TN, label?}] */
  function corrected(studies, correction, control) {
    if (!Array.isArray(studies) || studies.length < 1) fail('No studies.');
    if (!CONTROLS.includes(control)) fail('Unknown continuity-correction rule: ' + control);
    if (!(correction >= 0) || !Number.isFinite(correction)) fail('The continuity correction must be a number, 0 or larger.');
    const warnings = [];
    studies.forEach((s, i) => {
      for (const f of ['TP', 'FN', 'FP', 'TN']) if (!Number.isFinite(s[f]) || s[f] < 0) fail('Study ' + (i + 1) + ': ' + f + ' must be a number, 0 or larger.');
      if ([s.TP, s.FN, s.FP, s.TN].filter((v) => v === 0).length > 2) fail('Study ' + (i + 1) + ' has three or more empty cells in its 2x2 table (R stops here too).');
    });
    if (studies.some((s) => ['TP', 'FN', 'FP', 'TN'].some((f) => s[f] !== Math.round(s[f])))) warnings.push('Some counts are not whole numbers.');
    if (studies.length < 5) warnings.push('There are very few primary studies (fewer than 5).');
    const anyZero = studies.some((s) => s.TP === 0 || s.FN === 0 || s.FP === 0 || s.TN === 0);
    const cells = studies.map((s) => {
      const add = control === 'all' ? (anyZero ? correction : 0) : control === 'single' ? ((s.TP === 0 || s.FN === 0 || s.FP === 0 || s.TN === 0) ? correction : 0) : 0;
      return { TP: s.TP + add, FN: s.FN + add, FP: s.FP + add, TN: s.TN + add, added: add };
    });
    return { cells, warnings, correctedStudies: cells.filter((c) => c.added > 0).length };
  }

  // ---- Lehmann model ----------------------------------------------------------------------------------------
  function phmFit(q, hetero, tol, maxit) {
    const { z, s2, w, t2, k } = q, tw = t2.map((t, i) => t / (w[i] * w[i]));
    let theta, tau = 0, j = 1, hitMax = false, prev;
    if (hetero) {
      const th = q.thetaHat; theta = 0.5;
      for (j = 2; j <= maxit; j++) {
        prev = theta;
        const sig = t2.map((t, i) => t * prev * prev + s2[i]), v = sig.map((s, i) => 1 / (s / (w[i] * w[i]) + tau));
        theta = sum(th.map((h, i) => h * v[i])) / sum(v.map((vi, i) => vi - (th[i] - prev) * (th[i] - prev) * vi * vi * tw[i] + tw[i] * vi));
        tau = sum(th.map((h, i) => ((h - prev) * (h - prev) - sig[i] / (w[i] * w[i])) * v[i] * v[i])) / sum(v.map((vi) => vi * vi));
        if (j === maxit) hitMax = true;
        if (Math.abs(theta - prev) < tol) break;
      }
      if (j > maxit) j = maxit;
      const rawTau = tau, truncated = tau < 0; if (truncated) tau = 0;
      const sig = t2.map((t, i) => t * theta * theta + s2[i]), den = sig.map((s, i) => s / (w[i] * w[i]) + tau), v = den.map((d) => 1 / d);
      const dlt = th.map((h) => h - theta);
      const a = dlt.map((d, i) => d * v[i] + d * d * v[i] * v[i] * tw[i] * theta - tw[i] * v[i] * theta), c = dlt.map((d, i) => 0.5 * d * d * v[i] * v[i] - 0.5 * v[i]);
      const saa = sum(a.map((x) => x * x)), scc = sum(c.map((x) => x * x)), sac = sum(a.map((x, i) => x * c[i])), D = saa * scc - sac * sac;
      const logLik = -0.5 * sum(den.map(Math.log)) - sum(dlt.map((d, i) => 0.5 * d * d / den[i]));
      return { theta, tau2: tau, rawTau2: rawTau, truncated, varTheta: scc / D, varTau2: saa / D, logLik, logLikZ: logLik - sum(w.map((x) => Math.log(Math.abs(x)))),
        chisq: sum(dlt.map((d, i) => d * d * v[i])), iterations: j, hitMax: hitMax && !(Math.abs(theta - prev) < tol), reachedMax: hitMax, score: [sum(a), sum(c)] };
    }
    theta = sum(z.map((x, i) => x * w[i])) / sum(w.map((x) => x * x));
    for (j = 2; j <= maxit; j++) {
      prev = theta;
      const v = t2.map((t, i) => 1 / (t * prev * prev + s2[i]));
      theta = sum(z.map((x, i) => x * w[i] * v[i])) / sum(w.map((x, i) => { const r = z[i] - x * prev; return x * x * v[i] - r * r * v[i] * v[i] * t2[i] + t2[i] * v[i]; }));
      if (j === maxit) hitMax = true;
      if (Math.abs(theta - prev) < tol) break;
    }
    if (j > maxit) j = maxit;
    const sig = t2.map((t, i) => t * theta * theta + s2[i]), v = sig.map((s) => 1 / s), r = z.map((x, i) => x - w[i] * theta);
    const a = r.map((ri, i) => ri * w[i] * v[i] + ri * ri * v[i] * v[i] * t2[i] * theta - t2[i] * v[i] * theta);
    const logLik = -0.5 * sum(sig.map(Math.log)) - sum(r.map((ri, i) => 0.5 * ri * ri / sig[i]));
    return { theta, tau2: null, varTheta: 1 / sum(a.map((x) => x * x)), varTau2: null, logLik, logLikZ: logLik, chisq: sum(r.map((ri, i) => ri * ri * v[i])), iterations: j,
      hitMax: hitMax && !(Math.abs(theta - prev) < tol), reachedMax: hitMax, score: [sum(a)] };
  }
  // The heterogeneity model at (theta, tau2): log-likelihood (R's scale), scores and the quantities R reports.
  function heteroAt(q, theta, tau) {
    const { w, t2, s2, thetaHat: th } = q, tw = t2.map((t, i) => t / (w[i] * w[i]));
    const den = t2.map((t, i) => (t * theta * theta + s2[i]) / (w[i] * w[i]) + tau), v = den.map((d) => 1 / d), dlt = th.map((h) => h - theta);
    const a = dlt.map((d, i) => d * v[i] + d * d * v[i] * v[i] * tw[i] * theta - tw[i] * v[i] * theta), c = dlt.map((d, i) => 0.5 * d * d * v[i] * v[i] - 0.5 * v[i]);
    return { den, v, dlt, a, c, sa: sum(a), sc: sum(c), logLik: -0.5 * sum(den.map(Math.log)) - sum(dlt.map((d, i) => 0.5 * d * d / den[i])) };
  }
  // theta maximising the likelihood for a fixed tau2 >= 0: R's own update for theta, with bisection on the score as a fallback
  function thetaGiven(q, tau, start) {
    const { w, t2, s2, thetaHat: th } = q, tw = t2.map((t, i) => t / (w[i] * w[i]));
    let theta = start;
    for (let j = 0; j < 5000; j++) {
      const p = theta, v = t2.map((t, i) => 1 / ((t * p * p + s2[i]) / (w[i] * w[i]) + tau));
      theta = sum(th.map((h, i) => h * v[i])) / sum(v.map((vi, i) => vi - (th[i] - p) * (th[i] - p) * vi * vi * tw[i] + tw[i] * vi));
      if (!Number.isFinite(theta)) break;
      if (Math.abs(theta - p) <= 1e-15 * Math.max(1, Math.abs(theta))) return theta;
    }
    let lo = Math.min(...th) * 0.5, hi = Math.max(...th) * 1.5 + 1e-9;
    if (!(heteroAt(q, lo, tau).sa > 0 && heteroAt(q, hi, tau).sa < 0)) fail('The estimating equations of the model have no solution for these studies.');
    for (let i = 0; i < 300; i++) { const m = lo + (hi - lo) / 2; if (m === lo || m === hi) break; if (heteroAt(q, m, tau).sa > 0) lo = m; else hi = m; }
    return lo + (hi - lo) / 2;
  }
  function heteroMax(q) {
    // The likelihood can have a second, lower maximum (often at tau2 = 0), so tau2 is first located on a grid of the
    // profile likelihood and then refined inside the best cell.
    const th = q.thetaHat, k = q.k, mean = sum(th) / k, sorted = th.slice().sort((x, y) => x - y), varTh = sum(th.map((h) => (h - mean) * (h - mean))) / Math.max(1, k - 1);
    const meanSe2 = sum(th.map((h, i) => (q.t2[i] * h * h + q.s2[i]) / (q.w[i] * q.w[i]))) / k, scale = Math.max(varTh, meanSe2, 1e-12);
    const starts = [mean, sorted[0], sorted[k - 1], sorted[Math.floor(k / 2)]];
    const profile = (t, extra) => {
      let best = null;
      for (const st of (extra === undefined ? starts : [extra].concat(starts))) {
        let cand; try { cand = thetaGiven(q, t, st); } catch (e) { if (!e.refusal) throw e; continue; }
        const h = heteroAt(q, cand, t); if (Number.isFinite(h.logLik) && (!best || h.logLik > best.logLik + 1e-13)) best = { theta: cand, logLik: h.logLik, sc: h.sc };
      }
      if (!best) fail('The estimating equations of the model have no solution for these studies.');
      return best;
    };
    const grid = [0]; for (let i = 0; i <= 90; i++) grid.push(scale * Math.pow(10, -7 + 9 * i / 90));
    const prof = grid.map((t) => profile(t)); let bi = 0;
    for (let i = 1; i < grid.length; i++) if (prof[i].logLik > prof[bi].logLik) bi = i;
    if (bi === grid.length - 1) fail('The estimating equations of the model have no solution for these studies.');
    const g0 = prof[0].sc; let theta = prof[bi].theta, tau = grid[bi], boundary = bi === 0 && g0 <= 0;
    if (!boundary) {
      // the score for tau2 changes sign inside [lo, hi] around the best grid point: bisect on it, following the same branch of theta
      let lo = bi === 0 ? 0 : grid[bi - 1], hi = grid[bi + 1], last = theta;
      const g = (t) => { const r = profile(t, last); last = r.theta; return r.sc; };
      if (g(lo) > 0 && g(hi) < 0) {
        for (let i = 0; i < 400; i++) { const m = lo + (hi - lo) / 2; if (m === lo || m === hi) break; if (g(m) > 0) lo = m; else hi = m; }
        tau = lo + (hi - lo) / 2; theta = profile(tau, last).theta;
      } else {   // golden-section search on the profile likelihood
        const R = (Math.sqrt(5) - 1) / 2; let a = lo, b = hi, c = b - R * (b - a), d = a + R * (b - a), fc = profile(c, last).logLik, fd = profile(d, last).logLik;
        for (let i = 0; i < 200 && b - a > 1e-15 * Math.max(scale, b); i++) { if (fc > fd) { b = d; d = c; fd = fc; c = b - R * (b - a); fc = profile(c, last).logLik; } else { a = c; c = d; fc = fd; d = a + R * (b - a); fd = profile(d, last).logLik; } }
        tau = (a + b) / 2; theta = profile(tau, last).theta;
      }
      if (heteroAt(q, theta, tau).logLik < prof[bi].logLik) { theta = prof[bi].theta; tau = grid[bi]; }
      boundary = tau === 0;
    }
    const h = heteroAt(q, theta, tau), saa = sum(h.a.map((x) => x * x)), scc = sum(h.c.map((x) => x * x)), sac = sum(h.a.map((x, i) => x * h.c[i])), D = saa * scc - sac * sac;
    return { theta, tau2: tau, rawTau2: tau, truncated: false, boundary, tauScoreAtZero: g0, varTheta: scc / D, varTau2: saa / D, logLik: h.logLik, logLikZ: h.logLik - sum(q.w.map((x) => Math.log(Math.abs(x)))),
      chisq: sum(h.dlt.map((d, i) => d * d * h.v[i])), iterations: null, hitMax: false, reachedMax: false, score: [h.sa, h.sc] };
  }
  function summarise(f, q, hetero, level) {
    const kap = qnorm(1 - (1 - level) / 2), k = q.k, npar = hetero ? 2 : 1, se = Math.sqrt(f.varTheta);
    const out = Object.assign({}, f, { se, lower: f.theta - kap * se, upper: f.theta + kap * se, npar, AIC: -2 * f.logLik + 2 * npar, BIC: -2 * f.logLik + Math.log(k) * npar,
      AICz: -2 * f.logLikZ + 2 * npar, BICz: -2 * f.logLikZ + Math.log(k) * npar, chisqDf: k - npar });
    if (hetero) { const st = Math.sqrt(f.varTau2); out.seTau2 = st; out.tau2Lower = f.tau2 - kap * st; out.tau2Upper = f.tau2 + kap * st;
      // R: a Wald interval, which can reach below 0. Kept as R prints it; a variance cannot be negative, so the cut limit is given beside it.
      out.tau2LowerCut = Math.max(0, out.tau2Lower); out.tau2Cut = out.tau2Lower < 0; }
    out.chisqP = out.chisqDf > 0 ? pchisqUpper(f.chisq, out.chisqDf) : null;
    const a = q.fprRange[0], b = q.fprRange[1], pauc = (t) => (b > a ? 1 / (t + 1) * (Math.pow(b, t + 1) - Math.pow(a, t + 1)) / (b - a) : NaN);
    out.AUC = 1 / (f.theta + 1); out.pAUC = pauc(f.theta);
    // R: 1/(limit + 1) for both Wald limits of theta, whatever their sign
    out.madaAUCci = [1 / (out.lower + 1), 1 / (out.upper + 1)]; out.madaPAUCci = [pauc(out.lower), pauc(out.upper)];
    out.lowerCut = Math.max(0, out.lower); out.cut = out.lower < 0;
    out.AUClower = 1 / (out.upper + 1); out.AUCupper = 1 / (out.lowerCut + 1); out.pAUClower = pauc(out.upper); out.pAUCupper = pauc(out.lowerCut);
    out.madaChisq = { df: npar, p: out.chisqDf >= 0 ? (out.chisqDf === 0 ? (f.chisq > 0 ? 0 : 1) : pchisqUpper(f.chisq, out.chisqDf)) : NaN };
    return out;
  }
  /** phm(studies, {hetero, correction, control, level}) -> the solved model, with result.mada = mada's stopping point */
  function phm(studies, opts) {
    const o = Object.assign({ hetero: true, correction: 0.5, control: 'all', level: 0.95 }, opts || {});
    if (!(o.level > 0 && o.level < 1)) fail('The confidence level must lie between 0 and 1 (for example 0.95).');
    const cc = corrected(studies, o.correction, o.control), cells = cc.cells, k = cells.length;
    if (k < 2) fail('The model needs at least 2 studies.');
    cells.forEach((c, i) => {
      if (!(c.TP > 0)) fail('Study ' + (i + 1) + ' has no true positives, so log(sensitivity) is not defined. Use a continuity correction.');
      if (!(c.FP > 0)) fail('Study ' + (i + 1) + ' has no false positives, so log(false positive rate) is not defined. Use a continuity correction.');
      if (!(c.TN > 0)) fail('Study ' + (i + 1) + ' has no true negatives: its false positive rate is 1 and carries no information on theta. Use a continuity correction.');
    });
    const q = { k, z: cells.map((c) => Math.log(c.TP) - Math.log(c.TP + c.FN)), s2: cells.map((c) => 1 / c.TP - 1 / (c.TP + c.FN)),
      w: cells.map((c) => Math.log(c.FP) - Math.log(c.FP + c.TN)), t2: cells.map((c) => 1 / c.FP - 1 / (c.FP + c.TN)) };
    q.thetaHat = q.z.map((x, i) => x / q.w[i]);
    const fprs = studies.map((s) => s.FP / (s.FP + s.TN));   // R: the range of the uncorrected rates
    q.fprRange = [Math.min(...fprs), Math.max(...fprs)];
    cells.forEach((c, i) => { if (!(c.FN > 0)) fail('Study ' + (i + 1) + ' has no false negatives: its sensitivity is exactly 1 with variance 0, and the likelihood of the model has no maximum. Use a continuity correction.'); });
    if (o.hetero && k < 3) fail('The model with heterogeneity has two parameters and needs at least 3 studies (R prints standard errors here that are a division by rounding noise). Use the homogeneity model.');
    const exact = o.hetero ? heteroMax(q) : phmFit(q, false, 1e-14, 100000), asR = phmFit(q, o.hetero, 1e-8, 100);
    if (!Number.isFinite(exact.theta) || !(exact.varTheta > 0) || !Number.isFinite(exact.varTheta)) fail('The estimating equations of the model have no finite solution for these studies.');
    if (exact.hitMax) fail('The estimating equations did not converge in 100,000 steps.');
    const res = summarise(exact, q, o.hetero, o.level);
    res.mada = Number.isFinite(asR.theta) ? summarise(asR, q, o.hetero, o.level) : null;
    Object.assign(res, { k, hetero: o.hetero, level: o.level, correction: o.correction, control: o.control, correctedStudies: cc.correctedStudies, warnings: cc.warnings.slice(), fprRange: q.fprRange, thetaHat: q.thetaHat });
    if (res.mada && res.mada.reachedMax) res.warnings.push('R\'s iteration does not settle for these studies: it stops after 100 steps ("Reached maximum number of iterations!") and prints wherever it then is, a figure that depends on rounding. The values shown maximise the same likelihood.');
    else if (res.mada && res.mada.truncated) res.warnings.push('R\'s iteration settles on a negative tau^2 (' + res.mada.rawTau2.toPrecision(4) + '), sets it to 0 and keeps the theta that went with the negative value (' + res.mada.theta.toPrecision(6) + '). The values shown are the maximum of the likelihood with tau^2 = 0, the same theta as the homogeneity model.');
    return res;
  }
  /** the fitted curve: sensitivity at a false positive rate */
  const sroc = (theta, fpr) => Math.pow(fpr, theta);

  // ---- per-study accuracy (madad) ---------------------------------------------------------------------------
  function binomCI(x, n, level, method) {
    const alpha = 1 - level, kap = qnorm(1 - alpha / 2), p = x / n, qh = 1 - p, clip = (lo, hi) => [Math.max(0, lo), Math.min(1, hi)];
    const wil = () => { const t1 = (x + kap * kap / 2) / (n + kap * kap), t2 = kap * Math.sqrt(n) / (n + kap * kap) * Math.sqrt(p * qh + kap * kap / (4 * n)); return clip(t1 - t2, t1 + t2); };
    switch (method) {
      case 'wald': { const t = kap * Math.sqrt(p * qh) / Math.sqrt(n); return clip(p - t, p + t); }
      case 'wilson': return wil();
      case 'agresti-coull': { const nt = n + kap * kap, pt = (x + kap * kap / 2) / nt, t = kap * Math.sqrt(pt * (1 - pt)) / Math.sqrt(nt); return clip(pt - t, pt + t); }
      case 'jeffreys': return [x === 0 ? 0 : qbeta(alpha / 2, x + 0.5, n - x + 0.5), x === n ? 1 : qbeta(1 - alpha / 2, x + 0.5, n - x + 0.5)];
      case 'modified wilson': {
        const w = wil(), low = (n <= 50 && (x === 1 || x === 2)) || (n >= 51 && n <= 100 && (x === 1 || x === 2 || x === 3));
        const high = (n <= 50 && (x === n - 1 || x === n - 2)) || (n >= 51 && n <= 100 && (x === n - 1 || x === n - 2 || x === n - 3));
        return [low ? 0.5 * qchisqLower(alpha, 2 * x) / n : w[0], high ? 1 - 0.5 * qchisqLower(alpha, 2 * (n - x)) / n : w[1]];
      }
      case 'modified jeffreys': return [x === 0 ? 1 - Math.pow(alpha / 2, 1 / n) : x === 1 ? 0 : qbeta(alpha / 2, x + 0.5, n - x + 0.5),
        x === n ? Math.pow(alpha / 2, 1 / n) : x === n - 1 ? 1 : qbeta(1 - alpha / 2, x + 0.5, n - x + 0.5)];
      case 'clopper-pearson': return [qbeta(alpha / 2, x, n - x + 1), qbeta(1 - alpha / 2, x + 1, n - x)];
      case 'arcsine': { const pt = (x + 0.375) / (n + 0.75), a = Math.asin(Math.sqrt(pt)), h = 0.5 * kap / Math.sqrt(n); return [Math.pow(Math.sin(a - h), 2), Math.pow(Math.sin(a + h), 2)]; }
      case 'logit': { const lam = Math.log(x / (n - x)), sd = Math.sqrt(n / (x * (n - x))), e = (v) => Math.exp(v) / (1 + Math.exp(v)); return [e(lam - kap * sd), e(lam + kap * sd)]; }
      default: return fail('Unknown interval method: ' + method);
    }
  }
  // stats::prop.test(x, n, correct = TRUE) for k groups: Pearson chi-square; Yates' correction only when k = 2
  function propTest(x, n) {
    const k = x.length; if (k < 2) return null;
    const p = sum(x) / sum(n); let yates = 0;
    if (k === 2) yates = Math.min(0.5, ...x.map((xi, i) => Math.abs(xi - n[i] * p)));
    let stat = 0;
    x.forEach((xi, i) => { const e1 = n[i] * p, e2 = n[i] * (1 - p); stat += Math.pow(Math.abs(xi - e1) - yates, 2) / e1 + Math.pow(Math.abs((n[i] - xi) - e2) - yates, 2) / e2; });
    return { statistic: stat, df: k - 1, p: pchisqUpper(stat, k - 1) };
  }
  function cor(a, b) {
    const n = a.length, ma = sum(a) / n, mb = sum(b) / n;
    return sum(a.map((x, i) => (x - ma) * (b[i] - mb))) / Math.sqrt(sum(a.map((x) => (x - ma) * (x - ma))) * sum(b.map((x) => (x - mb) * (x - mb))));
  }
  /** madad(studies, {level, correction, control, method}) */
  function madad(studies, opts) {
    const o = Object.assign({ level: 0.95, correction: 0.5, control: 'all', method: 'wilson' }, opts || {});
    if (!(o.level >= 0.5 && o.level < 1)) fail('The confidence level must be at least 0.5 and below 1.');
    if (!CI_METHODS.includes(o.method)) fail('Unknown interval method: ' + o.method);
    const cc = corrected(studies, o.correction, o.control), cells = cc.cells, kap = qnorm(1 - (1 - o.level) / 2);
    const rows = cells.map((c, i) => {
      const np = c.TP + c.FN, nn = c.FP + c.TN, sens = c.TP / np, spec = c.TN / nn, fpr = c.FP / nn, posLR = sens / fpr, negLR = (1 - sens) / (1 - fpr), DOR = posLR / negLR;
      const sp = Math.sqrt(1 / c.TP + 1 / c.FP - 1 / np - 1 / nn), sn = Math.sqrt(1 / c.TN + 1 / c.FN - 1 / np - 1 / nn), sd = Math.sqrt(1 / c.TP + 1 / c.TN + 1 / c.FN + 1 / c.FP);
      const ratio = (v, s) => [v * Math.exp(-kap * s), v * Math.exp(kap * s)];
      return { label: studies[i].label || 'Study ' + (i + 1), sens, sensCI: binomCI(c.TP, np, o.level, o.method), spec, specCI: binomCI(c.TN, nn, o.level, o.method), fpr, fprCI: binomCI(c.FP, nn, o.level, o.method),
        posLR, posLRCI: ratio(posLR, sp), negLR, negLRCI: ratio(negLR, sn), DOR, DORCI: ratio(DOR, sd), added: c.added };
    });
    const k = rows.length, r = k >= 2 ? cor(rows.map((x) => x.sens), rows.map((x) => x.fpr)) : NaN;
    const out = { rows, k, level: o.level, method: o.method, correction: o.correction, control: o.control, correctedStudies: cc.correctedStudies, warnings: cc.warnings.slice(),
      sensTest: propTest(cells.map((c) => c.TP), cells.map((c) => c.TP + c.FN)), specTest: propTest(cells.map((c) => c.TN), cells.map((c) => c.FP + c.TN)), cor: r, corCI: null };
    if (k > 3 && Math.abs(r) < 1) { const zr = Math.atanh(r), h = kap * Math.sqrt(1 / (k - 3)); out.corCI = [Math.tanh(zr - h), Math.tanh(zr + h)]; }
    out.intervalNotes = intervalNotes(rows, cells, o);
    return out;
  }
  // Where mada 0.5.12's binomCI() prints an interval that is not the method's own. The rows keep R's numbers (the
  // reference compares them); each note gives the standard interval beside R's.
  //   modified Jeffreys (Brown, Cai and DasGupta 2001): 0 events -> 0 to 1 - (alpha/2)^(1/n); n events ->
  //     (alpha/2)^(1/n) to 1. R has the two special values on the wrong sides, so its lower limit is above its upper.
  //   arcsine: R squares the sine of an angle below 0 or above pi/2, so the limit turns back into (0, 1); the
  //     standard interval stops at 0 and 1.
  //   logit: not defined for 0 or n events (R prints 0 and NaN, or NaN twice).
  function binomCIStandard(x, n, level, method) {
    const alpha = 1 - level, kap = qnorm(1 - alpha / 2), R = binomCI(x, n, level, method);
    if (method === 'modified jeffreys' && (x === 0 || x === n)) return x === 0 ? [0, 1 - Math.pow(alpha / 2, 1 / n)] : [Math.pow(alpha / 2, 1 / n), 1];
    if (method === 'arcsine') {
      const a = Math.asin(Math.sqrt((x + 0.375) / (n + 0.75))), h = 0.5 * kap / Math.sqrt(n);
      if (a - h < 0 || a + h > Math.PI / 2) return [a - h < 0 ? 0 : R[0], a + h > Math.PI / 2 ? 1 : R[1]];
    }
    if (method === 'logit' && (x === 0 || x === n)) return [NaN, NaN];
    return null;   // R's interval is the standard one
  }
  function intervalNotes(rows, cells, o) {
    const notes = [];
    rows.forEach((row, i) => {
      const c = cells[i];
      for (const [what, x, n, ci] of [['sensitivity', c.TP, c.TP + c.FN, row.sensCI], ['specificity', c.TN, c.FP + c.TN, row.specCI], ['false positive rate', c.FP, c.FP + c.TN, row.fprCI]]) {
        const std = binomCIStandard(x, n, o.level, o.method);
        if (std) notes.push({ index: i, study: row.label, quantity: what, x, n, method: o.method, r: ci.slice(), standard: std });
      }
    });
    return notes;
  }
  function intervalNoteText(notes) {
    if (!notes || !notes.length) return '';
    const f = (v) => (Number.isFinite(v) ? v.toFixed(3) : 'NaN'), m = notes[0].method;
    const why = m === 'modified jeffreys' ? 'For 0 or n events mada 0.5.12 has the two special values of the modified Jeffreys interval on the wrong sides, so the interval R prints does not contain the estimate.'
      : m === 'arcsine' ? 'Where the arcsine interval reaches below 0 or above 1, mada 0.5.12 lets the limit turn back instead of stopping at 0 or 1.'
      : 'The logit interval is not defined for 0 or n events; R prints 0 and NaN for 0 events and NaN twice for n of n events.';
    return why + ' The values shown are R\'s. ' + (m === 'logit' ? 'Affected: ' : 'Standard interval: ') +
      notes.map((t) => t.study + ', ' + t.quantity + ' ' + t.x + '/' + t.n + (m === 'logit' ? '' : ': ' + f(t.standard[0]) + ' to ' + f(t.standard[1])) + ' (R: ' + f(t.r[0]) + ' to ' + f(t.r[1]) + ')').join('; ') + '.';
  }

  // ---- R script and CSV -------------------------------------------------------------------------------------
  function rScript(studies, o) {
    const col = (f) => 'c(' + studies.map((s) => s[f]).join(', ') + ')', L = (b) => (b ? 'TRUE' : 'FALSE');
    const lines = ['library(mada)   # 0.5.12', 'd <- data.frame(TP = ' + col('TP') + ',', '                FN = ' + col('FN') + ',', '                FP = ' + col('FP') + ',', '                TN = ' + col('TN') + ')',
      'fit <- phm(d, correction = ' + o.correction + ', correction.control = "' + o.control + '", hetero = ' + L(o.hetero) + ')',
      'summary(fit, level = ' + o.level + ')',
      '# R stops the iteration when theta moves by less than 1e-8 (at most 100 steps), so the last digits can differ from the page.',
      '# Its goodness-of-fit line prints the number of parameters as "df"; the p-value uses k - ' + (o.hetero ? 2 : 1) + ' degrees of freedom.',
      'plot(fit, extrapolate = ' + L(o.extrapolate) + ')   # the band is always the 95% interval of theta',
      'crosshair(d, add = TRUE, correction = ' + o.correction + ', level = ' + o.level + ', method = "' + o.method + '")' + (o.control === 'all' ? '' : '   # crosshair() always uses correction.control = "all"'),
      'dd <- madad(d, level = ' + o.level + ', correction = ' + o.correction + ', correction.control = "' + o.control + '", method = "' + o.method + '")', 'dd'];
    if (o.forest === 'paired') lines.push('forest(dd, type = "sens"); forest(dd, type = "spec")');
    else lines.push('forest(dd, type = "' + o.forest + '", log = ' + L(o.log) + ')');
    return lines.join('\n');
  }
  function toCSV(c) {
    const n = (v) => (v === null || v === undefined || !Number.isFinite(v) ? 'NA' : String(v)), m = c.model, q = (s) => { s = String(s); return '"' + (/^[=+@\t\r]/.test(s) || (s.charAt(0) === '-' && isNaN(Number(s))) ? "'" : '') + s.replace(/"/g, '""') + '"'; };
    const rows = [['section', 'item', 'estimate', 'ci_lower', 'ci_upper', 'se', 'note']];
    rows.push(['model', 'theta', n(m.theta), n(m.lower), n(m.upper), n(m.se), q('Wald interval; sensitivity = FPR^theta')]);
    if (m.hetero) rows.push(['model', 'tau2', n(m.tau2), n(m.tau2Lower), n(m.tau2Upper), n(m.seTau2), q([m.boundary ? 'the likelihood is highest at 0' : '', m.tau2Cut ? 'Wald interval as R prints it: it reaches below 0; a variance cannot be negative, read the lower limit 0' : ''].filter(Boolean).join('; '))]);
    rows.push(['model', 'AUC', n(m.AUC), n(m.AUClower), n(m.AUCupper), '', q(m.cut ? 'lower limit of theta cut at 0; R prints ' + m.madaAUCci[0] : '')]);
    rows.push(['model', 'partial AUC (FPR ' + m.fprRange[0] + ' to ' + m.fprRange[1] + ')', n(m.pAUC), n(m.pAUClower), n(m.pAUCupper), '', '']);
    rows.push(['model', 'logLik (as R)', n(m.logLik), '', '', '', q(m.npar + ' parameters; AIC ' + m.AIC + '; BIC ' + m.BIC)]);
    rows.push(['model', 'logLik (scale of z)', n(m.logLikZ), '', '', '', q('AIC ' + m.AICz + '; BIC ' + m.BICz)]);
    rows.push(['model', 'goodness of fit chi-square', n(m.chisq), '', '', '', q(m.chisqDf > 0 ? 'df ' + m.chisqDf + '; p ' + m.chisqP : 'no degrees of freedom left: no test')]);
    if (m.mada && !m.mada.reachedMax) rows.push(['mada_stopping_point', 'theta', n(m.mada.theta), n(m.mada.lower), n(m.mada.upper), n(m.mada.se), q('after ' + m.mada.iterations + ' steps')]);
    // Where mada's interval is not the method's own (intervalNotes) the row keeps R's limits, as the panel does, and
    // its note column gives the standard interval; the full sentence follows as a line of its own.
    const notes = c.descr.intervalNotes || [];
    const rowNote = (i, name) => {
      const t = notes.find((x) => x.index === i && x.quantity === name);
      if (!t) return c.descr.method;
      return q(c.descr.method + '; the limits in this row are R\'s (mada 0.5.12); ' + (t.method === 'logit' ? 'the logit interval is not defined for 0 or n events' : 'standard interval ' + n(t.standard[0]) + ' to ' + n(t.standard[1])));
    };
    c.descr.rows.forEach((r, i) => { for (const [key, name] of [['sens', 'sensitivity'], ['spec', 'specificity'], ['fpr', 'false positive rate'], ['posLR', 'positive likelihood ratio'], ['negLR', 'negative likelihood ratio'], ['DOR', 'diagnostic odds ratio']])
      rows.push(['study', q(r.label + ': ' + name), n(r[key]), n(r[key + 'CI'][0]), n(r[key + 'CI'][1]), '', key === 'sens' || key === 'spec' || key === 'fpr' ? rowNote(i, name) : 'log-normal']); });
    if (notes.length) rows.push(['note', 'study intervals', '', '', '', '', q(intervalNoteText(notes))]);
    for (const [name, t] of [['equality of sensitivities', c.descr.sensTest], ['equality of specificities', c.descr.specTest]]) if (t) rows.push(['test', name, n(t.statistic), '', '', '', q('df ' + t.df + '; p ' + t.p)]);
    rows.push(['test', 'correlation of sensitivity and false positive rate', n(c.descr.cor), c.descr.corCI ? n(c.descr.corCI[0]) : 'NA', c.descr.corCI ? n(c.descr.corCI[1]) : 'NA', '', '']);
    rows.push(['setting', 'level', m.level, '', '', '', q('correction ' + m.correction + ' (' + m.control + '); ' + (m.hetero ? 'heterogeneity' : 'homogeneity') + ' model')]);
    return rows.map((r) => r.join(',')).join('\n') + '\n';
  }

  const api = { CONTROLS, CI_METHODS, FOREST, corrected, phm, sroc, madad, binomCI, binomCIStandard, intervalNoteText, propTest, rScript, toCSV, _qnorm: qnorm, _pbeta: pbeta, _qbeta: qbeta, _pchisqUpper: pchisqUpper, _qchisqLower: qchisqLower };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AlmDtaPhm = api;

  // ---- Panel ------------------------------------------------------------------------------------------------
  if (typeof document === 'undefined') return;
  const SVG = 'http://www.w3.org/2000/svg';
  function init() {
    const mount = document.getElementById('alm-phmpanel');
    if (!mount || mount.dataset.ready) return;
    mount.dataset.ready = '1';
    const opt = (list, labels) => list.map((v, i) => '<option value="' + v + '">' + labels[i] + '</option>').join('');
    mount.innerHTML =
      '<h2 id="dtaphm-title">Lehmann model, crosshair and forest plots (mada <code>phm</code>, <code>crosshair</code>, <code>forest</code>)</h2>' +
      '<p>For the studies entered above. The Lehmann (proportional hazards) model fits one summary ROC curve, sensitivity = FPR<sup>θ</sup>, with a single accuracy parameter θ (smaller is better; θ = 1 is a useless test). ' +
      'The crosshair plot shows each study with the confidence intervals of its sensitivity and false positive rate, and the forest plots show the per-study estimates. The bivariate results above do not change.</p>' +
      '<div class="dtaphm-row"><label for="dtaphm-hetero">Model</label> <select id="dtaphm-hetero"><option value="true">with between-study heterogeneity (mada default)</option><option value="false">homogeneity</option></select> ' +
      '<label for="dtaphm-control">Continuity correction</label> <select id="dtaphm-control">' + opt(CONTROLS, ['add to every study if any study has a zero cell (mada default)', 'add only to studies with a zero cell', 'none']) + '</select> ' +
      '<label for="dtaphm-corr">Amount</label> <input type="number" id="dtaphm-corr" min="0" step="0.1" value="0.5"> ' +
      '<label for="dtaphm-level">Confidence level</label> <input type="number" id="dtaphm-level" min="0.5" max="0.999" step="0.01" value="0.95"></div>' +
      '<div class="dtaphm-row"><label for="dtaphm-method">Intervals for sensitivity and specificity</label> <select id="dtaphm-method">' +
      opt(CI_METHODS, ['Wilson (mada default)', 'Clopper–Pearson (exact)', 'Wald', 'Agresti–Coull', 'Jeffreys', 'modified Wilson', 'modified Jeffreys', 'arcsine', 'logit']) + '</select> ' +
      '<label for="dtaphm-forest">Forest plot of</label> <select id="dtaphm-forest">' + opt(FOREST, ['sensitivity and specificity (paired)', 'diagnostic odds ratio', 'positive likelihood ratio', 'negative likelihood ratio']) + '</select> ' +
      '<label for="dtaphm-log"><input type="checkbox" id="dtaphm-log" checked> ratios on a log scale</label> ' +
      '<label for="dtaphm-extra"><input type="checkbox" id="dtaphm-extra"> draw the curve beyond the observed false positive rates</label></div>' +
      '<div><button type="button" id="dtaphm-run">Fit and plot</button> <button type="button" id="dtaphm-csv" disabled>Download CSV</button></div>' +
      '<p id="dtaphm-status" role="status" aria-live="polite">Not fitted for the current input.</p>' +
      '<div id="dtaphm-out"></div>';
    const $ = (id) => document.getElementById(id);
    let current = null;
    const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const fmt = (v, d) => (v === null || v === undefined || !Number.isFinite(v)) ? 'NA' : v.toFixed(d === undefined ? 3 : d);
    const fp = (v) => (Number.isFinite(v) ? (v < 1e-4 ? '< 0.0001' : v.toFixed(4)) : 'NA');
    function clear(msg) {
      current = null; $('dtaphm-out').innerHTML = ''; $('dtaphm-csv').disabled = true;
      $('dtaphm-status').textContent = msg || 'Not fitted for the current input.'; $('dtaphm-status').classList.remove('dtaphm-refused');
    }
    function el(parent, name, attrs, text) { const n = document.createElementNS(SVG, name); for (const a in attrs) n.setAttribute(a, attrs[a]); if (text !== undefined) n.textContent = text; parent.appendChild(n); return n; }
    function rocPlot(c) {
      const svg = $('dtaphm-roc'), W = 520, H = 480, m = { l: 58, r: 14, t: 12, b: 48 }, X = (v) => m.l + v * (W - m.l - m.r), Y = (v) => H - m.b - v * (H - m.t - m.b), mo = c.model;
      el(svg, 'rect', { x: X(0), y: Y(1), width: X(1) - X(0), height: Y(0) - Y(1), fill: 'none', stroke: 'currentColor' });
      for (let i = 0; i <= 5; i++) { const v = i / 5;
        el(svg, 'line', { x1: X(v), y1: Y(0), x2: X(v), y2: Y(0) + 5, stroke: 'currentColor' }); el(svg, 'text', { x: X(v), y: Y(0) + 19, 'text-anchor': 'middle' }, v.toFixed(1));
        el(svg, 'line', { x1: X(0) - 5, y1: Y(v), x2: X(0), y2: Y(v), stroke: 'currentColor' }); el(svg, 'text', { x: X(0) - 8, y: Y(v) + 4, 'text-anchor': 'end' }, v.toFixed(1)); }
      el(svg, 'text', { x: (X(0) + X(1)) / 2, y: H - 8, 'text-anchor': 'middle' }, 'False positive rate');
      el(svg, 'text', { x: 14, y: (Y(0) + Y(1)) / 2, 'text-anchor': 'middle', transform: 'rotate(-90 14 ' + (Y(0) + Y(1)) / 2 + ')' }, 'Sensitivity');
      el(svg, 'line', { x1: X(0), y1: Y(0), x2: X(1), y2: Y(1), stroke: 'currentColor', 'stroke-opacity': 0.3, 'stroke-dasharray': '2 4' });
      const lo = c.opts.extrapolate ? 0 : mo.fprRange[0], hi = c.opts.extrapolate ? 1 : mo.fprRange[1];
      const path = (theta) => { let d = ''; for (let i = 0; i <= 200; i++) { const f = lo + (hi - lo) * i / 200; d += (i ? 'L' : 'M') + X(f).toFixed(2) + ' ' + Y(sroc(theta, f)).toFixed(2); } return d; };
      if (hi > lo) {
        if (mo.lowerCut > 0) el(svg, 'path', { d: path(mo.lowerCut), fill: 'none', stroke: 'currentColor', 'stroke-dasharray': '6 4', 'stroke-width': 1, class: 'dtaphm-band' });
        el(svg, 'path', { d: path(mo.upper), fill: 'none', stroke: 'currentColor', 'stroke-dasharray': '6 4', 'stroke-width': 1, class: 'dtaphm-band' });
        el(svg, 'path', { d: path(mo.theta), fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, class: 'dtaphm-curve' });
      }
      const g = el(svg, 'g', { class: 'dtaphm-cross' });
      for (const r of c.descr.rows) {
        const x = X(r.fpr), y = Y(r.sens), cap = 4;
        el(g, 'line', { x1: X(r.fprCI[0]), y1: y, x2: X(r.fprCI[1]), y2: y, stroke: 'currentColor', 'stroke-opacity': 0.65 });
        el(g, 'line', { x1: x, y1: Y(r.sensCI[0]), x2: x, y2: Y(r.sensCI[1]), stroke: 'currentColor', 'stroke-opacity': 0.65 });
        for (const e of r.fprCI) el(g, 'line', { x1: X(e), y1: y - cap, x2: X(e), y2: y + cap, stroke: 'currentColor', 'stroke-opacity': 0.65 });
        for (const e of r.sensCI) el(g, 'line', { x1: x - cap, y1: Y(e), x2: x + cap, y2: Y(e), stroke: 'currentColor', 'stroke-opacity': 0.65 });
        const pt = el(g, 'circle', { cx: x, cy: y, r: 3.6, fill: 'var(--panel, #fff)', stroke: 'currentColor', 'stroke-width': 1.5, class: 'dtaphm-point' });
        el(pt, 'title', {}, r.label + ': sensitivity ' + fmt(r.sens) + ' (' + fmt(r.sensCI[0]) + ' to ' + fmt(r.sensCI[1]) + '), false positive rate ' + fmt(r.fpr) + ' (' + fmt(r.fprCI[0]) + ' to ' + fmt(r.fprCI[1]) + ')');
      }
    }
    function forestPlot(c) {
      const svg = $('dtaphm-forest-svg'), rows = c.descr.rows, k = rows.length, rowH = 22, top = 34, H = top + k * rowH + 44, kind = c.opts.forest, useLog = kind !== 'paired' && c.opts.log;
      const panels = kind === 'paired' ? [{ key: 'sens', title: 'Sensitivity' }, { key: 'spec', title: 'Specificity' }] : [{ key: kind, title: { DOR: 'Diagnostic odds ratio', posLR: 'Positive likelihood ratio', negLR: 'Negative likelihood ratio' }[kind] + (useLog ? ' (log scale)' : '') }];
      const labelW = 150, textW = 150, W = 860, plotW = (W - labelW - panels.length * textW - 20) / panels.length;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', W); svg.setAttribute('height', H);
      rows.forEach((r, i) => el(svg, 'text', { x: 4, y: top + i * rowH + 15 }, r.label.length > 22 ? r.label.slice(0, 21) + '…' : r.label));
      panels.forEach((p, pi) => {
        const x0 = labelW + pi * (plotW + textW), tr = (v) => (useLog ? Math.log(v) : v);
        let lo, hi;
        if (kind === 'paired') { lo = 0; hi = 1; } else {
          const vals = []; for (const r of rows) for (const v of [r[p.key], r[p.key + 'CI'][0], r[p.key + 'CI'][1]]) if (Number.isFinite(tr(v))) vals.push(tr(v));
          lo = Math.min(...vals); hi = Math.max(...vals); if (!(hi > lo)) { lo -= 1; hi += 1; } const pad = (hi - lo) * 0.04; lo -= pad; hi += pad;
        }
        const X = (v) => x0 + (tr(v) - lo) / (hi - lo) * plotW;
        el(svg, 'text', { x: x0 + plotW / 2, y: 16, 'text-anchor': 'middle', 'font-weight': 600 }, p.title);
        el(svg, 'line', { x1: x0, y1: top + k * rowH + 4, x2: x0 + plotW, y2: top + k * rowH + 4, stroke: 'currentColor' });
        const ticks = kind === 'paired' ? [0, 0.25, 0.5, 0.75, 1] : [0, 1, 2, 3, 4].map((i) => { const t = lo + (hi - lo) * i / 4; return useLog ? Math.exp(t) : t; });
        for (const t of ticks) { const x = X(t); el(svg, 'line', { x1: x, y1: top + k * rowH + 4, x2: x, y2: top + k * rowH + 9, stroke: 'currentColor' });
          el(svg, 'text', { x, y: top + k * rowH + 23, 'text-anchor': 'middle' }, kind === 'paired' ? String(t) : Number(t.toPrecision(2)).toString()); }
        if (kind !== 'paired' && tr(1) > lo && tr(1) < hi) el(svg, 'line', { x1: X(1), y1: top - 4, x2: X(1), y2: top + k * rowH + 4, stroke: 'currentColor', 'stroke-opacity': 0.35, 'stroke-dasharray': '3 3' });
        rows.forEach((r, i) => {
          const y = top + i * rowH + 11, v = r[p.key], ci = r[p.key + 'CI'];
          if (Number.isFinite(tr(ci[0])) && Number.isFinite(tr(ci[1]))) el(svg, 'line', { x1: X(ci[0]), y1: y, x2: X(ci[1]), y2: y, stroke: 'currentColor', class: 'dtaphm-fci' });
          if (Number.isFinite(tr(v))) el(svg, 'rect', { x: X(v) - 4, y: y - 4, width: 8, height: 8, fill: 'currentColor', class: 'dtaphm-fpt', 'data-key': p.key, 'data-value': v });
          el(svg, 'text', { x: x0 + plotW + textW - 6, y: y + 4, 'text-anchor': 'end', class: 'dtaphm-ftext' }, fmt(v, 2) + ' [' + fmt(ci[0], 2) + ', ' + fmt(ci[1], 2) + ']');
        });
      });
    }
    function render(c) {
      const m = c.model, d = c.descr, pct = (100 * m.level).toFixed(1).replace(/\.0$/, '');
      let h = '';
      for (const w of m.warnings) h += '<p class="dtaphm-warn">' + esc(w) + '</p>';
      if (d.intervalNotes && d.intervalNotes.length) h += '<p id="dtaphm-interval-note" class="dtaphm-warn">' + esc(intervalNoteText(d.intervalNotes)) + '</p>';
      h += '<table id="dtaphm-table"><caption>Lehmann model, ' + m.k + ' studies, ' + (m.hetero ? 'with heterogeneity' : 'homogeneity') + (m.correctedStudies ? '; ' + m.correction + ' added to every cell of ' + m.correctedStudies + ' stud' + (m.correctedStudies === 1 ? 'y' : 'ies') : '; no continuity correction applied') + '</caption>' +
        '<thead><tr><th scope="col">Quantity</th><th scope="col">Estimate</th><th scope="col">' + pct + '% CI</th><th scope="col">SE</th></tr></thead><tbody>' +
        '<tr data-row="theta"><th scope="row">θ (sensitivity = FPR<sup>θ</sup>)</th><td data-value="' + m.theta + '">' + fmt(m.theta, 4) + '</td><td>' + fmt(m.lower, 4) + ' to ' + fmt(m.upper, 4) + '</td><td>' + fmt(m.se, 4) + '</td></tr>' +
        (m.hetero ? '<tr data-row="tau2"><th scope="row">τ² (between-study variance of θ)</th><td data-value="' + m.tau2 + '">' + fmt(m.tau2, 4) + '</td><td>' + fmt(m.tau2Lower, 4) + ' to ' + fmt(m.tau2Upper, 4) + '</td><td>' + fmt(m.seTau2, 4) + '</td></tr>' : '') +
        '<tr data-row="auc"><th scope="row">AUC = 1/(θ + 1)</th><td data-value="' + m.AUC + '">' + fmt(m.AUC) + '</td><td>' + fmt(m.AUClower) + ' to ' + fmt(m.AUCupper) + '</td><td></td></tr>' +
        '<tr data-row="pauc"><th scope="row">Partial AUC, FPR ' + fmt(m.fprRange[0]) + ' to ' + fmt(m.fprRange[1]) + ' (observed range)</th><td data-value="' + m.pAUC + '">' + fmt(m.pAUC) + '</td><td>' + fmt(m.pAUClower) + ' to ' + fmt(m.pAUCupper) + '</td><td></td></tr>' +
        '</tbody></table>';
      h += '<p id="dtaphm-fit">Goodness of fit: χ² = ' + fmt(m.chisq, 3) + (m.chisqDf > 0 ? ' on ' + m.chisqDf + ' degrees of freedom, p = ' + fp(m.chisqP) : '; with ' + m.k + ' studies and ' + m.npar + ' parameter' + (m.npar === 1 ? '' : 's') + ' no degrees of freedom are left, so there is no test') +
        '. Log-likelihood as R reports it: ' + fmt(m.logLik, 3) + ' (AIC ' + fmt(m.AIC, 1) + ', BIC ' + fmt(m.BIC, 1) + '); on the scale of log sensitivity, where the two models can be compared: ' + fmt(m.logLikZ, 3) + ' (AIC ' + fmt(m.AICz, 1) + ', BIC ' + fmt(m.BICz, 1) + ').</p>';
      if (m.hetero && m.boundary) h += '<p id="dtaphm-trunc">τ² is 0: the likelihood is highest with no between-study variance, so θ is the same as in the homogeneity model.</p>';
      if (m.hetero && m.tau2Cut) h += '<p id="dtaphm-tau2cut" class="dtaphm-warn">The interval for τ² reaches below 0 (' + fmt(m.tau2Lower, 4) + '). A variance cannot be negative: this is the Wald interval (estimate ± z × SE) that R prints, and it is not reliable for a variance this close to 0. Read it as ' + fmt(m.tau2LowerCut, 4).replace(/^0\.0000$/, '0') + ' to ' + fmt(m.tau2Upper, 4) + '; it does not show that τ² differs from 0.</p>';
      if (m.cut) h += '<p id="dtaphm-cut" class="dtaphm-warn">The Wald interval for θ reaches below 0, which the model does not allow. The AUC limits use 0 instead (AUC = 1); R prints an upper AUC limit of ' + fmt(m.madaAUCci[0]) + '.</p>';
      h += '<div class="dtaphm-plots"><figure><svg id="dtaphm-roc" viewBox="0 0 520 480" width="520" height="480" role="img" aria-labelledby="dtaphm-roc-t dtaphm-roc-d"><title id="dtaphm-roc-t">Crosshair plot with the Lehmann summary ROC curve</title>' +
        '<desc id="dtaphm-roc-d">' + m.k + ' studies with ' + pct + '% confidence intervals for sensitivity and false positive rate; fitted curve sensitivity = FPR^' + fmt(m.theta) + '.</desc></svg>' +
        '<figcaption>Crosshair plot: each study with ' + pct + '% intervals (' + esc(d.method) + ') for its sensitivity and false positive rate. Solid line: fitted curve; dashed: the curve at the ' + pct + '% limits of θ' + (c.opts.extrapolate ? '' : ', drawn over the observed false positive rates only') + '.</figcaption></figure></div>' +
        '<figure class="dtaphm-forest"><div class="dtaphm-scroll" tabindex="0" role="region" aria-label="Forest plot"><svg id="dtaphm-forest-svg" role="img" aria-labelledby="dtaphm-forest-t"><title id="dtaphm-forest-t">Forest plot of ' +
        (c.opts.forest === 'paired' ? 'sensitivity and specificity' : c.opts.forest) + ' by study</title></svg></div><figcaption>Per-study estimates with ' + pct + '% intervals' + (c.opts.forest === 'paired' ? ' (' + esc(d.method) + ')' : ' (log-normal)') + '.</figcaption></figure>';
      h += '<details id="dtaphm-studies"><summary>Per-study values, equality tests and correlation</summary><div class="dtaphm-scroll" tabindex="0" role="region" aria-label="Per-study values"><table><thead><tr><th scope="col">Study</th><th scope="col">Sensitivity (' + pct + '% CI)</th><th scope="col">Specificity (' + pct + '% CI)</th><th scope="col">LR+ (' + pct + '% CI)</th><th scope="col">LR− (' + pct + '% CI)</th><th scope="col">DOR (' + pct + '% CI)</th></tr></thead><tbody>';
      const tri = (v, ci, dg) => fmt(v, dg) + ' (' + fmt(ci[0], dg) + ' to ' + fmt(ci[1], dg) + ')';
      for (const r of d.rows) h += '<tr><th scope="row">' + esc(r.label) + '</th><td>' + tri(r.sens, r.sensCI, 3) + '</td><td>' + tri(r.spec, r.specCI, 3) + '</td><td>' + tri(r.posLR, r.posLRCI, 2) + '</td><td>' + tri(r.negLR, r.negLRCI, 2) + '</td><td>' + tri(r.DOR, r.DORCI, 2) + '</td></tr>';
      h += '</tbody></table></div><p>Test for equality of sensitivities: χ² = ' + fmt(d.sensTest.statistic, 3) + ', df = ' + d.sensTest.df + ', p = ' + fp(d.sensTest.p) + '. Test for equality of specificities: χ² = ' + fmt(d.specTest.statistic, 3) + ', df = ' + d.specTest.df + ', p = ' + fp(d.specTest.p) +
        '. Correlation of sensitivities and false positive rates: ' + fmt(d.cor, 3) + (d.corCI ? ' (' + fmt(d.corCI[0], 3) + ' to ' + fmt(d.corCI[1], 3) + ')' : '') + '.</p></details>';
      const ma = m.mada;
      h += '<details id="dtaphm-mada"><summary>Where these numbers differ from mada\'s own output</summary><p>' +
        (ma && ma.reachedMax ? 'R\'s iteration does not settle for these studies; it stops after 100 steps with a warning. The maximum of the likelihood is at θ = ' + m.theta.toPrecision(10) + (m.hetero ? ' and τ² = ' + m.tau2.toPrecision(10) : '') + '. ' : ma ? 'R stops its iteration after ' + ma.iterations + ' steps, at θ = ' + ma.theta.toPrecision(10) + (m.hetero ? ' and τ² = ' + ma.tau2.toPrecision(10) : '') + ' (log-likelihood ' + ma.logLik.toFixed(6) + '); the maximum of the likelihood is at θ = ' + m.theta.toPrecision(10) + (m.hetero ? ' and τ² = ' + m.tau2.toPrecision(10) : '') + ' (log-likelihood ' + m.logLik.toFixed(6) + '). ' : '') +
        'R prints "df = ' + m.npar + '" beside the goodness-of-fit test (the number of parameters); its p-value is computed on ' + m.chisqDf + ' degrees of freedom' + (m.chisqDf > 0 ? ', as here' : ', which gives p = 0 in R') + '. ' +
        'R\'s log-likelihood for the heterogeneity model is on the scale of z/w and for the homogeneity model on the scale of z, so R\'s AIC and BIC cannot be compared between the two; the second set of values above can. ' +
        '<code>plot.phm()</code> always draws the 95% band; the band here uses the level chosen.</p></details>';
      h += '<details><summary>R script</summary><pre id="dtaphm-r">' + esc(rScript(c.studies, c.opts)) + '</pre></details>';
      $('dtaphm-out').innerHTML = h;
      rocPlot(c); forestPlot(c);
    }
    function run() {
      clear();
      try {
        const res = typeof window.__almResults === 'function' ? window.__almResults() : null;
        const studies = res && Array.isArray(res.rows) ? res.rows.map((s) => ({ label: s.study, TP: s.TP, FP: s.FP, FN: s.FN, TN: s.TN })) : [];
        if (studies.length < 2) fail('Enter at least 2 studies above (label, TP, FP, FN, TN) and press Run analysis.');
        if ($('dtaphm-corr').value.trim() === '') fail('The continuity correction must be a number, 0 or larger.');
        const opts = { hetero: $('dtaphm-hetero').value === 'true', control: $('dtaphm-control').value, correction: Number($('dtaphm-corr').value), level: Number($('dtaphm-level').value), method: $('dtaphm-method').value,
          forest: $('dtaphm-forest').value, log: $('dtaphm-log').checked, extrapolate: $('dtaphm-extra').checked };
        const model = phm(studies, opts), descr = madad(studies, opts);
        current = { model, descr, studies, opts };
        render(current);
        $('dtaphm-csv').disabled = false;
        $('dtaphm-status').textContent = 'Fitted the Lehmann model to ' + model.k + ' studies: θ = ' + fmt(model.theta, 4) + ', AUC = ' + fmt(model.AUC) + '.';
      } catch (e) {
        if (!e.refusal) throw e;
        clear('Not fitted: ' + e.message); $('dtaphm-status').classList.add('dtaphm-refused');
      }
    }
    $('dtaphm-run').addEventListener('click', run);
    $('dtaphm-csv').addEventListener('click', () => {
      if (!current) return;
      const blob = new Blob([toCSV(current)], { type: 'text/csv' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'dta-lehmann-model.csv';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    for (const type of ['input', 'change']) document.addEventListener(type, (e) => {
      const t = e.target; if (!t || !t.closest) return;
      if (t.id === 'f-data' || (t.closest('#alm-phmpanel') && t.id !== 'dtaphm-run')) { if (current || $('dtaphm-status').classList.contains('dtaphm-refused')) clear(); }
    }, true);
    const host = document.querySelector('.preview-wrap');
    if (host && typeof MutationObserver === 'function') new MutationObserver(() => { if (current) clear(); }).observe(host, { childList: true, subtree: true });
    api.last = () => current;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
