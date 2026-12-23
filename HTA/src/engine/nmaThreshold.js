/* threshold.js: threshold analysis for a network meta-analysis (Phillippo et al. 2018, 2019).
 * How far could one study's result move, through bias or chance, before the recommended treatment changes?
 * Global AlmNmaThresh (browser) / module.exports (Node).
 *
 *   nmaThresh(args)   adapted from nmathresh::nma_thresh() (R package nmathresh 0.1.6, GPL-3): fixed and random
 *                     effects form, opt.max, trt.rank, trt.sub, mcid with both rules.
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

  // Use the same roundoff policy for initial MCID eligibility and its shift constraints.
  // Allow for accumulated fitting error as well as the final subtraction. Otherwise
  // an exact MCID can round below eligibility and a zero slope excludes it forever.
  function mcidTolerance(scale) { return 64 * Number.EPSILON * scale; }
  function mcidResidual(value, scale) {
    return Math.abs(value) <= mcidTolerance(scale) ? 0 : value;
  }

  // Initial and boundary ranks must agree on ties caused by arithmetic roundoff.
  // A boundary uses its one-sided slope; an initial or persistent tie uses code order.
  function rankCompare(c, scale, tie, p, q, optMax) {
    if (Math.abs(c) <= 32 * Number.EPSILON * scale) c = tie;
    return c !== 0 ? (optMax ? -c : c) : p - q;
  }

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
    if (!subInternal.length || subInternal.length !== trtSub.length) fail("trt.sub must contain distinct treatments present in trt.code.");
    if (trtRank > subInternal.length) fail("trt.rank is larger than the length of trt.sub");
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
    var dSub = [0].concat(meanDk);
    for (i = 0; i < nC; i++) {
      // Match the initial rank's roundoff policy when choosing the change-margin
      // direction. At a tie the lower treatment code ranks first, also for minimisation.
      var scale = Math.abs(dSub[dab[i].a - 1]) + Math.abs(dSub[dab[i].b - 1]);
      var changeSign = (Math.abs(contr[i]) <= 32 * Number.EPSILON * scale ? 0 : sign(contr[i])) || (optMax ? -1 : 1);
      var f = (mcid > 0 && mcidType === "change") ? (-contr[i] - changeSign * mcid) : (-contr[i] + sign(contr[i]) * mcid);
      for (j = 0; j < N; j++) U[i][j] = (1 / DH[i][j]) * f;
    }

    // the treatment(s) whose position is examined
    var inSub = function (t) { return subInternal.indexOf(t) >= 0; };
    var decision = mcid > 0 && mcidType === "decision", kstar = [];
    if (decision) {
      var best = optMax ? -Infinity : Infinity;
      for (i = 1; i <= K; i++) if (inSub(i)) best = optMax ? Math.max(best, dSub[i - 1]) : Math.min(best, dSub[i - 1]);
      for (i = 1; i <= K; i++) if (inSub(i)) {
        var dv = dSub[i - 1];
        var direction = optMax ? 1 : -1;
        if (mcidResidual(direction * dv - mcid, Math.abs(dv) + mcid) >= 0 &&
            mcidResidual(mcid - direction * (best - dv), mcid + Math.abs(best) + Math.abs(dv)) >= 0) kstar.push(i);
      }
    } else {
      var ord = subInternal.slice().sort(function (p, q) {
        var a = dSub[p - 1], b = dSub[q - 1];
        return rankCompare(a - b, Math.abs(a) + Math.abs(b), 0, p, q, optMax);
      });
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
      undefinedCells += x.filter(function (v) { return isNaN(v); }).length;
      var hcol = H.map(function (row) { return row[j]; });
      var interval = decision
        ? intMcid(dSub, DH.map(function (row) { return row[j]; }), dab, subInternal, kstar, trtCode, mcid, optMax)
        : intRanked(x, dSub, [0].concat(hcol), DH.map(function (row) { return row[j]; }), dab, subInternal, kstar[0], trtCode, trtRank, optMax, mcid);
      thresholds.push(interval);
    }
    return {
      thresholds: thresholds, U: U, Ukstar: rowsK.map(function (r) { return U[r]; }), H: H,
      kstar: kstar.map(function (t) { return trtCode[t - 1]; }), kstarInternal: kstar,
      contrasts: dab, contr: contr, rowsKstar: rowsK, undefinedCells: undefinedCells, snapped: snapped
    };
  }

  // Rank crossings can coincide without changing the selected rank. Examine the
  // one-sided order at each crossing of the incumbent, and skip unchanged ranks.
  // Slopes break boundary ties without choosing a finite perturbation that might
  // jump over another crossing. Tolerance only absorbs arithmetic roundoff.
  // Positive change margins use the margin crossings in x, without a zero candidate.
  function intRanked(x, d, h, dh, cs, sub, kstar, codes, rank, optMax, mcid) {
    // Use the same snapped contrast influences as the crossing calculation;
    // subtracting raw H entries would turn persistent ties into false crossings.
    var slopes = zeros(d.length, d.length);
    cs.forEach(function (c, i) { slopes[c.b - 1][c.a - 1] = dh[i]; slopes[c.a - 1][c.b - 1] = -dh[i]; });
    var out = { lo: -Infinity, loNewKstar: null, hi: Infinity, hiNewKstar: null };
    [-1, 1].forEach(function (direction) {
      var candidates = (mcid === 0 ? [0] : []).concat(x.filter(function (v) { return isFinite(v) && direction * v > 0; }))
        .sort(function (a, b) { return direction * (a - b); });
      for (var i = 0; i < candidates.length; i++) {
        var shift = candidates[i];
        var order = sub.slice().sort(function (p, q) {
          var a = p - 1, b = q - 1, slope = slopes[a][b], c = (d[a] - d[b]) + shift * slope;
          var scale = Math.abs(d[a]) + Math.abs(d[b]) + Math.abs(shift * h[a]) + Math.abs(shift * h[b]);
          return rankCompare(c, scale, direction * slope, p, q, optMax);
        });
        var next = order[rank - 1];
        if (next !== kstar) {
          var side = direction < 0 ? "lo" : "hi";
          out[side] = shift; out[side + "NewKstar"] = [codes[next - 1]];
          break;
        }
      }
    });
    return out;
  }

  // Each treatment's decision eligibility is an intersection of linear inequalities:
  // it must beat the reference by mcid AND be within mcid of every candidate.
  // Intersecting their shift intervals includes both MCID crossings and exact zero
  // boundaries, without guessing an epsilon or adding reference-ineligible treatments.
  function intMcid(d, dh, cs, sub, kstar, codes, mcid, optMax) {
    var direction = optMax ? 1 : -1, slopes = zeros(d.length, d.length);
    cs.forEach(function (c, i) { slopes[c.a - 1][c.b - 1] = dh[i]; slopes[c.b - 1][c.a - 1] = -dh[i]; });
    var ranges = sub.map(function (t) {
      var lo = -Infinity, hi = Infinity, loError = 0, hiError = 0;
      function constrain(value, slope, scale) { // value + slope * shift >= 0
        value = mcidResidual(value, scale);
        // Carry the residual's arithmetic tolerance through the division. A small
        // slope amplifies cancellation error even when the resulting shift is modest.
        var bound = -value / slope, error = mcidTolerance(scale) / Math.abs(slope);
        if (slope > 0 && bound > lo) { lo = bound; loError = error; }
        else if (slope < 0 && bound < hi) { hi = bound; hiError = error; }
        else if (slope === 0 && value < 0) { lo = Infinity; hi = -Infinity; }
      }
      constrain(direction * d[t - 1] - mcid, direction * slopes[0][t - 1], Math.abs(d[t - 1]) + mcid);
      sub.forEach(function (q) {
        constrain(mcid - direction * (d[q - 1] - d[t - 1]), -direction * slopes[t - 1][q - 1],
          mcid + Math.abs(d[q - 1]) + Math.abs(d[t - 1]));
      });
      return { t: t, lo: lo, hi: hi, loError: loError, hiError: hiError };
    });
    // Independently solved boundaries can differ by a few rounding bits.
    // Compare at the originating constraints' scale as well as the shifts' scale,
    // preserving infinities and strict/inclusive sides without a finite perturbation.
    function compareBoundary(a, b, aError, bError) {
      if (a === b || (isFinite(a) && isFinite(b) &&
          Math.abs(a - b) <= aError + bError + 32 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b)))) return 0;
      return a < b ? -1 : 1;
    }
    var out = { lo: -Infinity, loNewKstar: null, hi: Infinity, hiNewKstar: null };
    var boundaryErrors = { lo: 0, hi: 0 };
    function selectBoundary(side, value, error) {
      if (side === "lo" ? value > out.lo : value < out.hi) {
        out[side] = value; boundaryErrors[side] = error;
      }
    }
    ranges.forEach(function (r) {
      if (compareBoundary(r.lo, r.hi, r.loError, r.hiError) > 0) return;
      if (kstar.indexOf(r.t) >= 0) {
        selectBoundary("lo", r.lo, r.loError); selectBoundary("hi", r.hi, r.hiError);
      } else {
        // A treatment eligible only at one point does not join beyond it.
        if (compareBoundary(r.lo, r.hi, r.loError, r.hiError) === 0) return;
        if (r.hi <= 0) selectBoundary("lo", r.hi, r.hiError);
        if (r.lo >= 0) selectBoundary("hi", r.lo, r.loError);
      }
    });
    ["lo", "hi"].forEach(function (side) {
      var shift = out[side];
      if (!isFinite(shift)) return;
      out[side] = shift === 0 ? 0 : shift;
      // One-sided membership at the boundary gives the full next recommendation.
      out[side + "NewKstar"] = ranges.filter(function (r) {
        var lower = compareBoundary(r.lo, shift, r.loError, boundaryErrors[side]);
        var upper = compareBoundary(shift, r.hi, boundaryErrors[side], r.hiError);
        return side === "lo" ? lower < 0 && upper <= 0 : lower <= 0 && upper < 0;
      }).map(function (r) { return codes[r.t - 1]; });
    });
    return out;
  }

  /* ---------- network meta-analysis of study contrasts ---------- */
  // rows: [{study, t1, t2, te, se}] with te = effect of t1 against t2 (netmeta's convention).
  function fit(rows, opts) {
    opts = opts || {};
    var tau2 = opts.tau2 === undefined || opts.tau2 === null ? 0 : opts.tau2;
    if (typeof tau2 !== "number" || !(tau2 >= 0) || !isFinite(tau2)) fail("τ² must be 0 or above.");
    if (!rows || !rows.length) fail("No comparisons to analyse.");
    var names = Object.create(null), i, j;   // a study or treatment may be called "constructor" or "__proto__"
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
    var K = trts.length, idx = Object.create(null);
    trts.forEach(function (t, q) { idx[t] = q + 1; });
    if (K < 2) fail("Need at least 2 treatments.");

    // group by study, keeping the order of first appearance
    var order = [], by = Object.create(null);
    rows.forEach(function (r) { var key = String(r.study); if (!by[key]) { by[key] = []; order.push(key); } by[key].push(r); });
    var points = [], blocks = [];
    order.forEach(function (key) {
      var rs = by[key], arms = Object.create(null);
      rs.forEach(function (r) { arms[r.t1] = 1; arms[r.t2] = 1; });
      var A = Object.keys(arms).sort(function (a, b) { return idx[a] - idx[b]; }), mA = A.length;
      var te = Object.create(null), vv = Object.create(null);
      rs.forEach(function (r) {
        var k1 = r.t1 + "\u0001" + r.t2, k2 = r.t2 + "\u0001" + r.t1;
        if (te[k1] !== undefined) fail("Study " + key + " lists the comparison " + r.t1 + " with " + r.t2 + " twice.");
        te[k1] = r.te; te[k2] = -r.te; vv[k1] = vv[k2] = r.se * r.se;
      });
      if (rs.length !== mA * (mA - 1) / 2) fail("Study " + key + " has " + mA + " arms, so it needs all " + (mA * (mA - 1) / 2) + " comparisons between them (it has " + rs.length + ").");
      var base = A[0], start = points.length, s0 = 0;
      if (mA > 2) {
        // arm variances from the comparison variances: v_ab = s_a + s_b (least squares; exact for 3 arms)
        var tot = 0, rowSum = Object.create(null);
        A.forEach(function (a) { rowSum[a] = 0; });
        for (i = 0; i < mA; i++) for (j = i + 1; j < mA; j++) { var v = vv[A[i] + "\u0001" + A[j]]; tot += v; rowSum[A[i]] += v; rowSum[A[j]] += v; }
        var sArm = Object.create(null);
        A.forEach(function (a) { sArm[a] = (rowSum[a] - tot / (mA - 1)) / (mA - 2); });
        var vmin = Infinity; Object.keys(vv).forEach(function (k0) { if (vv[k0] < vmin) vmin = vv[k0]; });
        for (i = 0; i < mA; i++) {
          if (!(sArm[A[i]] > 0)) fail("Study " + key + ": the standard errors of its comparisons do not fit a multi-arm study (arm " + A[i] + " would have a variance of 0 or below).");
          for (j = i + 1; j < mA; j++) {
            var v2 = vv[A[i] + "\u0001" + A[j]];
            if (Math.abs(sArm[A[i]] + sArm[A[j]] - v2) > 0.05 * vmin) fail("Study " + key + ": the standard errors of its comparisons are not consistent with one another (they may differ by at most 5% of the smallest variance in the study). Rounded values often cause this: paste the unrounded values.");
            for (var k3 = j + 1; k3 < mA; k3++) { var d = te[A[k3] + "\u0001" + A[i]] - te[A[j] + "\u0001" + A[i]], g = te[A[k3] + "\u0001" + A[j]]; if (Math.abs(d - g) > Math.max(1e-9 * Math.max(1, Math.abs(g)), 0.05 * Math.sqrt(vmin))) fail("Study " + key + ": the effects of its comparisons are not consistent with one another (they may differ by at most 5% of the smallest standard error in the study). Rounded effects often cause this: paste the unrounded values."); }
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
    // Refine in study space: forming X' V^-1 y and then multiplying by the
    // inverse can lose an exactly reference-eligible effect through cancellation.
    // Correct y - X d instead, so rounding in the normal-equation RHS is not
    // mistaken for a real MCID gap (especially when a contrast has zero slope).
    var H = mul(post, XtLi), stable = false;
    for (var pass = 0; pass < 3; pass++) {
      var residual = points.map(function (p, r) {
        return [p.y - (meanDk[idx[p.k] - 2] - (idx[p.b] > 1 ? meanDk[idx[p.b] - 2] : 0))];
      });
      var correction = mul(H, residual);
      stable = true;
      for (i = 0; i < K - 1; i++) {
        var next = meanDk[i] + correction[i][0];
        if (!isFinite(next) || Math.abs(correction[i][0]) > mcidTolerance(Math.abs(next))) stable = false;
        meanDk[i] = next;
      }
    }
    if (opts.mcid > 0 && (opts.mcidType || "decision") === "decision" && !stable)
      fail("MCID decision analysis is unavailable: the network fit did not stabilize numerically. No decision thresholds were calculated.");
    if (!meanDk.every(function (m) { return isFinite(m); }) || !post.every(function (r) { return [].concat(r).every(function (m) { return isFinite(m); }); })) fail("The network fit overflowed (an effect or standard error is too large to use). No thresholds were calculated.");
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
      var t = th.thresholds[q], sd = Math.sqrt(p.v);   // the study's own standard error: the random-effects variance tau2 is not part of it
      var ciLo = p.y - Z975 * sd, ciHi = p.y + Z975 * sd;
      // share of the 95% interval that lies inside the invariant interval (below 1: the result could change within sampling error)
      var cov = Math.min(t.lo / (ciLo - p.y), t.hi / (ciHi - p.y));
      return { study: p.study, k: p.k, b: p.b, y: p.y, se: sd, ciLo: ciLo, ciHi: ciHi, lo: t.lo, hi: t.hi,
               invLo: p.y + t.lo, invHi: p.y + t.hi, loNewKstar: t.loNewKstar, hiNewKstar: t.hiNewKstar, coverage: cov, sensitive: cov < 1 };
    });
    var est = f.treatments.map(function (t, q) { return { treatment: t, d: q === 0 ? 0 : f.meanDk[q - 1], se: q === 0 ? 0 : Math.sqrt(f.post[q - 1][q - 1]) }; });
    return { fit: f, thresh: th, points: pts, estimates: est, kstar: th.kstar, optMax: opts.optMax !== false, tau2: f.tau2,
             mcid: opts.mcid || 0, mcidType: opts.mcidType || "decision", trtRank: opts.trtRank || 1,
             trtSub: opts.trtSub ? opts.trtSub.slice() : null };
  }

  /* ---------- parsing ---------- */
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  function num(s) { s = (s == null ? "" : String(s)).trim(); return NUM.test(s) && isFinite(Number(s)) ? Number(s) : NaN; }
  // INPUT CONTRACT (one format, no guessing). Text with a heading line naming exactly the five columns
  // study, treat1, treat2, TE, seTE (any order; case, spaces, dots and underscores ignored; netmeta pairwise() names).
  // Separator: comma, semicolon or tab, taken from the heading. TE is ALWAYS treat1 minus treat2 (netmeta's convention).
  // No heading, an unknown, missing or repeated column: refused with a message, nothing is read. A data row that does not
  // have one field per column or holds an unreadable value is left out and named (callers refuse to calculate then).
  var COLS = { study: "study", studlab: "study", treat1: "treat1", treat2: "treat2", te: "te", sete: "se" };
  function parse(text) {
    var lines = String(text == null ? "" : text).split(/\r?\n/), cols = null, sep = ",", rows = [], rejected = [];
    var fail = function (msg) { return { rows: [], rejected: [], error: msg, notes: [] }; };
    for (var li = 0; li < lines.length; li++) {
      var raw = lines[li], t = raw.trim();
      if (!t) continue;
      if (!cols) sep = raw.indexOf("\t") >= 0 ? "\t" : raw.indexOf(";") >= 0 ? ";" : ",";
      // This delimiter-only format cannot decode CSV quoting. Refuse fields that
      // start with a quote; preserve literal internal quotes in unquoted names.
      if (raw.split(sep).some(function (field) { return /^\s*"/.test(field); })) return fail("Quoted fields are not supported (line " + (li + 1) + "). Use unquoted fields without embedded separators or line breaks.");
      if (!cols) {
        // Split before trimming fields: leading/trailing tabs are empty columns.
        var keys = raw.split(sep).map(function (h) { return h.trim().toLowerCase().replace(/[ ._]/g, ""); }), seen = {};
        cols = [];
        for (var c = 0; c < keys.length; c++) {
          var k = Object.prototype.hasOwnProperty.call(COLS, keys[c]) ? COLS[keys[c]] : null;
          if (!k) return fail("The heading line must be exactly study (or studlab), treat1, treat2, TE, seTE; '" + raw.split(sep)[c].trim() + "' is not one of them.");
          if (seen[k]) return fail("The heading line names the column '" + k + "' twice.");
          seen[k] = 1; cols.push(k);
        }
        if (cols.length !== 5) return fail("The heading line must be exactly study (or studlab), treat1, treat2, TE, seTE (found " + cols.length + " columns).");
        continue;
      }
      var f = raw.split(sep).map(function (x) { return x.trim(); });
      if (f.length !== cols.length) { rejected.push({ line: li + 1, text: raw, reason: "expected " + cols.length + " values, found " + f.length + (sep === "," && /\d,\d/.test(t) ? " (decimal commas? use a decimal point, or ; between values)" : "") }); continue; }
      var r = {}, bad = null;
      for (var j = 0; j < cols.length && !bad; j++) {
        if (cols[j] === "te" || cols[j] === "se") { var x = num(f[j]); if (isNaN(x)) bad = "'" + f[j] + "' is not a number (decimal point, not comma)"; else r[cols[j]] = x; }
        else if (!f[j]) bad = "empty " + (cols[j] === "study" ? "study" : "treatment") + " name";
        else r[cols[j] === "treat1" ? "t1" : cols[j] === "treat2" ? "t2" : cols[j]] = f[j];
      }
      if (!bad && !(r.se > 0)) bad = "the standard error must be above 0";
      if (!bad && r.t1 === r.t2) bad = "the two treatments are the same";
      if (bad) { rejected.push({ line: li + 1, text: raw, reason: bad }); continue; }
      rows.push(r);
    }
    if (!cols) return fail("Enter a heading line study,treat1,treat2,TE,seTE and one row per study comparison.");
    return { rows: rows, rejected: rejected, error: null, notes: rows.length ? ["TE is read as treat1 minus treat2 (netmeta's convention)."] : [] };
  }

  /* ---------- R code and CSV ---------- */
  function rVec(a) { return "c(" + a.map(function (x) { return x === Infinity ? "Inf" : x === -Infinity ? "-Inf" : String(x); }).join(", ") + ")"; }
  function rCode(res) {
    var f = res.fit, L = [], flat = function (M) { var o = []; M.forEach(function (r) { r.forEach(function (x) { o.push(x); }); }); return o; };
    L.push("# R package comparison: reproduces the fitted effects, but thresholds may differ.");
    L.push("# The page repairs rank crossings, ties and zero influences; see validate/README-threshold.md.");
    if (res.mcid > 0 && (res.mcidType === "decision" || res.trtRank > 1)) {
      var limitation = res.mcidType === "decision" ? "MCID decision: nma_thresh() does not reproduce the page's corrected eligibility boundaries or thresholds." : "MCID change rule at a rank above 1: nma_thresh() thresholds and labels can differ from the page.";
      L.push("# LIMITATION: " + limitation);
      L.push("warning(" + JSON.stringify(limitation) + ")");
    }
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
    if (res.trtSub) a += ", trt.sub = c(" + res.trtSub.map(function (t) { return JSON.stringify(t); }).join(", ") + ")";
    if (res.mcid > 0) a += ", mcid = " + res.mcid + ", mcid.type = \"" + res.mcidType + "\"";
    L.push("thresh <- nma_thresh(" + a + ")");
    L.push("thresh$thresholds");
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
    var L = [["study", "treatment", "baseline", "effect", "se", "ci_lower", "ci_upper", "threshold_lower", "new_choice_lower", "threshold_upper", "new_choice_upper", "invariant_lower", "invariant_upper", "within_95_interval"].join(",")];
    res.points.forEach(function (p) {
      L.push([p.study, p.k, p.b, p.y, p.se, p.ciLo, p.ciHi, p.lo, p.loNewKstar ? p.loNewKstar.join(" + ") : "", p.hi, p.hiNewKstar ? p.hiNewKstar.join(" + ") : "", p.invLo, p.invHi, p.sensitive ? "yes" : "no"].map(csvCell).join(","));
    });
    L.push("");
    L.push(["treatment", "effect_vs_" + res.fit.treatments[0], "se"].map(csvCell).join(","));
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
