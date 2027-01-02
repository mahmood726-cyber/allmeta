/* shared/pubbias-sensitivity.js: sensitivity analysis for publication bias in a meta-analysis
 * (Mathur & VanderWeele 2020, J R Stat Soc C 69:1091-1119).
 *
 * Assumption: "affirmative" studies (significant, with an estimate in the favoured direction) are published
 * eta times as often as the others ("nonaffirmative"). Under it the pooled estimate is corrected by weighting
 * every nonaffirmative study eta times.
 *
 *   meta(opts)     corrected pooled estimate for a given selection ratio eta: PublicationBias::pubbias_meta()
 *                  (R package PublicationBias 2.4.0), model "fixed" or "robust" (robumeta::robu with user weights,
 *                  small-sample correction and Satterthwaite degrees of freedom), optional clusters,
 *                  optional worst case (nonaffirmative studies only).
 *   svalue(opts)   the selection ratio needed to move the estimate, or the limit of its interval, to q:
 *                  PublicationBias::pubbias_svalue(). The robust S-values are roots (found to 1e-12), where the
 *                  package minimises |estimate - q| with optimize() at its default tolerance.
 *   robu(...)      robumeta::robu(y ~ 1, userweights = ) for an intercept-only model.
 *
 * The robust model weights by 1 / (vi + tau2), tau2 being the REML estimate of an ordinary random-effects model.
 * The package takes it from metafor::rma.uni() at metafor's default convergence threshold (1e-5), so its tau2 is
 * right to 4 or 5 digits; here tau2 is iterated to convergence. opts.tau2Naive sets tau2 instead (used by the
 * R comparison, which passes metafor's value and then agrees with the package to about 1e-12).
 *
 * Needs shared/upper-tail.js (AlmTail) and shared/ma-core.js (AlmMaCore).
 * Checked against R in hub/shared/tests/unit/hta-mathur-vanderweele-r.test.mjs.
 * Differences from the package that are deliberate are listed in HTA/validation/README-mathur-vanderweele.md.
 */
(function (global) {
  "use strict";

  function dep(name, file) {
    if (global[name]) return global[name];
    if (typeof require === "function") { try { return require("./" + file); } catch (e) { /* fall through */ } }
    throw new Error("shared/" + file + " is not loaded");
  }
  function fail(msg, code) { var e = new Error(msg); e.userMessage = msg; e.code = code || "input"; throw e; }

  function tail() { return dep("AlmTail", "upper-tail.js"); }
  // upper quantile of the standard normal: the z with P(Z > z) = q, 0 < q <= 0.5 (safeguarded Newton on the upper tail)
  function qnormUpper(q) {
    if (!(q > 0) || !(q <= 0.5)) return NaN;
    if (q === 0.5) return 0;
    var T = tail(), lo = 0, hi = 1, guard = 0;
    while (T.pnormUpper(hi) > q && guard++ < 60) { lo = hi; hi *= 2; }
    var z = 0.5 * (lo + hi);
    for (var i = 0; i < 200; i++) {
      var f = T.pnormUpper(z) - q;
      if (f > 0) lo = z; else hi = z;
      var dens = Math.exp(-0.5 * z * z) / 2.5066282746310002;
      var zn = dens > 0 ? z + f / dens : NaN;
      if (!(zn > lo && zn < hi)) zn = 0.5 * (lo + hi);
      if (Math.abs(zn - z) <= 4e-16 * Math.abs(z) || hi - lo <= 4e-16 * hi) { z = zn; break; }
      z = zn;
    }
    return z;
  }
  function lgamma(x) { return tail()._lgamma(x); }

  // upper quantile of Student's t: the t with P(T > t) = q, 0 < q <= 0.5 (safeguarded Newton on the upper tail)
  function qtUpper(q, df) {
    if (!(df > 0) || !(q > 0) || !(q <= 0.5)) return NaN;
    if (q === 0.5) return 0;
    if (df === Infinity) return qnormUpper(q);
    var T = tail(), lo = 0, hi = 1, guard = 0;
    while (T.ptUpper(hi, df) > q && guard++ < 1100) { lo = hi; hi *= 2; }
    var t = Math.min(Math.max(qnormUpper(q), lo), hi);
    if (!(t > lo && t < hi)) t = 0.5 * (lo + hi);
    var c = lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * Math.log(df * Math.PI);
    for (var i = 0; i < 200; i++) {
      var f = T.ptUpper(t, df) - q;      // decreasing in t
      if (f > 0) lo = t; else hi = t;
      var dens = Math.exp(c - ((df + 1) / 2) * Math.log1p(t * t / df));
      var tn = dens > 0 ? t + f / dens : NaN;
      if (!(tn > lo && tn < hi)) tn = 0.5 * (lo + hi);
      if (Math.abs(tn - t) <= 4e-16 * Math.abs(t) || hi - lo <= 4e-16 * hi) { t = tn; break; }
      t = tn;
    }
    return t;
  }
  function crit(level, df) { var a = (1 - level) / 2; return df === null ? qnormUpper(a) : qtUpper(a, df); }
  function p2(stat, df) { var T = tail(); return df === null ? T.p2norm(stat) : T.p2t(stat, df); }

  /* ---------- small helpers ---------- */
  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  // eigen decomposition of a small symmetric matrix (cyclic Jacobi)
  function symEig(Ain) {
    var n = Ain.length, A = Ain.map(function (r) { return r.slice(); }), V = [], i, j, p, q;
    for (i = 0; i < n; i++) { V.push([]); for (j = 0; j < n; j++) V[i].push(i === j ? 1 : 0); }
    for (var sweep = 0; sweep < 100; sweep++) {
      var off = 0, diag = 0;
      for (p = 0; p < n; p++) { diag += A[p][p] * A[p][p]; for (q = p + 1; q < n; q++) off += A[p][q] * A[p][q]; }
      if (off <= 1e-32 * diag || off === 0) break;
      for (p = 0; p < n; p++) for (q = p + 1; q < n; q++) {
        if (A[p][q] === 0) continue;
        var theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
        var t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        var c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (i = 0; i < n; i++) { var aip = A[i][p], aiq = A[i][q]; A[i][p] = c * aip - s * aiq; A[i][q] = s * aip + c * aiq; }
        for (i = 0; i < n; i++) { var api = A[p][i], aqi = A[q][i]; A[p][i] = c * api - s * aqi; A[q][i] = s * api + c * aqi; }
        for (i = 0; i < n; i++) { var vip = V[i][p], viq = V[i][q]; V[i][p] = c * vip - s * viq; V[i][q] = s * vip + c * viq; }
      }
    }
    return { values: A.map(function (r, k) { return r[k]; }), vectors: V };
  }

  function checkData(yi, vi) {
    if (!Array.isArray(yi) || !Array.isArray(vi) || yi.length !== vi.length) fail("Effects and variances must be lists of the same length.");
    if (yi.length < 2) fail("At least 2 studies are needed.");
    for (var i = 0; i < yi.length; i++) {
      if (!Number.isFinite(yi[i])) fail("Study " + (i + 1) + ": the effect is not a number.");
      if (!(vi[i] > 0) || !Number.isFinite(vi[i])) fail("Study " + (i + 1) + ": the variance must be above 0.");
    }
  }
  function variances(o) {
    if (o.vi) return o.vi.slice();
    if (o.sei) return o.sei.map(function (s) { return s * s; });
    fail("Give the variances (vi) or the standard errors (sei).");
  }
  function level(o) {
    var l = o.ciLevel === undefined ? 0.95 : o.ciLevel;
    if (!(l > 0 && l < 1)) fail("The confidence level must be between 0 and 1.");
    return l;
  }

  /* ---------- robumeta::robu(y ~ 1, studynum, userweights, var.eff.size, small) ---------- */
  // weights: the user weights; vi: sampling variances (their cluster means enter the small-sample correction).
  // eigTol "R" keeps the package's absolute cut-off of 1e-10 on the eigenvalues (see README: fault 4).
  function robu(yi, vi, cluster, weights, small, opts) {
    opts = opts || {};
    var i, j, a, b;
    // robumeta accepts negative weights and counts clusters whose weights are all 0 (register rows 19, 20)
    if (!Array.isArray(weights) || weights.length !== yi.length) fail("The weights must be a list as long as the effects.");
    for (i = 0; i < weights.length; i++) if (!Number.isFinite(weights[i]) || weights[i] < 0) fail("Study " + (i + 1) + ": the weight must be a number, 0 or above.");
    if (!(sum(weights) > 0)) fail("The weights must not all be 0.");
    if (weights.some(function (w) { return w === 0; })) {      // rows with weight 0 take no part: drop them
      var keep = []; weights.forEach(function (w, r) { if (w > 0) keep.push(r); });
      var pick = function (x) { return keep.map(function (r) { return x[r]; }); };
      yi = pick(yi); vi = pick(vi); cluster = pick(cluster); weights = pick(weights);
    }
    var M = yi.length;
    var ids = [], index = {}, members = [];
    for (i = 0; i < M; i++) {
      var key = typeof cluster[i] + ":" + String(cluster[i]);
      if (index[key] === undefined) { index[key] = ids.length; ids.push(key); members.push([]); }
      members[index[key]].push(i);
    }
    var N = ids.length, W = sum(weights), sy = 0;
    if (N < 2) fail("At least 2 clusters are needed for the robust model: with one cluster the robust standard error is not estimable.", "one-cluster");
    for (i = 0; i < M; i++) sy += weights[i] * yi[i];
    var est = sy / W, e = yi.map(function (y) { return y - est; });
    if (!small) {
      var meat0 = 0;
      members.forEach(function (m) { var s = 0; m.forEach(function (r) { s += weights[r] * e[r]; }); meat0 += s * s; });
      var se0 = Math.sqrt(meat0) / W * Math.sqrt(N / (N - 1));
      return { estimate: est, se: se0, df: N - 1, N: N, M: M };
    }
    // working variances: the cluster mean of the sampling variances
    var vbar = new Array(M);
    members.forEach(function (m) { var s = 0; m.forEach(function (r) { s += vi[r]; }); s /= m.length; m.forEach(function (r) { vbar[r] = s; }); });
    var h = weights.map(function (w) { return w / W; });            // every row of the hat matrix
    var hvh = 0; for (i = 0; i < M; i++) hvh += h[i] * h[i] * vbar[i];
    // (I - H) V (I - H)' for two rows a, b
    function inside(ra, rb) { return (ra === rb ? vbar[ra] : 0) - h[rb] * vbar[rb] - h[ra] * vbar[ra] + hvh; }
    var eigs = members.map(function (m) {
      var S = m.map(function (ra) { return m.map(function (rb) { return inside(ra, rb); }); });
      return m.length === 1 ? { values: [S[0][0]], vectors: [[1]] } : symEig(S);
    });
    var cut = 1e-10;
    if (opts.eigTol !== "R") { var big = 0; eigs.forEach(function (g) { g.values.forEach(function (l) { if (l > big) big = l; }); }); cut = 1e-10 * big; }
    var meat = 0, G = [];   // G[j] = column j of the matrix whose cross-product gives the degrees of freedom
    members.forEach(function (m, c) {
      var k = m.length, g = eigs[c], sv = Math.sqrt(vbar[m[0]]);
      // A = sqrt(vbar) * E diag(1/sqrt(lambda)) E'
      var A = [];
      for (a = 0; a < k; a++) { A.push([]); for (b = 0; b < k; b++) { var s = 0; for (j = 0; j < k; j++) { var l = g.values[j]; if (!(l < cut)) s += g.vectors[a][j] * g.vectors[b][j] / Math.sqrt(l); } A[a].push(sv * s); } }
      var aw = new Array(k), wAe = 0;   // aw = A W 1 ; wAe = 1' W A e
      for (a = 0; a < k; a++) { var s1 = 0, s2 = 0; for (b = 0; b < k; b++) { s1 += A[a][b] * weights[m[b]]; s2 += A[a][b] * e[m[b]]; } aw[a] = s1; wAe += weights[m[a]] * s2; }
      meat += wAe * wAe;
      var tot = sum(aw), col = new Array(M);
      for (i = 0; i < M; i++) col[i] = -h[i] * tot / W;
      for (a = 0; a < k; a++) col[m[a]] += aw[a] / W;
      G.push(col);
    });
    // Satterthwaite df = tr(B)^2 / tr(B^2). robumeta 2.1 forms B = G'G on this path: the working
    // variances are left out (the line that used them is commented out in robu.R), and
    // PublicationBias::pubbias_meta reports that df. With the working variances, B = G'VG, which is
    // what clubSandwich::coef_test reports for the same fit. Both are returned; see README fault 8.
    var trB = 0, fro = 0, trV = 0, froV = 0;
    for (a = 0; a < N; a++) for (b = a; b < N; b++) {
      var d = 0, dv = 0; for (i = 0; i < M; i++) { var gg = G[a][i] * G[b][i]; d += gg; dv += gg * vbar[i]; }
      if (a === b) { trB += d; fro += d * d; trV += dv; froV += dv * dv; } else { fro += 2 * d * d; froV += 2 * dv * dv; }
    }
    var dfR = trB * trB / fro, dfW = trV * trV / froV;
    return { estimate: est, se: Math.sqrt(meat) / W, df: opts.satterthwaite === "working" ? dfW : dfR, dfRobumeta: dfR, dfWorking: dfW, N: N, M: M };
  }
  function stats(est, se, df, lvl) {
    var c = crit(lvl, df);
    return { estimate: est, se: se, ciLower: est - c * se, ciUpper: est + c * se, pValue: p2(est / se, df), df: df };
  }
  // robust small-sample fit: the reported df (package value by default), with both df and the other set of limits attached
  function robustStats(f, lvl) {
    var st = stats(f.estimate, f.se, f.df, lvl);
    if (f.dfWorking === undefined) return st;
    var w = stats(f.estimate, f.se, f.dfWorking, lvl), r = stats(f.estimate, f.se, f.dfRobumeta, lvl);
    st.dfRobumeta = f.dfRobumeta; st.dfWorking = f.dfWorking;
    st.working = { df: w.df, ciLower: w.ciLower, ciUpper: w.ciUpper, pValue: w.pValue };
    st.robumeta = { df: r.df, ciLower: r.ciLower, ciUpper: r.ciUpper, pValue: r.pValue };
    return st;
  }
  function sig(x) { return Math.abs(x) >= 1e-3 && Math.abs(x) < 1e5 ? Number(x.toPrecision(4)).toString() : x.toExponential(3); }
  function dfNote(st, what, reported) {
    if (!st || st.dfWorking === undefined || Math.abs(st.dfWorking - st.dfRobumeta) < 0.05) return null;
    return reported === "working"
      ? "Degrees of freedom (" + what + "): " + st.dfWorking.toFixed(1) + ", from the working variances (as clubSandwich reports). robumeta 2.1 and PublicationBias report " +
        st.dfRobumeta.toFixed(1) + ", which would give the interval " + sig(st.robumeta.ciLower) + " to " + sig(st.robumeta.ciUpper) + " (p = " + sig(st.robumeta.pValue) + ")."
      : "Degrees of freedom (" + what + "): " + st.dfRobumeta.toFixed(1) + ", as robumeta 2.1 and PublicationBias report. robumeta leaves the working variances out of this calculation; with them (as clubSandwich reports) the degrees of freedom are " +
        st.dfWorking.toFixed(1) + ", the interval is " + sig(st.working.ciLower) + " to " + sig(st.working.ciUpper) + " and p = " + sig(st.working.pValue) + ". The estimate and its standard error are the same.";
  }

  function prepare(o) {
    var yi = o.yi, vi = variances(o);
    checkData(yi, vi);
    var k = yi.length, cluster = o.cluster || yi.map(function (y, i) { return i + 1; });
    if (cluster.length !== k) fail("The list of clusters must be as long as the list of effects.");
    var modelType = o.modelType || "robust";
    if (modelType !== "fixed" && modelType !== "robust") fail('The model must be "fixed" or "robust".');
    var alphaSelect = o.alphaSelect === undefined ? 0.05 : o.alphaSelect;
    if (!(alphaSelect > 0 && alphaSelect < 1)) fail("The significance level for selection must be between 0 and 1.");
    var sw = 0, swy = 0; for (var i = 0; i < k; i++) { sw += 1 / vi[i]; swy += yi[i] / vi[i]; }
    var naive = swy / sw;
    var favorPositive = o.favorPositive === undefined || o.favorPositive === null ? naive > 0 : !!o.favorPositive;
    var tails = o.selectionTails === undefined ? 1 : o.selectionTails;
    if (tails !== 1 && tails !== 2) fail("Selection is 1- or 2-tailed.");
    var T = tail();
    var affirm = yi.map(function (y, r) {
      var yf = favorPositive ? y : -y, p = T.p2norm(yf / Math.sqrt(vi[r]));
      return tails === 1 ? (p < alphaSelect && yf > 0) : p < alphaSelect;
    });
    var kA = affirm.filter(Boolean).length;
    var nClusters = {}; cluster.forEach(function (c) { nClusters[typeof c + ":" + c] = 1; });
    var warnings = [];
    if (modelType === "robust" && Object.keys(nClusters).length < 2) fail("At least 2 clusters are needed for the robust model: with one cluster the robust standard error is not estimable.", "one-cluster");
    if (Object.keys(nClusters).length < k && modelType === "fixed") warnings.push("Clusters are ignored by the fixed-effects model; choose the robust model to allow for them.");
    if ((naive > 0) !== favorPositive) warnings.push("The favoured direction is opposite to the pooled estimate.");
    return { yi: yi, vi: vi, k: k, cluster: cluster, modelType: modelType, alphaSelect: alphaSelect, favorPositive: favorPositive, tails: tails,
             affirm: affirm, kAffirmative: kA, kNonaffirmative: k - kA, small: o.small !== false, ciLevel: level(o), naive: naive, warnings: warnings, eigTol: o.eigTol,
             satterthwaite: satt(o),
             _t2: Number.isFinite(o.tau2Naive) && o.tau2Naive >= 0 ? o.tau2Naive : undefined };
  }
  // which Satterthwaite df the robust small-sample model reports: "robumeta" (the package value, default) or "working"
  function satt(o) {
    var v = o.satterthwaite === undefined || o.satterthwaite === null ? "robumeta" : o.satterthwaite;
    if (v !== "robumeta" && v !== "working") fail('satterthwaite must be "robumeta" or "working".');
    return v;
  }
  function needBoth(d) {
    if (d.kAffirmative === 0) fail("There are no affirmative studies (significant, in the favoured direction), so the correction cannot be estimated.", "no-affirmative");
    if (d.kNonaffirmative === 0) fail("There are no nonaffirmative studies, so the correction cannot be estimated.", "no-nonaffirmative");
  }
  function tau2Naive(d) {
    if (d._t2 === undefined) d._t2 = dep("AlmMaCore", "ma-core.js").tau2REML(d.yi, d.vi);
    return d._t2;
  }
  function corrected(d, eta) {
    var i;
    if (d.modelType === "fixed") {
      var yn = 0, ya = 0, nn = 0, na = 0;
      for (i = 0; i < d.k; i++) { if (d.affirm[i]) { ya += d.yi[i] / d.vi[i]; na += 1 / d.vi[i]; } else { yn += d.yi[i] / d.vi[i]; nn += 1 / d.vi[i]; } }
      var den = eta * nn + na;
      return stats((eta * yn + ya) / den, Math.sqrt((eta * eta * nn + na) / (den * den)), d.small ? d.k - 1 : null, d.ciLevel);
    }
    var t2 = tau2Naive(d);
    var w = d.vi.map(function (v, r) { return (d.affirm[r] ? 1 : eta) / (v + t2); });
    var f = robu(d.yi, d.vi, d.cluster, w, d.small, { eigTol: d.eigTol, satterthwaite: d.satterthwaite });
    return robustStats(f, d.ciLevel);
  }
  // worst case: the nonaffirmative studies only (the limit of an infinite selection ratio)
  function worst(d) {
    var idx = []; d.affirm.forEach(function (a, r) { if (!a) idx.push(r); });
    if (idx.length === 0) return null;
    if (idx.length === 1) return stats(d.yi[idx[0]], Math.sqrt(d.vi[idx[0]]), null, d.ciLevel);
    var y = idx.map(function (r) { return d.yi[r]; }), v = idx.map(function (r) { return d.vi[r]; });
    if (d.modelType !== "fixed") {
      var seen = {}, nc = 0; idx.forEach(function (r) { var key = typeof d.cluster[r] + ":" + d.cluster[r]; if (!seen[key]) { seen[key] = 1; nc++; } });
      if (nc < 2) { d.warnings.push("The worst case is not reported: the nonaffirmative studies form a single cluster, so a robust standard error is not estimable."); return null; }
    }
    if (d.modelType === "fixed") {
      var sw = 0, swy = 0; v.forEach(function (x, r) { sw += 1 / x; swy += y[r] / x; });
      return stats(swy / sw, Math.sqrt(1 / sw), null, d.ciLevel);
    }
    var t2 = tau2Naive(d);
    var f = robu(y, v, idx.map(function (r) { return d.cluster[r]; }), v.map(function (x) { return 1 / (x + t2); }), d.small, { eigTol: d.eigTol, satterthwaite: d.satterthwaite });
    return robustStats(f, d.ciLevel);
  }

  function meta(o) {
    var eta = o.selectionRatio;
    if (!(eta >= 1) || !Number.isFinite(eta)) fail("The selection ratio must be 1 or above.");
    var d = prepare(o);
    needBoth(d);
    var out = { stats: corrected(d, eta), selectionRatio: eta, selectionTails: d.tails, modelType: d.modelType, favorPositive: d.favorPositive,
                alphaSelect: d.alphaSelect, ciLevel: d.ciLevel, small: d.small, k: d.k, kAffirmative: d.kAffirmative, kNonaffirmative: d.kNonaffirmative,
                affirmative: d.affirm.slice(), warnings: d.warnings, tau2Naive: d.modelType === "robust" ? tau2Naive(d) : null };
    if (o.returnWorstMeta) out.worst = worst(d);
    out.satterthwaite = d.satterthwaite;
    out.warnings = d.warnings.slice();
    var n1 = dfNote(out.stats, "corrected estimate", d.satterthwaite), n2 = dfNote(out.worst, "worst case", d.satterthwaite);
    if (n1) out.warnings.push(n1);
    if (n2) out.warnings.push(n2);
    return out;
  }

  /* ---------- S-values ---------- */
  // root of g on [lo, hi] with g(lo) > 0 >= g(hi) (bisection with secant steps)
  function root(g, lo, hi, glo, ghi) {
    for (var it = 0; it < 200; it++) {
      var x = lo - glo * (hi - lo) / (ghi - glo);
      if (!(x > lo && x < hi) || it % 3 === 2) x = 0.5 * (lo + hi);
      var gx = g(x);
      if (gx > 0) { lo = x; glo = gx; } else { hi = x; ghi = gx; }
      if (hi - lo <= 1e-13 * hi) break;
    }
    return Math.abs(glo) < Math.abs(ghi) ? lo : hi;
  }
  // smallest eta in [1, max] at which stat(eta) reaches q, coming from above
  function searchS(stat, q, max) {
    var g = function (eta) { return stat(eta) - q; };
    var prev = 1, gprev = g(1);
    if (!(gprev > 0)) return { value: 1, status: "at-1" };
    var n = 60, ratio = Math.pow(max, 1 / n);
    for (var s = 1; s <= n; s++) {
      var x = s === n ? max : Math.pow(ratio, s), gx = g(x);
      if (!(gx > 0)) return { value: root(g, prev, x, gprev, gx), status: "ok" };
      prev = x; gprev = gx;
    }
    return { value: null, status: "above-max" };
  }
  function svalue(o) {
    var q = o.q === undefined ? 0 : o.q;
    if (!Number.isFinite(q)) fail("q must be a number.");
    var max = o.selectionRatioMax === undefined ? 200 : o.selectionRatioMax;
    if (!(max >= 1)) fail("The largest selection ratio must be 1 or above.");
    var d = prepare(Object.assign({}, o, { selectionTails: 1 }));
    needBoth(d);
    var m0 = corrected(d, 1), est0 = m0.estimate;
    if (est0 > 0 && q > est0) fail("The uncorrected pooled estimate is " + est0 + ". q must be less than this value (closer to zero).", "q-side");
    if (est0 < 0 && q < est0) fail("The uncorrected pooled estimate is " + est0 + ". q must be greater than this value (closer to zero).", "q-side");
    // work in the favoured direction
    var s = d.favorPositive ? 1 : -1;
    var f = Object.assign({}, d, { yi: d.yi.map(function (y) { return s * y; }), favorPositive: true });
    var qf = s * q, w = worst(f);
    var res = { q: q, modelType: d.modelType, favorPositive: d.favorPositive, alphaSelect: d.alphaSelect, ciLevel: d.ciLevel, small: d.small, selectionRatioMax: max,
                k: d.k, kAffirmative: d.kAffirmative, kNonaffirmative: d.kNonaffirmative, uncorrected: m0, warnings: d.warnings,
                worst: w ? { estimate: s * w.estimate, se: w.se, ciLower: s > 0 ? w.ciLower : -w.ciUpper, ciUpper: s > 0 ? w.ciUpper : -w.ciLower, pValue: w.pValue, df: w.df } : null };
    function one(param) {
      var stat = function (eta) { return corrected(f, eta)[param]; };
      // The corrected estimate moves steadily towards the worst case, so an estimate whose worst case is still
      // beyond q can never get there. (The limit of an interval is searched for in any case: the worst-case
      // interval is not the limit of the corrected ones, see README.)
      if (param === "estimate" && w.estimate > qf) return { value: null, status: "not-possible" };
      var r = searchS(stat, qf, max);
      // already on the far side of q at a selection ratio of 1: selection in this direction cannot be what moves it there
      if (r.status === "at-1") return { value: null, status: "not-possible" };
      if (r.status === "above-max" && w[param] > qf) return { value: null, status: "not-possible" };
      return r;
    }
    res.estimate = one("estimate");
    // the uncorrected interval already contains q
    var naiveHas = (est0 > 0 && m0.ciLower < q) || (est0 < 0 && m0.ciUpper > q);
    res.ci = naiveHas ? { value: null, status: "already" } : one("ciLower");
    if (o.returnWorstMeta === false) delete res.worst;
    return res;
  }

  // corrected estimate over a grid of selection ratios (for a sensitivity plot)
  function curve(o, grid) {
    var d = prepare(o);
    needBoth(d);
    return (grid || [1, 1.5, 2, 3, 4, 5, 7.5, 10, 15, 20, 30, 50, 100, 200]).map(function (eta) {
      var st = corrected(d, eta);
      return { selectionRatio: eta, estimate: st.estimate, ciLower: st.ciLower, ciUpper: st.ciUpper };
    });
  }

  /* ---------- R code ---------- */
  function rNum(x) { return x === Infinity ? "Inf" : x === -Infinity ? "-Inf" : String(x); }
  function rCode(o, eta, q) {
    var d = prepare(o), L = [];
    L.push("library(PublicationBias)");
    L.push("yi <- c(" + d.yi.map(rNum).join(", ") + ")");
    L.push("vi <- c(" + d.vi.map(rNum).join(", ") + ")");
    var common = 'model_type = "' + d.modelType + '", favor_positive = ' + (d.favorPositive ? "TRUE" : "FALSE") + ", alpha_select = " + d.alphaSelect + ", ci_level = " + d.ciLevel + ", small = " + (d.small ? "TRUE" : "FALSE");
    L.push("pubbias_meta(yi = yi, vi = vi, selection_ratio = " + rNum(eta) + ", " + common + ", return_worst_meta = TRUE)$stats");
    L.push("pubbias_svalue(yi = yi, vi = vi, q = " + rNum(q === undefined ? 0 : q) + ", " + common + ")$stats");
    return L.join("\n");
  }

  var api = { meta: meta, svalue: svalue, curve: curve, robu: robu, rCode: rCode, qtUpper: qtUpper, qnormUpper: qnormUpper, _symEig: symEig };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmPubBiasSens = api;
})(typeof window !== "undefined" ? window : globalThis);
