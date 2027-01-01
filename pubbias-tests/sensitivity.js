/* SPDX-License-Identifier: GPL-2.0-only
 * Ported in part or in full from: PublicationBias 2.4.0 (GPL-2 only); robumeta 2.1 (GPL-2 only).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* pubbias-tests sensitivity analysis for publication bias (Mathur & VanderWeele 2020), a port of the R package
 * PublicationBias 2.4.0: pubbias_meta() (estimate corrected for a chosen selection ratio), its worst-case meta-analysis
 * of the non-affirmative studies (fit_meta_worst) and pubbias_svalue() (the selection ratio needed to move the estimate,
 * or its confidence limit, to a chosen value q).
 *
 * Model. A study is "affirmative" when its two-sided p-value is below alpha and its estimate lies in the favoured
 * direction (or on either side, for two-tailed selection). Affirmative results are taken to be eta times more likely to
 * be published than the others, so the others are weighted eta times as heavily:
 *   model "fixed":  common-effect weights 1/vi; closed-form variance; t (k - 1 df, small = TRUE) or normal limits.
 *   model "robust": weights eta/(vi + tau2) or 1/(vi + tau2), tau2 the REML estimate from all studies (metafor::rma.uni),
 *                   passed to robumeta::robu(yi ~ 1, studynum = cluster, userweights = ...): sandwich variance over
 *                   clusters, with robumeta's small-sample adjustment and Satterthwaite degrees of freedom
 *                   (small = TRUE) or the N/(N - 1) factor and N - 1 df (small = FALSE). robumeta's user-weights code
 *                   is ported line by line, including its working covariance (the cluster mean of vi) and its
 *                   eigenvalue cut-off (1e-10) in the inverse square root.
 *
 * Where this differs from the R package, on purpose (each is checked in hub/shared/tests/unit/b3-pubbias-sens-r.test.mjs):
 *   - tau2 is the exact REML optimum (shared/ma-core.js); metafor's default stopping rule can leave it ~1e-6 off.
 *   - S-values. In the robust model R minimises |corrected - q| with stats::optimize on [1, 200] (tolerance 1.2e-4), and
 *     returns the minimiser even where the minimum is not a root. Here the S-value for the estimate is the closed form
 *     (the corrected estimate is a ratio of two linear functions of eta in both models), and the S-value for the
 *     confidence limit is the first root on a 121-point log grid of [1, max], refined by Brent's method.
 *   - The fixed-model S-value for the confidence limit is the smallest root above 1 of the same quadratic R uses, kept
 *     only when it is the lower limit (not the upper) that equals q; R takes one root by sign and stops with an error
 *     when the quadratic has no real root.
 *   - The worst-case confidence interval uses the requested level; R's robust worst-case interval is always 95%.
 * No dependencies beyond shared/ma-core.js (tau2) and shared/upper-tail.js (normal and t tails). */
(function (g) {
  'use strict';
  const dep = (name, file) => g[name] || (typeof require === 'function' ? require(file) : null);
  const core = () => dep('AlmMaCore', '../shared/ma-core.js');
  const tail = () => dep('AlmTail', '../shared/upper-tail.js');
  const GRID = 121;

  function sum(a) {   // Neumaier
    let s = 0, c = 0;
    for (const x of a) { const t = s + x; c += Math.abs(s) >= Math.abs(x) ? (s - t) + x : (x - t) + s; s = t; }
    return s + c;
  }

  // Brent's root finder (zeroin) on [a, b] with f(a) f(b) <= 0.
  function brent(f, a, b, fa, fb, tol) {
    if (fa === undefined) fa = f(a);
    if (fb === undefined) fb = f(b);
    if (fa === 0) return a;
    if (fb === 0) return b;
    let c = a, fc = fa, d = b - a, e = d;
    for (let it = 0; it < 200; it++) {
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      const tol1 = 2 * 2.220446049250313e-16 * Math.abs(b) + 0.5 * tol, xm = 0.5 * (c - b);
      if (Math.abs(xm) <= tol1 || fb === 0) return b;
      if (Math.abs(e) >= tol1 && Math.abs(fa) > Math.abs(fb)) {
        let p, q, r; const s = fb / fa;
        if (a === c) { p = 2 * xm * s; q = 1 - s; }
        else { q = fa / fc; r = fb / fc; p = s * (2 * xm * q * (q - r) - (b - a) * (r - 1)); q = (q - 1) * (r - 1) * (s - 1); }
        if (p > 0) q = -q; else p = -p;
        if (2 * p < Math.min(3 * xm * q - Math.abs(tol1 * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = xm; e = d; }
      } else { d = xm; e = d; }
      a = b; fa = fb;
      b += Math.abs(d) > tol1 ? d : (xm > 0 ? tol1 : -tol1);
      fb = f(b);
      if ((fb > 0) === (fc > 0)) { c = a; fc = fa; d = b - a; e = d; }
    }
    return b;
  }

  // Upper quantiles: qnormUpper(p) = qnorm(p, lower.tail = FALSE), qtUpper(p, df) = qt(p, df, lower.tail = FALSE), 0 < p <= 0.5.
  function qnormUpper(p) {
    if (!(p > 0 && p < 1)) return NaN;
    if (p > 0.5) return -qnormUpper(1 - p);
    if (p === 0.5) return 0;
    const T = tail(); let hi = 1;
    while (T.pnormUpper(hi) > p) hi *= 2;
    return brent((z) => T.pnormUpper(z) - p, 0, hi, 0.5 - p, undefined, 0);
  }
  function qtUpper(p, df) {
    if (!(p > 0 && p < 1) || !(df > 0)) return NaN;
    if (df === Infinity) return qnormUpper(p);
    if (p > 0.5) return -qtUpper(1 - p, df);
    if (p === 0.5) return 0;
    const T = tail(); let hi = 1;
    while (T.ptUpper(hi, df) > p) { hi *= 2; if (!(hi < 1e300)) return Infinity; }
    return brent((t) => T.ptUpper(t, df) - p, 0, hi, 0.5 - p, undefined, 0);
  }

  // Eigen-decomposition of a small symmetric matrix (cyclic Jacobi). Returns { values, vectors } (columns).
  function jacobi(A) {
    const n = A.length, a = A.map((r) => r.slice()), V = a.map((_, i) => a.map((__, j) => (i === j ? 1 : 0)));
    for (let sweep = 0; sweep < 100; sweep++) {
      let off = 0, diag = 0;
      for (let i = 0; i < n; i++) { diag += a[i][i] * a[i][i]; for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j]; }
      if (off <= 1e-32 * diag || off === 0) break;
      for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
        if (a[p][q] === 0) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
        for (let k = 0; k < n; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
        for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
      }
    }
    return { values: a.map((r, i) => r[i]), vectors: V };
  }

  // Cluster bookkeeping shared by every fit on the same studies: members of each cluster and the cluster mean of vi.
  function clusters(vi, cluster) {
    const index = new Map(), members = [];
    cluster.forEach((c, i) => { const key = typeof c + ':' + c; if (!index.has(key)) { index.set(key, members.length); members.push([]); } members[index.get(key)].push(i); });
    const vbar = members.map((m) => sum(m.map((i) => vi[i])) / m.length);
    return { members, vbar, N: members.length };
  }

  /* robumeta::robu(y ~ 1, studynum = cluster, userweights = w, var.eff.size = v, small): intercept-only model with
   * user weights. C = clusters(v, cluster). Returns estimate, SE, df and droppedEigen (an eigenvalue below robumeta's
   * 1e-10 cut-off that is not numerically zero: the small-sample adjustment then ignores part of the working covariance). */
  function robu(y, w, C, small) {
    const N = C.N, S = sum(w), b = sum(y.map((v, i) => w[i] * v)) / S, e = y.map((v) => v - b);
    if (N < 2 && !small) return { estimate: b, se: NaN, df: 0, N };
    if (!small) {
      const V = sum(C.members.map((m) => { const s = sum(m.map((i) => w[i] * e[i])); return s * s; })) / (S * S);
      return { estimate: b, se: Math.sqrt(V) * Math.sqrt(N / (N - 1)), df: N - 1, N };
    }
    // sum over all rows of (w_c / S)^2 * working variance of row c
    const sw2v = sum(C.members.map((m, j) => C.vbar[j] * sum(m.map((i) => w[i] * w[i])))) / (S * S);
    const sw2 = sum(w.map((x) => x * x));
    let meat = 0, dropped = false;
    const uu = new Array(N), su = new Array(N), wu = new Array(N);
    C.members.forEach((m, j) => {
      const n = m.length, vb = C.vbar[j];
      // (I - H)_j V (I - H)_j' with H = 1 w' / S and V = diag(cluster mean of v)
      const M = m.map((ia, a) => m.map((ib, bb) => (a === bb ? vb : 0) - vb * w[ia] / S - vb * w[ib] / S + sw2v));
      let Ainv;   // sqrt(vb) * M^(-1/2), eigenvalues below 1e-10 set to 0 as in robumeta
      if (n === 1) { const l = M[0][0]; if (l < 1e-10 && l > 1e-13 * vb) dropped = true; Ainv = [[l < 1e-10 ? 0 : Math.sqrt(vb / l)]]; }
      else {
        const E = jacobi(M), lmax = Math.max(...E.values.map(Math.abs));
        const inv = E.values.map((l) => { if (l < 1e-10 && l > 1e-9 * lmax) dropped = true; return l < 1e-10 ? 0 : 1 / Math.sqrt(l); });
        Ainv = m.map((_, a) => m.map((__, bb) => { let s = 0; for (let k = 0; k < n; k++) s += E.vectors[a][k] * inv[k] * E.vectors[bb][k]; return s * Math.sqrt(vb); }));
      }
      const u = m.map((_, a) => sum(m.map((ib, bb) => Ainv[a][bb] * w[ib])));   // A_j W_j 1
      const ue = sum(u.map((x, a) => x * e[m[a]]));
      meat += ue * ue;
      uu[j] = sum(u.map((x) => x * x)); su[j] = sum(u); wu[j] = sum(u.map((x, a) => x * w[m[a]]));
    });
    // Satterthwaite df = tr(B)^2 / sum(B o B), B = G G', G_j = (I - H)_j' A_j W_j 1 (the common 1/S^2 cancels)
    let tr = 0, sq = 0;
    for (let j = 0; j < N; j++) for (let l = 0; l < N; l++) {
      const gg = (j === l ? uu[j] : 0) - su[l] * wu[j] / S - su[j] * wu[l] / S + su[j] * su[l] * sw2 / (S * S);
      if (j === l) tr += gg;
      sq += gg * gg;
    }
    return { estimate: b, se: Math.sqrt(meat) / S, df: tr * tr / sq, N, droppedEigen: dropped };
  }

  function check(yi, vi, cluster, o) {
    const k = yi.length;
    if (!Array.isArray(yi) || !Array.isArray(vi) || vi.length !== k) throw Error('Effects and variances must be lists of the same length.');
    if (cluster && cluster.length !== k) throw Error('There must be one cluster label per study (' + k + ' studies, ' + cluster.length + ' labels).');
    for (let i = 0; i < k; i++) if (!Number.isFinite(yi[i]) || !Number.isFinite(vi[i]) || !(vi[i] > 0)) throw Error('Study ' + (i + 1) + ': the effect must be a number and its variance a positive number.');
    if (o.model !== 'fixed' && o.model !== 'robust') throw Error('The model must be "fixed" or "robust".');
    if (!(o.alphaSelect > 0 && o.alphaSelect < 1)) throw Error('The selection threshold alpha must lie between 0 and 1.');
    if (!(o.ciLevel > 0 && o.ciLevel < 1)) throw Error('The confidence level must lie between 0 and 1.');
    if (o.tails !== 1 && o.tails !== 2) throw Error('Selection must be one-tailed or two-tailed.');
  }
  function options(o) {
    o = o || {};
    return { model: o.model || 'robust', favorPositive: o.favorPositive !== false, alphaSelect: o.alphaSelect === undefined ? 0.05 : o.alphaSelect,
      ciLevel: o.ciLevel === undefined ? 0.95 : o.ciLevel, small: o.small !== false, tails: o.tails === undefined ? 1 : o.tails,
      max: o.max === undefined ? 200 : o.max };
  }

  /* Everything that does not depend on the selection ratio. Works in the original scale of yi; `sign` is +1 when positive
   * results are favoured and -1 otherwise. */
  function prepare(yi, vi, cluster, opts) {
    const o = options(opts); check(yi, vi, cluster, o);
    const k = yi.length, T = tail(), sign = o.favorPositive ? 1 : -1;
    const cl = cluster ? cluster.slice() : yi.map((_, i) => i + 1);
    const pvals = yi.map((y, i) => 2 * T.pnormUpper(Math.abs(y) / Math.sqrt(vi[i])));
    const affirm = yi.map((y, i) => pvals[i] < o.alphaSelect && (o.tails === 2 || sign * y > 0));
    const kAff = affirm.filter(Boolean).length, kNon = k - kAff;
    if (kAff === 0) throw Error('There are zero affirmative studies. Model estimation cannot proceed.');
    if (kNon === 0) throw Error('There are zero nonaffirmative studies. Model estimation cannot proceed.');
    const C = clusters(vi, cl), warnings = [];
    if (C.N < k && o.model === 'fixed') warnings.push('Clusters exist, but are ignored by the fixed-effects model. To allow for clusters, choose the robust model.');
    const feAll = sum(yi.map((y, i) => y / vi[i])) / sum(vi.map((v) => 1 / v));
    if ((feAll > 0) !== o.favorPositive) warnings.push('The favoured direction is opposite to the pooled estimate.');
    const tau2 = o.model === 'robust' ? core().tau2REML(yi, vi) : 0;
    const om = vi.map((v) => 1 / (v + tau2));   // weights before the selection ratio
    const non = [], aff = [];
    affirm.forEach((a, i) => (a ? aff : non).push(i));
    const part = (idx) => ({ wy: sum(idx.map((i) => om[i] * yi[i])), w: sum(idx.map((i) => om[i])) });
    return { yi: yi.slice(), vi: vi.slice(), cluster: cl, o, k, sign, pvals, affirm, kAff, kNon, C, warnings, tau2, om, non, aff, n: part(non), a: part(aff), feAll };
  }

  function limits(est, se, df, level, useT) {
    const T = tail(), alpha = 1 - level, crit = useT ? qtUpper(alpha / 2, df) : qnormUpper(alpha / 2);
    const stat = Math.abs(est / se);
    return { estimate: est, se, df: useT ? df : Infinity, crit, lo: est - crit * se, hi: est + crit * se,
      p: useT ? 2 * T.ptUpper(stat, df) : 2 * T.pnormUpper(stat) };
  }

  // pubbias_meta(): estimate corrected for selection ratio eta.
  function corrected(P, eta) {
    if (!(eta >= 1) || !Number.isFinite(eta)) throw Error('The selection ratio must be a number of at least 1.');
    const o = P.o;
    if (o.model === 'fixed') {
      const den = eta * P.n.w + P.a.w, est = (eta * P.n.wy + P.a.wy) / den, se = Math.sqrt(eta * eta * P.n.w + P.a.w) / den;
      return Object.assign(limits(est, se, P.k - 1, o.ciLevel, o.small), { eta });
    }
    const w = P.om.map((x, i) => (P.affirm[i] ? x : eta * x)), r = robu(P.yi, w, P.C, o.small);
    // One cluster: there is nothing to estimate a between-cluster variance from (robumeta prints a standard error of ~1e-17, or Inf).
    if (P.C.N < 2) return { eta, estimate: r.estimate, se: NaN, df: NaN, crit: NaN, lo: NaN, hi: NaN, p: NaN, clusters: 1, oneCluster: true };
    return Object.assign(limits(r.estimate, r.se, r.df, o.ciLevel, true), { eta, clusters: r.N, droppedEigen: !!r.droppedEigen });
  }

  /* fit_meta_worst(): meta-analysis of the non-affirmative studies only. level defaults to the requested confidence level;
   * R's robust branch always uses 0.95 (metabias::robu_ci is called without ci_level). */
  function worst(P, level) {
    const o = P.o, lev = level === undefined ? o.ciLevel : level, idx = P.non;
    if (idx.length === 1) return Object.assign(limits(P.yi[idx[0]], Math.sqrt(P.vi[idx[0]]), Infinity, lev, false), { kind: 'single' });
    if (o.model === 'fixed') {
      const W = sum(idx.map((i) => 1 / P.vi[i])), est = sum(idx.map((i) => P.yi[i] / P.vi[i])) / W;
      return Object.assign(limits(est, Math.sqrt(1 / W), Infinity, lev, false), { kind: 'fixed' });
    }
    const y = idx.map((i) => P.yi[i]), v = idx.map((i) => P.vi[i]), C = clusters(v, idx.map((i) => P.cluster[i]));
    const r = robu(y, idx.map((i) => P.om[i]), C, o.small);
    if (C.N < 2) return { kind: 'robust', estimate: r.estimate, se: NaN, df: NaN, lo: NaN, hi: NaN, p: NaN, clusters: C.N, oneCluster: true };
    return Object.assign(limits(r.estimate, r.se, r.df, lev, true), { kind: 'robust', clusters: C.N, droppedEigen: !!r.droppedEigen });
  }

  /* pubbias_svalue(): one-tailed selection in the favoured direction. Works on the flipped scale (favoured direction
   * positive); q is given on the original scale. Each S-value is { status, value }:
   *   'value'        value is the selection ratio at which the estimate (or its limit) equals q
   *   'not_possible' no selection ratio can do it (R: "Not possible")
   *   'above_max'    not reached up to max (R: "> 200"); robust model only, where the search is numerical
   *   'contains_q'   the uncorrected confidence interval already contains q (R: "--"); confidence-limit S-value only
 * A 'not_possible' result carries a reason; 'beyond' means the whole uncorrected interval already lies on the far side of
 * q (the pooled estimate is opposite to the favoured direction), 'not_estimable' that all studies form one cluster. */
  function svalue(yi, vi, cluster, q, opts) {
    const o = Object.assign(options(opts), { tails: 1 });
    if (!Number.isFinite(q)) throw Error('q must be a number.');
    if (!(o.max >= 1)) throw Error('The largest selection ratio searched must be at least 1.');
    const s = o.favorPositive ? 1 : -1, yf = yi.map((y) => s * y), qf = s * q;
    const P = prepare(yf, vi, cluster, Object.assign({}, o, { favorPositive: true }));
    const m0 = corrected(P, 1), est0 = s * m0.estimate;
    if (est0 > 0 && q > est0) throw Error('The uncorrected pooled point estimate is ' + est0 + '. q must be less than this value (i.e., closer to zero).');
    if (est0 < 0 && q < est0) throw Error('The uncorrected pooled point estimate is ' + est0 + '. q must be greater than this value (i.e., closer to zero).');
    const W = worst(P), a = P.n.wy, c = P.n.w, b = P.a.wy, d = P.a.w;
    const out = { q, favorPositive: o.favorPositive, model: o.model, k: P.k, kAff: P.kAff, kNon: P.kNon, warnings: P.warnings.slice(), tau2: P.tau2,
      naive: { estimate: est0, lo: s > 0 ? m0.lo : -m0.hi, hi: s > 0 ? m0.hi : -m0.lo }, worstFlipped: W };

    // Estimate: (eta a + b) / (eta c + d) = qf  <=>  eta = (d qf - b) / (a - c qf)
    const num = d * qf - b, den = a - c * qf;
    let est;
    if (m0.estimate === qf) est = { status: 'not_possible', reason: 'at_q' };
    else if (den === 0) est = { status: 'not_possible', reason: 'limit' };
    else { const eta = num / den; est = eta > 1 ? { status: 'value', value: eta } : { status: 'not_possible', reason: eta > 0 ? 'below_one' : 'worst_beyond' }; }
    if (est.status === 'value' && o.model === 'robust' && est.value > o.max) est = { status: 'above_max', value: est.value };
    out.est = est;

    // Confidence limit: lower limit on the flipped scale equals qf
    let ci;
    const g0 = m0.lo - qf;
    if (Number.isNaN(g0)) ci = { status: 'not_possible', reason: 'not_estimable' };
    else if (g0 < 0) ci = m0.hi >= qf ? { status: 'contains_q' } : { status: 'not_possible', reason: 'beyond' };
    else if (o.model === 'fixed') {
      const crit = m0.crit, A = (a - qf * c) * (a - qf * c) - crit * crit * c, B = 2 * (a - qf * c) * (b - qf * d), Cq = (b - qf * d) * (b - qf * d) - crit * crit * d;
      let roots = [];
      if (A === 0) { if (B !== 0) roots = [-Cq / B]; }
      else { const disc = B * B - 4 * A * Cq; if (disc >= 0) { const sq = Math.sqrt(disc), t = -0.5 * (B + (B >= 0 ? sq : -sq)); roots = [t / A, t !== 0 ? Cq / t : NaN]; } }
      // keep roots where it is the lower limit that equals q: eta a + b - q (eta c + d) >= 0
      const ok = roots.filter((r) => Number.isFinite(r) && r > 1 && r * a + b - qf * (r * c + d) >= 0).sort((x, y) => x - y);
      ci = ok.length ? { status: 'value', value: ok[0] } : { status: 'not_possible' };
    } else {
      const gfun = (eta) => corrected(P, eta).lo - qf;
      let prev = 1, gp = g0, found = null;
      if (g0 === 0) found = 1;
      for (let i = 1; i < GRID && found === null; i++) {
        const eta = i === GRID - 1 ? o.max : Math.exp(Math.log(o.max) * i / (GRID - 1)), gv = gfun(eta);
        if (gv <= 0) found = brent(gfun, prev, eta, gp, gv, 1e-13 * eta);
        prev = eta; gp = gv;
      }
      if (found !== null) ci = found > 1 ? { status: 'value', value: found } : { status: 'not_possible', reason: 'below_one' };
      else ci = W.lo > qf ? { status: 'not_possible', reason: 'worst_beyond' } : { status: 'above_max' };
    }
    out.ci = ci;
    return out;
  }

  // Convenience: corrected estimate at eta, worst case and (optionally) a table over several selection ratios.
  function meta(yi, vi, cluster, eta, opts) {
    const P = prepare(yi, vi, cluster, opts);
    return { k: P.k, kAff: P.kAff, kNon: P.kNon, affirm: P.affirm, pvals: P.pvals, tau2: P.tau2, warnings: P.warnings, clusters: P.C.N,
      uncorrected: corrected(P, 1), corrected: corrected(P, eta), worst: worst(P), worstR95: worst(P, 0.95), prepared: P };
  }

  const api = { prepare, corrected, worst, svalue, meta, robu, clusters, qnormUpper, qtUpper, brent, jacobi, GRID, VERSION: 'PublicationBias 2.4.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.AlmPubbiasSens = api;
})(typeof window !== 'undefined' ? window : globalThis);
