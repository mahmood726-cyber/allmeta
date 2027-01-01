/* shared/effect-scale-design.js - from a clinical effect to the numbers a group-sequential design needs:
 * the drift E[Z] at full information, the fixed-design sample size (events for a hazard ratio, total subjects for
 * rates and means), and the maximum sample size of a group-sequential design.
 *
 *   endpoint "tte"        effect = hazard ratio; Schoenfeld (default, as rpact and gsDesign nEvents) or Freedman events
 *   endpoint "binary"     control rate p0 and one of oddsRatio, riskRatio, riskDifference or p1; two-sample test of rates,
 *                         variance pooled under H0 (default; rpact getSampleSizeRates and gsDesign nBinomial) or unpooled
 *   endpoint "continuous" mean difference and SD, known variance (normal approximation; rpact getSampleSizeMeans
 *                         with normalApproximation = TRUE, gsDesign nNormal)
 * allocRatio = n_experimental / n_control (rpact allocationRatioPlanned, gsDesign ratio for nEvents/nNormal and for
 * nBinomial when group 1 is the control). alpha is the total level: alpha / sided per tail.
 * drift sign: positive = benefit of the experimental arm (HR < 1, fewer events, larger mean). Sizes and power do not depend
 * on that sign: a one-sided test is the test in the direction of the effect given, so a higher response rate (or HR > 1)
 * is sized like its mirror image instead of getting power 0.
 *
 * Formulas where the references differ (all verified numerically in the test file):
 *   Schoenfeld  d = (za+zb)^2 (1+r)^2 / (r ln(HR)^2)   rpact getSampleSizeSurvival, gsDesign nEvents
 *   Freedman    d = (za+zb)^2 (r HR + 1)^2 / (r (1-HR)^2)  differs from Schoenfeld unless HR -> 1 (reported, not used by default)
 *   rates       N = ((za sqrt((1+r) pbar qbar) + zb sqrt(p1 q1 + r p0 q0)) / (p1-p0))^2 (1+r)/r with pbar = (r p1 + p0)/(1+r);
 *               rpact and gsDesign nBinomial agree on this; the unpooled (Wald) size is smaller.
 *   group sequential: rpact multiplies the fixed size by the inflation factor. That is exact for hazard ratios and means,
 *               where the drift is proportional to sqrt(N), but not for rates, where the pooled-variance term makes the
 *               drift non-proportional: the power at rpact's size falls short (0.796 vs 0.80 in one test design).
 *               groupSequential() reports both rpact's size and the size solved from exact power.
 * Not built: non-inferiority margins (H0 effect != null), piecewise/accrual-based conversion of events to subjects,
 * t-test (non-normal) sizes for means, risk-ratio test statistics other than the rate difference.
 * Licence: MIT. Ported from the author's own AdaptSim (effectToDrift / requiredSampleSize, MIT) and re-checked against
 * rpact 5.0.0 and gsDesign 4.0.0. Browser: window.AlmEffectScaleDesign; Node: module.exports.
 */
(function (global) {
  "use strict";

  function pnorm(x) {
    var z = Math.abs(x) / Math.SQRT2, e;
    if (z < 2.5) { var sum = z, term = z, n = 0; do { n++; term *= -z * z / n; sum += term / (2 * n + 1); } while (Math.abs(term) > 1e-18 * Math.abs(sum) && n < 200); e = 1 - 2 / Math.sqrt(Math.PI) * sum; }
    else { var f = 0; for (var k = 60; k >= 1; k--) f = k / 2 / (z + f); e = Math.exp(-z * z) / (Math.sqrt(Math.PI) * (z + f)); }
    return x >= 0 ? 1 - e / 2 : e / 2;
  }
  function qnorm(p) { if (!(p > 0 && p < 1)) throw new Error("probability must be in (0, 1)"); var lo = -40, hi = 40, x = 0; for (var i = 0; i < 200; i++) { x = 0.5 * (lo + hi); if (pnorm(x) < p) lo = x; else hi = x; if (hi - lo < 1e-15 * Math.max(1, Math.abs(x))) break; } return 0.5 * (lo + hi); }
  function dnorm(x) { return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI); }

  function levels(cfg) {
    var sided = cfg.sided == null ? 1 : cfg.sided, alpha = cfg.alpha == null ? 0.025 : cfg.alpha;
    if (sided !== 1 && sided !== 2) throw new Error("sided must be 1 or 2");
    if (!(alpha > 0 && alpha < 1)) throw new Error("alpha must be in (0, 1)");
    var beta = cfg.beta != null ? cfg.beta : 1 - (cfg.power == null ? 0.8 : cfg.power);
    if (!(beta > 0 && beta < 1)) throw new Error("power must be in (0, 1)");
    var r = cfg.allocRatio == null ? 1 : cfg.allocRatio;
    if (!(r > 0)) throw new Error("allocRatio must be > 0");
    return { za: qnorm(1 - alpha / sided), zb: qnorm(1 - beta), r: r, c: Math.sqrt(r) / (1 + r), sided: sided, alpha: alpha, beta: beta };
  }

  function binaryRates(cfg) {
    var p0 = cfg.controlRate != null ? cfg.controlRate : cfg.p0;
    if (!(p0 > 0 && p0 < 1)) throw new Error("control rate must be in (0, 1)");
    var p1;
    if (cfg.p1 != null) p1 = cfg.p1;
    else if (cfg.oddsRatio != null) p1 = p0 * cfg.oddsRatio / (1 - p0 + p0 * cfg.oddsRatio);
    else if (cfg.riskRatio != null) p1 = p0 * cfg.riskRatio;
    else if (cfg.riskDifference != null) p1 = p0 + cfg.riskDifference;
    else throw new Error("give p1, oddsRatio, riskRatio or riskDifference");
    if (!(p1 > 0 && p1 < 1)) throw new Error("experimental rate must be in (0, 1)");
    return { p0: p0, p1: p1 };
  }

  /* fixed-design size: events (tte) or total subjects (binary, continuous) */
  function fixedSize(cfg) {
    var L = levels(cfg), s2 = Math.pow(L.za + L.zb, 2);
    if (cfg.endpoint === "tte") {
      var hr = cfg.hazardRatio;
      if (!(hr > 0) || hr === 1) throw new Error("hazardRatio must be > 0 and not 1");
      var sch = s2 * Math.pow(1 + L.r, 2) / (L.r * Math.pow(Math.log(hr), 2)), fre = s2 * Math.pow(L.r * hr + 1, 2) / (L.r * Math.pow(1 - hr, 2));
      return { n: cfg.tteMethod === "freedman" ? fre : sch, schoenfeld: sch, freedman: fre, unit: "events" };
    }
    if (cfg.endpoint === "binary") {
      var q = binaryRates(cfg), p0 = q.p0, p1 = q.p1;
      if (p1 === p0) throw new Error("no effect: the sample size is infinite");
      var unp = Math.sqrt(p1 * (1 - p1) + L.r * p0 * (1 - p0)), pbar = (L.r * p1 + p0) / (1 + L.r), pool = Math.sqrt((1 + L.r) * pbar * (1 - pbar));
      var pooledN = Math.pow((L.za * pool + L.zb * unp) / (p1 - p0), 2) * (1 + L.r) / L.r, unpooledN = s2 * unp * unp / Math.pow(p1 - p0, 2) * (1 + L.r) / L.r;
      return { n: cfg.variance === "unpooled" ? unpooledN : pooledN, pooled: pooledN, unpooled: unpooledN, p0: p0, p1: p1, unit: "subjects" };
    }
    if (cfg.endpoint === "continuous") {
      var d = cfg.delta, sd = cfg.sd == null ? 1 : cfg.sd;
      if (!d || !(sd > 0)) throw new Error("delta must be non-zero and sd > 0");
      return { n: s2 * Math.pow(sd / (L.c * d), 2), unit: "subjects" };
    }
    throw new Error("endpoint must be tte, binary or continuous");
  }

  /* drift E[Z] at information N (events for tte, subjects otherwise); positive = benefit */
  function drift(cfg, N) {
    var L = levels(cfg);
    if (cfg.endpoint === "tte") return -Math.log(cfg.hazardRatio) * L.c * Math.sqrt(N);
    if (cfg.endpoint === "continuous") return cfg.delta / (cfg.sd == null ? 1 : cfg.sd) * L.c * Math.sqrt(N);
    if (cfg.endpoint === "binary") {
      var q = binaryRates(cfg), p0 = q.p0, p1 = q.p1;
      if (p1 === p0) return 0;
      var unp = Math.sqrt(p1 * (1 - p1) + L.r * p0 * (1 - p0)), pbar = (L.r * p1 + p0) / (1 + L.r), pool = Math.sqrt((1 + L.r) * pbar * (1 - pbar));
      var theta = L.c * (p1 - p0) * Math.sqrt(1 + L.r) / unp, sgn = p1 > p0 ? 1 : -1;
      return -(theta * Math.sqrt(N) + (cfg.variance === "unpooled" ? 0 : sgn * L.za * (1 - pool / unp)));   // as rpact getPowerRates: the pooled null variance shifts the drift; the unpooled (Wald) test has no shift
    }
    throw new Error("endpoint must be tte, binary or continuous");
  }

  /* power of the fixed design with N events/subjects: one-sided (in the direction of the effect) Phi(|drift| - za); two-sided adds the opposite tail */
  function fixedPower(cfg, N) {
    var L = levels(cfg), dr = Math.abs(drift(cfg, N));
    return L.sided === 1 ? pnorm(dr - L.za) : pnorm(dr - L.za) + pnorm(-dr - L.za);
  }

  /* ---- group-sequential reject probability by exact recursion (no futility) ---- */
  var GLC = {};
  function glRule(n) {
    if (GLC[n]) return GLC[n];
    var x = [], w = [], m = (n + 1) >> 1;
    for (var i = 0; i < m; i++) {
      var z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), pp, p1, p2, p3;
      for (var it = 0; it < 100; it++) { p1 = 1; p2 = 0; for (var j = 0; j < n; j++) { p3 = p2; p2 = p1; p1 = ((2 * j + 1) * z * p2 - j * p3) / (j + 1); } pp = n * (z * p1 - p2) / (z * z - 1); var dz = p1 / pp; z -= dz; if (Math.abs(dz) < 1e-15) break; }
      x[i] = -z; x[n - 1 - i] = z; w[i] = w[n - 1 - i] = 2 / ((1 - z * z) * pp * pp);
    }
    return (GLC[n] = { x: x, w: w });
  }
  /* P(reject in the direction of the effect) when the final-look drift is psi (S_k ~ N(psi t_k, t_k)); crit are the |Z| (two-sided) or Z (one-sided) bounds */
  function gsPower(t, crit, psi, sided) {
    var K = t.length, rule = glRule(16), prev = null, power = 0;
    for (var k = 0; k < K; k++) {
      var I = t[k], sI = Math.sqrt(I), hi = crit[k] * sI, dI = k ? I - t[k - 1] : I, sD = Math.sqrt(dI), up = 0;
      if (k === 0) up = 1 - pnorm((hi - psi * I) / sI);
      else for (var j = 0; j < prev.x.length; j++) up += prev.w[j] * prev.g[j] * (1 - pnorm((hi - prev.x[j] - psi * dI) / sD));
      power += up;
      if (k === K - 1) break;
      var lo = sided === 2 ? -hi : psi * I - 14 * sI, width = 0.7 * Math.sqrt(Math.min(dI, I)), panels = Math.max(1, Math.ceil((hi - lo) / width)), h = (hi - lo) / panels, xs = [], ws = [], g = [];
      for (var p = 0; p < panels; p++) { var c = lo + (p + 0.5) * h; for (var q = 0; q < rule.x.length; q++) { xs.push(c + 0.5 * h * rule.x[q]); ws.push(0.5 * h * rule.w[q]); } }
      for (var a = 0; a < xs.length; a++) {
        var v = 0;
        if (k === 0) v = dnorm((xs[a] - psi * I) / sI) / sI; else for (var b = 0; b < prev.x.length; b++) v += prev.w[b] * prev.g[b] * dnorm((xs[a] - prev.x[b] - psi * dI) / sD) / sD;
        g.push(v);
      }
      prev = { x: xs, w: ws, g: g };
    }
    return power;
  }
  function checkDesign(d) {
    if (!d || !Array.isArray(d.infoFracs) || !Array.isArray(d.crit) || d.infoFracs.length !== d.crit.length || d.infoFracs.length < 1) throw new Error("design needs infoFracs and crit of equal length");
    if (Math.abs(d.infoFracs[d.infoFracs.length - 1] - 1) > 1e-9) throw new Error("the last information fraction must be 1");
    for (var i = 1; i < d.infoFracs.length; i++) if (!(d.infoFracs[i] > d.infoFracs[i - 1])) throw new Error("infoFracs must increase");
  }
  /* inflation factor: I_max / I_fixed for the target power, from the bounds alone */
  function inflationFactor(design, cfg) {
    checkDesign(design); var L = levels(cfg), sided = cfg.sided == null ? 1 : cfg.sided, target = 1 - L.beta;
    var lo = 0, hi = 15; for (var it = 0; it < 80; it++) { var m = 0.5 * (lo + hi); if (gsPower(design.infoFracs, design.crit, m, sided) < target) lo = m; else hi = m; if (hi - lo < 1e-13) break; }
    return Math.pow(0.5 * (lo + hi) / (L.za + L.zb), 2);
  }

  /* group-sequential maximum size. design = {infoFracs, crit [, inflationFactor]} with crit the bounds on Z (one-sided) or |Z| (two-sided) */
  function groupSequential(cfg, design) {
    checkDesign(design); var L = levels(cfg), fx = fixedSize(cfg);
    var infl = design.inflationFactor != null ? design.inflationFactor : inflationFactor(design, cfg), nApprox = fx.n * infl;
    var psiOf = function (N) { return Math.abs(drift(cfg, N)); };
    var powerAt = function (N) { return gsPower(design.infoFracs, design.crit, psiOf(N), L.sided); };
    var out = { nFixed: fx.n, inflationFactor: infl, nMaxApprox: nApprox, powerAtApprox: powerAt(nApprox), unit: fx.unit, nMax: nApprox, solved: false };
    if (cfg.endpoint === "binary") {
      var target = 1 - L.beta, lo = nApprox / 4, hi = nApprox * 4;
      if (powerAt(lo) < target && powerAt(hi) > target) { for (var it = 0; it < 200; it++) { var m = 0.5 * (lo + hi); if (powerAt(m) < target) lo = m; else hi = m; if (hi - lo < nApprox * 1e-13) break; } out.nMax = 0.5 * (lo + hi); out.solved = true; }
      else out.nMax = null;
    }
    return out;
  }

  var api = { fixedSize: fixedSize, drift: drift, fixedPower: fixedPower, groupSequential: groupSequential, inflationFactor: inflationFactor, gsPower: gsPower };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.AlmEffectScaleDesign = api;
})(typeof window !== "undefined" ? window : globalThis);
