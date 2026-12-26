/* shared/surrogate-daniels-hughes.js — Bayesian trial-level surrogacy model of Daniels & Hughes (1997).
 *
 * Each trial i gives an estimated effect on the surrogate, s_i, and on the final outcome, f_i, with
 * standard errors seS_i, seF_i and a within-trial correlation rho_i between the two estimates:
 *
 *     (s_i, f_i)' ~ N( (gamma_i, theta_i)',  S_i ),        theta_i ~ N( alpha + beta * gamma_i, tau^2 )
 *
 * The true surrogate effects gamma_i are FIXED effects with flat priors (the feature that separates this
 * model from the van Houwelingen bivariate random-effects model in surrogate-bivariate.js).
 * Priors: alpha ~ N(0, alphaSD^2), beta ~ N(0, betaSD^2), tau ~ Uniform(0, max) or half-normal(scale).
 * A good surrogate has beta away from 0, alpha near 0 and tau small.
 *
 * No MCMC. With flat priors on gamma_i each gamma_i integrates out exactly, leaving
 *     f_i - beta * s_i ~ N( alpha, v_i ),   v_i = seF_i^2 + tau^2 - 2 beta rho_i seF_i seS_i + beta^2 seS_i^2,
 * alpha then integrates out in closed form, and the two remaining parameters (beta, tau) are integrated by
 * Gauss-Legendre quadrature: beta = centre + scale * sinh(t) (the likelihood has algebraic tails in beta), tau on
 * [0, tau0] directly and on a log scale above. The whole calculation is run on two grids, one twice as fine as
 * the other; the result is refused unless they agree (numericalError, in posterior SDs, below 1e-7).
 * Quantiles come from the Legendre series of the marginal density on each panel, so they are as accurate as
 * the integrals, not a staircase over nodes.
 *
 * Checked against independent R code (its own quadrature, nested adaptive integrate()) and a Gibbs sampler of the
 * full model with the gamma_i kept in: hub/shared/tests/unit/surrogate-validation-dh-r-validation.R.
 *
 * Reference: Daniels MJ, Hughes MD (1997). Meta-analysis for the evaluation of potential surrogate markers.
 * Stat Med 16:1965-1982.
 *
 * Pure + dual-mode (node-testable). Browser global: window.AlmSurrogateDH.
 */
(function (global) {
  "use strict";

  var NGL = 8, LOG2PI = Math.log(2 * Math.PI);

  // Gauss-Legendre nodes and weights on [-1, 1] (Newton on P_n).
  function gaussLegendre(n) {
    var x = new Array(n), w = new Array(n);
    for (var i = 0; i < n; i++) {
      var z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), pp = 0;
      for (var it = 0; it < 100; it++) {
        var p0 = 1, p1 = z;
        for (var j = 2; j <= n; j++) { var p2 = ((2 * j - 1) * z * p1 - (j - 1) * p0) / j; p0 = p1; p1 = p2; }
        pp = n * (z * p1 - p0) / (z * z - 1);
        var dz = p1 / pp; z -= dz;
        if (Math.abs(dz) < 1e-16) break;
      }
      x[n - 1 - i] = z; w[n - 1 - i] = 2 / ((1 - z * z) * pp * pp);
    }
    return { x: x, w: w };
  }
  var GL = gaussLegendre(NGL);
  // P_0 .. P_n at x
  function legendre(x, n) { var P = new Array(n + 1); P[0] = 1; if (n > 0) P[1] = x;
    for (var j = 2; j <= n; j++) P[j] = ((2 * j - 1) * x * P[j - 1] - (j - 1) * P[j - 2]) / j; return P; }
  var PNODE = GL.x.map(function (x) { return legendre(x, NGL - 1); });

  // Standard normal CDF, double precision (Hart 1968 as given by West 2005).
  function Phi(x) {
    var z = Math.abs(x), p;
    if (z > 37) p = 0;
    else {
      var e = Math.exp(-z * z / 2);
      if (z < 7.07106781186547) {
        var b = 3.52624965998911e-2 * z + 0.700383064443688;
        b = b * z + 6.37396220353165; b = b * z + 33.912866078383; b = b * z + 112.079291497871;
        b = b * z + 221.213596169931; b = b * z + 220.206867912376;
        var d = 8.83883476483184e-2 * z + 1.75566716318264;
        d = d * z + 16.064177579207; d = d * z + 86.7807322029461; d = d * z + 296.564248779674;
        d = d * z + 637.333633378831; d = d * z + 793.826512519948; d = d * z + 440.413735824752;
        p = e * b / d;
      } else { var f = z + 1 / (z + 2 / (z + 3 / (z + 4 / (z + 13 / 20)))); p = e / (2.506628274631 * f); }
    }
    return x > 0 ? 1 - p : p;
  }

  // One axis of the grid: panels [lo_p, hi_p] in an internal variable, each with NGL nodes.
  // toValue maps the internal variable to the parameter, jac is d(parameter)/d(internal).
  function axis(panels) {
    var n = panels.length * NGL, val = new Float64Array(n), wt = new Float64Array(n);
    panels.forEach(function (p, pi) {
      var half = (p.hi - p.lo) / 2, mid = (p.hi + p.lo) / 2;
      for (var j = 0; j < NGL; j++) { var u = mid + half * GL.x[j]; val[pi * NGL + j] = p.toValue(u); wt[pi * NGL + j] = GL.w[j] * half * p.jac(u); }
    });
    return { panels: panels, n: n, val: val, wt: wt };
  }
  // Marginal on an axis from node masses R (already including the weights): cdf and quantile by the Legendre
  // series of the density on each panel.
  function marginal(ax, R, Z) {
    var np = ax.panels.length, cum = new Float64Array(np + 1), coef = new Array(np);
    for (var p = 0; p < np; p++) {
      var c = new Array(NGL), tot = 0;
      for (var l = 0; l < NGL; l++) { var s = 0; for (var j = 0; j < NGL; j++) s += R[p * NGL + j] * PNODE[j][l]; c[l] = (2 * l + 1) / 2 * s; }
      for (var j2 = 0; j2 < NGL; j2++) tot += R[p * NGL + j2];
      coef[p] = c; cum[p + 1] = cum[p] + tot;
    }
    function part(p, x) {   // integral over panel p from -1 to x
      var P = legendre(x, NGL), c = coef[p], s = c[0] * (x + 1);
      for (var l = 1; l < NGL; l++) s += c[l] * (P[l + 1] - P[l - 1]) / (2 * l + 1);
      return s;
    }
    function cdf(v) {
      for (var p = 0; p < np; p++) {
        var pn = ax.panels[p], u = pn.toInternal(v);
        if (u <= pn.lo) return cum[p] / Z;
        if (u < pn.hi) return (cum[p] + part(p, (2 * u - pn.lo - pn.hi) / (pn.hi - pn.lo))) / Z;
      }
      return 1;
    }
    function quantile(q) {
      var target = q * Z, p = 0;
      while (p < np - 1 && cum[p + 1] < target) p++;
      var lo = -1, hi = 1, need = target - cum[p];
      for (var it = 0; it < 200 && hi - lo > 1e-15; it++) { var m = (lo + hi) / 2; if (part(p, m) < need) lo = m; else hi = m; }
      var pn = ax.panels[p], x = (lo + hi) / 2;
      return pn.toValue((pn.hi + pn.lo) / 2 + (pn.hi - pn.lo) / 2 * x);
    }
    var mean = 0, m2 = 0;
    for (var i = 0; i < ax.n; i++) { mean += R[i] * ax.val[i]; m2 += R[i] * ax.val[i] * ax.val[i]; }
    mean /= Z; m2 /= Z;
    return { mean: mean, sd: Math.sqrt(Math.max(m2 - mean * mean, 0)), cdf: cdf, quantile: quantile };
  }

  // One pass of the quadrature. centre/scale place the beta grid; hB, hT are panel widths (internal units).
  function pass(D, pr, centre, scale, hB, hT, betaOnly) {
    var k = D.k, i, a2 = pr.alphaSD * pr.alphaSD, b2 = pr.betaSD * pr.betaSD;
    // beta axis: beta = centre + scale * sinh(t), out to 12 prior SDs either side of 0
    var T = Math.asinh((12 * pr.betaSD + Math.abs(centre)) / scale), nb = Math.max(2, 2 * Math.ceil(T / hB));
    var bp = [], bmap = { toValue: function (t) { return centre + scale * Math.sinh(t); }, jac: function (t) { return scale * Math.cosh(t); },
      toInternal: function (v) { return Math.asinh((v - centre) / scale); } };
    for (i = 0; i < nb; i++) bp.push({ lo: -T + 2 * T * i / nb, hi: -T + 2 * T * (i + 1) / nb, toValue: bmap.toValue, jac: bmap.jac, toInternal: bmap.toInternal });
    // tau axis: [0, tau0] directly, then log tau up to the prior's limit (12 scales for the half-normal)
    var tmax = pr.tauType === "uniform" ? pr.tauMax : 12 * pr.tauScale, tau0 = Math.min(D.tau0, tmax / 2);
    var tp = [{ lo: 0, hi: tau0, toValue: function (u) { return u; }, jac: function () { return 1; }, toInternal: function (v) { return v; } }];
    var u0 = Math.log(tau0), u1 = Math.log(tmax), nt = Math.max(1, Math.ceil((u1 - u0) / hT));
    for (i = 0; i < nt; i++) tp.push({ lo: u0 + (u1 - u0) * i / nt, hi: u0 + (u1 - u0) * (i + 1) / nt, toValue: Math.exp, jac: Math.exp, toInternal: function (v) { return v > 0 ? Math.log(v) : -Infinity; } });
    var B = axis(bp), Tx = axis(tp), nB = B.n, nT = Tx.n, N = nB * nT;
    var L = new Float64Array(N), Mn = new Float64Array(N), Va = new Float64Array(N), mx = -Infinity;
    var lpt = new Float64Array(nT), t2 = new Float64Array(nT);
    for (var l = 0; l < nT; l++) { var tau = Tx.val[l]; t2[l] = tau * tau;
      lpt[l] = pr.tauType === "uniform" ? -Math.log(pr.tauMax) : Math.log(2) - 0.5 * LOG2PI - Math.log(pr.tauScale) - 0.5 * t2[l] / (pr.tauScale * pr.tauScale); }
    var base = new Float64Array(k), r = new Float64Array(k);
    for (var j = 0; j < nB; j++) {
      var beta = B.val[j], lpb = -0.5 * LOG2PI - Math.log(pr.betaSD) - 0.5 * beta * beta / b2;
      var c = 0;
      for (i = 0; i < k; i++) { base[i] = D.vF[i] - 2 * beta * D.cov[i] + beta * beta * D.vS[i]; r[i] = D.f[i] - beta * D.s[i]; c += r[i] / k; }
      for (i = 0; i < k; i++) r[i] -= c;   // residuals about their mean c: the sums below then lose no digits when |c| is large
      for (l = 0; l < nT; l++) {
        var s0 = 0, s1 = 0, s2 = 0, sl = 0, pv = 1;
        for (i = 0; i < k; i++) { var v = base[i] + t2[l], w = 1 / v, wr = w * r[i]; s0 += w; s1 += wr; s2 += wr * r[i];
          pv *= v; if (pv < 1e-100 || pv > 1e100) { sl += Math.log(pv); pv = 1; } }
        sl += Math.log(pv);
        var A = s0 + 1 / a2, m = (s1 + c * s0) / A, e = c - m, q = s2 + 2 * e * s1 + e * e * s0 + m * m / a2;
        var idx = j * nT + l, val = -0.5 * sl - 0.5 * k * LOG2PI - 0.5 * Math.log(a2 * A) - 0.5 * q + lpb + lpt[l];
        L[idx] = val; Mn[idx] = m; Va[idx] = 1 / A; if (val > mx) mx = val;
      }
    }
    if (!isFinite(mx)) return null;
    var RB = new Float64Array(nB), RT = new Float64Array(nT), Z = 0, ea = 0, ea2 = 0, keep = [];
    for (j = 0; j < nB; j++) for (l = 0; l < nT; l++) {
      var id = j * nT + l, W = Math.exp(L[id] - mx) * B.wt[j] * Tx.wt[l];
      RB[j] += W; RT[l] += W; Z += W; ea += W * Mn[id]; ea2 += W * (Mn[id] * Mn[id] + Va[id]);
      if (W > 0) keep.push(id), L[id] = W; else L[id] = 0;
    }
    if (!(Z > 0) || !isFinite(Z)) return null;
    var mb = marginal(B, RB, Z);
    if (betaOnly) return { beta: mb };
    var mt = marginal(Tx, RT, Z);
    // alpha: a mixture of normals over the grid. Nodes too small to matter (at most 1e-13 of the mass together) are dropped.
    var thr = 1e-13 * Z / N, nk = 0, n0;
    for (n0 = 0; n0 < keep.length; n0++) if (L[keep[n0]] > thr) nk++;
    var kw = new Float64Array(nk), km = new Float64Array(nk), ks = new Float64Array(nk), zk = 0, nn = 0;
    for (n0 = 0; n0 < keep.length; n0++) { var d0 = keep[n0]; if (L[d0] > thr) { kw[nn] = L[d0]; km[nn] = Mn[d0]; ks[nn] = Math.sqrt(Va[d0]); zk += kw[nn]; nn++; } }
    var aMean = ea / Z, aSD = Math.sqrt(Math.max(ea2 / Z - aMean * aMean, 0));
    function aCdf(x) { var s = 0; for (var n = 0; n < nk; n++) s += kw[n] * Phi((x - km[n]) / ks[n]); return s / zk; }
    var RT2PI = Math.sqrt(2 * Math.PI);
    function aQuantile(p) {   // Newton on the mixture CDF, kept inside a bracket
      var lo = -Infinity, hi = Infinity, x = aMean, tol = 1e-14 * (Math.abs(aMean) + aSD);
      for (var it = 0; it < 200; it++) {
        var F = 0, dens = 0;
        for (var n = 0; n < nk; n++) { var z = (x - km[n]) / ks[n]; F += kw[n] * Phi(z); if (z > -38 && z < 38) dens += kw[n] * Math.exp(-0.5 * z * z) / ks[n]; }
        F /= zk; dens /= zk * RT2PI;
        if (F < p) lo = x; else hi = x;
        var step = dens > 0 ? (F - p) / dens : NaN, xn = x - step;
        if (!isFinite(xn) || Math.abs(step) > 5 * aSD) xn = x + (F < p ? 5 : -5) * aSD;
        if (!(xn > lo && xn < hi)) xn = isFinite(lo) && isFinite(hi) ? (lo + hi) / 2 : (isFinite(lo) ? lo + 5 * aSD : hi - 5 * aSD);
        if (Math.abs(xn - x) <= tol || hi - lo <= tol) { x = xn; break; }
        x = xn;
      }
      return x;
    }
    return { logMarginal: mx + Math.log(Z), beta: mb, tau: mt, alpha: { mean: aMean, sd: aSD, cdf: aCdf, quantile: aQuantile }, nodes: N };
  }

  function summary(m) { return { mean: m.mean, sd: m.sd, lower: m.quantile(0.025), median: m.quantile(0.5), upper: m.quantile(0.975) }; }
  var PARS = ["alpha", "beta", "tau"];
  function summarise(P) { var o = { logMarginal: P.logMarginal }; PARS.forEach(function (p) { o[p] = summary(P[p]); }); return o; }

  /* fit({ pairs: [{ s, f, seF, seS, rho }], alphaSD, betaSD, tauPrior: { type: "uniform", max } | { type: "halfnormal", scale } })
   * Defaults: alphaSD = betaSD = sqrt(1000) (variance 1000), tau ~ Uniform(0, 2): vague for effects on a log-ratio scale.
   * They are in the units of the data, so the caller must rescale them for other units. */
  function fit(opts) {
    opts = opts || {};
    var pairs = opts.pairs || [], k = pairs.length, i;
    var pr = { alphaSD: opts.alphaSD == null ? Math.sqrt(1000) : +opts.alphaSD, betaSD: opts.betaSD == null ? Math.sqrt(1000) : +opts.betaSD };
    var tpr = opts.tauPrior || { type: "uniform", max: 2 };
    pr.tauType = tpr.type; pr.tauMax = +tpr.max; pr.tauScale = +tpr.scale;
    if (!(pr.alphaSD > 0 && isFinite(pr.alphaSD) && pr.betaSD > 0 && isFinite(pr.betaSD))) return { ok: false, error: "the prior SDs of the intercept and slope must be positive numbers" };
    if (pr.tauType === "uniform") { if (!(pr.tauMax > 0 && isFinite(pr.tauMax))) return { ok: false, error: "the upper limit of the prior for tau must be a positive number" }; }
    else if (pr.tauType === "halfnormal") { if (!(pr.tauScale > 0 && isFinite(pr.tauScale))) return { ok: false, error: "the scale of the half-normal prior for tau must be a positive number" }; }
    else return { ok: false, error: "tau prior must be uniform or halfnormal" };
    if (k < 3) return { ok: false, error: "the Daniels-Hughes model needs at least 3 trials" };
    var D = { k: k, s: new Float64Array(k), f: new Float64Array(k), vS: new Float64Array(k), vF: new Float64Array(k), cov: new Float64Array(k), tau0: Infinity };
    for (i = 0; i < k; i++) {
      var p = pairs[i], rho = p.rho == null ? 0 : +p.rho;
      if (![p.s, p.f, p.seF, p.seS, rho].every(function (x) { return typeof x === "number" && isFinite(x); }) || !(p.seF > 0) || !(p.seS > 0) || !(Math.abs(rho) < 1))
        return { ok: false, error: "every trial needs finite effects, positive standard errors for both effects and a within-trial correlation strictly between -1 and 1" };
      D.s[i] = p.s; D.f[i] = p.f; D.vS[i] = p.seS * p.seS; D.vF[i] = p.seF * p.seF; D.cov[i] = rho * p.seS * p.seF;
      D.tau0 = Math.min(D.tau0, 0.1 * p.seF * Math.sqrt(1 - rho * rho));   // v_i >= seF^2 (1 - rho^2) for every beta
    }
    var smin = Math.min.apply(null, D.s), smax = Math.max.apply(null, D.s);
    if (!(smax > smin)) return { ok: false, error: "the surrogate effects are all equal, so the slope is not identified by the data" };
    if (!(D.tau0 > 0)) return { ok: false, error: "numerical range exceeded: a standard error is too small" };
    // start: weighted least squares of f on s, then recentre on the posterior found until it settles
    var sw = 0, sws = 0, swf = 0, sxx = 0, sxy = 0;
    for (i = 0; i < k; i++) { var w = 1 / D.vF[i]; sw += w; sws += w * D.s[i]; swf += w * D.f[i]; }
    for (i = 0; i < k; i++) { var w2 = 1 / D.vF[i], ds = D.s[i] - sws / sw; sxx += w2 * ds * ds; sxy += w2 * ds * (D.f[i] - swf / sw); }
    var centre = sxy / sxx, scale = 1 / Math.sqrt(sxx), P = null;
    if (!isFinite(centre) || !(scale > 0) || !isFinite(scale)) return { ok: false, error: "numerical range exceeded: rescale the effects" };
    for (var it = 0; it < 8; it++) {
      P = pass(D, pr, centre, scale, 1, 1, true);
      if (!P) return { ok: false, error: "numerical range exceeded: the posterior could not be evaluated" };
      var c1 = P.beta.quantile(0.5), s1 = (P.beta.quantile(0.8413447460685429) - P.beta.quantile(0.15865525393145707)) / 2;
      if (!(s1 > 0) || !isFinite(s1) || !isFinite(c1)) return { ok: false, error: "numerical range exceeded: the posterior of the slope could not be located" };
      var settled = Math.abs(c1 - centre) < 0.25 * s1 && Math.abs(Math.log(s1 / scale)) < 0.25;
      centre = c1; scale = s1;
      if (settled) break;
    }
    // two grids, one twice as fine; refine once more if they disagree
    var hB = 0.5, hT = 0.5, coarse = summarise(pass(D, pr, centre, scale, hB, hT)), fine = null, Pf = null, err = Infinity;
    for (var lev = 0; lev < 3; lev++) {
      hB /= 2; hT /= 2; Pf = pass(D, pr, centre, scale, hB, hT);
      if (!Pf) return { ok: false, error: "numerical range exceeded: the posterior could not be evaluated" };
      fine = summarise(Pf); err = Math.abs(fine.logMarginal - coarse.logMarginal);
      PARS.forEach(function (q) { ["mean", "sd", "lower", "median", "upper"].forEach(function (z) { err = Math.max(err, Math.abs(fine[q][z] - coarse[q][z]) / fine[q].sd); }); });
      if (err < 1e-7) break;
      coarse = fine;
    }
    if (!(err < 1e-7)) return { ok: false, error: "the quadrature did not converge (two grids differ by " + err.toExponential(1) + " posterior SDs); no result is shown" };
    var all = [fine.logMarginal]; PARS.forEach(function (q) { ["mean", "sd", "lower", "median", "upper"].forEach(function (z) { all.push(fine[q][z]); }); });
    if (!all.every(isFinite)) return { ok: false, error: "numerical range exceeded: rescale the effects" };
    var out = { ok: true, k: k, model: "daniels-hughes", alpha: fine.alpha, beta: fine.beta, tau: fine.tau,
      pBetaPositive: 1 - Pf.beta.cdf(0), pAlphaPositive: 1 - Pf.alpha.cdf(0), logMarginal: fine.logMarginal, numericalError: err, nodes: Pf.nodes,
      priors: { alphaSD: pr.alphaSD, betaSD: pr.betaSD, tau: pr.tauType === "uniform" ? { type: "uniform", max: pr.tauMax } : { type: "halfnormal", scale: pr.tauScale } },
      notes: [] };
    Object.defineProperty(out, "cdf", { enumerable: false, value: { alpha: Pf.alpha.cdf, beta: Pf.beta.cdf, tau: Pf.tau.cdf } });
    if (pr.tauType === "uniform" && 1 - Pf.tau.cdf(0.9 * pr.tauMax) > 0.01)
      out.notes.push("The posterior of tau presses against the upper limit of its prior (" + pr.tauMax + "): the limit is too small for these units. Raise it.");
    // Within half a prior SD of 0 a normal prior's density varies by under 13%: beyond that it is not vague.
    if (Math.abs(fine.beta.mean) + 2 * fine.beta.sd > 0.5 * pr.betaSD || Math.abs(fine.alpha.mean) + 2 * fine.alpha.sd > 0.5 * pr.alphaSD)
      out.notes.push("The posterior of the intercept or slope reaches beyond half its prior SD: the normal prior is shaping the result in these units. Raise its SD.");
    if (k < 5) out.notes.push("With fewer than 5 trials the posterior of the slope has very heavy tails and leans on the prior.");
    return out;
  }

  var api = { fit: fit, _Phi: Phi, _gaussLegendre: gaussLegendre };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmSurrogateDH = api;
})(typeof window !== "undefined" ? window : globalThis);
