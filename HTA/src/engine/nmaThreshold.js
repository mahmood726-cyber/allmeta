/* SPDX-License-Identifier: GPL-3.0-only
 * Ported in part or in full from: nmathresh 0.1.6 (GPL-3).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* threshold.js: threshold analysis for a network meta-analysis (Phillippo et al. 2018, 2019).
 * How far could one study's result move, through bias or chance, before the recommended treatment changes?
 * Global AlmNmaThresh (browser) / module.exports (Node).
 *
 *   nmaThresh(args)   port of nmathresh::nma_thresh() (R package nmathresh 0.1.6, GPL-3): fixed and random
 *                     effects form, opt.max, trt.rank, trt.sub, mcid with both rules.
 *                     With the mcid "decision" rule the thresholds returned are the exact ones (mcidExact below):
 *                     nma_thresh solves one crossing per pair of treatments, so it misses the limit where the
 *                     better of two recommended treatments pulls ahead by the mcid, and it reports no limit at
 *                     all when nothing is recommended. Its own values are kept in thresholdsNmathresh.
 *   fit(rows, opts)   network meta-analysis of study contrasts by generalised least squares (multi-arm
 *                     studies with their covariance), giving the pieces nma_thresh needs.
 *   analyse(rows, opts) = fit + nmaThresh, with a 95% interval and the invariant interval per data point.
 */
(function (global) {
  "use strict";

  function fail(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }
  var Z975 = 1.959963984540054;

  /* ---------- small dense matrix helpers ---------- */
  function zeros(r, c) { var m = new Array(r); for (var i = 0; i < r; i++) { m[i] = new Array(c); for (var j = 0; j < c; j++) m[i][j] = 0; } return m; }
  function mul(A, B) {
    var r = A.length, c = B[0].length, n = B.length, M = zeros(r, c);
    for (var i = 0; i < r; i++) for (var k = 0; k < n; k++) { var a = A[i][k]; if (a === 0) continue; for (var j = 0; j < c; j++) M[i][j] += a * B[k][j]; }
    return M;
  }
  function tr(A) { var r = A.length, c = A[0].length, M = zeros(c, r); for (var i = 0; i < r; i++) for (var j = 0; j < c; j++) M[j][i] = A[i][j]; return M; }
  function isDiagonal(A) { for (var i = 0; i < A.length; i++) for (var j = 0; j < A.length; j++) if (i !== j && A[i][j] !== 0) return false; return true; }
  function inverse(A) {   // Gauss-Jordan with partial pivoting
    var n = A.length, M = new Array(n), i, j, k;
    for (i = 0; i < n; i++) { M[i] = A[i].slice(); for (j = 0; j < n; j++) M[i].push(i === j ? 1 : 0); }
    for (k = 0; k < n; k++) {
      var p = k, big = Math.abs(M[k][k]);
      for (i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > big) { big = Math.abs(M[i][k]); p = i; }
      if (!(big > 0) || !isFinite(big)) fail("A matrix that has to be inverted is singular.");
      if (p !== k) { var t = M[p]; M[p] = M[k]; M[k] = t; }
      var d = M[k][k];
      for (j = 0; j < 2 * n; j++) M[k][j] /= d;
      for (i = 0; i < n; i++) if (i !== k) { var f = M[i][k]; if (f !== 0) for (j = 0; j < 2 * n; j++) M[i][j] -= f * M[k][j]; }
    }
    return M.map(function (row) { return row.slice(n); });
  }

  /* contrasts d_ab in the package's order: (1,2), (1,3), ..., (1,K), (2,3), ... (1-based treatment numbers) */
  function contrasts(K) { var out = []; for (var a = 1; a < K; a++) for (var b = a + 1; b <= K; b++) out.push({ a: a, b: b }); return out; }
  function sign(x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }

  /* ---------- nma_thresh ---------- */
  function nmaThresh(args) {
    var meanDk = args.meanDk, lhood = args.lhood, post = args.post;
    var isFE = (args.nmatype || "fixed") === "fixed";
    if (!isFE && args.nmatype !== "random") fail('nmatype should be one of "fixed" or "random"');
    var N = lhood.length, K = meanDk.length + 1, i, j;
    if (lhood.some(function (r) { return r.length !== N; })) fail("Likelihood covariance matrix lhood should be square.");
    var X = args.X, muDesign = isFE ? null : (args.muDesign || null), deltaDesign = isFE ? null : (args.deltaDesign || null);
    if (isFE) { if (!X) fail("Design matrix X must be provided for FE models."); if (X.length !== N || X[0].length !== K - 1) fail("Design matrix X should be N x (K-1)."); }
    var m = 0, nDelta = 0;
    if (!isFE) {
      if (muDesign) { if (muDesign.length !== N) fail("Number of rows in mu.design does not equal N."); m = muDesign[0].length; }
      if (!deltaDesign) { deltaDesign = zeros(N, N); for (i = 0; i < N; i++) deltaDesign[i][i] = 1; }
      else if (deltaDesign.length !== N) fail("Number of rows in delta.design does not equal N.");
      nDelta = deltaDesign[0].length;
    }
    if (post.length !== nDelta + m + K - 1 || post.some(function (r) { return r.length !== post.length; }))
      fail(isFE ? "Posterior covariance matrix should be K-1 square." : "Posterior covariance matrix should be n.delta+m+K-1 square.");
    var optMax = args.optMax !== false, trtRank = args.trtRank === undefined ? 1 : args.trtRank;
    if (trtRank !== Math.round(trtRank)) fail("trt.rank should be a single integer.");
    if (trtRank < 1 || trtRank > K) fail("trt.rank should be between 1 and K (number of trts).");
    var trtCode = args.trtCode || null;
    if (!trtCode) { trtCode = []; for (i = 1; i <= K; i++) trtCode.push(i); }
    else if (trtCode.length !== K) fail("trt.code should be of length K.");
    var trtSub = args.trtSub || trtCode;
    if (trtSub.length > K) fail("Length of trt.sub should be <= K.");
    var subInternal = [];   // 1-based
    for (i = 0; i < K; i++) if (trtSub.indexOf(trtCode[i]) >= 0) subInternal.push(i + 1);
    if (trtRank > trtSub.length) fail("trt.rank is larger than the length of trt.sub");
    var mcid = args.mcid === undefined ? 0 : args.mcid;
    if (typeof mcid !== "number" || !(mcid >= 0)) fail("mcid should be a single non-negative numeric value");
    var mcidType = args.mcidType || "decision";
    if (mcidType !== "decision" && mcidType !== "change") fail("mcid.type should be 'decision' or 'change'");
    if (mcid > 0 && mcidType === "decision" && trtRank > 1) fail("Can't use mcid decision rule and trt.rank at the same time.");

    var dab = contrasts(K), nC = dab.length;
    var D = zeros(nC, K - 1);
    for (i = 0; i < nC; i++) { if (dab[i].a > 1) D[i][dab[i].a - 2] = -1; D[i][dab[i].b - 2] = 1; }
    var contr = new Array(nC);
    for (i = 0; i < nC; i++) { var s = 0; for (j = 0; j < K - 1; j++) s += D[i][j] * meanDk[j]; contr[i] = s; }

    // influence matrix H: (K-1) x N
    var H;
    if (isFE) {
      var Linv;
      if (!isDiagonal(lhood)) Linv = inverse(lhood);
      else { Linv = zeros(N, N); for (i = 0; i < N; i++) Linv[i][i] = 1 / lhood[i][i]; }   // an infinite variance gives 0
      H = mul(post, mul(tr(X), Linv));
    } else {
      var Bstar = zeros(K - 1, nDelta);
      for (i = 0; i < K - 1; i++) for (j = 0; j < nDelta; j++) Bstar[i][j] = post[i][K - 1 + j];
      var left = mul(Bstar, tr(deltaDesign));
      if (m > 0) {
        var Cstar = zeros(K - 1, m);
        for (i = 0; i < K - 1; i++) for (j = 0; j < m; j++) Cstar[i][j] = post[i][K - 1 + nDelta + j];
        var add = mul(Cstar, tr(muDesign));
        for (i = 0; i < K - 1; i++) for (j = 0; j < N; j++) left[i][j] += add[i][j];
      }
      H = mul(left, inverse(lhood));
    }

    // solution matrix U: nC x N
    var DH = mul(D, H), U = zeros(nC, N), snapped = 0;
    if (args.snapZero !== false) {
      // A data point that cannot move a contrast has an influence of exactly 0 on it. In floating point the 0 comes out
      // as rounding noise (1e-17), and its reciprocal as a "threshold" of 1e15: such influences are set to 0 here.
      var hmax = 0;
      for (i = 0; i < K - 1; i++) for (j = 0; j < N; j++) if (isFinite(H[i][j])) hmax = Math.max(hmax, Math.abs(H[i][j]));
      for (i = 0; i < nC; i++) for (j = 0; j < N; j++) {
        var parts = (dab[i].a > 1 ? Math.abs(H[dab[i].a - 2][j]) : 0) + Math.abs(H[dab[i].b - 2][j]);
        if (DH[i][j] !== 0 && Math.abs(DH[i][j]) <= 1e-10 * parts + 1e-13 * hmax) { DH[i][j] = 0; snapped++; }
      }
    }
    for (i = 0; i < nC; i++) {
      var f = (mcid > 0 && mcidType === "change") ? (-contr[i] - sign(contr[i]) * mcid) : (-contr[i] + sign(contr[i]) * mcid);
      for (j = 0; j < N; j++) U[i][j] = (1 / DH[i][j]) * f;
    }

    // the treatment(s) whose position is examined
    var dSub = [0].concat(meanDk), inSub = function (t) { return subInternal.indexOf(t) >= 0; };
    var decision = mcid > 0 && mcidType === "decision", kstar = [];
    if (decision) {
      var best = optMax ? -Infinity : Infinity;
      for (i = 1; i <= K; i++) if (inSub(i)) best = optMax ? Math.max(best, dSub[i - 1]) : Math.min(best, dSub[i - 1]);
      for (i = 1; i <= K; i++) if (inSub(i)) {
        var dv = dSub[i - 1];
        if (optMax ? (dv >= mcid && best - dv <= mcid) : (dv <= -mcid && best - dv >= -mcid)) kstar.push(i);
      }
    } else {
      var ord = subInternal.slice().sort(function (p, q) { var c = optMax ? dSub[q - 1] - dSub[p - 1] : dSub[p - 1] - dSub[q - 1]; return c !== 0 ? c : p - q; });
      kstar = [ord[trtRank - 1]];
    }
    var isK = function (t) { return kstar.indexOf(t) >= 0; };
    var rowsK = [];
    for (i = 0; i < nC; i++) {
      var a = dab[i].a, b = dab[i].b;
      if (decision ? ((isK(a) && inSub(b)) || (isK(b) && inSub(a))) : ((isK(a) !== isK(b)) && inSub(a) && inSub(b))) rowsK.push(i);
    }

    var thresholds = [], undefinedCells = 0;
    for (j = 0; j < N; j++) {
      var x = rowsK.map(function (r) { return U[r][j]; });
      var cs = rowsK.map(function (r) { return dab[r]; });
      undefinedCells += x.filter(function (v) { return isNaN(v); }).length;
      var hcol = H.map(function (row) { return row[j]; });
      thresholds.push(decision ? intMcid(x, kstar, trtCode, cs, meanDk, hcol, optMax) : intStandard(x, kstar[0], trtCode, cs));
    }
    var thresholdsNmathresh = null;
    if (decision) {
      thresholdsNmathresh = thresholds;
      thresholds = [];
      for (j = 0; j < N; j++) thresholds.push(mcidExact(j, dSub, DH, contr, dab, subInternal, kstar, trtCode, mcid, optMax));
    }
    return {
      thresholds: thresholds, thresholdsNmathresh: thresholdsNmathresh, U: U, Ukstar: rowsK.map(function (r) { return U[r]; }), H: H,
      kstar: kstar.map(function (t) { return trtCode[t - 1]; }), kstarInternal: kstar,
      contrasts: dab, contr: contr, rowsKstar: rowsK, undefinedCells: undefinedCells, snapped: snapped
    };
  }

  // standard rule: nearest sign change of a contrast with the examined treatment, on each side.
  // A 0/0 cell (two treatments exactly tied and a data point with no influence on their contrast) is "no threshold";
  // R stops there with "missing value where TRUE/FALSE needed".
  function intStandard(x, kstar, trtCode, cs) {
    var hi = Infinity, lo = -Infinity, iHi = [], iLo = [], i;
    for (i = 0; i < x.length; i++) { if (isFinite(x[i]) && x[i] > 0 && x[i] < hi) hi = x[i]; if (isFinite(x[i]) && x[i] < 0 && x[i] > lo) lo = x[i]; }
    for (i = 0; i < x.length; i++) { if (x[i] === hi) iHi.push(i); if (x[i] === lo) iLo.push(i); }
    var other = function (idx) { return idx.map(function (q) { return trtCode[(cs[q].a === kstar ? cs[q].b : cs[q].a) - 1]; }); };
    return { lo: lo, loNewKstar: isFinite(lo) ? other(iLo) : null, hi: hi, hiNewKstar: isFinite(hi) ? other(iHi) : null };
  }

  // mcid decision rule: step outwards along the solutions until the set of acceptable treatments changes
  function intMcid(x, kstar, trtCode, cs, meanDk, hcol, optMax) {
    var dkSet = {}, i;
    cs.forEach(function (c) { dkSet[c.a] = 1; dkSet[c.b] = 1; });
    var dk = Object.keys(dkSet).map(Number).sort(function (p, q) { return p - q; });
    function side(neg) {
      var idx = [];
      for (i = 0; i < x.length; i++) if (isFinite(x[i]) && (neg ? x[i] < 0 : x[i] > 0)) idx.push(i);
      idx.sort(function (p, q) { var c = neg ? x[q] - x[p] : x[p] - x[q]; return c !== 0 ? c : p - q; });
      for (var s = 0; s < idx.length; s++) {
        var q = idx[s], ab = [cs[q].a, cs[q].b], xv = x[q];
        if (ab[0] === 1) return { v: xv, set: kstar.filter(function (t) { return t !== ab[1]; }) };   // dropped below the mcid
        var dAll = [0].concat(meanDk.map(function (d, r) { return d + xv * hcol[r]; }));
        var dthr = dk.map(function (t) { return dAll[t - 1]; });
        var ext = optMax ? Math.max.apply(null, dthr) : Math.min.apply(null, dthr);
        var kthr = dk.filter(function (t, r) { return dthr[r] === ext; });
        if (ab.some(function (t) { return kthr.indexOf(t) >= 0; })) {
          var notBest = ab.filter(function (t) { return kthr.indexOf(t) < 0; });
          if (ab.every(function (t) { return kstar.indexOf(t) >= 0; })) return { v: xv, set: kstar.filter(function (t) { return notBest.indexOf(t) < 0; }) };
          return { v: xv, set: kstar.concat(notBest).sort(function (p2, q2) { return p2 - q2; }) };
        }
      }
      return { v: neg ? -Infinity : Infinity, set: null };
    }
    var L = side(true), Hh = side(false), lab = function (set) { return set === null ? null : set.map(function (t) { return trtCode[t - 1]; }); };
    return { lo: L.v, loNewKstar: lab(L.set), hi: Hh.v, hiNewKstar: lab(Hh.set) };
  }

  // mcid decision rule, exact. The recommended set is every treatment that beats treatment 1 by at least the mcid and is
  // within the mcid of the best. Moving data point j by x moves each effect in a straight line, d_k + x * h_k, so the set
  // can only change where an effect crosses the mcid or where two effects come to differ by exactly the mcid. Those
  // points are listed for both directions of every pair, and the set is evaluated just beyond each one in turn: the
  // threshold is the first point after which the set is no longer the present one. An empty new set (nothing is
  // recommended any more) is the array [], and null still means "no limit".
  function mcidExact(j, dSub, DH, contr, dab, subInternal, kstar, trtCode, mcid, optMax) {
    var K = dSub.length, hk = new Array(K), i, inSub = function (t) { return subInternal.indexOf(t) >= 0; };
    for (i = 0; i < K; i++) hk[i] = 0;
    for (i = 0; i < dab.length; i++) if (dab[i].a === 1) hk[dab[i].b - 1] = DH[i][j];      // snapped influence on d_1b
    function setAt(x) {
      var best = optMax ? -Infinity : Infinity, t, dv, out = [];
      for (t = 1; t <= K; t++) if (inSub(t)) { dv = dSub[t - 1] + x * hk[t - 1]; best = optMax ? Math.max(best, dv) : Math.min(best, dv); }
      for (t = 1; t <= K; t++) if (inSub(t)) {
        dv = dSub[t - 1] + x * hk[t - 1];
        if (optMax ? (dv >= mcid && best - dv <= mcid) : (dv <= -mcid && best - dv >= -mcid)) out.push(t);
      }
      return out;
    }
    var same = function (p, q) { return p.length === q.length && p.every(function (t, r) { return t === q[r]; }); };
    // A crossing at 0 (an effect or a difference exactly on the mcid now) counts: any move that way may change the set.
    var cand = [], add = function (x) { if (isFinite(x)) cand.push(x + 0); };   // + 0 turns -0 into 0
    for (i = 0; i < dab.length; i++) {
      var a = dab[i].a, b = dab[i].b, g = DH[i][j];
      if (!inSub(b) || g === 0 || !isFinite(g)) continue;
      // b reaches or leaves the mcid against treatment 1; setAt() tests that even when treatment 1 is not in the subset
      if (a === 1) add(((optMax ? mcid : -mcid) - contr[i]) / g);
      else if (inSub(a)) { add((mcid - contr[i]) / g); add((-mcid - contr[i]) / g); }     // a and b come to differ by exactly the mcid
    }
    function side(neg) {
      var c = cand.filter(function (x) { return neg ? x <= 0 : x >= 0; }).sort(function (p, q) { return Math.abs(p) - Math.abs(q); });
      for (var s = 0; s < c.length; s++) {
        var next = s + 1 < c.length ? c[s + 1] : c[s] + (neg ? -1 : 1) * Math.max(1, Math.abs(c[s]));
        if (next === c[s]) continue;
        var now = setAt((c[s] + next) / 2);
        if (!same(now, kstar)) return { v: c[s], set: now };
      }
      return { v: neg ? -Infinity : Infinity, set: null };
    }
    var L = side(true), Hh = side(false), lab = function (set) { return set === null ? null : set.map(function (t) { return trtCode[t - 1]; }); };
    return { lo: L.v, loNewKstar: lab(L.set), hi: Hh.v, hiNewKstar: lab(Hh.set) };
  }

  /* ---------- network meta-analysis of study contrasts ---------- */
  // rows: [{study, t1, t2, te, se}] with te = effect of t1 against t2 (netmeta's convention).
  function fit(rows, opts) {
    opts = opts || {};
    var tau2 = opts.tau2 === undefined || opts.tau2 === null ? 0 : opts.tau2;
    if (typeof tau2 !== "number" || !(tau2 >= 0) || !isFinite(tau2)) fail("τ² must be 0 or above.");
    if (!rows || !rows.length) fail("No comparisons to analyse.");
    var names = {}, i, j;
    rows.forEach(function (r) {
      if (r.t1 === r.t2) fail("Study " + r.study + " compares " + r.t1 + " with itself.");
      if (!(r.se > 0) || !isFinite(r.se) || !isFinite(r.te)) fail("Study " + r.study + ": every comparison needs an effect and a standard error above 0.");
      names[r.t1] = 1; names[r.t2] = 1;
    });
    var trts = Object.keys(names).sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; });
    if (opts.reference !== undefined && opts.reference !== null && opts.reference !== "") {
      if (trts.indexOf(opts.reference) < 0) fail("The reference treatment " + opts.reference + " is not in the data.");
      trts = [opts.reference].concat(trts.filter(function (t) { return t !== opts.reference; }));
    }
    var K = trts.length, idx = {};
    trts.forEach(function (t, q) { idx[t] = q + 1; });
    if (K < 2) fail("Need at least 2 treatments.");

    // group by study, keeping the order of first appearance
    var order = [], by = {};
    rows.forEach(function (r) { var key = String(r.study); if (!by[key]) { by[key] = []; order.push(key); } by[key].push(r); });
    var points = [], blocks = [];
    order.forEach(function (key) {
      var rs = by[key], arms = {};
      rs.forEach(function (r) { arms[r.t1] = 1; arms[r.t2] = 1; });
      var A = Object.keys(arms).sort(function (a, b) { return idx[a] - idx[b]; }), mA = A.length;
      var te = {}, vv = {};
      rs.forEach(function (r) {
        var k1 = r.t1 + "\u0001" + r.t2, k2 = r.t2 + "\u0001" + r.t1;
        if (te[k1] !== undefined) fail("Study " + key + " lists the comparison " + r.t1 + " with " + r.t2 + " twice.");
        te[k1] = r.te; te[k2] = -r.te; vv[k1] = vv[k2] = r.se * r.se;
      });
      if (rs.length !== mA * (mA - 1) / 2) fail("Study " + key + " has " + mA + " arms, so it needs all " + (mA * (mA - 1) / 2) + " comparisons between them (it has " + rs.length + ").");
      var base = A[0], start = points.length, s0 = 0;
      if (mA > 2) {
        // arm variances from the comparison variances: v_ab = s_a + s_b (least squares; exact for 3 arms)
        var tot = 0, rowSum = {};
        A.forEach(function (a) { rowSum[a] = 0; });
        for (i = 0; i < mA; i++) for (j = i + 1; j < mA; j++) { var v = vv[A[i] + "\u0001" + A[j]]; tot += v; rowSum[A[i]] += v; rowSum[A[j]] += v; }
        var sArm = {};
        A.forEach(function (a) { sArm[a] = (rowSum[a] - tot / (mA - 1)) / (mA - 2); });
        for (i = 0; i < mA; i++) {
          if (!(sArm[A[i]] > 0)) fail("Study " + key + ": the standard errors of its comparisons do not fit a multi-arm study (arm " + A[i] + " would have a variance of 0 or below).");
          for (j = i + 1; j < mA; j++) {
            var v2 = vv[A[i] + "\u0001" + A[j]];
            if (Math.abs(sArm[A[i]] + sArm[A[j]] - v2) > 1e-6 * v2) fail("Study " + key + ": the standard errors of its comparisons are not consistent with one another.");
            if (i > 0) { var d = te[A[j] + "\u0001" + base] - te[A[i] + "\u0001" + base], g = te[A[j] + "\u0001" + A[i]]; if (Math.abs(d - g) > 1e-6 * Math.max(1, Math.abs(g), Math.sqrt(v2))) fail("Study " + key + ": the effects of its comparisons are not consistent with one another."); }
          }
        }
        s0 = sArm[base];
      }
      for (i = 1; i < mA; i++) points.push({ study: key, k: A[i], b: base, y: te[A[i] + "\u0001" + base], v: vv[A[i] + "\u0001" + base] });
      blocks.push({ start: start, n: mA - 1, cov: s0 });
    });
    var N = points.length, L = zeros(N, N), X = zeros(N, K - 1);
    blocks.forEach(function (bk) {
      for (i = 0; i < bk.n; i++) for (j = 0; j < bk.n; j++)
        L[bk.start + i][bk.start + j] = i === j ? points[bk.start + i].v + tau2 : bk.cov + tau2 / 2;
    });
    points.forEach(function (p, r) { X[r][idx[p.k] - 2] = 1; if (idx[p.b] > 1) X[r][idx[p.b] - 2] = -1; });
    // connected network?
    var comp = trts.map(function (t, q) { return q; }), find = function (q) { while (comp[q] !== q) q = comp[q]; return q; };
    points.forEach(function (p) { comp[find(idx[p.k] - 1)] = find(idx[p.b] - 1); });
    for (i = 1; i < K; i++) if (find(i) !== find(0)) fail("The network is not connected: " + trts[i] + " cannot be compared with " + trts[0] + ".");
    var Linv = inverse(L), XtLi = mul(tr(X), Linv), post = inverse(mul(XtLi, X));
    var y = points.map(function (p) { return [p.y]; });
    var meanDk = mul(post, mul(XtLi, y)).map(function (r) { return r[0]; });
    return { treatments: trts, K: K, N: N, points: points, lhood: L, X: X, post: post, meanDk: meanDk, tau2: tau2 };
  }

  function analyse(rows, opts) {
    opts = opts || {};
    var f = fit(rows, opts);
    var th = nmaThresh({
      meanDk: f.meanDk, lhood: f.lhood, post: f.post, nmatype: "fixed", X: f.X, optMax: opts.optMax !== false,
      trtRank: opts.trtRank, trtCode: f.treatments, trtSub: opts.trtSub, mcid: opts.mcid, mcidType: opts.mcidType
    });
    var pts = f.points.map(function (p, q) {
      var t = th.thresholds[q], sd = Math.sqrt(f.lhood[q][q]);
      var ciLo = p.y - Z975 * sd, ciHi = p.y + Z975 * sd;
      // share of the 95% interval that lies inside the invariant interval (below 1: the result could change within sampling error)
      var cov = Math.min(t.lo / (ciLo - p.y), t.hi / (ciHi - p.y));
      return { study: p.study, k: p.k, b: p.b, y: p.y, se: sd, ciLo: ciLo, ciHi: ciHi, lo: t.lo, hi: t.hi,
               invLo: p.y + t.lo, invHi: p.y + t.hi, loNewKstar: t.loNewKstar, hiNewKstar: t.hiNewKstar, coverage: cov, sensitive: cov < 1,
               nmathresh: th.thresholdsNmathresh ? th.thresholdsNmathresh[q] : null };
    });
    // where nmathresh::nma_thresh reports another limit than the exact one (mcid decision rule only)
    var close = function (u, v) { return u === v || (isFinite(u) && isFinite(v) && Math.abs(u - v) <= 1e-9 * Math.max(Math.abs(u), Math.abs(v), 1e-300)); };
    pts.forEach(function (p) { p.differsFromNmathresh = !!p.nmathresh && !(close(p.lo, p.nmathresh.lo) && close(p.hi, p.nmathresh.hi)); });
    var est = f.treatments.map(function (t, q) { return { treatment: t, d: q === 0 ? 0 : f.meanDk[q - 1], se: q === 0 ? 0 : Math.sqrt(f.post[q - 1][q - 1]) }; });
    return { fit: f, thresh: th, points: pts, estimates: est, kstar: th.kstar, optMax: opts.optMax !== false, tau2: f.tau2,
             mcid: opts.mcid || 0, mcidType: opts.mcidType || "decision", trtRank: opts.trtRank || 1 };
  }

  /* ---------- parsing ---------- */
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  function num(s) { s = (s == null ? "" : String(s)).trim(); return NUM.test(s) ? Number(s) : NaN; }
  var ALIASES = { study: "study", studlab: "study", label: "study", trial: "study", treat1: "t1", t1: "t1", treatment1: "t1", treat2: "t2", t2: "t2", treatment2: "t2",
                  te: "te", effect: "te", yi: "te", sete: "se", se: "se", sei: "se" };
  function parse(text) {
    var lines = String(text == null ? "" : text).split(/\r?\n/), cols = null, rows = [], rejected = [];
    for (var li = 0; li < lines.length; li++) {
      var raw = lines[li], t = raw.trim();
      if (!t || t.charAt(0) === "#") continue;
      var sep = t.indexOf("\t") >= 0 ? "\t" : t.indexOf(";") >= 0 ? ";" : ",";
      var f = t.split(sep).map(function (s) { return s.trim(); });
      if (!cols) {
        var nm = f.map(function (s) { return ALIASES[s.toLowerCase().replace(/[^a-z0-9]/g, "")]; });
        if (nm.filter(Boolean).length === f.length && f.length >= 5) {
          var seen = {};
          for (var c = 0; c < nm.length; c++) { if (seen[nm[c]]) return { rows: [], rejected: [], error: "The heading line names the column '" + nm[c] + "' twice." }; seen[nm[c]] = 1; }
          if (!(seen.study && seen.t1 && seen.t2 && seen.te && seen.se)) return { rows: [], rejected: [], error: "The heading line needs study, treat1, treat2, TE and seTE." };
          cols = nm; continue;
        }
        cols = ["study", "t1", "t2", "te", "se"];
      }
      if (sep === "," && /,\s/.test(t) && /\d,\d/.test(t)) { rejected.push({ line: li + 1, text: raw, reason: "looks like decimal commas (use a decimal point, or ; between values)" }); continue; }
      if (f.length !== cols.length) { rejected.push({ line: li + 1, text: raw, reason: "expected " + cols.length + " values, found " + f.length }); continue; }
      var r = {}, bad = null;
      for (var j = 0; j < cols.length; j++) {
        if (cols[j] === "te" || cols[j] === "se") { var x = num(f[j]); if (isNaN(x)) { bad = "'" + f[j] + "' is not a number"; break; } r[cols[j]] = x; }
        else { if (!f[j]) { bad = "empty " + (cols[j] === "study" ? "study" : "treatment") + " name"; break; } r[cols[j]] = f[j]; }
      }
      if (!bad && !(r.se > 0)) bad = "the standard error must be above 0";
      if (!bad && r.t1 === r.t2) bad = "the two treatments are the same";
      if (bad) { rejected.push({ line: li + 1, text: raw, reason: bad }); continue; }
      rows.push(r);
    }
    return { rows: rows, rejected: rejected, error: null };
  }

  /* ---------- R code and CSV ---------- */
  function rVec(a) { return "c(" + a.map(function (x) { return x === Infinity ? "Inf" : x === -Infinity ? "-Inf" : String(x); }).join(", ") + ")"; }
  function rCode(res) {
    var f = res.fit, L = [], flat = function (M) { var o = []; M.forEach(function (r) { r.forEach(function (x) { o.push(x); }); }); return o; };
    L.push("library(nmathresh)");
    L.push("# data points: one comparison with the baseline arm per study arm, in the order of the table");
    L.push("y <- " + rVec(f.points.map(function (p) { return p.y; })));
    L.push("N <- " + f.N + "; K <- " + f.K);
    L.push("trt <- c(" + f.treatments.map(function (t) { return JSON.stringify(t); }).join(", ") + ")");
    L.push("# covariance matrix of the data points" + (f.tau2 > 0 ? " (with tau2 = " + f.tau2 + ")" : ""));
    L.push("V <- matrix(" + rVec(flat(f.lhood)) + ", N, N, byrow = TRUE)");
    L.push("X <- matrix(" + rVec(flat(f.X)) + ", N, K - 1, byrow = TRUE)");
    L.push("post <- solve(t(X) %*% solve(V) %*% X)            # covariance of the treatment effects");
    L.push("d <- as.vector(post %*% t(X) %*% solve(V) %*% y)   # treatment effects against " + f.treatments[0]);
    var a = "mean.dk = d, lhood = V, post = post, nmatype = \"fixed\", X = X, opt.max = " + (res.optMax ? "TRUE" : "FALSE") + ", trt.code = trt";
    if (res.trtRank > 1) a += ", trt.rank = " + res.trtRank;
    if (res.mcid > 0) a += ", mcid = " + res.mcid + ", mcid.type = \"" + res.mcidType + "\"";
    L.push("thresh <- nma_thresh(" + a + ")");
    L.push("thresh$thresholds");
    if (res.mcid > 0 && res.mcidType === "decision") {
      var nd = res.points.filter(function (p) { return p.differsFromNmathresh; }).length;
      L.push("# With mcid.type = \"decision\", nmathresh 0.1.6 solves one crossing per pair of treatments and reports no limit when");
      L.push("# nothing is recommended. The page's table gives the limits found by following every treatment effect as the data");
      L.push("# point moves; " + (nd ? nd + " of its " + res.points.length + " rows differ from thresh$thresholds." : "here they agree with thresh$thresholds."));
    }
    return L.join("\n");
  }
  function csvCell(x) {
    if (x === null || x === undefined) return "";
    if (typeof x === "number") return isFinite(x) ? String(x) : (isNaN(x) ? "" : (x > 0 ? "Inf" : "-Inf"));
    var s = String(x);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csv(res) {
    var nm = res.points.some(function (p) { return !!p.nmathresh; });
    var L = [["study", "treatment", "baseline", "effect", "se", "ci_lower", "ci_upper", "threshold_lower", "new_choice_lower", "threshold_upper", "new_choice_upper", "invariant_lower", "invariant_upper", "within_95_interval"].concat(nm ? ["nmathresh_threshold_lower", "nmathresh_threshold_upper"] : []).join(",")];
    res.points.forEach(function (p) {
      L.push([p.study, p.k, p.b, p.y, p.se, p.ciLo, p.ciHi, p.lo, p.loNewKstar ? p.loNewKstar.join(" + ") : "", p.hi, p.hiNewKstar ? p.hiNewKstar.join(" + ") : "", p.invLo, p.invHi, p.sensitive ? "yes" : "no"].concat(nm ? [p.nmathresh.lo, p.nmathresh.hi] : []).map(csvCell).join(","));
    });
    L.push("");
    L.push("treatment,effect_vs_" + csvCell(res.fit.treatments[0]) + ",se");
    res.estimates.forEach(function (e) { L.push([e.treatment, e.d, e.se].map(csvCell).join(",")); });
    return L.join("\n") + "\n";
  }

  /*EXAMPLES*/
  var EXAMPLES = {"Senn2013":{"title":"Glucose-lowering drugs: change in HbA1c (lower is better)","optMax":false,"study":["DeFronzo1995","Lewin2007","Willms1999","Davidson2007","Wolffenbuttel1999","Kipnes2001","Kerenyi2004","Hanefeld2004","Derosa2004","Baksi2004","Rosenstock2008","Zhu2003","Yang2003","Vongthavaravat2002","Oyama2008","Costa1997","Hermansen2007","Garber2008","Alex1998","Johnston1994","Johnston1998a","Kim2007","Johnston1998b","Gonzalez-Ortiz2004","Stucci1996","Moulin2006","Willms1999","Willms1999"],"t1":["metf","metf","metf","rosi","rosi","piog","rosi","piog","piog","rosi","rosi","rosi","rosi","rosi","acar","acar","sita","vild","metf","migl","migl","rosi","migl","metf","benf","benf","metf","acar"],"t2":["plac","plac","acar","plac","plac","plac","plac","metf","rosi","plac","plac","plac","metf","sulf","sulf","plac","plac","plac","sulf","plac","plac","metf","plac","plac","plac","plac","plac","plac"],"te":[-1.9,-0.82,-0.2,-1.34,-1.1,-1.3,-0.77,0.16,0.1,-1.3,-1.09,-1.5,-0.14,-1.2,-0.4,-0.8,-0.57,-0.7,-0.37,-0.74,-1.41,0,-0.68,-0.4,-0.23,-1.01,-1.2,-1],"se":[0.1414,0.0992,0.3579,0.1435,0.1141,0.1268,0.1078,0.0849,0.1831,0.1014,0.2263,0.1624,0.2239,0.1436,0.1549,0.1432,0.1291,0.1273,0.1184,0.1839,0.2235,0.2339,0.2828,0.4356,0.3467,0.1366,0.3758,0.4669]},"smokingcessation":{"title":"Smoking cessation: log odds ratio of quitting (higher is better)","optMax":true,"study":["1","1","1","2","2","2","3","4","5","6","7","8","9","10","11","12","13","14","15","16","17","18","19","20","21","22","23","24"],"t1":["A","A","C","B","B","C","A","A","A","A","A","A","A","A","A","A","A","A","A","A","A","A","A","A","B","B","C","C"],"t2":["C","D","D","C","D","D","C","C","C","C","C","C","C","B","B","C","C","C","D","B","C","C","C","C","C","D","D","D"],"te":[-1.051293027,-0.1285275749,0.9227654521,-0.001244555232,-0.2253332862,-0.224088731,-2.202289286,-0.8703536367,-0.4156485219,-2.779683746,-2.705393275,-2.425187415,-0.4436168741,0.01596493573,-0.3935045436,-0.3904122683,-0.1063356498,-0.583398287,-3.52251683,-0.6795942142,-0.5396798455,0.1255050818,0.2399701616,-0.03895600692,0.1516845873,-1.043486306,-0.6807246606,0.4054651081],"se":[0.4132432314,0.4759802505,0.3997971603,0.4504069577,0.3839393458,0.372299504,0.1430438652,0.791093254,0.1557328979,1.46984025,0.6251608188,1.04225123,0.5219769085,0.1699150459,0.3265754462,0.168017708,0.5955996823,0.2983467283,1.49699705,0.4411157965,0.1401199172,0.3199924219,0.1736564341,0.1873842042,0.4289752856,0.448979522,0.4092393577,0.7139060413]},"Dong2013":{"title":"Inhaled drugs in COPD: log odds ratio of death (lower is better)","optMax":false,"study":["1","2","3","4","6","7","8","9","10","11","12","13","13","13","14","15","16","17","18","19","20","21","22","23","24","26","27","28","29","30","31","32","32","32","34","35","35","35","35","35","35","36","36","36","36","36","36","38","38","38","38","38","38","39","39","39","39","39","39","40","40","40","40","40","40"],"t1":["TIO-SMI","TIO-SMI","TIO-HH","TIO-HH","TIO-HH","TIO-HH","TIO-HH","TIO-HH","TIO-HH","TIO-HH","TIO-HH","TIO-HH","TIO-HH","LABA","TIO-HH","LABA","LABA","LABA","ICS","ICS","ICS","ICS","ICS","ICS","ICS","LABA-ICS","LABA-ICS","LABA-ICS","LABA-ICS","LABA-ICS","LABA-ICS","LABA-ICS","LABA-ICS","LABA","LABA-ICS","LABA-ICS","LABA-ICS","LABA-ICS","LABA","LABA","ICS","LABA-ICS","LABA-ICS","LABA-ICS","LABA","LABA","ICS","LABA-ICS","LABA-ICS","LABA-ICS","LABA","LABA","ICS","LABA-ICS","LABA-ICS","LABA-ICS","LABA","LABA","ICS","LABA-ICS","LABA-ICS","LABA-ICS","LABA","LABA","ICS"],"t2":["Placebo","Placebo","Placebo","Placebo","Placebo","Placebo","Placebo","Placebo","Placebo","Placebo","LABA","LABA","Placebo","Placebo","LABA-ICS","Placebo","Placebo","Placebo","Placebo","Placebo","Placebo","Placebo","Placebo","Placebo","Placebo","LABA","LABA","LABA","LABA","LABA","LABA","LABA","Placebo","Placebo","Placebo","ICS","LABA","Placebo","ICS","Placebo","Placebo","ICS","LABA","Placebo","ICS","Placebo","Placebo","ICS","LABA","Placebo","ICS","Placebo","Placebo","ICS","LABA","Placebo","ICS","Placebo","Placebo","ICS","LABA","Placebo","ICS","Placebo","Placebo"],"te":[0.3275003844,0.6541653875,-0.07963999796,-0.6233941418,0.6436717057,-0.6499750087,-0.115440447,1.080093241,0.1510777546,-0.5605370225,-0.2122025461,-1.79675948,-1.624513575,0.1722459048,0.6088868369,0.1919524499,1.247032294,-0.668454568,0,2.000187036,2.213822469,-0.1324245856,-0.2120235003,-0.2302610191,-1.645155995,1.883350862,-0.3876755665,0.6853851752,-0.2963117942,-0.7312989465,-0.3364722366,-0.1325125438,-0.1614401807,-0.02892763691,0.9213540338,0.1312166632,0.8603389462,0.915335622,-0.729122283,0.05499667575,0.7841189588,-0.2779966654,-0.0722158413,-0.2097372755,-0.2057808241,-0.1375214342,0.06825938988,-0.3641937764,-0.3695991949,-1.258396786,0.005405418567,-0.8887975913,-0.8942030099,-0.1743215141,-0.9840266153,0.008000042667,0.8097051012,0.992026658,0.1823215568,0.1367440483,-0.03526813884,-0.4356181463,0.1720121871,-0.4003500074,-0.5723621946],"se":[0.2158054354,0.3768333635,0.0763347598,0.7122839186,0.5671642323,1.236442635,0.521418807,1.644295253,0.3167384916,0.5392417944,0.1702894178,1.08243554,1.097736494,0.6096757974,0.2776681331,0.6108087764,1.514132656,1.22877095,0.6452855512,1.516980416,1.496268985,0.2547245709,0.4776789957,0.6813479696,1.553798658,1.469739246,0.6494225596,0.7107564436,0.5079963624,0.8722976265,0.6048517575,0.6292163147,0.6292638134,0.7100233066,1.552455507,0.8048064761,1.071253485,1.071165226,1.227679344,1.416643233,1.227602332,0.103687911,0.1074543502,0.104933619,0.1022581506,0.103521065,0.09960600578,0.9158808546,0.9158888302,0.805289383,0.8198000436,0.6940643789,0.6940538543,0.6121003142,0.533920755,0.6387488771,0.5017031381,0.5338907867,0.6120741737,0.6138391555,0.5860136803,0.5364981954,0.6139838914,0.5366637902,0.5669166597]}};
  /*/EXAMPLES*/

  var api = { nmaThresh: nmaThresh, fit: fit, analyse: analyse, parse: parse, rCode: rCode, csv: csv, EXAMPLES: EXAMPLES,
              _inverse: inverse, _mul: mul, _contrasts: contrasts };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNmaThresh = api;
})(typeof window !== "undefined" ? window : globalThis);
