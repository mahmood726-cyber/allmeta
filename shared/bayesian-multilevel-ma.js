/* shared/bayesian-multilevel-ma.js Ã¢â‚¬â€ Bayesian three-level (multilevel) meta-analysis for dependent
 * effect estimates, computed by deterministic quadrature (no Monte Carlo).
 *
 * Model (Konstantopoulos 2011, Res Synth Methods 2:61-76; the model of
 * metafor::rma.mv(yi, vi, random = ~ 1 | cluster/es_id)):
 *   y_ij ~ N(theta_ij, v_ij), v_ij known
 *   theta_ij = mu + u_i + w_ij,  u_i ~ N(0, sb^2) (between clusters), w_ij ~ N(0, sw^2) (within clusters)
 * Priors: mu ~ Normal(m0, s0^2) or flat; sb, sw ~ half-normal / half-Cauchy / half-Student-t (each its own scale),
 * or an inverse-gamma(shape, scale) prior on the variance (offered for parity with conjugate Gibbs samplers such as MCMCglmm).
 *
 * Computation:
 *  1. Given (sb, sw) the model is Gaussian in mu, so mu is integrated in closed form. Each cluster block
 *     Sigma_c = sb^2 11' + diag(sw^2 + v) is inverted by Sherman-Morrison, so one evaluation is O(k).
 *  2. The joint posterior of (sb, sw) is integrated by adaptive 2-D Gauss-Kronrod (G7/K15 tensor) cubature on the
 *     unit square after the map s = c u / (1 - u) (u in [0,1) covers s in [0, inf) with no truncation).
 *     The integrand is handled on the log scale (log-sum-exp style scaling by the running maximum).
 *  3. Posterior summaries of mu and of predictive quantities are mixtures of normals over the final cubature nodes,
 *     so their quantiles are found by root-finding on an exact mixture CDF. Quantiles of sb and sw use the exact
 *     marginal CDF (complete cells plus re-integrated partial cells).
 * No Monte Carlo error; the reported quadrature error estimate bounds the relative error of the normalising constant.
 *
 * fit(rows, opts) Ã¢â‚¬â€ rows: [{ cluster, es?, y, v }]. opts: { muPrior, sbPrior, swPrior, existingCluster, level }.
 * Returns { ok:false, reason } when the model is not identified or input is invalid (never a number in that case).
 * UMD: works in the browser (window.AlmBayesMultilevel) and with require() in node.
 */
(function (global) {
  "use strict";

  var REML = (typeof module !== "undefined" && module.exports) ? require("./multilevel-reml.js") : global.AlmMultilevelREML;
  var STATS = (typeof module !== "undefined" && module.exports) ? require("./stats-qt.js") : global.AlmStats;

  // ---------- normal distribution to ~1e-15 absolute ----------
  var SQRT2 = Math.SQRT2, SQRTPI = Math.sqrt(Math.PI);
  function erfcPos(x) { // x >= 0
    if (x < 3) {
      // erf(x) = 2/sqrt(pi) exp(-x^2) sum_n 2^n x^(2n+1) / (1*3*...*(2n+1)) Ã¢â‚¬â€ all terms positive
      var term = x, sum = x, n = 0;
      while (term > 1e-17 * sum && n < 500) { n++; term *= 2 * x * x / (2 * n + 1); sum += term; }
      return 1 - 2 / SQRTPI * Math.exp(-x * x) * sum;
    }
    // continued fraction erfc(x) = exp(-x^2)/sqrt(pi) * 1/(x + 1/2/(x + 1/(x + 3/2/(x + ...)))) via modified Lentz
    var tiny = 1e-300, f = x, C = x, D = 0, i, a, delta;
    for (i = 1; i < 300; i++) {
      a = i / 2;
      D = x + a * D; if (Math.abs(D) < tiny) D = tiny; D = 1 / D;
      C = x + a / C; if (Math.abs(C) < tiny) C = tiny;
      delta = C * D; f *= delta;
      if (Math.abs(delta - 1) < 1e-16) break;
    }
    return Math.exp(-x * x) / SQRTPI / f;
  }
  function pnorm(z) {
    if (!isFinite(z)) return z > 0 ? 1 : 0;
    var x = Math.abs(z) / SQRT2, e = 0.5 * erfcPos(x);
    return z < 0 ? e : 1 - e;
  }
  function dnorm(z) { return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI); }

  // ---------- Gauss-Kronrod 15 / Gauss 7 on [-1,1] ----------
  var XK = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926,
    0.741531185599394439863864773280788, 0.586087235467691130294144845693013, 0.405845151377397166906606412076961,
    0.207784955007898467600689403773245, 0];
  var WK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518,
    0.140653259715525918745189590510238, 0.169004726639267902826583426598550, 0.190350578064785409913256402421014,
    0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
  var WGa = [0.129484966168869693270611432679082, 0.279705391489276667901467771423780, 0.381830050505118944950369775488975,
    0.417959183673469387755102040816327];
  var GX = [], GWK = [], GWG = [];
  (function () {
    for (var i = 0; i < 15; i++) {
      var j = i < 7 ? i : (i === 7 ? 7 : 14 - i), sgn = i < 7 ? -1 : 1;
      GX.push(sgn * XK[j]); GWK.push(WK[j]);
      GWG.push(j % 2 === 1 ? WGa[(j - 1) / 2] : 0);
    }
  })();

  // ---------- priors on SDs (log density up to a constant; constants cancel in the posterior) ----------
  function checkSdPrior(p, name) {
    if (!p || !(p.scale > 0) || !isFinite(p.scale)) return name + " prior needs a positive finite scale";
    if (["halfnormal", "halfcauchy", "halft", "invgamma"].indexOf(p.type) < 0) return name + " prior type must be halfnormal, halfcauchy, halft or invgamma";
    if (p.type === "halft" && !(p.df > 0 && isFinite(p.df))) return name + " half-t prior needs df > 0";
    if (p.type === "invgamma" && !(p.shape > 0 && isFinite(p.shape))) return name + " inverse-gamma prior needs shape > 0";
    return null;
  }
  function logSdPrior(p, s) {
    var z = s / p.scale;
    if (p.type === "halfnormal") return -0.5 * z * z;
    if (p.type === "halfcauchy") return -Math.log(1 + z * z);
    // inverse-gamma(shape a, scale b) on the VARIANCE s^2, written as a density on s (Jacobian 2s): s^-(2a+1) exp(-b/s^2)
    if (p.type === "invgamma") return s > 0 ? -(2 * p.shape + 1) * Math.log(s) - p.scale / (s * s) : -Infinity;
    return -0.5 * (p.df + 1) * Math.log(1 + z * z / p.df);
  }
  function sdPriorMedian(p) {
    if (p.type === "halfnormal") return 0.6744897501960817 * p.scale;
    if (p.type === "halfcauchy") return p.scale;
    if (p.type === "invgamma") return Math.sqrt(2 * p.scale / (2 * p.shape + 1)); // mode of s
    return p.scale * STATS.qt(0.75, p.df);
  }

  function clusterId(c) { return String(c).replace(/\uFEFF/g, "").trim(); }
  // One normalised copy of the rows for the Bayesian fit, the REML panel and the R script.
  function normRows(rows) { return rows.map(function (r) { return { cluster: clusterId(r.cluster), y: +r.y, v: +r.v }; }); }
  // A number, or text holding one; null, "", true and the like are missing, not 0 or 1.
  function isNumeric(x) { return typeof x === "number" ? isFinite(x) : typeof x === "string" && x.trim() !== "" && isFinite(Number(x)); }

  function groupRows(rows) {
    var map = Object.create(null), order = [];   // cluster names such as "constructor" are ordinary keys (Codex #796)
    rows.forEach(function (r) { var c = clusterId(r.cluster); if (!map[c]) { map[c] = []; order.push(c); } map[c].push(r); });
    return { names: order, groups: order.map(function (c) { return map[c]; }) };
  }

  // Cheung (2014) typical within-study sampling variance used for the I^2 split.
  function typicalV(v) {
    var sw = 0, sw2 = 0, k = v.length;
    for (var i = 0; i < k; i++) { var w = 1 / v[i]; sw += w; sw2 += w * w; }
    return (k - 1) * sw / (sw * sw - sw2);
  }

  // ---------- the conditional (mu-integrated) model ----------
  function makeModel(groups, muPrior) {
    var nC = groups.length, ys = [], vs = [], i, j;
    // Work with effects centred at their mean: sums of squares of 1e7-sized effects cancel catastrophically and
    // collapsed the posterior SD to NaN (Codex #796). m and Sy are returned on the original scale.
    var cen = 0, nAll = 0;
    for (i = 0; i < nC; i++) groups[i].forEach(function (r) { cen += +r.y; nAll++; });
    cen = nAll ? cen / nAll : 0;
    for (i = 0; i < nC; i++) { ys.push(groups[i].map(function (r) { return +r.y - cen; })); vs.push(groups[i].map(function (r) { return +r.v; })); }
    var normal = muPrior.type === "normal", m0 = normal ? muPrior.mean - cen : 0, ip0 = normal ? 1 / (muPrior.sd * muPrior.sd) : 0;
    // Returns log p(y | sb, sw) up to a constant (mu integrated over its prior), and the conditional posterior of mu.
    function evalAt(sb, sw) {
      var s2b = sb * sb, s2w = sw * sw, A = 0, B = 0, logdet = 0, c, S1a = [], Sya = [], Syya = [], dna = [];
      for (c = 0; c < nC; c++) {
        var yc = ys[c], vc = vs[c], S1 = 0, Sy = 0, Syy = 0, ld = 0;
        for (j = 0; j < yc.length; j++) { var D = s2w + vc[j], d = 1 / D; S1 += d; Sy += yc[j] * d; Syy += yc[j] * yc[j] * d; ld += Math.log(D); }
        var denom = 1 + s2b * S1;
        A += S1 / denom; B += Sy / denom; logdet += ld + Math.log(denom);
        S1a.push(S1); Sya.push(Sy); Syya.push(Syy); dna.push(denom);
      }
      var P = A + ip0, m = (B + m0 * ip0) / P, Q = 0;
      for (c = 0; c < nC; c++) {
        var r1 = Sya[c] - m * S1a[c];
        Q += (Syya[c] - 2 * m * Sya[c] + m * m * S1a[c]) - s2b * r1 * r1 / dna[c];
      }
      if (normal) Q += (m - m0) * (m - m0) * ip0;
      return { logML: -0.5 * (logdet + Math.log(P) + Q), m: m + cen, P: P, S1: S1a,
        Sy: Sya.map(function (v, c) { return v + cen * S1a[c]; }), denom: dna };
    }
    return { evalAt: evalAt, nC: nC };
  }

  // Posterior tail of an SD: p(s | y) ~ s^-T. The likelihood falls as s^-n (n clusters for the between SD, effects for
  // the within SD), one power slower under a flat prior for mu, and the prior adds its own tail. E[s^2] exists only
  // for T > 3; a little above 3 it exists but no quadrature reaches it reliably.
  var HEAVY = 3.5;
  function tailPower(prior, n, muPrior) {
    var t = prior.type === "halfnormal" ? Infinity : prior.type === "halfcauchy" ? 2 : prior.type === "invgamma" ? 2 * prior.shape + 1 : prior.df + 1;
    return n - (muPrior.type === "flat" ? 1 : 0) + t;
  }

  // ---------- adaptive 2-D cubature over (u_b, u_w) in [0,1)^2 ----------
  function integrate(model, sbPrior, swPrior, cb, cw, opts) {
    var tol = opts.tol ?? 1e-10, maxCells = opts.maxCells ?? 3000;
    var NF = 7, use2 = opts._secondMoments || [true, true, true];     // functions integrated: 1, sb, sw, m, sb^2, sw^2, m^2 + 1/P
    var L0 = -Infinity, evals = 0;
    function logInteg(ub, uw) {
      var sb = cb * ub / (1 - ub), sw = cw * uw / (1 - uw);
      var e = model.evalAt(sb, sw); evals++;
      var lj = Math.log(cb) - 2 * Math.log(1 - ub) + Math.log(cw) - 2 * Math.log(1 - uw);
      return { lf: e.logML + logSdPrior(sbPrior, sb) + logSdPrior(swPrior, sw) + lj, sb: sb, sw: sw, m: e.m, P: e.P };
    }
    function cell(b0, b1, w0, w1) {
      var hb = (b1 - b0) / 2, hw = (w1 - w0) / 2, cbm = (b0 + b1) / 2, cwm = (w0 + w1) / 2, nodes = [], i, j;
      for (i = 0; i < 15; i++) for (j = 0; j < 15; j++) {
        var nd = logInteg(cbm + hb * GX[i], cwm + hw * GX[j]);
        nd.i = i; nd.j = j; nd.wk = GWK[i] * GWK[j] * hb * hw; nodes.push(nd);
      }
      return { b0: b0, b1: b1, w0: w0, w1: w1, nodes: nodes };
    }
    // statistics of a cell relative to L0: K-rule, G-rule and the two mixed rules for the functions 1, sb, sw, m
    function stats(cl) {
      var zero = function () { return new Array(NF).fill(0); }, KK = zero(), GG = zero(), KG = zero(), GKr = zero(), hb = (cl.b1 - cl.b0) / 2, hw = (cl.w1 - cl.w0) / 2;
      cl.nodes.forEach(function (nd) {
        var f = Math.exp(nd.lf - L0), g = [f, f * nd.sb, f * nd.sw, f * nd.m, use2[0] ? f * nd.sb * nd.sb : 0, use2[1] ? f * nd.sw * nd.sw : 0, use2[2] ? f * (nd.m * nd.m + 1 / nd.P) : 0];
        var wkk = GWK[nd.i] * GWK[nd.j], wgg = GWG[nd.i] * GWG[nd.j], wkg = GWK[nd.i] * GWG[nd.j], wgk = GWG[nd.i] * GWK[nd.j];
        for (var t = 0; t < NF; t++) { KK[t] += wkk * g[t]; GG[t] += wgg * g[t]; KG[t] += wkg * g[t]; GKr[t] += wgk * g[t]; }
      });
      var a = hb * hw;
      cl.K = KK.map(function (x) { return x * a; }); cl.G = GG.map(function (x) { return x * a; });
      cl.KG = KG.map(function (x) { return x * a; }); cl.GK = GKr.map(function (x) { return x * a; });
    }
    function cellErr(cl, sc) {
      var e = 0, eb = 0, ew = 0;
      for (var t = 0; t < NF; t++) {
        e = Math.max(e, Math.abs(cl.K[t] - cl.G[t]) / sc[t]);
        eb = Math.max(eb, Math.abs(cl.K[t] - cl.GK[t]) / sc[t]); // error from the b direction
        ew = Math.max(ew, Math.abs(cl.K[t] - cl.KG[t]) / sc[t]);
      }
      cl.err = e; cl.splitB = eb >= ew;
    }
    var cells = [], n0 = opts.initGrid ?? 6, i, j;
    for (i = 0; i < n0; i++) for (j = 0; j < n0; j++) cells.push(cell(i / n0, (i + 1) / n0, j / n0, (j + 1) / n0));
    function rescale() { var mx = -Infinity; cells.forEach(function (cl) { cl.nodes.forEach(function (nd) { if (nd.lf > mx) mx = nd.lf; }); }); L0 = mx; cells.forEach(stats); }
    rescale();
    var iter = 0, sc, total, errTot;
    for (;;) {
      total = new Array(NF).fill(0); cells.forEach(function (cl) { for (var t = 0; t < NF; t++) total[t] += cl.K[t]; });
      // error scales: mass for f; mass x a posterior scale for sb, sw, m
      var Z = total[0], mb = Math.abs(total[1] / Z), mw = Math.abs(total[2] / Z), mm = Math.abs(total[3] / Z);
      sc = [Z, Z * Math.max(mb, 1e-3 * cb), Z * Math.max(mw, 1e-3 * cw), Z * Math.max(mm, 1e-3, 0.1 * (mb + mw))];
      // second moments: a looser scale (1e-3 of it counts as the error), they are only used for the reported SDs
      for (var t2 = 4; t2 < NF; t2++) sc.push(1e3 * Math.max(total[t2], 1e-6 * Z));
      errTot = 0; cells.forEach(function (cl) { cellErr(cl, sc); errTot += cl.err; });
      if (errTot <= tol || cells.length >= maxCells) break;
      // split the worst cell
      var worst = 0; for (i = 1; i < cells.length; i++) if (cells[i].err > cells[worst].err) worst = i;
      var cl = cells[worst], kids;
      if (cl.splitB) { var bm = (cl.b0 + cl.b1) / 2; kids = [cell(cl.b0, bm, cl.w0, cl.w1), cell(bm, cl.b1, cl.w0, cl.w1)]; }
      else { var wm = (cl.w0 + cl.w1) / 2; kids = [cell(cl.b0, cl.b1, cl.w0, wm), cell(cl.b0, cl.b1, wm, cl.w1)]; }
      cells.splice(worst, 1, kids[0], kids[1]);
      var kmx = Math.max.apply(null, kids[0].nodes.concat(kids[1].nodes).map(function (nd) { return nd.lf; }));
      if (kmx > L0 + 20) rescale(); else { stats(kids[0]); stats(kids[1]); }
      iter++;
    }
    return { cells: cells, L0: L0, Z: total[0], relErr: errTot, converged: errTot <= tol, evals: evals, cell: cell, logInteg: logInteg, cb: cb, cw: cw };
  }

  // Kronrod-rule mass of a (sub)cell relative to L0
  function cellMass(Q, b0, b1, w0, w1) {
    var cl = Q.cell(b0, b1, w0, w1), s = 0;
    cl.nodes.forEach(function (nd) { s += nd.wk * Math.exp(nd.lf - Q.L0); });
    return s;
  }

  // exact marginal CDF of sb (dim "b") or sw (dim "w") at s, as a fraction of Z
  function sdCdf(Q, dim, s) {
    var c = dim === "b" ? Q.cb : Q.cw, u = s / (c + s), mass = 0;
    Q.cells.forEach(function (cl) {
      var lo = dim === "b" ? cl.b0 : cl.w0, hi = dim === "b" ? cl.b1 : cl.w1;
      if (hi <= u) mass += cl.K[0];
      else if (lo < u) mass += dim === "b" ? cellMass(Q, cl.b0, u, cl.w0, cl.w1) : cellMass(Q, cl.b0, cl.b1, cl.w0, u);
    });
    return mass / Q.Z;
  }
  function sdQuantile(Q, dim, p) {
    var lo = 0, hi = 1, c = dim === "b" ? Q.cb : Q.cw;
    for (var it = 0; it < 60; it++) {
      var um = (lo + hi) / 2, s = c * um / (1 - um);
      if (sdCdf(Q, dim, s) < p) lo = um; else hi = um;
      if (hi - lo < 1e-13) break;
    }
    var uq = (lo + hi) / 2;
    return c * uq / (1 - uq);
  }

  // quantile of a normal mixture sum_i w_i N(mean_i, var_i) (weights normalised)
  function mixQuantile(w, mean, sd, p) {
    var n = w.length, i, mu = 0, m2 = 0;
    for (i = 0; i < n; i++) mu += w[i] * mean[i];
    for (i = 0; i < n; i++) m2 += w[i] * (sd[i] * sd[i] + (mean[i] - mu) * (mean[i] - mu));   // central moment: no cancellation
    var s = Math.sqrt(Math.max(m2, 1e-300));
    function F(x) { var t = 0; for (var j = 0; j < n; j++) t += w[j] * pnorm((x - mean[j]) / sd[j]); return t; }
    function f(x) { var t = 0; for (var j = 0; j < n; j++) t += w[j] * dnorm((x - mean[j]) / sd[j]) / sd[j]; return t; }
    var lo = mu - 40 * s, hi = mu + 40 * s, x = mu;
    for (var it = 0; it < 200; it++) {
      var Fx = F(x) - p;
      if (Fx > 0) hi = x; else lo = x;
      var dx = f(x), xn = dx > 0 ? x - Fx / dx : NaN;
      if (!(xn > lo && xn < hi)) xn = (lo + hi) / 2;
      if (Math.abs(xn - x) <= 1e-13 * (1 + Math.abs(x)) || hi - lo <= 1e-13 * (1 + Math.abs(x))) { x = xn; break; }
      x = xn;
    }
    return x;
  }
  function mixCdf(w, mean, sd, x) { var t = 0; for (var j = 0; j < w.length; j++) t += w[j] * pnorm((x - mean[j]) / sd[j]); return t; }

  // weighted-node quantile (used only for ICC and I^2, which are not monotone in one SD; stated as approximate)
  function nodeQuantile(w, x, p) {
    var idx = x.map(function (_, i) { return i; }).sort(function (a, b) { return x[a] - x[b]; }), c = 0;
    for (var i = 0; i < idx.length; i++) { c += w[idx[i]]; if (c >= p) return x[idx[i]]; }
    return x[idx[idx.length - 1]];
  }

  var DEFAULTS = {
    muPrior: { type: "normal", mean: 0, sd: 10 },
    sbPrior: { type: "halfnormal", scale: 0.5 },
    swPrior: { type: "halfnormal", scale: 0.5 }
  };

  function validate(rows, opts) {
    if (!Array.isArray(rows)) return "rows must be an array";
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (r.cluster === undefined || r.cluster === null || clusterId(r.cluster) === "") return "row " + (i + 1) + ": missing cluster id";
      if (!isNumeric(r.y)) return "row " + (i + 1) + ": effect size is not a finite number";
      if (!isNumeric(r.v) || !(+r.v > 0)) return "row " + (i + 1) + ": sampling variance must be positive and finite";
    }
    var mp = opts.muPrior;
    if (!mp || (mp.type !== "normal" && mp.type !== "flat")) return "mu prior type must be normal or flat";
    if (mp.type === "normal" && (!isFinite(mp.mean) || !(mp.sd > 0) || !isFinite(mp.sd))) return "mu prior needs a finite mean and a positive finite SD";
    return checkSdPrior(opts.sbPrior, "between-cluster SD") || checkSdPrior(opts.swPrior, "within-cluster SD");
  }

  function fit(rows, opts) {
    opts = Object.assign({}, DEFAULTS, opts || {});
    var bad = validate(rows, opts);
    if (bad) return { ok: false, reason: bad };
    rows = normRows(rows);
    var k = rows.length;
    if (k < 3) return { ok: false, reason: "Need at least 3 effect estimates (k = " + k + "): the two variance components cannot be estimated." };
    var G = groupRows(rows), nC = G.groups.length, sizes = G.groups.map(function (g) { return g.length; });
    if (nC < 2) return { ok: false, reason: "Only one cluster: the between-cluster SD is not identified by the data (its posterior would equal its prior) and mu is confounded with that cluster's effect. Use a two-level model." };
    var multi = sizes.filter(function (s) { return s > 1; }).length;
    if (multi === 0) return { ok: false, reason: "Every cluster contributes one effect: between- and within-cluster variance are not separately identified (only their sum is). Use a two-level random-effects model." };
    var warnings = [];
    if (nC < 5) warnings.push("Only " + nC + " clusters: the between-cluster SD is driven largely by its prior.");
    if (multi < 3) warnings.push("Only " + multi + " cluster(s) contribute more than one effect: the within-cluster SD is driven largely by its prior.");

    var model = makeModel(G.groups, opts.muPrior);
    // scale of the compactifying map: posterior mode (crude 2-D search on log scale) or a fraction of the prior median
    var best = { lp: -Infinity, sb: 0, sw: 0 }, gb, gw;
    for (gb = -7; gb <= 2.01; gb += 0.5) for (gw = -7; gw <= 2.01; gw += 0.5) {
      var sb = Math.exp(gb), sw = Math.exp(gw), lp = model.evalAt(sb, sw).logML + logSdPrior(opts.sbPrior, sb) + logSdPrior(opts.swPrior, sw);
      if (lp > best.lp) best = { lp: lp, sb: sb, sw: sw };
    }
    var cb = Math.max(best.sb, 0.1 * sdPriorMedian(opts.sbPrior)), cw = Math.max(best.sw, 0.1 * sdPriorMedian(opts.swPrior));
    var heavyB = !(tailPower(opts.sbPrior, nC, opts.muPrior) >= HEAVY), heavyW = !(tailPower(opts.swPrior, k, opts.muPrior) >= HEAVY);
    var heavyMu = opts.muPrior.type === "flat" && (heavyB || heavyW);      // Var(mu | sb, sw) grows with sb^2, sw^2
    [["between-cluster SD and its variance", heavyB], ["within-cluster SD and its variance", heavyW], ["overall mean", heavyMu]].forEach(function (x) {
      if (x[1]) warnings.push("The posterior SD of the " + x[0] + " is not reported: with these priors and so few " + (x[0].charAt(0) === "w" ? "effects" : "clusters") + " the posterior tail is too heavy for it to exist, or to be computed reliably. The median and the interval are unaffected.");
    });
    var Q = integrate(model, opts.sbPrior, opts.swPrior, cb, cw, Object.assign({}, opts, { _secondMoments: [!heavyB, !heavyW, !heavyMu] }));
    if (!(Q.Z > 0) || !isFinite(Q.Z)) return { ok: false, reason: "Posterior could not be normalised (numerical failure)." };

    // flatten nodes with normalised weights; drop negligible ones
    var W = [], SB = [], SW = [], M = [], SDm = [], NODES = [];
    Q.cells.forEach(function (cl) { cl.nodes.forEach(function (nd) {
      var w = nd.wk * Math.exp(nd.lf - Q.L0) / Q.Z;
      if (w > 1e-15) { W.push(w); SB.push(nd.sb); SW.push(nd.sw); M.push(nd.m); SDm.push(Math.sqrt(1 / nd.P)); NODES.push(nd); }
    }); });
    var ws = W.reduce(function (a, b) { return a + b; }, 0); W = W.map(function (w) { return w / ws; });
    function wmean(x) { var s = 0; for (var i = 0; i < W.length; i++) s += W[i] * x[i]; return s; }

    var muMean = wmean(M), muVar = wmean(M.map(function (m, i) { return SDm[i] * SDm[i] + (m - muMean) * (m - muMean); }));
    var level = opts.level ?? 0.95, pl = (1 - level) / 2, ph = 1 - pl;
    var mu = { mean: muMean, sd: heavyMu ? null : Math.sqrt(muVar), lo: mixQuantile(W, M, SDm, pl), median: mixQuantile(W, M, SDm, 0.5), hi: mixQuantile(W, M, SDm, ph), prPositive: 1 - mixCdf(W, M, SDm, 0) };
    function sdSummary(dim, X, heavy) {
      var mean = wmean(X), m2 = wmean(X.map(function (x) { return x * x; }));
      return { mean: mean, sd: heavy ? null : Math.sqrt(Math.max(m2 - mean * mean, 0)), lo: sdQuantile(Q, dim, pl), median: sdQuantile(Q, dim, 0.5), hi: sdQuantile(Q, dim, ph), varianceMean: heavy ? null : m2 };
    }
    var sbS = sdSummary("b", SB, heavyB), swS = sdSummary("w", SW, heavyW);
    var vt = typicalV(rows.map(function (r) { return +r.v; }));
    var ICC = SB.map(function (b, i) { var w2 = SW[i] * SW[i]; return b * b / (b * b + w2); });
    var I2b = SB.map(function (b, i) { return b * b / (b * b + SW[i] * SW[i] + vt); });
    var I2w = SW.map(function (w, i) { return w * w / (SB[i] * SB[i] + w * w + vt); });
    function ratioSummary(X) { return { mean: wmean(X), lo: nodeQuantile(W, X, pl), median: nodeQuantile(W, X, 0.5), hi: nodeQuantile(W, X, ph) }; }

    // predictive: new effect in a new cluster: N(m, 1/P + sb^2 + sw^2) mixed over nodes
    var sdNew = SDm.map(function (s, i) { return Math.sqrt(s * s + SB[i] * SB[i] + SW[i] * SW[i]); });
    var newCluster = { mean: muMean, lo: mixQuantile(W, M, sdNew, pl), hi: mixQuantile(W, M, sdNew, ph) };
    // new effect in an existing cluster c: mu + u_c | y, s is normal with mean (s2b*Sy_c + m)/denom_c
    var cIdx = opts.existingCluster === undefined ? 0 : G.names.indexOf(clusterId(opts.existingCluster));
    var existing = null;
    if (cIdx >= 0) {
      var mE = [], sE = [], mC = [];
      NODES.forEach(function (nd) {
        var e = model.evalAt(nd.sb, nd.sw), s2b = nd.sb * nd.sb, dn = e.denom[cIdx];
        var mean = (s2b * e.Sy[cIdx] + e.m) / dn, varC = 1 / (dn * dn * e.P) + s2b / dn;
        mE.push(mean); mC.push(mean); sE.push(Math.sqrt(varC + nd.sw * nd.sw));
      });
      existing = { cluster: G.names[cIdx], mean: wmean(mC), lo: mixQuantile(W, mE, sE, pl), hi: mixQuantile(W, mE, sE, ph) };
    } else warnings.push("Existing cluster '" + opts.existingCluster + "' not found; predictive interval for an existing cluster not computed.");

    // Never report summaries that are not numbers or not ordered (Codex #796: NaN SD with equal bounds was shown).
    var fin = function (o, keys) { return keys.every(function (kk) { return typeof o[kk] === "number" && isFinite(o[kk]); }); };
    var okMu = fin(mu, ["mean", "lo", "median", "hi"]) && (heavyMu || mu.sd > 0) && mu.lo < mu.median && mu.median < mu.hi;
    var okSd = [sbS, swS].every(function (x) { return fin(x, ["mean", "lo", "median", "hi"]) && (x.sd === null || isFinite(x.sd)) && x.lo <= x.median && x.median <= x.hi; });
    var okPred = fin(newCluster, ["mean", "lo", "hi"]) && newCluster.lo < newCluster.hi;
    if (!(okMu && okSd && okPred)) return { ok: false, reason: "The posterior summaries are not numerically valid for these data (non-finite or unordered values); nothing is reported. Rescaling the effects may help." };
    if (Q.relErr > 1e-4) return { ok: false, reason: "The 2-D quadrature did not reach the required accuracy (estimated relative error " + Q.relErr.toExponential(1) + "); nothing is reported." };
    // A prior on the wrong scale (the default suits log ratios and SMDs) overrides the data in silence: say so when the
    // REML estimate lies beyond the prior's 99% range.
    var reml = remlPanel(rows, level);
    [["between-cluster", opts.sbPrior, reml.sigma2Between], ["within-cluster", opts.swPrior, reml.sigma2Within]].forEach(function (x) {
      var p = x[1], q = p.type === "halfnormal" ? 2.5758293035489 : p.type === "halft" ? STATS.qt(0.995, p.df) : Infinity, sd = Math.sqrt(x[2]);
      if (sd > q * p.scale) warnings.push("The prior on the " + x[0] + " SD (scale " + p.scale + ") conflicts with the data: the REML estimate, " + Number(sd.toPrecision(3)) + ", is beyond its 99% range, so the results are pulled toward the prior. Use a scale suited to your effect measure.");
    });
    if (opts.muPrior.type === "normal" && Math.abs(reml.mu - opts.muPrior.mean) > 2.5758293035489 * opts.muPrior.sd)
      warnings.push("The prior on mu (mean " + opts.muPrior.mean + ", SD " + opts.muPrior.sd + ") conflicts with the data: the REML estimate, " + Number(reml.mu.toPrecision(3)) + ", is beyond its 99% range. Use a wider or flat prior.");
    return {
      ok: true, k: k, nClusters: nC, clusterNames: G.names, clusterSizes: sizes, level: level,
      priors: { mu: opts.muPrior, sb: opts.sbPrior, sw: opts.swPrior },
      mu: mu, sigmaBetween: sbS, sigmaWithin: swS, vTypical: vt,
      icc: ratioSummary(ICC), i2Between: ratioSummary(I2b), i2Within: ratioSummary(I2w),
      predictive: { newCluster: newCluster, existingCluster: existing },
      reml: reml,
      quadrature: { cells: Q.cells.length, evaluations: Q.evals, relErrEstimate: Q.relErr, converged: Q.converged, nodesUsed: W.length, mapScale: [cb, cw] },
      warnings: warnings,
      _nodes: { w: W, sb: SB, sw: SW, m: M, sdm: SDm }
    };
  }

  // Frequentist REML panel (metafor rma.mv parity) with a t(k-1) prediction interval and metafor's default z interval.
  function remlPanel(rows, level) {
    var r = REML.fit(normRows(rows));
    var k = r.k, lv = level ?? 0.95, z = STATS.qnorm(1 - (1 - lv) / 2);
    var tq = lv === 0.95 ? STATS.qt(0.975, k - 1) : STATS.qt(1 - (1 - lv) / 2, k - 1);
    var tot = Math.sqrt(r.sigma2Between + r.sigma2Within + r.se * r.se);
    return { mu: r.mu, se: r.se, sigma2Between: r.sigma2Between, sigma2Within: r.sigma2Within, logLik: r.logLik, k: k,
      ciLo: r.mu - z * r.se, ciHi: r.mu + z * r.se,
      piLo: r.mu - tq * tot, piHi: r.mu + tq * tot, piDf: k - 1,
      piZLo: r.mu - z * tot, piZHi: r.mu + z * tot,
      boundaryBetween: r.sigma2Between < 1e-8, boundaryWithin: r.sigma2Within < 1e-8 };
  }

  // Monotone posterior density of mu on a grid (for plotting), exact mixture of normals.
  function muDensity(res, x) {
    var N = res._nodes, out = [];
    for (var j = 0; j < x.length; j++) { var t = 0; for (var i = 0; i < N.w.length; i++) t += N.w[i] * dnorm((x[j] - N.m[i]) / N.sdm[i]) / N.sdm[i]; out.push(t); }
    return out;
  }

  // R script reproducing the fit with brms and metafor.
  function rScript(rows, opts) {
    opts = Object.assign({}, DEFAULTS, opts || {});
    rows = normRows(rows);
    function pr(p) { return p.type === "halfnormal" ? "normal(0, " + p.scale + ")" : p.type === "halfcauchy" ? "cauchy(0, " + p.scale + ")" : "student_t(" + p.df + ", 0, " + p.scale + ")"; }
    var q = function (a) { return "c(" + a.join(", ") + ")"; };
    var ig = opts.sbPrior.type === "invgamma" || opts.swPrior.type === "invgamma";
    // no inline comments: they sat inside the list(...) expression and commented out its closing parentheses (Codex #796)
    function mg(p) { return p.type === "invgamma" ? "list(V = " + (p.scale / p.shape) + ", nu = " + (2 * p.shape) + ")" : "list(V = 1, nu = 1, alpha.mu = 0, alpha.V = " + p.scale * p.scale + ")"; }
    function flatV() {
      var m = 1;
      rows.forEach(function (r) { m = Math.max(m, r.y * r.y, r.v); });
      [opts.sbPrior, opts.swPrior].forEach(function (p) { m = Math.max(m, p.type === "invgamma" ? p.scale / p.shape : p.scale * p.scale); });
      return (1e10 * m).toPrecision(3).replace("e+", "e");
    }
    var subst = [["between-cluster", opts.sbPrior], ["within-cluster", opts.swPrior]].filter(function (x) { return x[1].type !== "invgamma"; });
    var lines = [
      "# Bayesian three-level meta-analysis: check in R (brms + metafor). Generated by allmeta bayesian-multilevel-ma.",
      "library(brms); library(metafor)",
      "d <- data.frame(cluster = " + q(rows.map(function (r) { return JSON.stringify(String(r.cluster)); })) + ",",
      "  yi = " + q(rows.map(function (r) { return +r.y; })) + ",",
      "  vi = " + q(rows.map(function (r) { return +r.v; })) + ")",
      "d$es_id <- ave(seq_len(nrow(d)), d$cluster, FUN = seq_along)",
      "d$sei <- sqrt(d$vi)",
      "# frequentist parity (REML)",
      "res <- rma.mv(yi, vi, random = ~ 1 | cluster/es_id, data = d, method = \"REML\")",
      "summary(res); predict(res)   # note: predict() uses the normal quantile by default",
      "# Bayesian fit (Monte Carlo): check Rhat <= 1.01 and ESS >= 400 before reading it",
      "pri <- c(" + (opts.muPrior.type === "normal" ? "prior(normal(" + opts.muPrior.mean + ", " + opts.muPrior.sd + "), class = Intercept), " : "prior(\"\", class = Intercept), ") +
        "prior(" + pr(opts.sbPrior) + ", class = sd, group = cluster), prior(" + pr(opts.swPrior) + ", class = sd, group = cluster:es_id))",
      "fit <- brm(yi | se(sei) ~ 1 + (1 | cluster/es_id), data = d, prior = pri, chains = 4, iter = 12000, warmup = 2000,",
      "           control = list(adapt_delta = 0.95), seed = 1)",
      "summary(fit)"
    ];
    if (ig) lines = lines.slice(0, 10).concat([
      "# An inverse-gamma prior on a VARIANCE is the inverse-Wishart prior of MCMCglmm: IG(a, b) = list(V = b/a, nu = 2a).",
      "library(MCMCglmm); d$esrow <- factor(seq_len(nrow(d)))"].concat(subst.map(function (x) {
        return "# NOTE: MCMCglmm has no " + x[1].type + " prior; the " + x[0] + " SD uses a parameter-expanded prior (V = 1, nu = 1, alpha.V = " + x[1].scale * x[1].scale + "), a scaled half-Cauchy, NOT the app's prior. This check differs from the app for that SD."; })).concat([
      // MCMCglmm needs a proper prior on mu. A flat mu is Normal(0, V) with V 1e10 times the largest squared scale in
      // the data and the variance priors; a fixed 1e8 was informative on monetary data (Codex #796).
      opts.muPrior.type === "normal" ? "" : "# flat mu prior: approximated by Normal(0, V), V far above the data's scale",
      "pri <- list(B = list(mu = " + (opts.muPrior.type === "normal" ? opts.muPrior.mean : 0) + ", V = diag(1) * " + (opts.muPrior.type === "normal" ? opts.muPrior.sd * opts.muPrior.sd : flatV()) + "),",
      "  G = list(G1 = " + mg(opts.sbPrior) + ", G2 = " + mg(opts.swPrior) + "), R = list(V = 1e-8, fix = 1))",
      "fit <- MCMCglmm(yi ~ 1, random = ~ cluster + esrow, mev = d$vi, data = d, prior = pri, nitt = 1010000, burnin = 10000, thin = 25)",
      "summary(fit); quantile(sqrt(fit$VCV[, \"cluster\"]), c(.025, .5, .975))"]));
    return lines.filter(function (l) { return l !== ""; }).join("\n");
  }

  // Text input "cluster, yi, vi|se". Only a first row whose two numeric fields are words is a header; a row with NA
  // or another missing token is data and is refused by line (Codex #796: "a, NA, 0.02" was skipped as a header).
  function parseText(text, col3) {
    var rows = [], lines = String(text || "").replace(/\uFEFF/g, "").split(/\r?\n/), first = true;
    var MISSING = /^(|na|n\/a|nan|null|none|missing|\.|-)$/i;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line.charAt(0) === "#") continue;
      var p = line.split(/\s*[,;\t]\s*/);
      if (p.length !== 3) return { error: "Line " + (i + 1) + ": expected 3 fields (cluster, yi, " + col3 + "), found " + p.length + "." };
      var wasFirst = first; first = false;
      if (wasFirst && [p[1], p[2]].every(function (c) { return /[a-z]/i.test(c) && !MISSING.test(c) && !isFinite(Number(c)); })) continue; // header
      var y = Number(p[1]), x = Number(p[2]);
      if (p[0] === "") return { error: "Line " + (i + 1) + ": the cluster name is empty." };
      if (p[1] === "" || !isFinite(y)) return { error: "Line " + (i + 1) + ": effect size '" + p[1] + "' is not a number." };
      if (p[2] === "" || !isFinite(x) || !(x > 0)) return { error: "Line " + (i + 1) + ": " + (col3 === "se" ? "standard error" : "variance") + " must be a positive number." };
      rows.push({ cluster: p[0], y: y, v: col3 === "se" ? x * x : x });
    }
    return { rows: rows };
  }

  var api = { fit: fit, parseText: parseText, remlPanel: remlPanel, muDensity: muDensity, rScript: rScript, pnorm: pnorm, typicalV: typicalV, DEFAULTS: DEFAULTS,
    _internal: { makeModel: makeModel, groupRows: groupRows, logSdPrior: logSdPrior, mixQuantile: mixQuantile } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmBayesMultilevel = api;
})(typeof window !== "undefined" ? window : globalThis);
