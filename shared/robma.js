/* shared/robma.js — RoBMA-style robust Bayesian meta-analysis (effect × heterogeneity).
 *
 * Bayesian model-averaging over the four models defined by the presence/absence of an
 * EFFECT (μ) and of HETEROGENEITY (τ), reporting inclusion Bayes factors and a
 * model-averaged estimate. This is the in-browser, deterministic, VERIFIABLE core of the
 * RoBMA framework (Maier, Bartoš & Wagenmakers 2023) — no MCMC.
 *
 * Models (equal prior weight 1/4 by default), default priors μ ~ N(0, 1), τ ~ Half-N(0,1):
 *   H0·FE : μ=0, τ=0          → L = Πφ(yᵢ;0,sᵢ²)
 *   H1·FE : ∫ Πφ(yᵢ;μ,sᵢ²)·N(μ;0,1) dμ                       (closed form, normal-normal)
 *   H0·RE : ∫ Πφ(yᵢ;0,sᵢ²+τ²)·2φ(τ;0,1) dτ                    (quadrature over τ)
 *   H1·RE : ∫∫ Πφ(yᵢ;μ,sᵢ²+τ²)·N(μ;0,1)·2φ(τ;0,1) dμ dτ       (μ in closed form, quadrature over τ)
 * BF₁₀(effect) = Σ(H1 models)/Σ(H0 models);  BF(heterogeneity) = Σ(RE)/Σ(FE).
 *
 * Everything is computed on the LOG scale (log marginal likelihoods are returned as
 * logMarginal; the natural-scale `marginal` under/overflows for large k or precise studies).
 * τ integrals: integrated in u = log τ (integrand exp(g(e^u) + u)) from 10·τ-scale upward until the integrand
 * is negligible (NaN, i.e. a refused result, if that cannot be reached or the quadrature cannot converge); the log integrand
 * is located at its mode, shifted so the peak is 1, cut at every unit of u and around the mode, and
 * integrated by adaptive Simpson, so the tolerance is relative to the integral even when a study's
 * se is ~1e-9 (A11).
 *
 * NOTE: this is RoBMA's effect/heterogeneity sub-model averaging, NOT the full RoBMA
 * package (which adds publication-bias weight-function/PET-PEESE models and uses MCMC).
 * For the full analysis use the RoBMA R package (see buildRCode()).
 *
 * Reference: Maier M, Bartoš F, Wagenmakers EJ (2023), Psychol Methods 28(1):107-122.
 */
(function (global) {
  "use strict";

  // Adaptive Simpson (absolute tolerance). The interval is first split into `panels` equal
  // panels (default 256) so that a narrow peak away from the midpoint is not missed by the
  // initial 5-point rule; each panel is refined adaptively with tolerance tol/panels.
  function _adaptiveSimpson(f, a, b, tol, panels) {
    tol = tol || 1e-10; panels = panels || 256;
    function simpson(fa, fb, fm, a, b) { return (b - a) / 6 * (fa + 4 * fm + fb); }
    function rec(a, b, fa, fb, fm, whole, tol, depth) {
      var m = (a + b) / 2, lm = (a + m) / 2, rm = (m + b) / 2;
      var flm = f(lm), frm = f(rm);
      var left = simpson(fa, fm, flm, a, m), right = simpson(fm, fb, frm, m, b);
      if (depth <= 0 || Math.abs(left + right - whole) <= 15 * tol)
        return left + right + (left + right - whole) / 15;
      return rec(a, m, fa, fm, flm, left, tol / 2, depth - 1) + rec(m, b, fm, fb, frm, right, tol / 2, depth - 1);
    }
    var h = (b - a) / panels, total = 0, x0 = a, f0 = f(a);
    for (var p = 0; p < panels; p++) {
      var x1 = (p === panels - 1) ? b : a + (p + 1) * h, f1 = f(x1), xm = (x0 + x1) / 2, fm = f(xm);
      total += rec(x0, x1, f0, f1, fm, simpson(f0, f1, fm, x0, x1), tol / panels, 50);
      x0 = x1; f0 = f1;
    }
    return total;
  }

  function _normPdf(x, m, s) { var z = (x - m) / s; return Math.exp(-0.5 * z * z) / (s * Math.SQRT2 * Math.sqrt(Math.PI)); }
  function _logNormPdf(x, m, s) { var z = (x - m) / s; return -0.5 * z * z - Math.log(s) - 0.5 * Math.log(2 * Math.PI); }
  function _lse(a) { var m = -Infinity; for (var i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; if (!isFinite(m)) return m;
    var s = 0; for (var j = 0; j < a.length; j++) s += Math.exp(a[j] - m); return m + Math.log(s); }

  // log ∫_0^upper exp(g(t)) dt, and optionally ∫ h(t) exp(g(t)) dt / ∫ exp(g(t)) dt.
  // Integrated in u = log t (integrand exp(g(e^u) + u)), as the R oracles do (robma/tests/F15-oracle.R,
  // A11-oracle.R). On the t scale a study with se ~ 1e-9 makes the integrand a spike of width ~se at t = 0
  // plus a ~se/t tail over ten decades, so the integral is ~1e-8 of the peak and a tolerance relative to the
  // peak was loose (A11: H1RE 0.1583051 against R 0.1583012 for yi = (1, 1), se = 2^-30). On the u scale both
  // parts are smooth and of unit width in the cases tested (robma/tests/A11.test.cjs), so after shifting the peak
  // to 1 the integral is O(1) to O(60) and the absolute tolerance acts as a relative one there; a posterior that is
  // narrow even on the u scale (very large k with near-identical SEs) is cut around its mode, which bounds but
  // does not remove that risk. `small` is the smallest structural scale (the smallest se):
  // the u range starts 40 units below min(small, 1e-6), where the remaining mass (added in closed form for a
  // flat g) is negligible, and is cut at every unit and around the located mode.
  // log(b / a) where b = a + d: log1p(d / a) while |d / a| is small (keeps a small difference precise), else the
  // plain log of the ratio of the two directly computed values (log1p(d / a) loses everything as b / a -> 0).
  function _logRatio(b, a, d) { var r = d / a; return Math.abs(r) < 0.5 ? Math.log1p(r) : Math.log(b) - Math.log(a); }

  function _logIntTau(g, upper, h, small) {
    // upper = 10 x tauSD overflows to Infinity for tauSD > 1.8e307: the scan below then never ended (Codex #757).
    // u = 700 (tau ~ 1e304) is the end of the search range anyway.
    var u0 = Math.log(Math.min(small > 0 && isFinite(small) ? small : 1e-6, 1e-6)) - 40, u1 = Math.min(Math.log(upper), 700);
    if (!(u1 > u0)) u1 = u0 + 1;
    // g is a function, or { lik, prior } (log-likelihood and log prior separately; see the shift below).
    // With { lik, prior, dlik }, dlik(t, tm) = lik(t) - lik(tm) evaluated without cancellation: once the mode tm is
    // located the integrand uses it, so a log-likelihood of ~-1e6 no longer puts rounding noise of ~1e-10 into
    // every value (yi = (1000, 1000), se = (1, 1), tauSD = 1e-5 failed the noise check: H0RE NaN; Codex #757).
    // dlik returns { v, s }: the difference and the size of the terms it summed (its rounding error is ~eps s). The
    // plain lik(t) - lik(tm) has error ~eps (|lik(t)| + |lik(tm)|); each value takes whichever form is the more
    // precise there (the difference form loses to cancellation of its own when the weights change by many orders,
    // e.g. tau far below a study's se of 1e-7), and lastS records the error scale of the form taken.
    var split = typeof g !== "function", cL = 0, tRef = null, lastS = 0;
    function lk(t) {
      if (tRef === null) return g.lik(t) - cL;
      var dd = g.dlik(t, tRef), raw = g.lik(t), rs = Math.abs(raw) + Math.abs(cL);
      if (dd.v === dd.v && (dd.s <= rs || raw !== raw)) { lastS = dd.s; return dd.v; }
      lastS = rs; return raw - cL;
    }
    var gOf = split ? function (t) { return lk(t) + g.prior(t); } : g;
    var G = function (u) { var v = gOf(Math.exp(u)) + u; return v === v ? v : -Infinity; };   // NaN counts as no mass
    // The upper end is not fixed at `upper` (10 x the prior scale): when the data put the posterior of tau above it
    // (effects on a raw scale, e.g. a mode at tau = 18 with tau ~ Half-N(0, 1)), a fixed cut drops most of the mass
    // and BF10 was 4.18 instead of 1.20 (review round 2, finding N1). Extend u1 one unit at a time while the
    // integrand there is still within e^-40 of the largest value seen, up to u = 700 (tau ~ 1e304, the double
    // range). If the integrand is still not negligible there, the integral cannot be completed and the result is
    // NaN (the page then refuses: "numerical failure"), never a silently truncated integral (review round 3).
    var gmax = -Infinity;
    for (var uu = u0; uu <= u1; uu += 0.25) { var gv = G(uu); if (gv > gmax) gmax = gv; }
    var tailOk = false;
    // Compare the difference, not g1 > gmax - 40: at |G| ~ 1e18 the spacing of doubles is 128, so gmax - 40 rounds
    // to gmax and a still-rising integrand looked negligible (effects of +-1e10 stopped at the first step).
    for (;;) { var g1 = G(u1); if (g1 > gmax) gmax = g1; if (!(g1 - gmax > -40)) { tailOk = true; break; } if (u1 >= 700) break; u1 = Math.min(u1 + 1, 700); }
    if (!tailOk) return h ? { log: NaN, mean: NaN } : { log: NaN };
    var N = 1200, best = -Infinity, jb = 0, us = [];
    for (var j = 0; j <= N; j++) { var u = u0 + (u1 - u0) * j / N; us.push(u); var v = G(u); if (v > best) { best = v; jb = j; } }
    var lo = us[Math.max(0, jb - 1)], hi = us[Math.min(N, jb + 1)], mode = us[jb];
    if (hi > lo && isFinite(best)) {                 // golden-section refinement of the mode
      var gr = (Math.sqrt(5) - 1) / 2, c = hi - gr * (hi - lo), d = lo + gr * (hi - lo), gc = G(c), gd = G(d);
      for (var it = 0; it < 100 && (hi - lo) > 1e-12; it++) {
        if (gc > gd) { hi = d; d = c; gd = gc; c = hi - gr * (hi - lo); gc = G(c); }
        else { lo = c; c = d; gc = gd; d = lo + gr * (hi - lo); gd = G(d); }
      }
      var um = (lo + hi) / 2, gm = G(um); if (gm > best) { best = gm; mode = um; }
    }
    // Shift the log-likelihood by its value at the mode before the prior and the Jacobian are added (cL is added
    // back to the result), so the integrand's tau-dependent parts keep their precision.
    if (split && isFinite(best)) {
      var lm = g.lik(Math.exp(mode));
      if (isFinite(lm)) { cL = lm; if (g.dlik) tRef = Math.exp(mode); best = G(mode); }
    }
    var M = best;
    // No finite integrand value anywhere (e.g. a variance that overflowed to Inf): exp(g - M) would be
    // exp(-Inf - -Inf) = NaN, which adaptive Simpson never accepts, recursing to depth 50 per panel (a hang).
    if (!isFinite(M)) return h ? { log: M, mean: NaN } : { log: M };
    var br = [];
    for (var b = Math.ceil(u0); b < u1; b++) br.push(b);
    [-0.3, -0.1, -0.03, -0.01, 0, 0.01, 0.03, 0.1, 0.3].forEach(function (o) { br.push(mode + o); });
    // With many studies the posterior of tau is narrow even on the u scale (width ~ 1/sqrt(k)); cut around the mode
    // in units of that width too, estimated from the curvature of G at the mode.
    var dd = 1e-3, curv = (G(mode + dd) - 2 * M + G(mode - dd)) / (dd * dd);
    if (curv < 0 && isFinite(curv)) {
      var sw = 1 / Math.sqrt(-curv);
      [0.25, 0.5, 1, 2, 4, 8, 16].forEach(function (m) { br.push(mode - m * sw, mode + m * sw); });
    }
    br.push(u0, u1);
    br = br.filter(function (x) { return x >= u0 && x <= u1; }).sort(function (x, y) { return x - y; });
    var f = function (u) { return Math.exp(G(u) - M); };
    // Rounding noise of exp(G - M): G is a sum of k terms of size ~|M|, so its absolute error is ~64 eps |M|; no
    // tolerance below that relative level can be met, and asking for one only burns the evaluation budget.
    // With a split integrand the log-likelihood's own rounding (~eps |cL|) is noise only where it varies over the
    // region that carries the mass; where it is the same double at every such node (tau far below every se) it is a
    // constant and cancels.
    var scaleG = Math.abs(M);
    if (split && tRef !== null) us.forEach(function (u) { if (G(u) > M - 40 && isFinite(lastS)) scaleG = Math.max(scaleG, lastS); });
    if (split && tRef === null && cL !== 0 && us.some(function (u) { return G(u) > M - 40 && g.lik(Math.exp(u)) !== cL; })) scaleG = Math.max(scaleG, Math.abs(cL));
    var noise = Math.max(1e-13, 64 * 2.220446049250313e-16 * scaleG);
    // Fail closed when double precision cannot resolve the integral (review round 3): if the rounding noise of G
    // already exceeds a relative 1e-8, or the posterior is narrower in u than the spacing of doubles at the mode, no
    // quadrature result would be trustworthy, so the result is NaN (the page refuses it) instead of a finite number.
    if (noise > 1e-8) return h ? { log: NaN, mean: NaN } : { log: NaN };
    var curv0 = (G(mode + 1e-3) - 2 * M + G(mode - 1e-3)) / 1e-6;
    if (curv0 < 0 && isFinite(curv0) && 1 / Math.sqrt(-curv0) < 64 * 2.220446049250313e-16 * Math.max(1, Math.abs(mode)))
      return h ? { log: NaN, mean: NaN } : { log: NaN };
    // Adaptive Simpson for these O(1) pieces. Unlike _adaptiveSimpson (kept unchanged: it is exported and validated),
    // the tolerance never falls below the rounding noise of the integrand (1e-13 of the piece), depth is at most 40
    // and each integral may use at most 200,000 evaluations: with large k, G carries noise of ~1e-13 of |G|, and a
    // tolerance that keeps halving below it can never be met, which recursed to the depth limit everywhere (review
    // round 2: k = 2000 took over 5 minutes). Test: robma/tests/A11.test.cjs ("large k").
    function piece(fn, a, b, tol, budget) {
      function simp(fa, fm, fb, x, y) { return (y - x) / 6 * (fa + 4 * fm + fb); }
      function rec(x, y, fx, fm, fy, whole, t, depth) {
        if (budget.n > budget.max) { budget.failed = true; return whole; }   // budget spent: stop evaluating at once
        var m = (x + y) / 2, lm = (x + m) / 2, rm = (m + y) / 2, flm = fn(lm), frm = fn(rm);
        budget.n += 2;
        var left = simp(fx, flm, fm, x, m), right = simp(fm, frm, fy, m, y), s = left + right;
        var conv = Math.abs(s - whole) <= 15 * Math.max(t, noise * Math.abs(s));
        if (conv) return s + (s - whole) / 15;
        // Out of depth or evaluations without meeting the tolerance: flag it, so the result is reported as failed
        // (NaN) instead of being returned as if it had converged (review round 3).
        if (depth <= 0 || budget.n > budget.max) { budget.failed = true; return s; }
        return rec(x, m, fx, flm, fm, left, t / 2, depth - 1) + rec(m, y, fm, frm, fy, right, t / 2, depth - 1);
      }
      var fa = fn(a), fb = fn(b), fm = fn((a + b) / 2); budget.n += 3;
      return rec(a, b, fa, fm, fb, simp(fa, fm, fb, a, b), tol, 40);
    }
    var failed = false;
    function integ(fn) {
      var s = 0, budget = { n: 0, max: 200000, failed: false };
      for (var i = 0; i + 1 < br.length && !budget.failed; i++) if (br[i + 1] > br[i]) s += piece(fn, br[i], br[i + 1], 1e-13, budget);
      if (budget.failed) failed = true;
      return s;
    }
    var tail0 = Math.exp(G(u0) - M);                 // ∫_{-∞}^{u0} for a flat g: exp(g(e^u0) + u0 - M)
    var I = integ(f) + tail0;
    var out = { log: cL + M + Math.log(I) };
    if (h) {
      var hu = function (u) { var x = h(Math.exp(u)); return isFinite(x) ? x : 0; };
      var J = integ(function (u) { return hu(u) * f(u); }) + hu(u0) * tail0;
      out.mean = J / I;
    }
    if (failed) { out.log = NaN; if (h) out.mean = NaN; }
    return out;
  }

  // analysis(yi, sei, opts) → marginal likelihoods (and their logs), inclusion BFs, posterior
  // model probs, model-averaged effect estimate. opts: { muSD:1, tauSD:1, priors:[w00,w0R,wH0,...] }.
  function analysis(yi, sei, opts) {
    opts = opts || {};
    // A prior scale must be a finite positive number: "|| 1" silently replaced 0 by 1 and let -2 through.
    function scale(v, name) { if (v == null) return 1; if (typeof v !== "number" || !isFinite(v) || !(v > 0)) throw new Error(name + " must be a finite positive number"); return v; }
    var k = yi.length, muSD = scale(opts.muSD, "muSD"), tauSD = scale(opts.tauSD, "tauSD");
    var vi = sei.map(function (s) { return s * s; });
    // log Πφ(yᵢ; 0, vᵢ+τ²)
    function logLik0(tau2) { var s = 0; for (var i = 0; i < k; i++) s += _logNormPdf(yi[i], 0, Math.sqrt(vi[i] + tau2)); return s; }
    // log ∫ Πφ(yᵢ; μ, vᵢ+τ²) N(μ; 0, muSD²) dμ (closed form) and E[μ | τ]
    // Completed square: sum w*y^2 - B^2/A = sum w*(y - m)^2 + m^2/muSD^2 with m = B/A, a sum of
    // non-negative terms. Writing it as logLik0 + B^2/(2A) subtracts two numbers of size
    // sum w*y^2 (2^60 for y = 1, se = 2^-30), which cancel catastrophically in double precision.
    // Residuals are taken about the most precise study, y_r, and the shift d = m - y_r is formed
    // from the shifted data: m = B/A itself carries a rounding error ~1e-16 |m|, which a study
    // with se far below that turns into a spurious penalty (yi = [3, 3], sei = [1e-17, 1e-17]
    // gave H1FE -1939.69 instead of 32.4595), whereas d carries an error ~1e-16 |d|.
    function logLikMu(tau2) {
      var A0 = 1 / (muSD * muSD), A = A0, B = 0, i, w, r = 0, wr = -Infinity;
      for (i = 0; i < k; i++) { w = 1 / (vi[i] + tau2); if (w > wr) { wr = w; r = i; } }
      var yr = yi[r];
      for (i = 0; i < k; i++) { w = 1 / (vi[i] + tau2); A += w; B += w * (yi[i] - yr); }
      B += A0 * (0 - yr);                                  // the N(0, muSD^2) prior as a pseudo-study at 0
      // Per term as _logNormPdf: z = d / sd, -log(sd) - 0.5 log(2 pi), so no product overflows for finite inputs.
      var d = B / A, m = yr + d, zm = ((0 - yr) - d) / muSD, q = zm * zm, c = 0;
      for (i = 0; i < k; i++) { var sd = Math.sqrt(vi[i] + tau2), z = ((yi[i] - yr) - d) / sd; q += z * z; c += Math.log(sd); }
      return { l: -c - 0.5 * k * Math.log(2 * Math.PI) - 0.5 * Math.log(muSD * muSD * A) - 0.5 * q, m: m };
    }
    function logPriorTau(t) { return Math.LN2 + _logNormPdf(t, 0, tauSD); }
    var TAU = 10 * tauSD;

    var lH0FE = logLik0(0);
    var fe = logLikMu(0), lH1FE = fe.l, emuH1FE = fe.m;
    // smallest structural scale of the tau integrand (a loop: Math.min.apply has an engine argument-count limit)
    var SMALL = Infinity; for (var si = 0; si < k; si++) { var sa = Math.abs(sei[si]); if (sa < SMALL) SMALL = sa; }
    // the tau prior scale is a structural scale too: with tauSD = 1e-30 all prior mass lies below a range set by the SEs
    if (tauSD < SMALL) SMALL = tauSD;
    // The log-likelihood and the log prior are passed separately: the integrand is formed as (log-likelihood minus
    // its value at the located mode) + log prior + log-tau Jacobian, so the small tau-dependent parts are not added
    // to a log-likelihood of ~-1e6 and quantised to its spacing (yi = (1000, 1000), se = (1, 1), tauSD = 1e-30 failed
    // the noise check: muMA NaN where main gave 666.67; Codex #757).
    // logLik0(t^2) - logLik0(tm^2) term by term: with d = t^2 - tm^2 and a = v + tm^2, each study adds
    // -0.5 log1p(d / a) + 0.5 y^2 d / (a (a + d)), accurate to a few ulps of the difference itself.
    function dLik0(t, tm) {
      var d = (t - tm) * (t + tm), s = 0, sz = 0;
      for (var i = 0; i < k; i++) {
        var a = vi[i] + tm * tm, b = vi[i] + t * t, x = -0.5 * _logRatio(b, a, d), z = 0.5 * (yi[i] / a) * (yi[i] / b) * d;
        s += x + z; sz += Math.abs(x) + Math.abs(z);
      }
      return { v: s, s: sz };
    }
    var lH0RE = _logIntTau({ lik: function (t) { return logLik0(t * t); }, dlik: dLik0, prior: logPriorTau }, TAU, null, SMALL).log;
    // logLikMu(t^2) - logLikMu(tm^2) without cancellation. With weights w at tm and w' = w + dw at t (dw_i =
    // -d / (a_i b_i), the prior pseudo-study's weight unchanged), m and m' the two weighted means and r_i = y_i - m:
    // q' - q = sum dw_i r_i^2 - A' (m' - m)^2 with m' - m = sum dw_i r_i / A', and log(A' / A) = log1p(sum dw / A).
    // Every term is proportional to d, so the difference keeps its relative precision.
    var muRef = null;
    function dLikMu(t, tm) {
      var i;
      if (!muRef || muRef.tm !== tm) {
        var t2 = tm * tm, A0 = 1 / (muSD * muSD), A = A0, B = 0, w, r = 0, wr = -Infinity;
        for (i = 0; i < k; i++) { w = 1 / (vi[i] + t2); if (w > wr) { wr = w; r = i; } }
        var yr = yi[r];
        for (i = 0; i < k; i++) { w = 1 / (vi[i] + t2); A += w; B += w * (yi[i] - yr); }
        B += A0 * (0 - yr);
        var dm = B / A, res = [];
        for (i = 0; i < k; i++) res.push((yi[i] - yr) - dm);
        muRef = { tm: tm, A: A, res: res };
      }
      var d = (t - tm) * (t + tm), sdw = 0, sdr = 0, sdr2 = 0, lsd = 0, lsz = 0, A1 = 1 / (muSD * muSD);   // A1: A at t, summed directly
      for (i = 0; i < k; i++) {
        var a = vi[i] + tm * tm, b = vi[i] + t * t, dw = -(d / a) / b, ri = muRef.res[i];
        var lx = -0.5 * _logRatio(b, a, d); lsd += lx; lsz += Math.abs(lx);
        sdw += dw; sdr += dw * ri; sdr2 += dw * ri * ri; A1 += 1 / b;
      }
      var dmu = sdr / A1, la = -0.5 * _logRatio(A1, muRef.A, sdw), sq = A1 * dmu * dmu;
      return { v: lsd - 0.5 * (sdr2 - sq) + la, s: lsz + Math.abs(la) + 0.5 * (Math.abs(sdr2) + sq) };
    }
    var re = _logIntTau({ lik: function (t) { return logLikMu(t * t).l; }, dlik: dLikMu, prior: logPriorTau }, TAU, function (t) { return logLikMu(t * t).m; }, SMALL);
    var lH1RE = re.log, emuH1RE = re.mean;

    var pri = opts.priors || [0.25, 0.25, 0.25, 0.25]; // [H0FE, H1FE, H0RE, H1RE]
    if (pri.length !== 4 || !pri.every(function (p) { return typeof p === "number" && isFinite(p) && p >= 0; })
        || !(pri[0] + pri[2] > 0 && pri[1] + pri[3] > 0 && pri[0] + pri[1] > 0 && pri[2] + pri[3] > 0))
      throw new Error("priors must be 4 finite non-negative model weights with every hypothesis given positive weight");
    var lmarg = [lH0FE, lH1FE, lH0RE, lH1RE];
    var lp = lmarg.map(function (l, i) { return l + Math.log(pri[i]); });
    var lZ = _lse(lp);
    var post = lp.map(function (v) { return Math.exp(v - lZ); });

    // Inclusion BF = posterior inclusion odds / PRIOR inclusion odds. With the default equal weights the prior
    // odds are 1 (log 0 exactly), so the default results are unchanged; with unequal weights the posterior
    // odds alone are not a Bayes factor.
    var logBfEffect = _lse([lp[1], lp[3]]) - _lse([lp[0], lp[2]]) - (Math.log(pri[1] + pri[3]) - Math.log(pri[0] + pri[2]));
    var logBfHetero = _lse([lp[2], lp[3]]) - _lse([lp[0], lp[1]]) - (Math.log(pri[2] + pri[3]) - Math.log(pri[0] + pri[1]));
    // model-averaged effect = Σ post_m · E[μ|m]; E[μ]=0 for H0 models, posterior mean for H1.
    var muMA = post[1] * emuH1FE + post[3] * emuH1RE;

    return {
      marginal: { H0FE: Math.exp(lH0FE), H1FE: Math.exp(lH1FE), H0RE: Math.exp(lH0RE), H1RE: Math.exp(lH1RE) },
      logMarginal: { H0FE: lH0FE, H1FE: lH1FE, H0RE: lH0RE, H1RE: lH1RE },
      postProb: { H0FE: post[0], H1FE: post[1], H0RE: post[2], H1RE: post[3] },
      bfEffect: Math.exp(logBfEffect), bfHetero: Math.exp(logBfHetero),
      logBfEffect: logBfEffect, logBfHetero: logBfHetero,
      pInclEffect: (post[1] + post[3]), pInclHetero: (post[2] + post[3]),
      muMA: muMA, muH1FE: emuH1FE, muH1RE: emuH1RE, k: k,
    };
  }

  // Generate runnable R for the FULL RoBMA package (incl. publication-bias models + MCMC).
  // Written for RoBMA >= 4 (arguments yi, sei, measure); effect and heterogeneity priors as in the page.
  function buildRCode(yi, sei) {
    return [
      "# Full robust Bayesian meta-analysis (effect × heterogeneity × publication bias).",
      "# The in-app result covers the effect/heterogeneity model-averaging; RoBMA adds",
      "# weight-function & PET-PEESE bias models via MCMC. RoBMA needs JAGS (mcmc-jags.sourceforge.io).",
      "if (!requireNamespace('RoBMA', quietly = TRUE)) install.packages('RoBMA', repos = 'https://cloud.r-project.org')  # once; a fresh Rscript has no CRAN mirror set",
      "library(RoBMA)",
      "y  <- c(" + yi.join(", ") + ")",
      "se <- c(" + sei.join(", ") + ")",
      "# measure: the scale of y (\"SMD\", \"OR\", \"RR\", \"HR\", \"ZCOR\", ...); it sets RoBMA's default bias priors.",
      "fit <- RoBMA(yi = y, sei = se, measure = \"SMD\", prior_effect = prior(\"normal\", list(0, 1)), prior_heterogeneity = prior(\"normal\", list(0, 1), truncation = list(0, Inf)), seed = 1)",
      "summary(fit)                              # inclusion BFs for effect, heterogeneity, bias",
    ].join("\n");
  }

  var api = { analysis: analysis, buildRCode: buildRCode, _adaptiveSimpson: _adaptiveSimpson };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmRoBMA = api;
})(typeof window !== "undefined" ? window : globalThis);
