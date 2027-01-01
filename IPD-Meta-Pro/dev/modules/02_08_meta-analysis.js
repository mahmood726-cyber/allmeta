const MetaAnalysis = {

 MIN_VARIANCE: 1e-10,
 // The floor that stops a zero variance dividing by 0, relative to the data's own variances: an absolute 1e-10
 // replaced every variance of data in small units (y * 1e-6, v * 1e-12) and turned the weighted mean into a plain one.
 // Relative to the smallest positive variance, so it never moves a positive variance (a mean would: one trial with
 // vi 1e16 made it 1e5).
 _vFloor: (variances) => {
 let m = Infinity;
 for (const a of variances) if (Number.isFinite(a) && a > 0 && a < m) m = a;
 return MetaAnalysis.MIN_VARIANCE * (m < Infinity ? m : 1);
 },

 _prepareFE: (effects, variances) => {

 const vFloor = MetaAnalysis._vFloor(variances);
 const weights = variances.map(v => 1 / Math.max(v, vFloor));

 const sumW = weights.reduce((a, b) => a + b, 0);

 const pooled = effects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;

 let Q = 0;
 for (let i = 0; i < effects.length; i++) {
 Q += weights[i] * Math.pow(effects[i] - pooled, 2);
 }

 const sumW2 = weights.reduce((a, b) => a + b * b, 0);
 // C = sum w - sum w^2 / sum w = sum_i w_i (sum of the OTHER weights) / sum w. Written as a difference it cancels
 // when one weight dominates (vi 1e-16 next to vi 0.05: DL tau2 0.0804, exact 0.0797); the other weights are summed
 // directly instead (prefix + suffix), which is the same quantity without the subtraction.
 const suffix = new Array(weights.length + 1).fill(0);
 for (let i = weights.length - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + weights[i];
 let prefix = 0, cNum = 0;
 for (let i = 0; i < weights.length; i++) { cNum += weights[i] * (prefix + suffix[i + 1]); prefix += weights[i]; }
 const C = sumW > 0 ? cNum / sumW : 0;
 const df = Math.max(0, effects.length - 1);
 const pQ = df > 0 ? AlmTail.pchisqUpper(Q, df) : 1;
 // IPD-Left (review of PR #535): with one study (df = 0) I^2 and H^2 are not defined (metafor/meta: NA); they were
 // reported as 0% and 1. NaN = not estimable (ipdDisplayNumber shows "Not estimable").
 const I2Q = df > 0 ? ((Q > df && Q > 0) ? Math.max(0, 100 * (Q - df) / Q) : 0) : NaN;
 const H2Q = df > 0 ? (Q / df) : NaN;

 return { weights, sumW, sumW2, pooled, Q, C, df, pQ, I2Q, H2Q };

 },

 _withSummaryFields: (result, estimate = result.pooled, se = result.se, options = {}) => {

 const confLevel = (typeof APP !== 'undefined' && APP.config && Number.isFinite(APP.config.confLevel)) ? APP.config.confLevel : 0.95;
 const alpha = 1 - confLevel;
 const ciDf = Number.isFinite(options.ciDf) ? options.ciDf : null;
 const pValue = Number.isFinite(options.pValue) ? options.pValue :
  (Number.isFinite(result.pValue) ? result.pValue : (Number.isFinite(result.p) ? result.p : NaN));
 const k = Number.isFinite(options.k) ? options.k :
  (Number.isFinite(result.k) ? result.k : (Number.isFinite(result.df) ? result.df + 1 : undefined));

 let lower = NaN;
 let upper = NaN;

 if (Number.isFinite(estimate) && Number.isFinite(se)) {
  const crit = (ciDf !== null && ciDf > 0)
   ? Stats.tQuantile(1 - alpha / 2, ciDf)
   : getConfZ();
  lower = estimate - crit * se;
  upper = estimate + crit * se;
 }

 return {
  ...result,
  pooled: estimate,
  effect: estimate,
  estimate: estimate,
  lower: lower,
  upper: upper,
  ci: [lower, upper],
  ci_lower: lower,
  ci_upper: upper,
  pValue: pValue,
  k: k
 };

 },

 _buildRandomResult: (effects, variances, tau2) => {

 const tau2Safe = Math.max(0, Number(tau2) ?? 0);
 const fe = MetaAnalysis._prepareFE(effects, variances);

 const vFloor = MetaAnalysis._vFloor(variances);
 const weights = variances.map(v => 1 / Math.max(v + tau2Safe, vFloor));
 const sumW = weights.reduce((a, b) => a + b, 0);
 const pooled = effects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;
 const variance = 1 / sumW;
 const se = Math.sqrt(variance);
 const z = pooled / se;
 const p = 2 * AlmTail.pnormUpper(Math.abs(z));

 let I2 = 0;
 let H2 = 1;
 if (tau2Safe > 0 && fe.C > 0 && fe.df > 0) {
 const vTilde = fe.df / fe.C;
 if (vTilde > 0) {
 I2 = 100 * tau2Safe / (tau2Safe + vTilde);
 H2 = 1 + tau2Safe / vTilde; // Avoid rounding I2 near 100% and an artificial upper cap.
 }
 }

 if (!isFinite(I2) || I2 < 0) I2 = 0;
 if (!isFinite(H2) || H2 < 1) H2 = 1;
 if (!(fe.df > 0)) { I2 = NaN; H2 = NaN; }   // IPD-Left: k = 1, not estimable (was 0% / 1)

 return MetaAnalysis._withSummaryFields({
 pooled, variance, se, z, p,
 weights,
 tau2: tau2Safe,
 tau: Math.sqrt(tau2Safe),
 Q: fe.Q,
 pQ: fe.pQ,
 I2: I2,
 H2: H2,
 df: fe.df
 }, pooled, se, { pValue: p, k: effects.length });

 },

 _estimateTau2PM: (effects, variances) => {

 const k = effects.length;
 const df = k - 1;
 if (k < 2) return 0;

 const vFloor = MetaAnalysis._vFloor(variances);
 const qAt = (tau2) => {
 const weights = variances.map(v => 1 / Math.max(v + tau2, vFloor));
 const sumW = weights.reduce((a, b) => a + b, 0);
 const pooled = effects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;
 let q = 0;
 for (let i = 0; i < k; i++) q += weights[i] * Math.pow(effects[i] - pooled, 2);
 return q;
 };

 if (qAt(0) <= df) return 0;

 // IPD-Small fix: the upper bracket stopped doubling at 1e6 and the bisection stopped at an absolute width of
 // 1e-10, so a PM tau^2 above max(DL, ~1e6) came back as the bracket end (ovarian_survival x 1e4: 8628621.4 =
 // DL, metafor 16824501.7) and a tau^2 near 1e-10 kept only a few bits (statin_cvd x 1e-4: p 0.092 vs 0.088).
 // Q(tau^2) decreases to 0, so doubling always brackets the root; the width is now relative (4 ulp of high).
 let low = 0;
 let high = Math.max(1e-6, MetaAnalysis.randomEffectsDL(effects, variances).tau2 ?? 1e-6);
 for (let j = 0; j < 2100 && qAt(high) > df && Number.isFinite(high * 2); j++) high *= 2;

 for (let i = 0; i < 2100; i++) {
 const mid = (low + high) / 2;
 const qMid = qAt(mid);
 if (qMid > df) low = mid;
 else high = mid;
 if (high - low <= 4 * Number.EPSILON * high) break;
 }

 return Math.max(0, (low + high) / 2);

 },

 _weightedProjectionStats: (effects, variances, tau2) => {

 const vFloor = MetaAnalysis._vFloor(variances);
 const weights = variances.map(v => 1 / Math.max(v + tau2, vFloor));
 const sumW = weights.reduce((a, b) => a + b, 0);
 const sumW2 = weights.reduce((a, b) => a + b * b, 0);
 const sumW3 = weights.reduce((a, b) => a + b * b * b, 0);

 const pooled = effects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;

 let rss = 0;
 let yPPy = 0;
 for (let i = 0; i < effects.length; i++) {
 const resid = effects[i] - pooled;
 rss += weights[i] * resid * resid;
 const py = weights[i] * resid;
 yPPy += py * py;
 }

 // P = W - w w' / sum w. tr P and tr PP written as differences (sum w - sum w^2 / sum w, ...) cancel when one weight
 // dominates (vi 1e-16 next to ordinary studies: the REML step went wrong and tau2 came back 0 instead of 0.0535).
 // Exact forms without the subtraction: with o_i = sum of the other weights and o2_i = sum of the other squared weights,
 // P_ii = w_i o_i / S and P_ij = -w_i w_j / S, so tr P = sum w_i o_i / S and tr PP = (sum (w_i o_i)^2 + sum w_i^2 o2_i) / S^2.
 const k = weights.length, suf = new Array(k + 1).fill(0), suf2 = new Array(k + 1).fill(0);
 for (let i = k - 1; i >= 0; i--) { suf[i] = suf[i + 1] + weights[i]; suf2[i] = suf2[i + 1] + weights[i] * weights[i]; }
 let pre = 0, pre2 = 0, tP = 0, tPP = 0;
 for (let i = 0; i < k; i++) {
 const wi = weights[i], o = pre + suf[i + 1], o2 = pre2 + suf2[i + 1];
 tP += wi * o; tPP += (wi * o) * (wi * o) + wi * wi * o2;
 pre += wi; pre2 += wi * wi;
 }
 const traceP = tP / sumW;
 const tracePP = tPP / (sumW * sumW);

 return { weights, sumW, sumW2, pooled, rss, yPPy, traceP, tracePP };

 },

 _estimateTau2Fisher: (effects, variances, useREML, options = {}) => {

 const k = effects.length;
 const p = 1;
 if (k <= p) return 0;

 const threshold = options.threshold ?? 1e-10; // P60 fix (was 1e-5)
 const maxIter = options.maxIter ?? 1000;
 // IPD-Small fix: the threshold was an absolute change in tau^2, so with variances of order 1e-8 (data in
 // small units) the loop stopped after a few steps (ovarian_survival x 1e-4, ML: tau^2 0 vs 2.49e-10, p 0.053
 // vs 0.126). tau^2 enters every result only through vi + tau^2, so the change is now measured on the scale of
 // the within-study variances: threshold x min(1, mean vi) -- never looser than before -- with an ulp-level
 // floor (1e-15 |tau^2|) so data in large units cannot spin to maxIter on rounding noise.
 const vScale = Math.min(1, variances.reduce((a, b) => a + b, 0) / k);
 const thr = threshold * (vScale > 0 ? vScale : 1);
 const tau2Min = options.tau2Min ?? 0;
 const tol = options.tol ?? 1e-4;
 const ll0check = options.ll0check ?? true;

 let tau2 = MetaAnalysis._estimateTau2HE(effects, variances);
 tau2 = Math.max(tau2Min, tau2);

 let change = Infinity; // Always evaluate one update before testing scale-relative convergence.
 let iter = 0;

 while (change > thr && change > 1e-15 * Math.abs(tau2)) {
 iter += 1;
 const oldTau2 = tau2;
 const stats = MetaAnalysis._weightedProjectionStats(effects, variances, tau2);

 let adj = 0;
 if (useREML) {
 if (stats.tracePP > 0) {
 adj = (stats.yPPy - stats.traceP) / stats.tracePP;
 }
 } else if (stats.sumW2 > 0) {
 adj = (stats.yPPy - stats.sumW) / stats.sumW2;
 }

 if (!isFinite(adj)) adj = 0;

 while (tau2 + adj < tau2Min) adj /= 2;
 tau2 += adj;
 change = Math.abs(oldTau2 - tau2);

 if (iter > maxIter) break;
 }

 tau2 = Math.max(tau2Min, tau2);

 if (ll0check && tau2 > thr && variances.every(v => v > 0)) {
 const llStats0 = MetaAnalysis._weightedProjectionStats(effects, variances, 0);
 const llStats = MetaAnalysis._weightedProjectionStats(effects, variances, tau2);
 const kEff = k - p;

 let ll0;
 let ll;
 if (useREML) {
 ll0 = -0.5 * kEff * Math.log(2 * Math.PI) - 0.5 * variances.reduce((s, v) => s + Math.log(v), 0) - 0.5 * Math.log(llStats0.sumW) - 0.5 * llStats0.rss;
 ll = -0.5 * kEff * Math.log(2 * Math.PI) - 0.5 * variances.reduce((s, v) => s + Math.log(v + tau2), 0) - 0.5 * Math.log(llStats.sumW) - 0.5 * llStats.rss;
 } else {
 ll0 = -0.5 * k * Math.log(2 * Math.PI) - 0.5 * variances.reduce((s, v) => s + Math.log(v), 0) - 0.5 * llStats0.rss;
 ll = -0.5 * k * Math.log(2 * Math.PI) - 0.5 * variances.reduce((s, v) => s + Math.log(v + tau2), 0) - 0.5 * llStats.rss;
 }

 if (ll0 - ll > tol) tau2 = 0;
 }

 return Math.max(tau2Min, tau2);

 },

 _estimateTau2HE: (effects, variances) => {
 const k = effects.length;
 if (k < 2) return 0;
 const meanEffect = effects.reduce((a, b) => a + b, 0) / k;
 let ss = 0;
 for (let i = 0; i < k; i++) ss += Math.pow(effects[i] - meanEffect, 2);
 const sampleVar = ss / (k - 1);
 const meanVar = variances.reduce((a, b) => a + b, 0) / k;
 return Math.max(0, sampleVar - meanVar);
 },

 _estimateTau2SJ: (effects, variances) => {
 const k = effects.length;
 const p = 1;
 if (k <= p) return 0;

 const meanEffect = effects.reduce((a, b) => a + b, 0) / k;
 let ss = 0;
 for (let i = 0; i < k; i++) ss += Math.pow(effects[i] - meanEffect, 2);
 const tau2_0 = ss / k;

 const stats = MetaAnalysis._weightedProjectionStats(effects, variances, tau2_0);
 return Math.max(0, tau2_0 * stats.rss / (k - p));
 },

 fixedEffect: (effects, variances) => {

 const fe = MetaAnalysis._prepareFE(effects, variances);
 const variance = 1 / fe.sumW;
 const se = Math.sqrt(variance);
 const z = fe.pooled / se;
 const p = 2 * AlmTail.pnormUpper(Math.abs(z));

 return MetaAnalysis._withSummaryFields({
 pooled: fe.pooled,
 variance: variance,
 se: se,
 z: z,
 p: p,
 weights: fe.weights,
 tau2: 0,
 tau: 0,
 Q: fe.Q,
 pQ: fe.pQ,
 I2: fe.I2Q,
 H2: fe.H2Q,
 df: fe.df
 }, fe.pooled, se, { pValue: p, k: effects.length });

 },

 randomEffectsDL: (effects, variances) => {
 const fe = MetaAnalysis._prepareFE(effects, variances);
 const tau2 = fe.C > 0 ? Math.max(0, (fe.Q - fe.df) / fe.C) : 0;
 return MetaAnalysis._buildRandomResult(effects, variances, tau2);
 },

 // Meta-regression on one trial-level number, as metafor rma(y, v, mods = ~x): weights 1 / (v + tau2), SE from
 // (X'WX)^-1, z tests. method: 'REML', 'DL' or 'FE' (tau2 = 0).
 // Fitted in standard units and transformed back, so no tolerance below depends on the units of y or x: y and its SE
 // are divided by sqrt(mean v), x by its SD (not centred, so the intercept and its SE stay at x = 0). Equivalent data
 // in other units (y * c, v * c^2; x * a + b) give the equivalent fit.
 metaRegression: (y, v, x, method) => {
 const k = y.length;
 // metafor's minimums for intercept + slope (p = 2): fixed effect needs k >= p (rma method="FE" fits k = 2 exactly);
 // a between-trial variance needs k >= p + 1 (DL / REML at k = 2: "Number of parameters to be estimated is larger
 // than the number of observations").
 const minK = method === 'FE' ? 2 : 3;
 if (k < minK) return { error: 'Meta-regression needs at least ' + minK + ' trials with a number for this variable' +
  (method === 'FE' ? '.' : ' (one more than the 2 coefficients, to estimate the between-trial variance).') };
 if (!v.every(a => Number.isFinite(a) && a > 0) || !y.every(Number.isFinite) || !x.every(Number.isFinite)) return { error: 'Not computed: every trial needs a finite effect, a positive variance and a finite value of the variable.' };
 // A moderator is constant only when its values are exactly equal: distinct doubles are distinct data, whatever
 // their offset (2^40 + i/1024 is a valid moderator). Centring subtracts the minimum first (exact for values this
 // close, Sterbenz), then the mean of the differences; the fit is on (x - centre) / spread and the intercept is
 // reported at x = 0. An ill-conditioned solve after that is refused in _metaRegressionStd, never returned.
 const xmin = Math.min(...x), xmax = Math.max(...x);
 if (!(xmax > xmin)) return { error: 'The variable has the same value in every trial.' };
 const d0 = x.map(a => a - xmin), dm = d0.reduce((a, b) => a + b, 0) / k, xc0 = d0.map(a => a - dm);
 const sx = Math.sqrt(xc0.reduce((s, a) => s + a * a, 0) / (k - 1));
 if (!(sx > 0 && Number.isFinite(sx))) return { error: 'Not computed: the variable cannot be centred and scaled in double precision.' };
 const cy = Math.sqrt(v.reduce((a, b) => a + b, 0) / k);
 const r = MetaAnalysis._metaRegressionStd(y.map(a => a / cy), v.map(a => a / (cy * cy)), xc0.map(a => a / sx), method, (-xmin - dm) / sx);
 if (r.error) return r;
 return Object.assign(r, { slope: r.slope * cy / sx, seSlope: r.seSlope * cy / sx, intercept: r.intercept * cy, seIntercept: r.seIntercept * cy, tau2: r.tau2 * cy * cy });
 },
 _metaRegressionStd: (y, v, x, method, at = 0) => {
 const k = y.length;
 const mx = x.reduce((a, b) => a + b, 0) / k;
 const xc = x.map(a => a - mx);
 if (!(Math.max(...x) > Math.min(...x))) return { error: 'The variable has the same value in every trial.' };
 const sum = f => y.reduce((s, _, i) => s + f(i), 0);
 // Weighted least squares in the basis (1, u) with u = x - (weighted mean of x), where X'WX = diag(sum w, sum w u^2).
 // The raw-moment forms (D = a c - b^2, tr P = sum w - ..., tr PP = ...) are differences of near-equal numbers when one
 // trial's variance is far below the others (vi 1e-16 next to 0.04: FE slope 0.14467 for 0.14430); here no such
 // difference is formed: P_ij = w_i [i = j] - w_i w_j (1 / sum w + u_i u_j / sum w u^2), with 1 - w_i / sum w taken as
 // (sum of the other weights) / sum w.
 const fit = t2 => {
  const w = v.map(a => 1 / (a + t2));
  const a = sum(i => w[i]);
  let xw = sum(i => w[i] * xc[i]) / a; xw += sum(i => w[i] * (xc[i] - xw)) / a;
  const u = xc.map(z => z - xw), Suu = sum(i => w[i] * u[i] * u[i]);
  let yw = sum(i => w[i] * y[i]) / a; yw += sum(i => w[i] * (y[i] - yw)) / a;
  const b1 = sum(i => w[i] * u[i] * (y[i] - yw)) / Suu;
  const r = y.map((yi, i) => (yi - yw) - b1 * u[i]);
  const suf = new Array(k + 1).fill(0);
  for (let i = k - 1; i >= 0; i--) suf[i] = suf[i + 1] + w[i];
  let pre = 0, trP = 0, trPP = 0;
  for (let i = 0; i < k; i++) {
   const others = pre + suf[i + 1]; pre += w[i];
   const Pii = w[i] * (others / a - w[i] * u[i] * u[i] / Suu);
   trP += Pii; trPP += Pii * Pii;
   for (let j = 0; j < k; j++) if (j !== i) { const Pij = w[i] * w[j] * (1 / a + u[i] * u[j] / Suu); trPP += Pij * Pij; }
  }
  return { b0: yw, b1, xw, a, Suu, logDet: Math.log(a) + Math.log(Suu), QE: sum(i => w[i] * r[i] * r[i]), yPPy: sum(i => Math.pow(w[i] * r[i], 2)), trP, trPP };
 };
 let tau2 = 0;
 if (method !== 'FE') {
  const f0 = fit(0);
  tau2 = Math.max(0, (f0.QE - (k - 2)) / f0.trP);
  // REML: Fisher scoring, each step halved while the restricted log-likelihood
  // -(sum log(v + tau2) + log det X'WX + y'Py) / 2 falls (damping, as metafor's control stepadj), or while it is flat to
  // rounding (near the top) and the score (y'PPy - tr P) / 2 grows. The score alone is no guide elsewhere: on the way to
  // a maximum at the bound tau2 = 0 it grows (-1.42 at 0.11, -4.42 at 0), and requiring it to shrink stalled there.
  // Undamped, the steps could cycle and the 1000th iterate was returned as the estimate (tau2 3.43 for an optimum of 1.72).
  if (method !== 'DL') {
   const ll = t2 => { const g = fit(t2); return -0.5 * (v.reduce((s, a) => s + Math.log(a + t2), 0) + g.logDet + g.QE); };
   const sc = t2 => { const g = fit(t2); return (g.yPPy - g.trP) / 2; };
   let converged = false;
   for (let it = 0; it < 1000 && !converged; it++) {
    const f = fit(tau2), l0 = ll(tau2), s0 = Math.abs(sc(tau2));
    let step = (f.yPPy - f.trP) / f.trPP, next = Math.max(0, tau2 + step);
    const tol = 1e-13 * (1 + Math.abs(l0));
    for (let h = 0; h < 60; h++) {
     const l1 = ll(next);
     if (!(l1 < l0 - tol || (Math.abs(l1 - l0) <= tol && Math.abs(sc(next)) > s0))) break;
     step /= 2; next = Math.max(0, tau2 + step);
    }
    converged = Math.abs(next - tau2) <= 1e-10 * (1 + tau2);
    tau2 = next;
   }
   // at the answer the score (y'PPy - tr P) / 2 is 0, or negative with tau2 on its bound 0
   const g = fit(tau2), score = (g.yPPy - g.trP) / 2;
   if (!converged || !Number.isFinite(tau2) || (tau2 > 0 ? Math.abs(score) > 1e-6 * (1 + Math.abs(g.trP)) : score > 1e-6 * (1 + Math.abs(g.trP)))) {
    return { error: 'Not computed: the REML estimate of the between-trial variance did not converge.' };
   }
  }
 }
 const f = fit(tau2);
 if (!(f.Suu > 0) || !Number.isFinite(f.Suu) || !Number.isFinite(f.b1) || !Number.isFinite(f.a)) {
  return { error: 'Not computed: the weighted design is singular in double precision (the variable is constant once weighted).' };
 }
 const seSlope = Math.sqrt(1 / f.Suu);
 // intercept: the line at x = at, b0 + d b1 with d = at - (weighted mean of x); b0 and b1 are uncorrelated in this
 // basis, so Var = 1 / sum w + d^2 / sum w u^2
 const d = (at - mx) - f.xw;
 return { slope: f.b1, intercept: f.b0 + d * f.b1, seSlope, tau2, k,
  seIntercept: Math.sqrt(1 / f.a + d * d / f.Suu),
  pValue: 2 * AlmTail.pnormUpper(Math.abs(f.b1 / seSlope)) };
 },

 // R-squared as metafor: the share of the REML tau2 that the variable explains. NaN when that tau2 is 0.
 metaRegressionR2: (y, v, tau2) => {
 const t0 = MetaAnalysis.randomEffectsREML(y, v).tau2;
 return t0 > 0 ? Math.max(0, 1 - tau2 / t0) : NaN;
 },

  randomEffectsREML: (effects, variances) => {
 const tau2 = MetaAnalysis._estimateTau2Fisher(effects, variances, true);
 return MetaAnalysis._buildRandomResult(effects, variances, tau2);
 },

 randomEffectsPM: (effects, variances) => {
 const tau2 = MetaAnalysis._estimateTau2PM(effects, variances);
 return MetaAnalysis._buildRandomResult(effects, variances, tau2);
 },

 randomEffectsSJ: (effects, variances) => {
 const tau2 = MetaAnalysis._estimateTau2SJ(effects, variances);
 return MetaAnalysis._buildRandomResult(effects, variances, tau2);
 },

 randomEffectsHE: (effects, variances) => {
 const tau2 = MetaAnalysis._estimateTau2HE(effects, variances);
 return MetaAnalysis._buildRandomResult(effects, variances, tau2);
 },

 randomEffectsML: (effects, variances) => {
 const tau2 = MetaAnalysis._estimateTau2Fisher(effects, variances, false);
 return MetaAnalysis._buildRandomResult(effects, variances, tau2);
 },



 applyHKSJ: (result, effects, variances) => {

 const k = effects.length;

 const weights = result.weights;

 const sumW = weights.reduce((a, b) => a + b, 0);



 let qAdj = 0;

 for (let i = 0; i < k; i++) {

 qAdj += weights[i] * Math.pow(effects[i] - result.pooled, 2);

 }

 qAdj /= (k - 1);



 const seAdj = result.se * Math.sqrt(Math.max(1, qAdj));

 const t = result.pooled / seAdj;

 const p = 2 * AlmTail.ptUpper(Math.abs(t), k - 1);



 const adjusted = MetaAnalysis._withSummaryFields({
 ...result,
 seHKSJ: seAdj,
 tHKSJ: t,
 pHKSJ: p,
 se: seAdj, // P60 fix: the reported SE is the one the CI uses
 variance: seAdj * seAdj
 }, result.pooled, seAdj, { ciDf: k - 1, pValue: p, k: k });

 return {
 ...adjusted,
 seUnadjusted: result.se,
 pUnadjusted: result.p,
 lowerUnadjusted: result.lower,
 upperUnadjusted: result.upper,
 ciUnadjusted: result.ci,
 lowerHKSJ: adjusted.lower,
 upperHKSJ: adjusted.upper,
 ciHKSJ: adjusted.ci
 };

 },



 predictionInterval: (result, confLevel = 0.95) => {
 // P60 fix: t with k - 1 degrees of freedom (Cochrane Handbook v6.5); undefined for k < 2.
 const k = result.df + 1;
 if (!(k >= 2)) return { lower: NaN, upper: NaN };
 const tCrit = Stats.tQuantile(1 - (1 - confLevel) / 2, k - 1);
 const piWidth = tCrit * Math.sqrt(result.variance + result.tau2);
 return {
 lower: result.pooled - piWidth,
 upper: result.pooled + piWidth
 };
 },



 confidenceInterval: (estimate, se, confLevel = 0.95, df = null) => {

 const alpha = 1 - confLevel;

 let crit;

 if (df) {

 crit = Stats.tQuantile(1 - alpha / 2, df);

 } else {

 crit = Stats.normalQuantile(1 - alpha / 2);

 }

 return {

 lower: estimate - crit * se,

 upper: estimate + crit * se

 };

 }

 };



 