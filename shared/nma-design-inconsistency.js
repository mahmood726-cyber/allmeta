/* shared/nma-design-inconsistency.js - design-based inconsistency tests for network meta-analysis, plus a false-alarm
 * calibration harness.
 *
 * Input: contrast-level rows {studlab, treat1, treat2, TE, seTE}, every study giving all its pairwise contrasts (the
 * layout of netmeta::pairwise()). Studies are grouped into DESIGNS (the set of arms compared) and pooled within design;
 * only disagreement between designs counts as inconsistency (Higgins et al. 2012, Krahn et al. 2013).
 *
 *   decompose(rows)             common-effects and random-effects Q decomposition: total, within designs, between designs
 *                               (netmeta::decomp.design), tau^2 within designs by DerSimonian-Laird on the multi-arm
 *                               study model, the design-by-treatment interaction Q with that tau^2, and the
 *                               Q after detaching each design in turn (the diagonal of netmeta::netheat)
 *   localTests(rows, opts)      (opts.tau2: "within" (default), "consistency" or a number) residual of every testable design contrast from the consistency model, standardised by its own variance,
 *                               with p multiplied by the number of distinct tests
 *   calibrate(rows, opts)       false-alarm harness: simulate perfectly consistent data on the same designs with the network's own
 *                               tau^2, run the tests, report the rejection rate at alpha with a Monte-Carlo interval
 *   simulateRows(model, basic, tau2, rand [, plant])   the generator used by calibrate (seeded); `plant` = {design, delta} shifts one design to plant an inconsistency
 *
 * What this adds beyond the Q decomposition of netmeta: the local contrast tests with a multiplicity correction and a
 * within-design heterogeneity scale, and the calibration harness that measures the false-alarm rate of the whole decision
 * rule on the network at hand rather than assuming it is nominal. It is not a new estimator of inconsistency: the global
 * numbers are netmeta's.
 * Notes on scope: the global and detach numbers are checked against netmeta (see the test file); the local tests and the
 * calibration harness have no netmeta equivalent and are checked against theory and by simulation, not against R.
 * Not built: node-splitting by back-calculation (netsplit), inconsistency from arm-level (binomial) likelihoods, meta-regression.
 * Licence: MIT; re-derived from the cited papers. Browser: window.AlmNmaDesignInconsistency; Node: module.exports.
 */
(function (global) {
  "use strict";

  /* ---------- small dense linear algebra ---------- */
  function zeros(r, c) { var m = new Array(r); for (var i = 0; i < r; i++) m[i] = new Array(c).fill(0); return m; }
  function eye(n) { var m = zeros(n, n); for (var i = 0; i < n; i++) m[i][i] = 1; return m; }
  function T(a) { var r = a.length, c = a[0].length, m = zeros(c, r); for (var i = 0; i < r; i++) for (var j = 0; j < c; j++) m[j][i] = a[i][j]; return m; }
  function mul(a, b) { var r = a.length, k = b.length, c = b[0].length, m = zeros(r, c); for (var i = 0; i < r; i++) for (var t = 0; t < k; t++) { var v = a[i][t]; if (v === 0) continue; for (var j = 0; j < c; j++) m[i][j] += v * b[t][j]; } return m; }
  function mv(a, x) { return a.map(function (row) { var s = 0; for (var j = 0; j < x.length; j++) s += row[j] * x[j]; return s; }); }
  function add(a, b, s) { return a.map(function (row, i) { return row.map(function (v, j) { return v + (s == null ? 1 : s) * b[i][j]; }); }); }
  function inv(a) {
    var n = a.length, m = a.map(function (row, i) { return row.concat(eye(n)[i]); });
    for (var c = 0; c < n; c++) {
      var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
      if (Math.abs(m[p][c]) < 1e-300) throw new Error("singular matrix");
      var tmp = m[c]; m[c] = m[p]; m[p] = tmp;
      var d = m[c][c]; for (var j = 0; j < 2 * n; j++) m[c][j] /= d;
      for (var r2 = 0; r2 < n; r2++) if (r2 !== c) { var f = m[r2][c]; if (f !== 0) for (var j2 = 0; j2 < 2 * n; j2++) m[r2][j2] -= f * m[c][j2]; }
    }
    return m.map(function (row) { return row.slice(n); });
  }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function trace(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i][i]; return s; }
  function rank(a) {
    var m = a.map(function (r) { return r.slice(); }), rows = m.length, cols = m[0].length, rk = 0;
    for (var c = 0; c < cols && rk < rows; c++) { var p = rk; for (var r = rk + 1; r < rows; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r; if (Math.abs(m[p][c]) < 1e-10) continue; var t = m[rk]; m[rk] = m[p]; m[p] = t; for (var r2 = rk + 1; r2 < rows; r2++) { var f = m[r2][c] / m[rk][c]; for (var j = c; j < cols; j++) m[r2][j] -= f * m[rk][j]; } rk++; }
    return rk;
  }

  /* ---------- distributions ---------- */
  function lgamma(x) { var co = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]; x -= 1; var a = co[0], t = x + 7.5; for (var i = 1; i < 9; i++) a += co[i] / (x + i); return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a); }
  function pgammaP(a, x) { if (x <= 0) return 0; var gl = lgamma(a); if (x < a + 1) { var ap = a, sum = 1 / a, del = sum; for (var n = 0; n < 2000; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; } return sum * Math.exp(-x + a * Math.log(x) - gl); } var b = x + 1 - a, c = 1e300, d = 1 / b, h = d; for (var i = 1; i < 2000; i++) { var an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var dl = d * c; h *= dl; if (Math.abs(dl - 1) < 1e-16) break; } return 1 - Math.exp(-x + a * Math.log(x) - gl) * h; }
  function pbeta(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    function cf(xx, aa, bb) { var qab = aa + bb, qap = aa + 1, qam = aa - 1, c = 1, d = 1 - qab * xx / qap; if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; var h = d; for (var m = 1; m < 3000; m++) { var m2 = 2 * m, a1 = m * (bb - m) * xx / ((qam + m2) * (aa + m2)); d = 1 + a1 * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + a1 / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c; a1 = -(aa + m) * (qab + m) * xx / ((aa + m2) * (qap + m2)); d = 1 + a1 * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + a1 / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var dl = d * c; h *= dl; if (Math.abs(dl - 1) < 1e-16) break; } return h; }
    return x < (a + 1) / (a + b + 2) ? bt * cf(x, a, b) / a : 1 - bt * cf(1 - x, b, a) / b;
  }
  function chi2sf(q, df) { if (!(df > 0)) return NaN; return q <= 0 ? 1 : 1 - pgammaP(df / 2, q / 2); }
  function fsf(f, d1, d2) { if (f <= 0) return 1; return pbeta(d2 / (d2 + d1 * f), d2 / 2, d1 / 2); }
  function tsf2(z, df) { return pbeta(df / (df + z * z), df / 2, 0.5); }          // two-sided p of Student t
  function pnorm(x) { var z = Math.abs(x) / Math.SQRT2, e; if (z < 2.5) { var s = z, t = z, n = 0; do { n++; t *= -z * z / n; s += t / (2 * n + 1); } while (Math.abs(t) > 1e-18 * Math.abs(s) && n < 200); e = 1 - 2 / Math.sqrt(Math.PI) * s; } else { var f = 0; for (var k = 60; k >= 1; k--) f = k / 2 / (z + f); e = Math.exp(-z * z) / (Math.sqrt(Math.PI) * (z + f)); } return x >= 0 ? 1 - e / 2 : e / 2; }

  /* ---------- seeded RNG ---------- */
  function rng(seed) { var s = (seed >>> 0) || 1; function next() { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } var spare = null; next.normal = function () { if (spare !== null) { var v = spare; spare = null; return v; } var u = 0, w = 0; while (u === 0) u = next(); w = next(); var r = Math.sqrt(-2 * Math.log(u)); spare = r * Math.sin(2 * Math.PI * w); return r * Math.cos(2 * Math.PI * w); }; return next; }

  /* ---------- studies, designs, model ---------- */
  function buildStudies(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error("no contrast rows");
    var by = {}, order = [];
    rows.forEach(function (r) {
      if (!(r.seTE > 0) || !isFinite(r.TE)) throw new Error("each row needs a finite TE and seTE > 0");
      if (r.treat1 === r.treat2) throw new Error("a row compares a treatment with itself");
      var k = String(r.studlab); if (!by[k]) { by[k] = []; order.push(k); } by[k].push(r);
    });
    var studies = [], excluded = [];
    order.forEach(function (name) {
      var es = by[name], armSet = {}; es.forEach(function (e) { armSet[e.treat1] = 1; armSet[e.treat2] = 1; });
      var arms = Object.keys(armSet).sort(), k = arms.length;
      var seenPair = {}; es.forEach(function (e) { var a = [e.treat1, e.treat2].sort().join("\u0001"); if (seenPair[a]) throw new Error("study " + name + " reports a contrast twice; study labels must be unique"); seenPair[a] = 1; });
      if (es.length !== k * (k - 1) / 2) { excluded.push(name); return; }
      var eff = {}, vr = {};
      es.forEach(function (e) {
        var a = e.treat1 + "\u0001" + e.treat2, b = e.treat2 + "\u0001" + e.treat1;
        if (eff[a] !== undefined || eff[b] !== undefined) throw new Error("study " + name + " reports a contrast twice; study labels must be unique");
        eff[a] = e.TE; eff[b] = -e.TE; vr[a] = vr[b] = e.seTE * e.seTE;
      });
      var y = []; for (var j = 1; j < k; j++) y.push(eff[arms[0] + "\u0001" + arms[j]]);
      var cov, armVar;
      if (k === 2) { cov = [[vr[arms[0] + "\u0001" + arms[1]]]]; armVar = [cov[0][0], 0]; }
      else {   // contrast variances are v_i + v_j (arm variances): recover v by least squares
        var pairs = []; for (var i = 0; i < k; i++) for (var j2 = i + 1; j2 < k; j2++) pairs.push([i, j2]);
        var A = pairs.map(function (p) { var r = new Array(k).fill(0); r[p[0]] = r[p[1]] = 1; return r; }), b = pairs.map(function (p) { return vr[arms[p[0]] + "\u0001" + arms[p[1]]]; });
        var AtA = mul(T(A), A), Atb = mv(T(A), b), v = mv(inv(AtA), Atb);
        pairs.forEach(function (p, r) { if (Math.abs(dot(A[r], v) - b[r]) > 1e-3 * Math.max.apply(null, b)) throw new Error("study " + name + ": contrast variances do not fit any set of arm variances"); });
        if (v.some(function (x) { return x < -1e-9; })) throw new Error("study " + name + ": negative arm variance");
        armVar = v.map(function (x) { return Math.max(0, x); });
        cov = zeros(k - 1, k - 1); for (var a1 = 0; a1 < k - 1; a1++) for (var b1 = 0; b1 < k - 1; b1++) cov[a1][b1] = v[0] + (a1 === b1 ? v[a1 + 1] : 0);
      }
      studies.push({ name: name, arms: arms, y: y, cov: cov, armVar: armVar });
    });
    if (!studies.length) throw new Error("no usable studies");
    return { studies: studies, excluded: excluded };
  }

  function buildModel(rows) {
    var bs = buildStudies(rows), studies = bs.studies, key = function (a) { return a.join(":"); }, dmap = {}, designs = [];
    studies.forEach(function (s, i) { var k = key(s.arms); if (!dmap[k]) { dmap[k] = { arms: s.arms, studies: [] }; designs.push(dmap[k]); } dmap[k].studies.push(i); });
    designs.sort(function (a, b) { return key(a.arms) < key(b.arms) ? -1 : 1; });
    var treatSet = {}; designs.forEach(function (d) { d.arms.forEach(function (t) { treatSet[t] = 1; }); });
    var treats = Object.keys(treatSet).sort(), n = treats.length, D = 0, N = 0;
    designs.forEach(function (d) { d.off = D; d.m = d.arms.length - 1; D += d.m; N += d.m * d.studies.length; });
    var X = zeros(D, n - 1);   // basic parameters: every treatment but treats[0] versus treats[0]
    designs.forEach(function (d) { for (var j = 1; j < d.arms.length; j++) { var r = d.off + j - 1, a = treats.indexOf(d.arms[j]), b = treats.indexOf(d.arms[0]); if (a > 0) X[r][a - 1] += 1; if (b > 0) X[r][b - 1] -= 1; } });
    if (rank(X) < n - 1) throw new Error("network is disconnected");
    return { studies: studies, excluded: bs.excluded, designs: designs, treats: treats, n: n, D: D, N: N, X: X, dfHet: N - D, dfInc: D - (n - 1) };
  }
  function Tmat(m) { var t = zeros(m, m); for (var i = 0; i < m; i++) for (var j = 0; j < m; j++) t[i][j] = i === j ? 1 : 0.5; return t; }   // random-effects covariance shape of contrasts versus the first arm

  /* within-design pooling at a given tau^2; returns per-design pooled effects, covariance, weight and Q_het */
  function poolWithin(model, tau2) {
    var qHet = 0, out = model.designs.map(function (d) {
      var m = d.m, Wsum = zeros(m, m), rhs = new Array(m).fill(0), Ws = [];
      d.studies.forEach(function (si) { var s = model.studies[si], W = inv(add(s.cov, Tmat(m), tau2)); Ws.push(W); Wsum = add(Wsum, W); var wy = mv(W, s.y); for (var i = 0; i < m; i++) rhs[i] += wy[i]; });
      var V = inv(Wsum), yd = mv(V, rhs);
      d.studies.forEach(function (si, k) { var s = model.studies[si], e = s.y.map(function (v, i) { return v - yd[i]; }); qHet += dot(e, mv(Ws[k], e)); });
      return { yd: yd, V: V, W: Wsum };
    });
    return { designs: out, qHet: qHet };
  }
  function blockDiag(blocks, size) { var M = zeros(size, size), o = 0; blocks.forEach(function (B) { for (var i = 0; i < B.length; i++) for (var j = 0; j < B.length; j++) M[o + i][o + j] = B[i][j]; o += B.length; }); return M; }
  function stackY(pool) { var y = []; pool.designs.forEach(function (d) { d.yd.forEach(function (v) { y.push(v); }); }); return y; }

  /* consistency fit across designs; optionally leave out the design indices in `omit` (detaching) */
  function consistencyFit(model, pool, omit) {
    var keep = []; model.designs.forEach(function (d, k) { if (!omit || omit.indexOf(k) < 0) for (var i = 0; i < d.m; i++) keep.push(d.off + i); });
    var y = stackY(pool), W = blockDiag(pool.designs.map(function (d) { return d.W; }), model.D);
    var Xk = keep.map(function (r) { return model.X[r]; }), yk = keep.map(function (r) { return y[r]; }), Wk = keep.map(function (r) { return keep.map(function (c) { return W[r][c]; }); });
    var rk = rank(Xk), XtW = mul(T(Xk), Wk), G = mul(XtW, Xk);
    if (rk < model.n - 1) { var lam = 1e-9 * (trace(G) / G.length || 1); for (var gi = 0; gi < G.length; gi++) G[gi][gi] += lam; }   // detached design was a bridge: the remaining network is disconnected, the residual Q does not depend on the null space
    var covB = inv(G), b = mv(covB, mv(XtW, yk));
    var res = yk.map(function (v, i) { return v - dot(Xk[i], b); }), q = dot(res, mv(Wk, res)); return { q: q, b: b, covB: covB, df: keep.length - rk, keep: keep };
  }

  /* DerSimonian-Laird tau^2 within designs (multi-arm study model) */
  function tauWithin(model) {
    if (model.dfHet <= 0) return { tau2: null, c: null, q0: null };
    var pool0 = poolWithin(model, 0), c = 0;
    model.designs.forEach(function (d) {
      var m = d.m, Wsum = zeros(m, m), S = zeros(m, m), tr = 0;
      d.studies.forEach(function (si) { var s = model.studies[si], W = inv(s.cov), Tm = Tmat(m); Wsum = add(Wsum, W); tr += trace(mul(W, Tm)); S = add(S, mul(mul(W, Tm), W)); });
      c += tr - trace(mul(inv(Wsum), S));
    });
    return { tau2: Math.max(0, (pool0.qHet - model.dfHet) / c), c: c, q0: pool0.qHet };
  }

  /* DerSimonian-Laird tau^2 of the consistency model (what netmeta::netmeta(method.tau = "DL") reports) */
  function tauConsistency(model) {
    var df = model.dfHet + model.dfInc; if (df <= 0) return null;
    var nb = model.n - 1, M = zeros(nb, nb), rhs = new Array(nb).fill(0), tr = 0, S = zeros(nb, nb), yWy = 0;
    model.designs.forEach(function (d) {
      var m = d.m, Xd = model.X.slice(d.off, d.off + m);
      d.studies.forEach(function (si) {
        var s = model.studies[si], W = inv(s.cov), Tm = Tmat(m), XtW = mul(T(Xd), W);
        M = add(M, mul(XtW, Xd)); var v = mv(XtW, s.y); for (var i = 0; i < nb; i++) rhs[i] += v[i];
        yWy += dot(s.y, mv(W, s.y)); tr += trace(mul(W, Tm)); S = add(S, mul(mul(XtW, mul(Tm, W)), Xd));
      });
    });
    var Mi = inv(M), b = mv(Mi, rhs), q = yWy - dot(b, rhs), c = tr - trace(mul(Mi, S));
    return Math.max(0, (q - df) / c);
  }

  /* ---------- decomposition ---------- */
  function decompose(rows) {
    var model = buildModel(rows), out = { nStudies: model.studies.length, nDesigns: model.designs.length, nTreatments: model.n, excluded: model.excluded, dfHet: model.dfHet, dfInc: model.dfInc, treatments: model.treats, designs: model.designs.map(function (d) { return d.arms.join(":"); }) };
    var pool = poolWithin(model, 0), fit = consistencyFit(model, pool);
    out.common = { qTotal: pool.qHet + fit.q, qHet: pool.qHet, qInc: fit.q, dfTotal: model.dfHet + model.dfInc };
    out.common.pTotal = chi2sf(out.common.qTotal, out.common.dfTotal);
    out.common.pHet = model.dfHet > 0 ? chi2sf(pool.qHet, model.dfHet) : null;
    out.common.pInc = model.dfInc > 0 ? chi2sf(fit.q, model.dfInc) : null;
    // per-design within-design Q (netmeta Q.het.design)
    out.common.qHetDesign = model.designs.map(function (d) {
      var m = d.m, Wsum = zeros(m, m), rhs = new Array(m).fill(0), Ws = [];
      d.studies.forEach(function (si) { var s = model.studies[si], W = inv(s.cov); Ws.push(W); Wsum = add(Wsum, W); var wy = mv(W, s.y); for (var i = 0; i < m; i++) rhs[i] += wy[i]; });
      var yd = mv(inv(Wsum), rhs), q = 0; d.studies.forEach(function (si, k) { var e = model.studies[si].y.map(function (v, i) { return v - yd[i]; }); q += dot(e, mv(Ws[k], e)); });
      return { design: d.arms.join(":"), q: q, df: m * (d.studies.length - 1) };
    });
    var tw = tauWithin(model); out.tau2Within = tw.tau2;
    if (model.dfInc > 0 && tw.tau2 !== null) {
      var poolR = poolWithin(model, tw.tau2), fitR = consistencyFit(model, poolR);
      out.random = { qInc: fitR.q, dfInc: model.dfInc, pInc: chi2sf(fitR.q, model.dfInc), qHet: poolR.qHet, tau2Within: tw.tau2 };
    }
    // detaching each design in turn (netheat diagonal): refit the consistency model without that design's rows
    out.tau2Consistency = tauConsistency(model);
    out.detach = model.designs.map(function (d, k) {
      var f = consistencyFit(model, pool, [k]), r = { design: d.arms.join(":"), q: f.q, df: f.df };
      return r;
    });
    return out;
  }

  /* ---------- local tests ---------- */
  function localTests(rows, opts) {
    opts = opts || {}; var alpha = opts.alpha == null ? 0.05 : opts.alpha, model = buildModel(rows), tw = tauWithin(model);
    if (model.dfInc < 1) return { dfInc: model.dfInc, contrasts: [], nDistinct: 0, note: "no loops: inconsistency cannot be assessed" };
    var mode = typeof opts.tau2 === "number" ? "fixed" : opts.tau2 === "consistency" || tw.tau2 === null ? "consistency" : "within", tau2;
    if (mode === "within") tau2 = tw.tau2;
    else if (mode === "fixed") tau2 = opts.tau2;
    else tau2 = tauConsistency(model) || 0;
    var pool = poolWithin(model, tau2), W = blockDiag(pool.designs.map(function (d) { return d.W; }), model.D), V = blockDiag(pool.designs.map(function (d) { return d.V; }), model.D);
    var y = stackY(pool), XtW = mul(T(model.X), W), covB = inv(mul(XtW, model.X)), b = mv(covB, mv(XtW, y)), r = y.map(function (v, i) { return v - dot(model.X[i], b); });
    var covR = add(V, mul(mul(model.X, covB), T(model.X)), -1), qInc = dot(r, mv(W, r)), scale = 1;
    if (mode === "within" && model.dfHet > 0) scale = Math.max(1, pool.qHet / model.dfHet);
    var C = [], meta = [];
    model.designs.forEach(function (d) { for (var i = 0; i < d.arms.length; i++) for (var j = i + 1; j < d.arms.length; j++) { var c = new Array(model.D).fill(0); c[d.off + j - 1] = 1; if (i) c[d.off + i - 1] = -1; C.push(c); meta.push({ design: d.arms.join(":"), treat1: d.arms[i], treat2: d.arms[j] }); } });
    var contrasts = [];
    C.forEach(function (c, ci) {
      var cv = dot(c, mv(covR, c)), vv = dot(c, mv(V, c));
      if (!(cv > 1e-6 * vv)) return;
      var z = dot(c, r) / Math.sqrt(cv) / Math.sqrt(scale), p = mode === "within" && model.dfHet > 0 ? tsf2(z, model.dfHet) : 2 * (1 - pnorm(Math.abs(z)));
      contrasts.push({ design: meta[ci].design, treat1: meta[ci].treat1, treat2: meta[ci].treat2, z: z, p: p });
    });
    // distinct tests: contrasts whose residuals are perfectly correlated (same loop) count once
    var distinct = 0, seen = new Array(contrasts.length).fill(false);
    var idx = []; C.forEach(function (c, ci) { var cv = dot(c, mv(covR, c)), vv = dot(c, mv(V, c)); if (cv > 1e-6 * vv) idx.push(ci); });
    for (var a = 0; a < idx.length; a++) { if (seen[a]) continue; distinct++; seen[a] = true; for (var bi = a + 1; bi < idx.length; bi++) { var ca = C[idx[a]], cb = C[idx[bi]], cov = dot(ca, mv(covR, cb)), sa = Math.sqrt(dot(ca, mv(covR, ca))), sb = Math.sqrt(dot(cb, mv(covR, cb))); if (Math.abs(cov / (sa * sb)) > 1 - 1e-7) seen[bi] = true; } }
    contrasts.forEach(function (c) { c.pAdjusted = Math.min(1, c.p * distinct); c.flagged = c.pAdjusted < alpha; });
    var global = { q: qInc, df: model.dfInc, pChi2: chi2sf(qInc, model.dfInc), scale: scale };
    if (mode === "within" && model.dfHet > 0) global.pF = fsf(qInc / model.dfInc / scale, model.dfInc, model.dfHet);
    return { mode: mode, tau2: tau2, dfInc: model.dfInc, dfHet: model.dfHet, global: global, nDistinct: distinct, contrasts: contrasts, nFlagged: contrasts.filter(function (c) { return c.flagged; }).length };
  }

  /* ---------- calibration harness ---------- */
  /* simulate: consistent data on the model's own designs. basic parameters from the consistency fit; study effects = design contrasts + N(0, tau2 T) + sampling noise with the stored covariance. */
  function simulateRows(model, basic, tau2, rand, plant) {
    var out = [];
    model.studies.forEach(function (s, si) {
      var d = model.designs.filter(function (dd) { return dd.studies.indexOf(si) >= 0; })[0], m = d.m;
      var mean = []; for (var j = 1; j < d.arms.length; j++) { var a = model.treats.indexOf(d.arms[j]), b = model.treats.indexOf(d.arms[0]); mean.push((a > 0 ? basic[a - 1] : 0) - (b > 0 ? basic[b - 1] : 0)); }
      if (plant && plant.design === d.arms.join(":")) mean[0] += plant.delta;   // planted inconsistency: shift the first contrast of this design
      var covTot = add(s.cov, Tmat(m), tau2), L = cholesky(covTot), z = []; for (var i = 0; i < m; i++) z.push(rand.normal());
      var e = mv(L, z), y = mean.map(function (v, i2) { return v + e[i2]; });
      var k = s.arms.length, full = [0].concat(y);   // emit every pairwise contrast with its original sampling variance v_i + v_j
      for (var i3 = 0; i3 < k; i3++) for (var j3 = i3 + 1; j3 < k; j3++) out.push({ studlab: s.name, treat1: s.arms[i3], treat2: s.arms[j3], TE: full[j3] - full[i3], seTE: Math.sqrt(s.armVar[i3] + s.armVar[j3]) });
    });
    return out;
  }
  function cholesky(A) { var n = A.length, L = zeros(n, n); for (var i = 0; i < n; i++) for (var j = 0; j <= i; j++) { var s = A[i][j]; for (var k = 0; k < j; k++) s -= L[i][k] * L[j][k]; if (i === j) L[i][i] = Math.sqrt(Math.max(s, 1e-300)); else L[i][j] = s / L[j][j]; } return L; }

  function calibrate(rows, opts) {
    opts = opts || {};
    var reps = opts.reps || 500, alpha = opts.alpha == null ? 0.05 : opts.alpha, rand = rng(opts.seed == null ? 1 : opts.seed), model = buildModel(rows), tw = tauWithin(model);
    var tau2 = opts.tau2 != null ? opts.tau2 : (tw.tau2 == null ? 0 : tw.tau2);
    var pool = poolWithin(model, tau2), fit = consistencyFit(model, pool), basic = fit.b, flaggedLocal = 0, flaggedGlobalChi2 = 0, flaggedGlobalF = 0, done = 0, nTests = 0;
    for (var r = 0; r < reps; r++) {
      var sim = simulateRows(model, basic, tau2, rand, opts.plant), lt;
      try { lt = localTests(sim, { alpha: alpha }); } catch (e) { continue; }
      done++; if (lt.nFlagged > 0) flaggedLocal++; if (lt.global && lt.global.pChi2 < alpha) flaggedGlobalChi2++; if (lt.global && lt.global.pF != null && lt.global.pF < alpha) flaggedGlobalF++;
    }
    function ci(k) { var z2 = 1.959963984540054 * 1.959963984540054, p = k / done, m = (p + z2 / (2 * done)) / (1 + z2 / done), h = Math.sqrt(z2 * (p * (1 - p) / done + z2 / (4 * done * done))) / (1 + z2 / done); return { rate: p, lo: k === 0 ? 0 : Math.max(0, m - h), hi: k === done ? 1 : Math.min(1, m + h) }; }  // Wilson interval: 0 of n does not mean 0 to 0
    return { reps: done, alpha: alpha, tau2Used: tau2, dfInc: model.dfInc, localAnyFlag: ci(flaggedLocal), globalChi2: ci(flaggedGlobalChi2), globalF: ci(flaggedGlobalF) };
  }

  var api = { decompose: decompose, localTests: localTests, calibrate: calibrate, buildModel: buildModel, simulateRows: simulateRows, _internal: { chi2sf: chi2sf, fsf: fsf, tsf2: tsf2, inv: inv, mul: mul, rng: rng } };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else global.AlmNmaDesignInconsistency = api;
})(typeof window !== "undefined" ? window : globalThis);
