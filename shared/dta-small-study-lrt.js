/* Nonomiya & Nishida, arXiv:2609.38297v2, Sections 2 and B.
 * Common-shape binomial HSROC size regression. Pure synchronous functions;
 * no data fetching or page integration. Inputs are {tp,fn,fp,tn} integer counts.
 * Parameters: [muSensitivity, slopeSensitivity, muFPR, slopeFPR,
 *              logSdSensitivity, logSdFPR, FisherZCorrelation]. Slopes per 1/sqrt(ESS).
 * Accuracy null: slopeSensitivity = shape * slopeFPR, shape = sdSensitivity/sdFPR.
 * LRT reference is t(k-2) for sqrt(D), NOT a Wald test or HKSJ interval.
 * Adaptive 9/15-point quadrature; deterministic bounded BFGS/Newton optimization.
 * Throws descriptive errors for invalid inputs, failed convergence/information,
 * boundary optima and materially negative likelihood ratios. See RESULTS.md.
 */
(function (root) {
  'use strict';
  const EPS = 1e-12;
  function fail(message) { throw new Error('DTA small-study LRT: ' + message); }
  function finite(x, name) { if (typeof x !== 'number' || !Number.isFinite(x)) fail(name + ' must be finite.'); return x; }
  function count(x, name) { finite(x, name); if (!Number.isSafeInteger(x) || x < 0 || x > 1e7) fail(name + ' must be an integer in [0, 10000000].'); return x; }
  function logit(p) { finite(p, 'Probability'); if (p < 0 || p > 1) fail('Probability must be in [0,1].'); p = Math.max(EPS, Math.min(1 - EPS, p)); return Math.log(p) - Math.log1p(-p); }
  function fisherZ(r) { finite(r, 'Correlation'); if (Math.abs(r) > 1) fail('Correlation must be in [-1,1].'); return Math.atanh(Math.max(-1 + EPS, Math.min(1 - EPS, r))); }
  function expit(x) { return x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)); }
  function softplus(x) { return Math.max(0, x) + Math.log1p(Math.exp(-Math.abs(x))); }
  function lgamma(x) {
    let s = 0;
    while (x < 10) { s -= Math.log(x); x++; }
    const r = 1 / x, r2 = r * r;
    return s + (x - 0.5) * Math.log(x) - x + 0.9189385332046727 + r * (1 / 12 - r2 * (1 / 360 - r2 * (1 / 1260 - r2 * (1 / 1680 - r2 / 1188))));
  }
  function betaFraction(a, b, x) {
    const tiny = 1e-300;
    let c = 1, d = 1 - (a + b) * x / (a + 1);
    if (Math.abs(d) < tiny) d = tiny;
    d = 1 / d; let h = d;
    for (let m = 1; m <= 1000; m++) {
      for (const aa of [m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)), -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))]) {
        d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny;
        c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny;
        d = 1 / d; h *= d * c;
      }
      if (Math.abs(d * c - 1) < 3e-14) return h;
    }
    fail('Incomplete beta iteration did not converge.');
  }
  function ibeta(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log1p(-x));
    return x < (a + 1) / (a + b + 2) ? bt * betaFraction(a, b, x) / a : 1 - bt * betaFraction(b, a, 1 - x) / b;
  }
  function tTwoSided(t, df) {
    finite(t, 't statistic'); finite(df, 'Degrees of freedom'); if (df <= 0) fail('Degrees of freedom must be positive.');
    return ibeta(df / 2, 0.5, 1 / (1 + (Math.abs(t) / Math.sqrt(df)) ** 2));
  }
  function criticalT(df) { let lo = 0, hi = 1; while (tTwoSided(hi, df) > 0.05) hi *= 2; for (let i = 0; i < 70; i++) { const m = (lo + hi) / 2; if (tTwoSided(m, df) > 0.05) lo = m; else hi = m; } return (lo + hi) / 2; }
  function studyCount(k) { if (!Number.isSafeInteger(k) || k < 3) fail('At least 3 studies are required for the t(k-2) size-trend test.'); }
  function likelihoodRatio(fullLogLik, nullLogLik, k) {
    studyCount(k); finite(fullLogLik, 'Full log likelihood'); finite(nullLogLik, 'Null log likelihood');
    let statistic = 2 * (fullLogLik - nullLogLik);
    if (!Number.isFinite(statistic)) fail('Likelihood ratio exceeds numeric range.');
    if (statistic < -1e-6) fail('Constrained likelihood exceeds full likelihood; refit before inference.');
    statistic = Math.max(0, statistic);
    return { statistic, df: k - 2, p: tTwoSided(Math.sqrt(statistic), k - 2), reference: 'two-sided t(k-2) of sqrt(LR)' };
  }
  function trends(slopeSensitivity, slopeFPR, shape) {
    finite(slopeSensitivity, 'Sensitivity slope'); finite(slopeFPR, 'FPR slope'); finite(shape, 'Shape');
    if (shape <= 0) fail('Shape must be positive.');
    const r = Math.sqrt(shape), accuracy = slopeSensitivity / r - r * slopeFPR, threshold = (slopeSensitivity / r + r * slopeFPR) / 2;
    const out = { accuracy, threshold, logDOR: slopeSensitivity - slopeFPR,
      accuracyCoordinate: slopeSensitivity - shape * slopeFPR,
      thresholdPart: (shape - 1) * threshold / r, accuracyPart: (shape + 1) * accuracy / (2 * r) };
    if (!Object.values(out).every(Number.isFinite)) fail('Trend transformation exceeds numeric range.');
    return out;
  }
  function fromLatent(accuracy, threshold, shape) {
    finite(accuracy, 'Accuracy trend'); finite(threshold, 'Threshold trend'); finite(shape, 'Shape'); if (shape <= 0) fail('Shape must be positive.');
    const a = Math.sqrt(shape) * (threshold + accuracy / 2), b = (threshold - accuracy / 2) / Math.sqrt(shape);
    finite(a, 'Sensitivity slope'); finite(b, 'FPR slope'); return { slopeSensitivity: a, slopeFPR: b };
  }
  function shapeInterval(H, se, k) {
    finite(H, 'H'); finite(se, 'Shape H standard error'); studyCount(k);
    if (se <= 0) fail('Shape H standard error must be positive.');
    const t = criticalT(k - 2), result = { estimate: Math.exp(-H), lower: Math.exp(-H - t * se), upper: Math.exp(-H + t * se) };
    if (!Object.values(result).every(v => Number.isFinite(v) && v > 0)) fail('Shape interval exceeds numeric range.');
    return result;
  }
  function prepare(rows) {
    if (!Array.isArray(rows)) fail('Studies must be an array.'); studyCount(rows.length);
    const data = rows.map((r, i) => {
      if (!r || typeof r !== 'object') fail('Study ' + (i + 1) + ' must be a count table.');
      for (const key of ['tp', 'fn', 'fp', 'tn']) count(r[key], 'Study ' + (i + 1) + ' ' + key);
      const n1 = r.tp + r.fn, n0 = r.fp + r.tn;
      if (n1 === 0 || n0 === 0) fail('Study ' + (i + 1) + ' needs diseased and non-diseased participants.');
      const ess = 4 / (1 / n1 + 1 / n0);
      return { tp: r.tp, fn: r.fn, fp: r.fp, tn: r.tn, n1, n0, ess, s: 1 / Math.sqrt(ess),
        constant: lgamma(n1 + 1) - lgamma(r.tp + 1) - lgamma(r.fn + 1) + lgamma(n0 + 1) - lgamma(r.fp + 1) - lgamma(r.tn + 1) };
    });
    const mean = data.reduce((s, r) => s + r.s, 0) / data.length;
    const scale = Math.sqrt(data.reduce((s, r) => s + (r.s - mean) ** 2, 0) / data.length);
    if (!(scale > 1e-14)) fail('Study sizes have no variation; size trends are unidentified.');
    for (const r of data) { r.x = r.s - mean; r.z = r.x / scale; }
    return { data, mean, scale, k: data.length };
  }
  // Golub-Welsch standard-normal rule, computed by symmetric Jacobi rotations.
  function quadrature(n) {
    if (n !== 9 && n !== 15) fail('Quadrature order must be 9 or 15.');
    const A = Array.from({ length: n }, () => Array(n).fill(0)), V = identity(n);
    for (let i = 1; i < n; i++) A[i - 1][i] = A[i][i - 1] = Math.sqrt(i);
    for (let it = 0; it < 10000; it++) {
      let p = 0, q = 1;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.abs(A[i][j]) > Math.abs(A[p][q])) { p = i; q = j; }
      if (Math.abs(A[p][q]) < 1e-14) return A.map((r, i) => ({ x: r[i], w: V[0][i] ** 2 })).sort((a, b) => a.x - b.x);
      const angle = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(angle), s = Math.sin(angle);
      const ap = A[p][p], aq = A[q][q], off = A[p][q];
      A[p][p] = c * c * ap - 2 * s * c * off + s * s * aq; A[q][q] = s * s * ap + 2 * s * c * off + c * c * aq; A[p][q] = A[q][p] = 0;
      for (let i = 0; i < n; i++) {
        if (i !== p && i !== q) { const x = A[i][p], y = A[i][q]; A[i][p] = A[p][i] = c * x - s * y; A[i][q] = A[q][i] = s * x + c * y; }
        const x = V[i][p], y = V[i][q]; V[i][p] = c * x - s * y; V[i][q] = s * x + c * y;
      }
    }
    fail('Quadrature construction did not converge.');
  }
  function checkParameters(p) {
    if (!Array.isArray(p) || p.length !== 7 || !p.every(Number.isFinite)) fail('Expected seven finite bivariate parameters.');
    if (p[4] < -4 || p[4] > 3 || p[5] < -4 || p[5] > 3 || Math.abs(p[6]) > 4) fail('Parameters exceed paper bounds: log SD [-4,3], Fisher z [-4,4].');
  }
  function studyLogLik(d, ma, mb, p, rule) {
    const sa = Math.exp(p[4]), sb = Math.exp(p[5]), rho = Math.tanh(p[6]), den = 1 - rho * rho;
    const aa = 1 / (sa * sa * den), bb = 1 / (sb * sb * den), ab = -rho / (sa * sb * den);
    function kernel(a, b) { const u = a - ma, v = b - mb; return -d.tp * softplus(-a) - d.fn * softplus(a) - d.fp * softplus(-b) - d.tn * softplus(b) - (aa * u * u + 2 * ab * u * v + bb * v * v) / 2; }
    let a = ma, b = mb, h00, h11, det, converged = false;
    for (let i = 0; i < 80; i++) {
      const pa = expit(a), pb = expit(b), ga = d.tp - d.n1 * pa - aa * (a - ma) - ab * (b - mb), gb = d.fp - d.n0 * pb - ab * (a - ma) - bb * (b - mb);
      h00 = aa + d.n1 * pa * (1 - pa); h11 = bb + d.n0 * pb * (1 - pb); det = h00 * h11 - ab * ab;
      const da = (h11 * ga - ab * gb) / det, db = (h00 * gb - ab * ga) / det;
      if (Math.max(Math.abs(da), Math.abs(db)) < 1e-10) { converged = true; break; }
      let step = 1; const old = kernel(a, b);
      while (step > 1e-10 && kernel(a + step * da, b + step * db) < old - 1e-12) step /= 2;
      a += step * da; b += step * db;
    }
    if (!converged) fail('Adaptive quadrature mode did not converge.');
    const l00 = Math.sqrt(h11 / det), l10 = -ab / det / l00, l11 = Math.sqrt(1 / h11);
    const terms = [];
    for (const u of rule) for (const v of rule) terms.push(Math.log(u.w * v.w) + kernel(a + l00 * u.x, b + l10 * u.x + l11 * v.x) + (u.x * u.x + v.x * v.x) / 2);
    const peak = Math.max(...terms);
    return d.constant - p[4] - p[5] - Math.log(den) / 2 + Math.log(l00 * l11) + peak + Math.log(terms.reduce((s, x) => s + Math.exp(x - peak), 0));
  }
  function total(data, p, rule, standardized) { return data.reduce((s, d) => s + studyLogLik(d, p[0] + p[1] * (standardized ? d.z : d.x), p[2] + p[3] * (standardized ? d.z : d.x), p, rule), 0); }
  function logLikelihood(rows, parameters, order = 9) { const pb = prepare(rows); checkParameters(parameters); const ll = total(pb.data, parameters, quadrature(order), false); return finite(ll, 'Log likelihood'); }
  function identity(n) { return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j))); }
  function dot(a, b) { return a.reduce((s, v, i) => s + v * b[i], 0); }
  function multiply(A, x) { return A.map(r => dot(r, x)); }
  function inverseSPD(A) {
    const n = A.length, L = A.map(() => Array(n).fill(0));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let v = A[i][j]; for (let k = 0; k < j; k++) v -= L[i][k] * L[j][k];
      if (i === j) { if (!(v > 1e-12)) fail('Observed information/covariance is not positive definite.'); L[i][j] = Math.sqrt(v); } else L[i][j] = v / L[j][j];
    }
    const out = identity(n);
    for (let col = 0; col < n; col++) {
      const y = Array(n).fill(0), x = Array(n).fill(0);
      for (let i = 0; i < n; i++) { let v = +(i === col); for (let j = 0; j < i; j++) v -= L[i][j] * y[j]; y[i] = v / L[i][i]; }
      for (let i = n - 1; i >= 0; i--) { let v = y[i]; for (let j = i + 1; j < n; j++) v -= L[j][i] * x[j]; x[i] = v / L[i][i]; }
      for (let i = 0; i < n; i++) out[i][col] = x[i];
    }
    return out;
  }
  function gradient(f, x) { return x.map((v, i) => { const h = 1e-4 * Math.max(1, Math.abs(v)); const at = d => { const y = x.slice(); y[i] += d; return f(y); }; return (8 * (at(h / 2) - at(-h / 2)) - (at(h) - at(-h))) / (6 * h); }); }
  function hessian(f, x) {
    const H = identity(x.length), f0 = f(x), h = x.map(v => 3e-4 * Math.max(1, Math.abs(v)));
    const at = (i, a, j, b) => { const y = x.slice(); y[i] += a; if (j != null) y[j] += b; return f(y); };
    for (let i = 0; i < x.length; i++) for (let j = 0; j <= i; j++) {
      const raw = scale => i === j ? (at(i, h[i] * scale) - 2 * f0 + at(i, -h[i] * scale)) / (h[i] * scale) ** 2 :
        (at(i, h[i] * scale, j, h[j] * scale) - at(i, h[i] * scale, j, -h[j] * scale) - at(i, -h[i] * scale, j, h[j] * scale) + at(i, -h[i] * scale, j, -h[j] * scale)) / (4 * h[i] * h[j] * scale ** 2);
      H[i][j] = H[j][i] = (4 * raw(0.5) - raw(1)) / 3;
    }
    return H;
  }
  function optimize(f, start, bounds, maxIterations) {
    const project = x => x.map((v, i) => Math.max(bounds[i][0], Math.min(bounds[i][1], v)));
    let x = project(start), value = f(x), g = gradient(f, x), B = identity(x.length), iteration, rejectedModeTrials = 0;
    for (iteration = 0; iteration < maxIterations; iteration++) {
      const pg = g.map((v, i) => (x[i] <= bounds[i][0] && v > 0) || (x[i] >= bounds[i][1] && v < 0) ? 0 : v);
      if (Math.max(...pg.map(Math.abs)) < 1e-7) break;
      let direction = multiply(B, pg).map(v => -v);
      if (dot(direction, pg) >= 0) { B = identity(x.length); direction = pg.map(v => -v); }
      let step = 1, next, nv, delta, accepted = false;
      for (let j = 0; j < 45; j++) {
        next = project(x.map((v, i) => v + step * direction[i])); delta = next.map((v, i) => v - x[i]);
        try { nv = f(next); } catch (error) {
          if (error.message !== 'DTA small-study LRT: Adaptive quadrature mode did not converge.') throw error;
          // An unusable trial is not an accepted likelihood; shorten the search step.
          rejectedModeTrials++; nv = Infinity;
        }
        if (Number.isFinite(nv) && nv <= value + 1e-4 * dot(g, delta) + 1e-12) { accepted = true; break; }
        step /= 2;
      }
      if (!accepted) break;
      if (Math.max(...delta.map(Math.abs)) < 1e-12) break;
      const ng = gradient(f, next), y = ng.map((v, i) => v - g[i]), sy = dot(delta, y);
      if (sy > 1e-14) { const By = multiply(B, y), yBy = dot(y, By); B = B.map((row, i) => row.map((v, j) => v + (1 + yBy / sy) * delta[i] * delta[j] / sy - (delta[i] * By[j] + By[i] * delta[j]) / sy)); }
      else B = identity(x.length);
      x = next; g = ng; value = nv;
    }
    const residual = Math.max(...g.map((v, i) => (x[i] <= bounds[i][0] + 1e-9 && v > 0) || (x[i] >= bounds[i][1] - 1e-9 && v < 0) ? 0 : Math.abs(v)));
    return { x, value, iterations: iteration, gradient: residual, rejectedModeTrials, converged: residual < 2e-5 && iteration < maxIterations };
  }
  function deeks(rows) {
    const pb = prepare(rows), d = pb.data, sw = d.reduce((s, r) => s + r.ess, 0), mx = d.reduce((s, r) => s + r.ess * r.s, 0) / sw;
    const ys = d.map(r => Math.log((r.tp + 0.5) / (r.fn + 0.5)) - Math.log((r.fp + 0.5) / (r.tn + 0.5))), my = d.reduce((s, r, i) => s + r.ess * ys[i], 0) / sw;
    const xx = d.reduce((s, r) => s + r.ess * (r.s - mx) ** 2, 0), slope = d.reduce((s, r, i) => s + r.ess * (r.s - mx) * (ys[i] - my), 0) / xx;
    const intercept = my - slope * mx, variance = d.reduce((s, r, i) => s + r.ess * (ys[i] - intercept - slope * r.s) ** 2, 0) / (pb.k - 2) / xx;
    if (!(variance > 1e-24)) fail('Deeks residual variance is zero; t inference is undefined.');
    const se = Math.sqrt(variance); return { slope, intercept, se, p: tTwoSided(slope / se, pb.k - 2), df: pb.k - 2 };
  }
  function summarize(parameters, covariance, k) {
    checkParameters(parameters); studyCount(k);
    if (!Array.isArray(covariance) || covariance.length !== 7 || covariance.some((r, i) => !Array.isArray(r) || r.length !== 7 || r.some((v, j) => !Number.isFinite(v) || Math.abs(v - covariance[j]?.[i]) > 1e-8))) fail('Covariance must be a finite symmetric 7 by 7 matrix.');
    inverseSPD(covariance);
    const p = parameters, shape = Math.exp(p[4] - p[5]), r = Math.sqrt(shape), tr = trends(p[1], p[3], shape), critical = criticalT(k - 2);
    const interval = (estimate, g) => { const v = dot(g, multiply(covariance, g)); if (!(v > 0) || !Number.isFinite(v)) fail('Contrast variance must be finite and positive.'); const se = Math.sqrt(v); const result = { estimate, se, lower: estimate - critical * se, upper: estimate + critical * se }; if (!Object.values(result).every(Number.isFinite)) fail('Contrast interval exceeds numeric range.'); return result; };
    const accuracy = interval(tr.accuracy, [0, 1 / r, 0, -r, -tr.threshold, tr.threshold, 0]);
    const threshold = interval(tr.threshold, [0, 0.5 / r, 0, 0.5 * r, -tr.accuracy / 4, tr.accuracy / 4, 0]);
    const logDOR = interval(tr.logDOR, [0, 1, 0, -1, 0, 0, 0]); logDOR.p = tTwoSided(logDOR.estimate / logDOR.se, k - 2);
    const H = interval(p[5] - p[4], [0, 0, 0, 0, -1, 1, 0]);
    return { ...tr, accuracy, threshold, logDOR, H, shape: shapeInterval(H.estimate, H.se, k) };
  }
  function fit(rows, options = {}) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) fail('Options must be an object.');
    for (const key of Object.keys(options)) if (!['order', 'maxIterations'].includes(key)) fail('Unknown option: ' + key);
    const order = options.order ?? 9, limit = options.maxIterations ?? 250, pb = prepare(rows), rule = quadrature(order);
    if (!Number.isInteger(limit) || limit < 1 || limit > 2000) fail('maxIterations must be an integer in [1,2000].');
    for (const key of ['tp', 'fn', 'fp', 'tn']) if (pb.data.every(d => d[key] === 0)) fail('All ' + key + ' counts are zero: no finite unpenalized fit.');
    const regress = key => {
      const y = pb.data.map(d => key === 'a' ? Math.log((d.tp + 0.5) / (d.fn + 0.5)) : Math.log((d.fp + 0.5) / (d.tn + 0.5)));
      const mean = y.reduce((s, v) => s + v, 0) / pb.k, slope = dot(y, pb.data.map(d => d.z)) / pb.k;
      return [mean, slope, Math.log(Math.max(0.2, Math.sqrt(y.reduce((s, v, i) => s + (v - mean - slope * pb.data[i].z) ** 2, 0) / pb.k)))];
    };
    const a = regress('a'), b = regress('b'), bounds = [[-Infinity, Infinity], [-Infinity, Infinity], [-Infinity, Infinity], [-Infinity, Infinity], [-4, 3], [-4, 3], [-4, 4]];
    const objective = p => -total(pb.data, p, rule, true);
    const candidates = [0, 0.7, -0.7].map(z => optimize(objective, [a[0], a[1], b[0], b[1], a[2], b[2], z], bounds, limit));
    candidates.sort((a, b) => a.value - b.value); const full = candidates[0];
    if (!full.converged) fail('Full model did not converge within the iteration limit.');
    function constrained(kind) {
      const tr = trends(full.x[1], full.x[3], Math.exp(full.x[4] - full.x[5]));
      const expand = q => { const s = fromLatent(kind === 'accuracy' ? 0 : q[2], kind === 'accuracy' ? q[2] : 0, Math.exp(q[3] - q[4])); return [q[0], s.slopeSensitivity, q[1], s.slopeFPR, q[3], q[4], q[5]]; };
      const f = q => objective(expand(q)), bd = [bounds[0], bounds[2], bounds[1], ...bounds.slice(4)];
      const starts = [tr[kind === 'accuracy' ? 'threshold' : 'accuracy'], 0];
      const fits = starts.map(s => optimize(f, [full.x[0], full.x[2], s, ...full.x.slice(4)], bd, limit)).sort((a, b) => a.value - b.value);
      const best = fits[0]; if (!best.converged) fail(kind + '-null fit did not converge.');
      return { ...best, x: expand(best.x) };
    }
    const accuracyNull = constrained('accuracy'), thresholdNull = constrained('threshold');
    for (const result of [full, accuracyNull, thresholdNull]) if (result.x.slice(4).some((v, i) => v <= bounds[i + 4][0] + 1e-5 || v >= bounds[i + 4][1] - 1e-5)) fail('Fit reached a variance/correlation bound; inference refused.');
    const convert = p => p.map((v, i) => i === 1 || i === 3 ? v / pb.scale : v), parameters = convert(full.x);
    const V = inverseSPD(hessian(objective, full.x)).map((row, i) => row.map((v, j) => v / ((i === 1 || i === 3 ? pb.scale : 1) * (j === 1 || j === 3 ? pb.scale : 1))));
    const summary = summarize(parameters, V, pb.k);
    return { k: pb.k, parameters, covariance: V, logLik: -full.value, summary, deeks: deeks(rows),
      accuracy: { ...likelihoodRatio(-full.value, -accuracyNull.value, pb.k), nullLogLik: -accuracyNull.value, nullParameters: convert(accuracyNull.x) },
      threshold: { ...likelihoodRatio(-full.value, -thresholdNull.value, pb.k), nullLogLik: -thresholdNull.value, nullParameters: convert(thresholdNull.x) },
      diagnostics: { order, gradients: [full.gradient, accuracyNull.gradient, thresholdNull.gradient], rejectedModeTrials: [full.rejectedModeTrials, accuracyNull.rejectedModeTrials, thresholdNull.rejectedModeTrials], iterations: [full.iterations, accuracyNull.iterations, thresholdNull.iterations], centeredSize: pb.mean, sizeScale: pb.scale } };
  }
  const api = Object.freeze({ fit, prepare, logLikelihood, likelihoodRatio, trends, fromLatent, shapeInterval, summarize, deeks, logit, fisherZ, tTwoSided });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AlmDtaSmallStudyLRT = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
