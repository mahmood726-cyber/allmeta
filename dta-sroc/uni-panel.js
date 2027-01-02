/* dta-sroc/uni-panel.js -- univariate pooling of the diagnostic odds ratio and the likelihood ratios, the analysis
 * mada::madauni() offers (type = "DOR", "posLR", "negLR"; method = "DSL" or "MH"), beside the bivariate model.
 *
 * Per study (after madad()'s continuity correction): TP, FN (diseased), FP, TN (not diseased)
 *   DOR   = TP*TN / (FP*FN)               se(ln) = sqrt(1/TP + 1/TN + 1/FN + 1/FP)
 *   posLR = sens / (1 - spec)             se(ln) = sqrt(1/TP + 1/FP - 1/(TP+FN) - 1/(FP+TN))
 *   negLR = (1 - sens) / spec             se(ln) = sqrt(1/TN + 1/FN - 1/(TP+FN) - 1/(FP+TN))
 * DSL: DerSimonian-Laird random-effects pooling of the logs: the estimate, its SE and tau^2 are those of
 *      madauni(method = "DSL") and of metafor::rma(method = "DL").
 * MH:  Mantel-Haenszel pooling of the corrected tables, as metafor::rma.mh(correct = FALSE) on those tables:
 *      odds ratio with the Robins-Breslow-Greenland variance; the likelihood ratios are risk ratios (positive test
 *      among diseased against not diseased, negative test likewise) with the Greenland-Robins variance.
 *      When a correction was applied, result.uncorrected holds the same estimators on the counts as entered
 *      (Mantel-Haenszel needs no correction), shown under the table.
 *
 * Where this differs from mada 0.5.12 on purpose (each difference is reproduced in result.mada so it can be seen):
 *   - Heterogeneity. mada prints Cochran's Q and I^2 computed with the random-effects weights 1/(se^2 + tau^2),
 *     which is not Cochran's Q (it is about k - 1 whenever tau^2 > 0). Here Q uses 1/se^2 and I^2 = (Q - df)/Q.
 *   - tau^2 interval. mada solves sum((y - mu)^2 / (se^2 + tau2_hat + t)) = chi-square quantile for t, i.e. it adds
 *     the estimate twice. Here it is the Q-profile interval (Viechtbauer 2007), as metafor::confint().
 *   - MH. mada takes the weights from the uncorrected counts but the ratios from the corrected ones, and its
 *     variance formulas use R's F (= FALSE = 0) where a sum FF was meant (DOR) and false-negative where
 *     false-positive counts belong (likelihood ratios). Here: the standard estimators on the corrected tables.
 */
(function (root) {
  'use strict';
  const TYPES = ['DOR', 'posLR', 'negLR'], METHODS = ['DSL', 'MH'], CONTROLS = ['all', 'single', 'none'];
  function fail(msg) { const e = new Error(msg); e.refusal = true; throw e; }

  // ---- distributions ----------------------------------------------------------------------------------------
  function lgamma(x) {
    const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
      12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
    x -= 1; let a = c[0]; const t = x + g + 0.5;
    for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // upper tail of the chi-square distribution: regularised upper incomplete gamma Q(df/2, x/2)
  function pchisqUpper(x, df) {
    if (!(x > 0)) return 1;
    const a = df / 2, z = x / 2;
    if (z < a + 1) {
      let sum = 1 / a, term = sum;
      for (let n = 1; n < 100000; n++) { term *= z / (a + n); sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-17) break; }
      return Math.max(0, 1 - sum * Math.exp(-z + a * Math.log(z) - lgamma(a)));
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
  // chi-square quantile with upper-tail probability p (bisection on the monotone tail)
  function qchisqUpper(p, df) {
    let lo = 0, hi = Math.max(1, df);
    while (pchisqUpper(hi, df) > p) hi *= 2;
    for (let i = 0; i < 300; i++) { const m = lo + (hi - lo) / 2; if (m === lo || m === hi) break; if (pchisqUpper(m, df) > p) lo = m; else hi = m; }
    return lo + (hi - lo) / 2;
  }
  // standard normal quantile (Acklam's rational approximation, then two Newton steps on erfc: full double accuracy)
  function erfc(x) {
    const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
    const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 +
      t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? r : 2 - r;
  }
  function pnormUpper(z) {
    // erfc by continued fraction for |z| > 2.5, series otherwise: relative accuracy ~1e-15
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
    for (let i = 0; i < 3; i++) { const e = (1 - pnormUpper(x)) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2); x = x - u / (1 + x * u / 2); }
    return x;
  }
  void erfc;

  /** corrected(studies, correction, control): madad()'s continuity correction. Returns [{TP, FN, FP, TN}]. */
  function corrected(studies, correction, control) {
    const anyZero = studies.some((s) => s.TP === 0 || s.FN === 0 || s.FP === 0 || s.TN === 0);
    return studies.map((s) => {
      const z = s.TP === 0 || s.FN === 0 || s.FP === 0 || s.TN === 0;
      const add = control === 'all' ? (anyZero ? correction : 0) : control === 'single' ? (z ? correction : 0) : 0;
      return { TP: s.TP + add, FN: s.FN + add, FP: s.FP + add, TN: s.TN + add };
    });
  }
  function perStudy(c, type) {
    const nop = c.TP + c.FN, non = c.FP + c.TN, sens = c.TP / nop, fpr = c.FP / non;
    if (type === 'DOR') return { theta: (sens / fpr) / ((1 - sens) / (1 - fpr)), se: Math.sqrt(1 / c.TP + 1 / c.TN + 1 / c.FN + 1 / c.FP) };
    if (type === 'posLR') return { theta: sens / fpr, se: Math.sqrt(1 / c.TP + 1 / c.FP - 1 / nop - 1 / non) };
    return { theta: (1 - sens) / (1 - fpr), se: Math.sqrt(1 / c.TN + 1 / c.FN - 1 / nop - 1 / non) };
  }
  const sum = (a) => { let s = 0, c = 0; for (const v of a) { const y = v - c, t = s + y; c = (t - s) - y; s = t; } return s; };

  // Q-profile interval for tau^2 (Viechtbauer 2007): Q(t) = sum (y - mu(t))^2 / (v + t), decreasing in t.
  function qProfile(y, v, level) {
    const k = y.length, Qgen = (t) => { const w = v.map((x) => 1 / (x + t)), sw = sum(w), mu = sum(w.map((x, i) => x * y[i])) / sw; return sum(w.map((x, i) => x * (y[i] - mu) * (y[i] - mu))); };
    const solve = (target) => {
      if (Qgen(0) <= target) return 0;
      let lo = 0, hi = Math.max(1e-8, sum(v) / k);
      while (Qgen(hi) > target) { lo = hi; hi *= 2; if (!Number.isFinite(hi)) return Infinity; }
      for (let i = 0; i < 400; i++) { const m = lo + (hi - lo) / 2; if (m === lo || m === hi) break; if (Qgen(m) > target) lo = m; else hi = m; }
      return lo + (hi - lo) / 2;
    };
    const a = (1 - level) / 2;
    return { lower: solve(qchisqUpper(a, k - 1)), upper: solve(qchisqUpper(1 - a, k - 1)) };
  }

  /**
   * pool(studies, { type, method, correction = 0.5, control = 'all', level = 0.95 })
   * studies: [{ TP, FP, FN, TN }] (counts). Returns the pooled log ratio with SE and interval, heterogeneity, the
   * per-study values, and result.mada: the numbers mada 0.5.12 prints for the same call.
   */
  function pool(studies, opts) {
    opts = opts || {};
    const type = opts.type || 'DOR', method = opts.method || 'DSL', control = opts.control || 'all';
    const correction = opts.correction === undefined ? 0.5 : opts.correction, level = opts.level === undefined ? 0.95 : opts.level;
    if (!TYPES.includes(type)) fail('Unknown measure ' + type + '.');
    if (!METHODS.includes(method)) fail('Unknown method ' + method + '.');
    if (!CONTROLS.includes(control)) fail('Unknown continuity-correction rule ' + control + '.');
    if (!(correction >= 0) || !Number.isFinite(correction)) fail('The continuity correction must be a number, 0 or larger.');
    if (!(level > 0 && level < 1)) fail('The confidence level must be between 0 and 1.');
    const k = studies.length;
    if (k < 2) fail('Pooling needs at least 2 studies.');
    studies.forEach((s, i) => { for (const f of ['TP', 'FP', 'FN', 'TN']) if (!(s[f] >= 0) || !Number.isFinite(s[f])) fail('Study ' + (i + 1) + ': ' + f + ' must be a count (0 or larger).'); });
    const cells = corrected(studies, correction, control);
    const ps = cells.map((c) => perStudy(c, type));
    ps.forEach((p, i) => { if (!(p.theta > 0) || !Number.isFinite(p.theta) || !(p.se > 0) || !Number.isFinite(p.se)) fail('Study ' + (i + 1) + ': the ' + type + ' or its standard error is not finite (a zero cell without continuity correction, or an empty group). Choose a continuity correction or remove the study.'); });
    const y = ps.map((p) => Math.log(p.theta)), v = ps.map((p) => p.se * p.se), z = qnorm(1 - (1 - level) / 2);
    const wf = v.map((x) => 1 / x), swf = sum(wf);
    const out = { type, method, k, level, correction, control, correctedStudies: cells.filter((c, i) => c.TP !== studies[i].TP).length,
      studies: ps.map((p, i) => ({ theta: p.theta, ln: y[i], se: p.se, lower: Math.exp(y[i] - z * p.se), upper: Math.exp(y[i] + z * p.se) })) };
    if (method === 'DSL') {
      const muF = sum(wf.map((w, i) => w * y[i])) / swf, Q = sum(wf.map((w, i) => w * (y[i] - muF) * (y[i] - muF)));
      const tau2 = Q < k - 1 ? 0 : (function (dlScale) { return (wf).length < 2 || !(dlScale > 0) ? 0 : (Q - k + 1) / dlScale; })(/* dl-scale:f8670b86de */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(wf, swf));
      const wr = v.map((x) => 1 / (x + tau2)), swr = sum(wr), est = sum(wr.map((w, i) => w * y[i])) / swr, vr = 1 / swr;
      let prefix = 0, cross = 0;
      for (const w of wf) { cross += w * prefix; prefix += w; }
      const ci = qProfile(y, v, level), vt = (k - 1) / (2 * (cross / swf));
      Object.assign(out, { estimate: est, se: Math.sqrt(vr), tau2, tau: Math.sqrt(tau2), tau2_lower: ci.lower, tau2_upper: ci.upper,
        Q, Qdf: k - 1, Qp: pchisqUpper(Q, k - 1), I2: Q > 0 ? Math.max(0, 100 * (Q - (k - 1)) / Q) : 0,
        I2_lower: 100 * ci.lower / (ci.lower + vt), I2_upper: 100 * ci.upper / (ci.upper + vt), weights: wr.map((w) => 100 * w / swr) });
      // mada 0.5.12: Q with the random-effects weights; tau^2 interval with tau2_hat added twice
      const Qm = sum(wr.map((w, i) => w * (y[i] - est) * (y[i] - est)));
      const QmAt = (t) => sum(y.map((yi, i) => (yi - est) * (yi - est) / (1 / wr[i] + t)));
      const root = (target) => { if (QmAt(0) < target) return 0; let lo = 0, hi = 1e4; if (QmAt(hi) > target) return NaN;
        for (let i = 0; i < 400; i++) { const m = lo + (hi - lo) / 2; if (m === lo || m === hi) break; if (QmAt(m) > target) lo = m; else hi = m; } return lo + (hi - lo) / 2; };
      out.mada = { coef: est, vcov: vr, tau_sq: tau2, Q: Qm, Qp: pchisqUpper(Qm, k - 1), Isq: Qm > 0 ? Math.max(0, 100 * (Qm - (k - 1)) / Qm) : 0,
        tau_sq_lower: root(qchisqUpper((1 - level) / 2, k - 1)), tau_sq_upper: root(qchisqUpper(1 - (1 - level) / 2, k - 1)) };
    } else {
      // 2x2 table per study with exposure = disease status: a, b in the diseased; c, d in the not diseased.
      const mh = (cc) => {
        const tab = cc.map((c) => (type === 'negLR' ? { a: c.FN, b: c.TP, c: c.TN, d: c.FP } : { a: c.TP, b: c.FN, c: c.FP, d: c.TN })), N = cc.map((c) => c.TP + c.FN + c.FP + c.TN);
        if (type === 'DOR') {
          const R = tab.map((t, i) => t.a * t.d / N[i]), S = tab.map((t, i) => t.b * t.c / N[i]);
          const P = tab.map((t, i) => (t.a + t.d) / N[i]), Qq = tab.map((t, i) => (t.b + t.c) / N[i]), sR = sum(R), sS = sum(S);
          return { est: Math.log(sR / sS), vv: sum(P.map((p, i) => p * R[i])) / (2 * sR * sR) + sum(P.map((p, i) => p * S[i] + Qq[i] * R[i])) / (2 * sR * sS) + sum(Qq.map((q, i) => q * S[i])) / (2 * sS * sS) };
        }
        const n1 = tab.map((t) => t.a + t.b), n2 = tab.map((t) => t.c + t.d);
        const R = sum(tab.map((t, i) => t.a * n2[i] / N[i])), S = sum(tab.map((t, i) => t.c * n1[i] / N[i]));
        return { est: Math.log(R / S), vv: sum(tab.map((t, i) => (n1[i] * n2[i] * (t.a + t.c) - t.a * t.c * N[i]) / (N[i] * N[i]))) / (R * S) };
      };
      const { est, vv } = mh(cells);
      // The Mantel-Haenszel estimator needs no continuity correction: zero cells enter its sums as they are. The
      // table keeps the estimate on the corrected tables (the per-study values and Q need them); when a correction
      // was applied, the estimate on the counts as entered is given beside it (metafor::rma.mh on the raw counts).
      out.uncorrected = null;
      if (out.correctedStudies > 0) {
        const raw = mh(studies);
        if (Number.isFinite(raw.est) && raw.vv > 0 && Number.isFinite(raw.vv)) { const rs = Math.sqrt(raw.vv);
          out.uncorrected = { estimate: raw.est, se: rs, ratio: Math.exp(raw.est), ratio_lower: Math.exp(raw.est - z * rs), ratio_upper: Math.exp(raw.est + z * rs) }; }
      }
      if (!Number.isFinite(est) || !(vv > 0)) fail('The Mantel-Haenszel ' + type + ' cannot be computed (no events in one direction across all studies).');
      const Q = sum(wf.map((w, i) => w * (y[i] - est) * (y[i] - est)));
      Object.assign(out, { estimate: est, se: Math.sqrt(vv), tau2: null, Q, Qdf: k - 1, Qp: pchisqUpper(Q, k - 1), I2: Q > 0 ? Math.max(0, 100 * (Q - (k - 1)) / Q) : 0 });
      // mada 0.5.12: weights and variance terms from the uncorrected counts, ratios from the corrected ones
      const o = studies, tot = o.map((s) => s.TP + s.FN + s.FP + s.TN), nop = o.map((s) => s.TP + s.FN), non = o.map((s) => s.FP + s.TN);
      const wm = o.map((s, i) => (type === 'DOR' ? s.FP * s.FN : type === 'posLR' ? s.FP * nop[i] : s.TN * nop[i]) / tot[i]);
      const swm = sum(wm), coef = Math.log(sum(wm.map((w, i) => w * ps[i].theta)) / swm);
      const bar = sum(wm.map((w, i) => w * ps[i].theta)) / swm, Qm = sum(wm.map((w, i) => w * (ps[i].theta - bar) * (ps[i].theta - bar)));
      const P = sum(o.map((s, i) => (nop[i] * non[i] * (s.TP + s.FP) - s.TP * s.FP * tot[i]) / (tot[i] * tot[i])));
      const U = sum(o.map((s, i) => s.TP * non[i] / tot[i])), V = sum(o.map((s, i) => s.FN * nop[i] / tot[i]));
      const Up = sum(o.map((s, i) => s.FP * non[i] / tot[i])), Vp = sum(o.map((s, i) => s.TN * nop[i] / tot[i]));
      const R = sum(o.map((s, i) => s.TP * s.TN / tot[i])), S = sum(o.map((s, i) => s.FP * s.FN / tot[i]));
      const E = sum(o.map((s, i) => (s.TP + s.TN) * s.TP * s.TN / (tot[i] * tot[i]))), G = sum(o.map((s, i) => (s.FP + s.FN) * s.TP * s.TN / (tot[i] * tot[i])));
      const H = sum(o.map((s, i) => (s.FP + s.FN) * s.FP * s.FN / (tot[i] * tot[i])));
      out.mada = { coef, vcov: type === 'DOR' ? 0.5 * (E / (R * R) + (0 + G) / (R * S) + H / (S * S)) : type === 'posLR' ? P / (U * V) : P / (Up * Vp), Q: Qm, Qp: pchisqUpper(Qm, k - 1) };
    }
    out.lower = out.estimate - z * out.se; out.upper = out.estimate + z * out.se;
    out.ratio = Math.exp(out.estimate); out.ratio_lower = Math.exp(out.lower); out.ratio_upper = Math.exp(out.upper);
    out.z = out.estimate / out.se; out.p = 2 * pnormUpper(Math.abs(out.z));
    return out;
  }

  /** all three measures for one method */
  function poolAll(studies, opts) { return TYPES.map((type) => pool(studies, Object.assign({}, opts, { type }))); }

  // ---- R script and CSV -----------------------------------------------------------------------------------
  function rScript(studies, opts) {
    const col = (f) => 'c(' + studies.map((s) => s[f]).join(', ') + ')';
    const L = ['library(mada); library(metafor)', 'd <- data.frame(TP = ' + col('TP') + ',', '                FN = ' + col('FN') + ',', '                FP = ' + col('FP') + ',', '                TN = ' + col('TN') + ')',
      '# continuity correction as mada::madad(correction = ' + opts.correction + ', correction.control = "' + opts.control + '")',
      opts.control === 'all' ? 'add <- if (any(d == 0)) ' + opts.correction + ' else 0' : opts.control === 'single' ? 'add <- ifelse(rowSums(d == 0) > 0, ' + opts.correction + ', 0)' : 'add <- 0',
      'dc <- d + add'];
    if (opts.method === 'DSL') {
      L.push('# DerSimonian-Laird pooling; estimate, SE and tau^2 as mada::madauni(d, type = , method = "DSL")',
        'dor <- rma(yi, vi, data = escalc("OR", ai = TP, bi = FN, ci = FP, di = TN, data = dc), method = "DL", level = ' + 100 * opts.level + ')',
        'plr <- rma(yi, vi, data = escalc("RR", ai = TP, bi = FN, ci = FP, di = TN, data = dc), method = "DL", level = ' + 100 * opts.level + ')',
        'nlr <- rma(yi, vi, data = escalc("RR", ai = FN, bi = TP, ci = TN, di = FP, data = dc), method = "DL", level = ' + 100 * opts.level + ')',
        'for (m in list(dor, plr, nlr)) { print(predict(m, transf = exp)); print(m); print(confint(m)) }');
    } else {
      L.push('# Mantel-Haenszel pooling of the corrected tables',
        'dor <- rma.mh(ai = TP, bi = FN, ci = FP, di = TN, data = dc, measure = "OR", correct = FALSE, level = ' + 100 * opts.level + ')',
        'plr <- rma.mh(ai = TP, bi = FN, ci = FP, di = TN, data = dc, measure = "RR", correct = FALSE, level = ' + 100 * opts.level + ')',
        'nlr <- rma.mh(ai = FN, bi = TP, ci = TN, di = FP, data = dc, measure = "RR", correct = FALSE, level = ' + 100 * opts.level + ')',
        'for (m in list(dor, plr, nlr)) print(m)');
    }
    L.push('# mada itself (see the note on the page for where its output differs)',
      'for (ty in c("DOR", "posLR", "negLR")) print(summary(madauni(d, type = ty, method = "' + opts.method + '", correction = ' + opts.correction + ', correction.control = "' + opts.control + '"), level = ' + opts.level + '))');
    return L.join('\n');
  }
  function toCSV(results) {
    const num = (v) => (v === null || v === undefined ? 'NA' : Number.isFinite(v) ? String(v) : 'NA');
    const rows = [['measure', 'method', 'k', 'estimate', 'ci_lower', 'ci_upper', 'ln_estimate', 'se_ln', 'z', 'p', 'tau2', 'tau2_lower', 'tau2_upper', 'Q', 'Q_df', 'Q_p', 'I2_percent', 'continuity_correction', 'correction_rule', 'level']];
    for (const r of results) rows.push([r.type, r.method, r.k, num(r.ratio), num(r.ratio_lower), num(r.ratio_upper), num(r.estimate), num(r.se), num(r.z), num(r.p), num(r.tau2), num(r.tau2_lower), num(r.tau2_upper),
      num(r.Q), r.Qdf, num(r.Qp), num(r.I2), r.correction, r.control, r.level]);
    return rows.map((r) => r.join(',')).join('\n') + '\n';
  }

  const api = { TYPES, METHODS, CONTROLS, pool, poolAll, corrected, rScript, toCSV, _qnorm: qnorm, _pchisqUpper: pchisqUpper, _qchisqUpper: qchisqUpper, _pnormUpper: pnormUpper };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AlmDtaUni = api;

  // ---- Panel ------------------------------------------------------------------------------------------------
  if (typeof document === 'undefined') return;
  function init() {
    const mount = document.getElementById('alm-unipanel');
    if (!mount || mount.dataset.ready) return;
    mount.dataset.ready = '1';
    mount.innerHTML =
      '<h2 id="dtauni-title">Pooled diagnostic odds ratio and likelihood ratios (mada <code>madauni</code>)</h2>' +
      '<p>Pools each measure on its own across the studies entered above: the diagnostic odds ratio (DOR), the positive likelihood ratio (LR+) and the negative likelihood ratio (LR−). ' +
      'This is the univariate analysis of <code>mada::madauni</code>; the bivariate results above do not change. The bivariate model remains the recommended summary of sensitivity and specificity.</p>' +
      '<div class="dtauni-row"><label for="dtauni-method">Method</label> <select id="dtauni-method">' +
      '<option value="DSL">DerSimonian–Laird random effects (DSL)</option><option value="MH">Mantel–Haenszel common effect (MH)</option></select> ' +
      '<label for="dtauni-control">Continuity correction</label> <select id="dtauni-control">' +
      '<option value="all">add to every study if any study has a zero cell (mada default)</option><option value="single">add only to studies with a zero cell</option><option value="none">none</option></select> ' +
      '<label for="dtauni-corr">Amount</label> <input type="number" id="dtauni-corr" min="0" step="0.1" value="0.5"> ' +
      '<label for="dtauni-level">Confidence level</label> <input type="number" id="dtauni-level" min="0.5" max="0.999" step="0.01" value="0.95"></div>' +
      '<div><button type="button" id="dtauni-run">Pool</button> <button type="button" id="dtauni-csv" disabled>Download CSV</button></div>' +
      '<p id="dtauni-status" role="status" aria-live="polite">Not pooled for the current input.</p>' +
      '<div id="dtauni-out"></div>';
    const $ = (id) => document.getElementById(id);
    let current = null;
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmt = (v, d) => (v === null || v === undefined || !Number.isFinite(v)) ? 'NA' : v.toFixed(d === undefined ? 3 : d);
    const fp = (v) => (Number.isFinite(v) ? (v < 1e-4 ? '< 0.0001' : v.toFixed(4)) : 'NA');
    const NAMES = { DOR: 'Diagnostic odds ratio', posLR: 'Positive likelihood ratio (LR+)', negLR: 'Negative likelihood ratio (LR−)' };
    function clear(msg) {
      current = null; $('dtauni-out').innerHTML = ''; $('dtauni-csv').disabled = true;
      $('dtauni-status').textContent = msg || 'Not pooled for the current input.'; $('dtauni-status').classList.remove('dtauni-refused');
    }
    function run() {
      clear();
      try {
        const res = typeof window.__almResults === 'function' ? window.__almResults() : null;
        const studies = res && Array.isArray(res.rows) ? res.rows.map((s) => ({ TP: s.TP, FP: s.FP, FN: s.FN, TN: s.TN })) : [];
        if (studies.length < 2) fail('Enter at least 2 studies above (label, TP, FP, FN, TN) and press Run analysis.');
        const opts = { method: $('dtauni-method').value, control: $('dtauni-control').value, correction: Number($('dtauni-corr').value), level: Number($('dtauni-level').value) };
        if ($('dtauni-corr').value.trim() === '') fail('The continuity correction must be a number, 0 or larger.');
        const results = poolAll(studies, opts);
        current = { results, studies, opts };
        render(current);
        $('dtauni-csv').disabled = false;
        $('dtauni-status').textContent = 'Pooled ' + results[0].k + ' studies by ' + (opts.method === 'DSL' ? 'DerSimonian–Laird' : 'Mantel–Haenszel') + '.';
      } catch (e) {
        if (!e.refusal) throw e;
        clear('Not pooled: ' + e.message); $('dtauni-status').classList.add('dtauni-refused');
      }
    }
    function render(c) {
      const r0 = c.results[0], pct = (100 * r0.level).toFixed(1).replace(/\.0$/, ''), dsl = r0.method === 'DSL';
      let h = '<table id="dtauni-table"><caption>Pooled estimates, ' + r0.k + ' studies' + (r0.correctedStudies ? '; ' + r0.correction + ' added to every cell of ' + r0.correctedStudies + ' stud' + (r0.correctedStudies === 1 ? 'y' : 'ies') : '; no continuity correction applied') +
        '</caption><thead><tr><th scope="col">Measure</th><th scope="col">Estimate</th><th scope="col">' + pct + '% CI</th><th scope="col">ln estimate (SE)</th>' +
        (dsl ? '<th scope="col">τ² (' + pct + '% CI)</th>' : '') + '<th scope="col">Q (df), p</th><th scope="col">I²' + (dsl ? ' (' + pct + '% CI)' : '') + '</th></tr></thead><tbody>';
      for (const r of c.results) {
        h += '<tr data-type="' + r.type + '"><th scope="row">' + esc(NAMES[r.type]) + '</th><td>' + fmt(r.ratio) + '</td><td>' + fmt(r.ratio_lower) + ' to ' + fmt(r.ratio_upper) + '</td><td>' + fmt(r.estimate, 4) + ' (' + fmt(r.se, 4) + ')</td>' +
          (dsl ? '<td>' + fmt(r.tau2, 4) + ' (' + fmt(r.tau2_lower, 4) + ' to ' + fmt(r.tau2_upper, 4) + ')</td>' : '') +
          '<td>' + fmt(r.Q, 2) + ' (' + r.Qdf + '), ' + fp(r.Qp) + '</td><td>' + fmt(r.I2, 1) + '%' + (dsl ? ' (' + fmt(r.I2_lower, 1) + '% to ' + fmt(r.I2_upper, 1) + '%)' : '') + '</td></tr>';
      }
      h += '</tbody></table>';
      if (!dsl && c.results.some((r) => r.uncorrected)) {
        const SHORT = { DOR: 'DOR', posLR: 'LR+', negLR: 'LR−' };
        h += '<p id="dtauni-mhraw">Mantel–Haenszel pooling does not need a continuity correction: zero cells enter its sums as they are. The table above pools the corrected tables (' + r0.correction + ' added to every cell of ' + r0.correctedStudies + ' stud' + (r0.correctedStudies === 1 ? 'y' : 'ies') +
          '), which the per-study values and Q need. On the counts as entered the Mantel–Haenszel estimates are: ' +
          c.results.filter((r) => r.uncorrected).map((r) => SHORT[r.type] + ' ' + fmt(r.uncorrected.ratio) + ' (' + fmt(r.uncorrected.ratio_lower) + ' to ' + fmt(r.uncorrected.ratio_upper) + ')').join('; ') +
          ' (' + pct + '% intervals; as <code>metafor::rma.mh</code> on the uncorrected counts).</p>';
      }
      if (dsl && c.results.some((r) => r.tau2 < r.tau2_lower || r.tau2 > r.tau2_upper)) h += '<p id="dtauni-qpnote">A DerSimonian–Laird τ² can lie outside its Q-profile interval: the two come from different equations. Both are shown as metafor reports them.</p>';
      const m = c.results.map((r) => r.mada);
      h += '<details id="dtauni-mada"><summary>Where these numbers differ from mada\'s own output</summary>' +
        (dsl ? '<p>The pooled estimates, their standard errors and τ² are the same as <code>madauni(method = "DSL")</code>. Two things are not: ' +
          'mada computes Cochran\'s Q and I² with the random-effects weights (it prints Q = ' + m.map((x) => fmt(x.Q, 2)).join(', ') + ' and I² = ' + m.map((x) => fmt(x.Isq, 1) + '%').join(', ') +
          ' for DOR, LR+, LR−), which understates heterogeneity; and its interval for τ² adds the estimate twice (it prints ' + m.map((x) => fmt(x.tau_sq_lower, 4) + ' to ' + fmt(x.tau_sq_upper, 4)).join('; ') +
          '). The table shows Cochran\'s Q with inverse-variance weights and the Q-profile interval, as <code>metafor::rma(method = "DL")</code> and <code>confint()</code>.</p>'
          : '<p>mada\'s Mantel–Haenszel code takes the weights from the uncorrected counts but the ratios from the corrected ones, and its variance formulas contain slips (a missing term for the DOR, false-negative instead of false-positive counts for the likelihood ratios). ' +
          'It prints ln estimates ' + m.map((x) => fmt(x.coef, 4)).join(', ') + ' with variances ' + m.map((x) => (Number.isFinite(x.vcov) ? x.vcov.toPrecision(4) : 'NA')).join(', ') + ' for DOR, LR+, LR−. ' +
          'The table shows the standard Mantel–Haenszel estimators (Robins–Breslow–Greenland and Greenland–Robins variances) on the corrected tables, as <code>metafor::rma.mh</code>.' +
          (c.results[0].correctedStudies ? '' : ' Without zero cells the pooled estimates agree with mada; the variances do not.') + '</p>') +
        '</details>';
      h += '<details><summary>R script</summary><pre id="dtauni-r">' + esc(rScript(c.studies, c.opts)) + '</pre></details>';
      $('dtauni-out').innerHTML = h;
    }
    $('dtauni-run').addEventListener('click', run);
    $('dtauni-csv').addEventListener('click', () => {
      if (!current) return;
      const blob = new Blob([toCSV(current.results)], { type: 'text/csv' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'dta-univariate-pooling.csv';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    for (const type of ['input', 'change']) document.addEventListener(type, (e) => {
      const t = e.target; if (!t || !t.closest) return;
      if (t.id === 'f-data' || (t.closest('#alm-unipanel') && t.id !== 'dtauni-run')) { if (current || $('dtauni-status').classList.contains('dtauni-refused')) clear(); }
    }, true);
    // any re-analysis of the page (example, import, undo, restore) invalidates the pooled table
    const host = document.querySelector('.preview-wrap');
    if (host && typeof MutationObserver === 'function') new MutationObserver(() => { if (current) clear(); }).observe(host, { childList: true, subtree: true });
    api.last = () => current;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
