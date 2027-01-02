/* bayesian-nma/mcmc-engine.js
 * Bayesian network meta-analysis by Markov chain Monte Carlo: the consistency models of the R package gemtc
 * (van Valkenhoef et al. 2012; Dias et al., NICE DSU TSD2), fitted here without JAGS.
 *
 * Model (gemtc's JAGS code, inst/gemtc.*.txt):
 *   arm data, study i, arm k:   binomial  r ~ Bin(n, p),        logit(p)  = mu[i] + delta[i,k]
 *                               Poisson   r ~ Pois(E * lambda), log(lambda) = mu[i] + delta[i,k]
 *                               normal    m ~ N(theta, e^2),    theta     = mu[i] + delta[i,k]
 *   contrast data, study i:     m[i, 2..K] ~ MVN(delta[i, 2..K], S), S = diag(e[k]^2) + e[1]^2 off the diagonal
 *   delta[i,1] = 0; random effects: delta[i, 2..K] ~ MVN(d[t_k] - d[t_1], sd^2 * (I + J) / 2)
 *                   (gemtc writes this as a chain of conditional normals; it is the same distribution)
 *                   fixed effect:   delta[i,k] = d[t_k] - d[t_1]
 *   priors: basic parameters ~ N(0, (15 * om.scale)^2); mu[i] ~ N(0, (15 * max(om.scale, largest |arm value|))^2)
 *           (gemtc: mu[i] ~ N(0, (15 * om.scale)^2), kept as option baselinePrior "gemtc"; see model())
 *           (Poisson: exp(mu[i]) ~ Gamma(0.001, 0.001)); sd ~ Uniform(0, om.scale)
 *   om.scale: the largest absolute relative effect seen in any study (gemtc's guess.scale, 0.5 added to counts).
 *
 * Basic parameters sit on a spanning tree of the network. By default the tree is a star from the reference
 * treatment (d[reference, k]); a tree can be passed to use the same parameters, and so the same prior, as a
 * given gemtc run. With a prior standard deviation of 15 * om.scale the choice barely moves the posterior.
 *
 * Sampler: Gibbs steps where the full conditional is normal (basic parameters and contrast-data study effects
 * under random effects), slice sampling (Neal 2003) for everything else. Slice widths are tuned during adaptation
 * only. A seeded generator makes every run repeatable.
 */
(function (global) {
  "use strict";
  var api = {};
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  // ---- random numbers: xoshiro128**, seeded through splitmix32 ----
  function makeRng(seed) {
    var s = seed >>> 0;
    function sm() { s = (s + 0x9e3779b9) >>> 0; var z = s; z = Math.imul(z ^ (z >>> 16), 0x85ebca6b); z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35); return (z ^ (z >>> 16)) >>> 0; }
    var a = sm(), b = sm(), c = sm(), d = sm(), spare = null;
    function next() {
      var r = Math.imul(b, 5), t = b << 9;
      r = ((r << 7) | (r >>> 25)); r = Math.imul(r, 9) >>> 0;
      c ^= a; d ^= b; b ^= c; a ^= d; c ^= t; d = (d << 11) | (d >>> 21);
      return r;
    }
    function unif() { var u; do { u = ((next() >>> 5) * 67108864 + (next() >>> 6)) / 9007199254740992; } while (u <= 0); return u; }
    function norm() {
      if (spare !== null) { var v = spare; spare = null; return v; }
      var u, w, q;
      do { u = 2 * unif() - 1; w = 2 * unif() - 1; q = u * u + w * w; } while (q >= 1 || q === 0);
      var f = Math.sqrt(-2 * Math.log(q) / q); spare = w * f; return u * f;
    }
    return { unif: unif, norm: norm };
  }

  // ---- small linear algebra ----
  function chol(A) { // lower triangle; null if not positive definite
    var n = A.length, L = [], i, j, k;
    for (i = 0; i < n; i++) { L.push(new Float64Array(n)); }
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) {
      var s = A[i][j]; for (k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (!(s > 0)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    return L;
  }
  // draw from N(P^-1 b, P^-1) given the Cholesky factor L of P
  function drawFromPrecision(L, b, rng, out) {
    var n = L.length, y = new Float64Array(n), i, k, s;
    for (i = 0; i < n; i++) { s = b[i]; for (k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
    for (i = 0; i < n; i++) y[i] += rng.norm();           // L' x = y + z
    for (i = n - 1; i >= 0; i--) { s = y[i]; for (k = i + 1; k < n; k++) s -= L[k][i] * out[k]; out[i] = s / L[i][i]; }
    return out;
  }
  function invSym(A) {
    var n = A.length, M = A.map(function (r, i) { var x = Array.prototype.slice.call(r); for (var j = 0; j < n; j++) x.push(i === j ? 1 : 0); return x; }), i, j, k;
    for (i = 0; i < n; i++) {
      var p = i; for (k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
      if (!(Math.abs(M[p][i]) > 0)) return null;
      var t = M[i]; M[i] = M[p]; M[p] = t; var d = M[i][i];
      for (j = i; j < 2 * n; j++) M[i][j] /= d;
      for (k = 0; k < n; k++) if (k !== i && M[k][i] !== 0) { var f = M[k][i]; for (j = i; j < 2 * n; j++) M[k][j] -= f * M[i][j]; }
    }
    return M.map(function (r) { return r.slice(n); });
  }

  function log1pexp(x) { return x > 35 ? x : x < -35 ? Math.exp(x) : Math.log1p(Math.exp(x)); }

  // ---- the network and the model ----
  // input: { ab: [{study, treatment, responders, sampleSize} | {.., mean, stdErr} | {.., responders, exposure}],
  //          re: [{study, treatment, diff, stdErr}]  (diff missing on the baseline arm of each study) }
  // opts:  likelihood 'binom' | 'normal' | 'poisson'; linearModel 'random' | 'fixed'; reference; tree [[from, to], ...];
  //        omScale, rePriorSd, hyUpper to override gemtc's defaults; baselinePrior 'wide' (default) | 'gemtc'; muPriorSd
  function model(data, opts) {
    opts = opts || {};
    var lik = opts.likelihood || "binom", linear = opts.linearModel === "fixed" ? "fixed" : "random";
    if (["binom", "normal", "poisson"].indexOf(lik) < 0) throw new Error("unknown likelihood " + lik);
    var ab = (data && data.ab) || [], re = (data && data.re) || [], trts = [], studies = [], byId = {};
    function trt(t) { if (trts.indexOf(t) < 0) trts.push(t); }
    ab.forEach(function (r) { trt(String(r.treatment)); }); re.forEach(function (r) { trt(String(r.treatment)); });
    trts.sort(cmp);
    if (trts.length < 2) throw new Error("at least two treatments are needed.");
    function study(id, type) { var key = type + "\u0000" + id; if (!byId[key]) { byId[key] = { id: String(id), type: type, arms: [] }; studies.push(byId[key]); } return byId[key]; }
    ab.forEach(function (r) {
      var a = { t: trts.indexOf(String(r.treatment)) };
      if (lik === "binom") { a.r = +r.responders; a.n = +r.sampleSize; if (!(a.n > 0) || !(a.r >= 0) || a.r > a.n || !isFinite(a.n)) throw new Error("study " + r.study + ": responders must lie between 0 and the sample size."); }
      else if (lik === "poisson") { a.r = +r.responders; a.E = +r.exposure; if (!(a.E > 0) || !(a.r >= 0) || !isFinite(a.E) || !isFinite(a.r)) throw new Error("study " + r.study + ": events must be 0 or more and exposure above 0."); }
      else { a.m = +r.mean; a.e = +r.stdErr; if (!isFinite(a.m) || !(a.e > 0) || !isFinite(a.e)) throw new Error("study " + r.study + ": a mean and a standard error above 0 are needed."); }
      study(r.study, "ab").arms.push(a);
    });
    re.forEach(function (r) {
      var has = r.diff !== null && r.diff !== undefined && r.diff !== "" && isFinite(+r.diff);
      var a = { t: trts.indexOf(String(r.treatment)), base: !has, diff: has ? +r.diff : 0, e: r.stdErr === null || r.stdErr === undefined || r.stdErr === "" ? NaN : +r.stdErr };
      study(r.study, "re").arms.push(a);
    });
    studies.forEach(function (s) {
      if (s.arms.length < 2) throw new Error("study " + s.id + " has one arm only.");
      var seen = {}; s.arms.forEach(function (a) { if (seen[a.t]) throw new Error("study " + s.id + " has two arms of " + trts[a.t] + "."); seen[a.t] = true; });
      if (s.type === "re") {
        var base = s.arms.filter(function (a) { return a.base; });
        if (base.length !== 1) throw new Error("study " + s.id + ": exactly one arm (the baseline) must have no difference.");
        s.arms.sort(function (x, y) { return (y.base ? 1 : 0) - (x.base ? 1 : 0); });
        s.arms.slice(1).forEach(function (a) { if (!(a.e > 0) || !isFinite(a.e)) throw new Error("study " + s.id + ": every difference needs a standard error above 0."); });
        var K1 = s.arms.length - 1, e1 = s.arms[0].e, S = [], i, j;
        if (K1 > 1 && !(e1 > 0)) throw new Error("study " + s.id + ": a multi-arm study needs the standard error of its baseline arm.");
        // Var(difference) = Var(baseline) + Var(arm): a baseline SE that is not below every difference's SE makes S
        // not positive definite (it still inverts, and the sampler then ran off to 1e50)
        if (K1 > 1) s.arms.slice(1).forEach(function (a) { if (!(e1 < a.e)) throw new Error("study " + s.id + ": the standard error of the baseline arm (" + e1 + ") must be smaller than the standard error of every difference (" + a.e + " for " + trts[a.t] + ")."); });
        for (i = 0; i < K1; i++) { S.push([]); for (j = 0; j < K1; j++) S[i].push(i === j ? s.arms[i + 1].e * s.arms[i + 1].e : (e1 > 0 ? e1 * e1 : 0)); }
        s.Omega = invSym(S); if (!s.Omega) throw new Error("study " + s.id + ": the covariance matrix of its differences cannot be inverted.");
        s.m = s.arms.slice(1).map(function (a) { return a.diff; });
      }
      s.K = s.arms.length;
    });
    // connected?
    var comp = trts.map(function (_, i) { return i; });
    function find(i) { while (comp[i] !== i) i = comp[i]; return i; }
    studies.forEach(function (s) { for (var k = 1; k < s.K; k++) comp[find(s.arms[k].t)] = find(s.arms[0].t); });
    var roots = {}; trts.forEach(function (_, i) { roots[find(i)] = true; });
    if (Object.keys(roots).length > 1) throw new Error("the network is not connected: it falls into " + Object.keys(roots).length + " separate parts.");
    // om.scale: gemtc's guess.scale
    var om = 0;
    function armMle(a) { return lik === "binom" ? Math.log((a.r + 0.5) / (a.n - a.r + 0.5)) : lik === "poisson" ? Math.log((a.r + 0.5) / a.E) : a.m; }
    studies.forEach(function (s) {
      var v = s.type === "ab" ? s.arms.map(armMle) : s.arms.map(function (a) { return a.base ? 0 : a.diff; });
      for (var i = 0; i < v.length; i++) for (var j = i + 1; j < v.length; j++) om = Math.max(om, Math.abs(v[j] - v[i]));
    });
    var omScale = opts.omScale > 0 ? +opts.omScale : om;
    if (!(omScale > 0)) throw new Error("the data show no difference between any two arms, so no prior scale can be set; give one.");
    var rePriorSd = opts.rePriorSd > 0 ? +opts.rePriorSd : 15 * omScale, hyUpper = opts.hyUpper > 0 ? +opts.hyUpper : omScale;
    // Prior of the study baselines mu[i] (binomial: log odds, normal: mean of the baseline arm). gemtc gives them the
    // prior of the effects, N(0, (15 * om.scale)^2), but om.scale measures DIFFERENCES between arms: when the baselines
    // sit far from 0 on that scale (rare events, weight in grams, any outcome with a distant origin) that prior pulls
    // them towards 0 and the treatment effects absorb the pull (adding 5000 to every mean moved a difference of 0.009
    // to 0.39). "wide" (default) scales the prior by the largest absolute arm value as well, so it stays vague wherever
    // the outcome sits; "gemtc" keeps gemtc's own prior for like-for-like checks against R.
    var baselinePrior = opts.baselinePrior == null ? "wide" : String(opts.baselinePrior), loc = 0;
    if (baselinePrior !== "wide" && baselinePrior !== "gemtc") throw new Error("unknown baseline prior " + baselinePrior + ' (use "wide" or "gemtc").');
    studies.forEach(function (s) { if (s.type === "ab") s.arms.forEach(function (a) { loc = Math.max(loc, Math.abs(armMle(a))); }); });
    var muPriorSd = opts.muPriorSd > 0 ? +opts.muPriorSd : baselinePrior === "gemtc" ? rePriorSd : Math.max(rePriorSd, 15 * loc);
    // basic parameters on a spanning tree; B[t][e] = coefficient of basic parameter e in d[root, t]
    var ref = opts.reference != null && trts.indexOf(String(opts.reference)) >= 0 ? trts.indexOf(String(opts.reference)) : 0;
    var edges = opts.tree ? opts.tree.map(function (e) { var a = trts.indexOf(String(e[0])), b = trts.indexOf(String(e[1])); if (a < 0 || b < 0) throw new Error("tree names an unknown treatment."); return [a, b]; })
      : trts.map(function (_, i) { return i; }).filter(function (i) { return i !== ref; }).map(function (i) { return [ref, i]; });
    var T = trts.length, nb = T - 1;
    if (edges.length !== nb) throw new Error("a spanning tree of " + T + " treatments has " + nb + " edges.");
    var B = [], done = [], t, e; for (t = 0; t < T; t++) { B.push(new Float64Array(nb)); done.push(false); }
    var root = opts.tree ? edges[0][0] : ref, moved = true; done[root] = true;
    while (moved) {
      moved = false;
      for (e = 0; e < nb; e++) {
        var x = edges[e][0], y = edges[e][1];
        if (done[x] && !done[y]) { B[y].set(B[x]); B[y][e] += 1; done[y] = true; moved = true; }    // d[root, y] = d[root, x] + b_e
        else if (done[y] && !done[x]) { B[x].set(B[y]); B[x][e] -= 1; done[x] = true; moved = true; }
      }
    }
    if (done.some(function (v) { return !v; })) throw new Error("the tree does not reach every treatment.");
    // Z rows: delta mean of arm k of study i = sum_e Z[e] * beta[e]
    var M = 0, nMu = 0, nPoints = 0;
    studies.forEach(function (s) {
      s.Z = []; for (var k = 1; k < s.K; k++) { var z = new Float64Array(nb); for (e = 0; e < nb; e++) z[e] = B[s.arms[k].t][e] - B[s.arms[0].t][e]; s.Z.push(z); }
      M += s.K - 1; if (s.type === "ab") { s.muIndex = nMu++; nPoints += s.K; } else nPoints += s.K - 1;
    });
    // G = sum_i Z_i' A_i Z_i with A_i = 2 (I - J / K_i): the data-independent part of the precision of the basic parameters
    var G = []; for (e = 0; e < nb; e++) G.push(new Float64Array(nb));
    studies.forEach(function (s) {
      var K1 = s.K - 1, sumZ = new Float64Array(nb), k, a, b;
      for (k = 0; k < K1; k++) for (a = 0; a < nb; a++) sumZ[a] += s.Z[k][a];
      for (a = 0; a < nb; a++) for (b = 0; b < nb; b++) { var v = 0; for (k = 0; k < K1; k++) v += s.Z[k][a] * s.Z[k][b]; G[a][b] += 2 * (v - sumZ[a] * sumZ[b] / s.K); }
    });
    return { likelihood: lik, linearModel: linear, trts: trts, studies: studies, nb: nb, B: B, G: G, M: M, nMu: nMu, nPoints: nPoints, omScale: omScale, rePriorSd: rePriorSd, hyUpper: hyUpper, muPriorSd: muPriorSd, baselinePrior: baselinePrior,
      reference: trts[ref], root: root, basicNames: edges.map(function (ed) { return "d." + trts[ed[0]] + "." + trts[ed[1]]; }), edges: edges };
  }

  // log-likelihood of one arm given its linear predictor
  function armLL(lik, a, th) {
    if (lik === "binom") return a.r * th - a.n * log1pexp(th);
    if (lik === "poisson") return a.r * th - a.E * Math.exp(th);
    var z = (a.m - th) / a.e; return -0.5 * z * z;
  }
  function muPrior(mdl, mu) { if (mdl.likelihood === "poisson") return 0.001 * mu - 0.001 * Math.exp(mu); var z = mu / mdl.muPriorSd; return -0.5 * z * z; }

  // log of the joint posterior density up to a constant that does not depend on the parameters (used by the R check)
  // state: { beta[nb], sd, mu[nMu], delta[study][K-1] (random effects only) }
  function logPosterior(mdl, st) {
    var lp = 0, e, i, k;
    for (e = 0; e < mdl.nb; e++) { var zb = st.beta[e] / mdl.rePriorSd; lp += -0.5 * zb * zb; }
    var random = mdl.linearModel === "random";
    if (random) { if (!(st.sd > 0) || st.sd > mdl.hyUpper) return -Infinity; }
    for (i = 0; i < mdl.studies.length; i++) {
      var s = mdl.studies[i], K1 = s.K - 1, mean = [], del = [];
      for (k = 0; k < K1; k++) { var m = 0; for (e = 0; e < mdl.nb; e++) m += s.Z[k][e] * st.beta[e]; mean.push(m); del.push(random ? st.delta[i][k] : m); }
      if (random) { var sw = 0, sw2 = 0; for (k = 0; k < K1; k++) { var w = del[k] - mean[k]; sw += w; sw2 += w * w; } lp += -(sw2 - sw * sw / s.K) / (st.sd * st.sd) - K1 * Math.log(st.sd); }
      if (s.type === "ab") {
        var mu = st.mu[s.muIndex]; lp += muPrior(mdl, mu) + armLL(mdl.likelihood, s.arms[0], mu);
        for (k = 0; k < K1; k++) lp += armLL(mdl.likelihood, s.arms[k + 1], mu + del[k]);
      } else {
        var q = 0; for (k = 0; k < K1; k++) for (var j = 0; j < K1; j++) q += (s.m[k] - del[k]) * s.Omega[k][j] * (s.m[j] - del[j]);
        lp += -0.5 * q;
      }
    }
    return lp;
  }

  // ---- one chain ----
  function makeChain(mdl, seed, chainIndex) {
    var rng = makeRng((seed >>> 0) + 7919 * (chainIndex + 1)), lik = mdl.likelihood, random = mdl.linearModel === "random", nb = mdl.nb, S = mdl.studies, nS = S.length;
    var beta = new Float64Array(nb), mu = new Float64Array(mdl.nMu), delta = [], means = [], sd = mdl.hyUpper * (0.2 + 0.6 * rng.unif()), i, k, e;
    for (e = 0; e < nb; e++) beta[e] = mdl.omScale * 0.5 * rng.norm();
    for (i = 0; i < nS; i++) {
      var s = S[i]; delta.push(new Float64Array(s.K - 1)); means.push(new Float64Array(s.K - 1));
      if (s.type === "ab") { var a0 = s.arms[0]; mu[s.muIndex] = (lik === "binom" ? Math.log((a0.r + 0.5) / (a0.n - a0.r + 0.5)) : lik === "poisson" ? Math.log((a0.r + 0.5) / a0.E) : a0.m) + (lik === "normal" ? a0.e : 0.3) * rng.norm(); }
    }
    function setMeans() { for (var i2 = 0; i2 < nS; i2++) { var s2 = S[i2]; for (var k2 = 0; k2 < s2.K - 1; k2++) { var m = 0, z = s2.Z[k2]; for (var e2 = 0; e2 < nb; e2++) m += z[e2] * beta[e2]; means[i2][k2] = m; if (!random) delta[i2][k2] = m; } } }
    setMeans();
    if (random) for (i = 0; i < nS; i++) for (k = 0; k < S[i].K - 1; k++) delta[i][k] = means[i][k] + 0.3 * sd * rng.norm();
    // slice widths, tuned during adaptation
    var wMu = new Float64Array(mdl.nMu).fill(lik === "normal" ? mdl.omScale : 1), wDel = S.map(function (s3) { return new Float64Array(s3.K - 1).fill(Math.min(1, mdl.omScale)); }), wBeta = new Float64Array(nb).fill(mdl.omScale * 0.3), wSd = mdl.hyUpper * 0.3, wScale = 1;
    var adapting = true;
    function slice(x0, logf, w, lo, hi) {
      var ly = logf(x0) + Math.log(rng.unif()), L = x0 - w * rng.unif(), R = L + w, J = Math.floor(8 * rng.unif()), Kk = 7 - J, out = 0;
      while (J-- > 0 && L > lo && logf(L) > ly) { L -= w; out++; }
      while (Kk-- > 0 && R < hi && logf(R) > ly) { R += w; out++; }
      if (L < lo) L = lo; if (R > hi) R = hi;
      var shr = 0, x1;
      for (;;) { x1 = L + rng.unif() * (R - L); if (logf(x1) >= ly) break; if (x1 < x0) L = x1; else R = x1; shr++; if (R - L < 1e-300) { x1 = x0; break; } }
      slice.w = adapting ? (out > 3 ? w * 1.6 : shr > 3 ? w * 0.7 : w) : w;
      return x1;
    }
    var bvec = new Float64Array(nb), P = []; for (e = 0; e < nb; e++) P.push(new Float64Array(nb));
    function step() {
      var i3, k3, e3, s4, K1;
      // study baselines and study effects
      for (i3 = 0; i3 < nS; i3++) {
        s4 = S[i3]; K1 = s4.K - 1; var del = delta[i3], mn = means[i3];
        if (s4.type === "ab") {
          var arms = s4.arms, mi = s4.muIndex;
          mu[mi] = slice(mu[mi], function (x) { var v = muPrior(mdl, x) + armLL(lik, arms[0], x); for (var q = 0; q < K1; q++) v += armLL(lik, arms[q + 1], x + del[q]); return v; }, wMu[mi], -Infinity, Infinity); wMu[mi] = slice.w;
          if (random) for (k3 = 0; k3 < K1; k3++) {
            var sw = 0, sw2 = 0, q2, w0; for (q2 = 0; q2 < K1; q2++) if (q2 !== k3) { w0 = del[q2] - mn[q2]; sw += w0; sw2 += w0 * w0; }
            var arm = arms[k3 + 1], m0 = mn[k3], muI = mu[mi], Kc = s4.K, isd2 = 1 / (sd * sd);
            del[k3] = slice(del[k3], function (x) { var w = x - m0, t = sw + w; return armLL(lik, arm, muI + x) - (sw2 + w * w - t * t / Kc) * isd2; }, wDel[i3][k3], -Infinity, Infinity); wDel[i3][k3] = slice.w;
          }
        } else if (random) {
          // contrast data: delta | rest is normal with precision Omega + A / sd^2, A = 2 (I - J / K)
          var Pd = [], bd = new Float64Array(K1), a, b2, sm = 0; for (a = 0; a < K1; a++) sm += mn[a];
          for (a = 0; a < K1; a++) { Pd.push(new Float64Array(K1)); var rhs = 0; for (b2 = 0; b2 < K1; b2++) { Pd[a][b2] = s4.Omega[a][b2] + 2 * ((a === b2 ? 1 : 0) - 1 / s4.K) / (sd * sd); rhs += s4.Omega[a][b2] * s4.m[b2]; } bd[a] = rhs + 2 * (mn[a] - sm / s4.K) / (sd * sd); }
          drawFromPrecision(chol(Pd), bd, rng, del);
        }
      }
      if (random) {
        // basic parameters | study effects, sd: normal
        var is2 = 1 / (sd * sd), ip = 1 / (mdl.rePriorSd * mdl.rePriorSd), a2, b3;
        for (a2 = 0; a2 < nb; a2++) { bvec[a2] = 0; for (b3 = 0; b3 < nb; b3++) P[a2][b3] = mdl.G[a2][b3] * is2 + (a2 === b3 ? ip : 0); }
        for (i3 = 0; i3 < nS; i3++) { s4 = S[i3]; K1 = s4.K - 1; var sdl = 0; for (k3 = 0; k3 < K1; k3++) sdl += delta[i3][k3]; for (k3 = 0; k3 < K1; k3++) { var c = 2 * (delta[i3][k3] - sdl / s4.K) * is2, z = s4.Z[k3]; for (e3 = 0; e3 < nb; e3++) if (z[e3] !== 0) bvec[e3] += z[e3] * c; } }
        drawFromPrecision(chol(P), bvec, rng, beta); setMeans();
        // heterogeneity sd | study effects: slice on (0, upper)
        var Sq = 0; for (i3 = 0; i3 < nS; i3++) { s4 = S[i3]; var s1 = 0, s2 = 0; for (k3 = 0; k3 < s4.K - 1; k3++) { var w1 = delta[i3][k3] - means[i3][k3]; s1 += w1; s2 += w1 * w1; } Sq += s2 - s1 * s1 / s4.K; }
        var Mm = mdl.M; sd = slice(sd, function (x) { return x > 0 ? -Mm * Math.log(x) - Sq / (x * x) : -Infinity; }, wSd, 0, mdl.hyUpper); wSd = slice.w;
        // Two more moves that leave the posterior unchanged and keep the chain moving when sd is small, where study
        // effects and basic parameters (or sd) pin each other down.
        // (a) shift one basic parameter together with every study effect that depends on it (delta - mean stays fixed,
        //     so only the likelihood and the prior of that parameter change)
        for (e3 = 0; e3 < nb; e3++) {
          var eI = e3, bOld = beta[e3];
          var cNew = slice(0, function (c) {
            var zb = (bOld + c) / mdl.rePriorSd, v = -0.5 * zb * zb;
            for (var i4 = 0; i4 < nS; i4++) {
              var s5 = S[i4], Kq = s5.K - 1, touched = false, q;
              for (q = 0; q < Kq; q++) if (s5.Z[q][eI] !== 0) { touched = true; break; }
              if (!touched) continue;
              if (s5.type === "ab") { var m5 = mu[s5.muIndex]; for (q = 0; q < Kq; q++) v += armLL(lik, s5.arms[q + 1], m5 + delta[i4][q] + s5.Z[q][eI] * c); }
              else { var qq = 0; for (q = 0; q < Kq; q++) { var rq = s5.m[q] - delta[i4][q] - s5.Z[q][eI] * c; for (var j = 0; j < Kq; j++) qq += rq * s5.Omega[q][j] * (s5.m[j] - delta[i4][j] - s5.Z[j][eI] * c); } v += -0.5 * qq; }
            }
            return v;
          }, wBeta[e3], -Infinity, Infinity); wBeta[e3] = slice.w;
          if (cNew !== 0) { beta[e3] = bOld + cNew; for (i3 = 0; i3 < nS; i3++) { s4 = S[i3]; for (k3 = 0; k3 < s4.K - 1; k3++) { var zc = s4.Z[k3][e3]; if (zc !== 0) { delta[i3][k3] += zc * cNew; means[i3][k3] += zc * cNew; } } } }
        }
        // (b) scale sd and every deviation delta - mean by the same factor exp(u). By the group-move argument of
        //     Liu and Sabatti (2000) the factor has density proportional to likelihood(mean + exp(u) * w) * exp(u)
        //     on exp(u) * sd < upper.
        var sd0 = sd, uMax = Math.log(mdl.hyUpper / sd0);
        var uNew = slice(0, function (u) {
          if (u >= uMax) return -Infinity;
          var g = Math.exp(u), v = u;
          for (var i4 = 0; i4 < nS; i4++) {
            var s5 = S[i4], Kq = s5.K - 1, q;
            if (s5.type === "ab") { var m5 = mu[s5.muIndex]; for (q = 0; q < Kq; q++) v += armLL(lik, s5.arms[q + 1], m5 + means[i4][q] + g * (delta[i4][q] - means[i4][q])); }
            else { var qq = 0; for (q = 0; q < Kq; q++) { var rq = s5.m[q] - means[i4][q] - g * (delta[i4][q] - means[i4][q]); for (var j = 0; j < Kq; j++) qq += rq * s5.Omega[q][j] * (s5.m[j] - means[i4][j] - g * (delta[i4][j] - means[i4][j])); } v += -0.5 * qq; }
          }
          return v;
        }, wScale, -Infinity, uMax); wScale = slice.w;
        if (uNew !== 0) { var gN = Math.exp(uNew); sd = sd0 * gN; for (i3 = 0; i3 < nS; i3++) for (k3 = 0; k3 < S[i3].K - 1; k3++) delta[i3][k3] = means[i3][k3] + gN * (delta[i3][k3] - means[i3][k3]); }
      } else {
        // fixed effect: each basic parameter by slice sampling
        for (e3 = 0; e3 < nb; e3++) {
          var eIdx = e3, b0 = beta[e3];
          beta[e3] = slice(b0, function (x) {
            var zb = x / mdl.rePriorSd, v = -0.5 * zb * zb, dx = x - b0;
            for (var i4 = 0; i4 < nS; i4++) {
              var s5 = S[i4], Kq = s5.K - 1, touched = false, q;
              for (q = 0; q < Kq; q++) if (s5.Z[q][eIdx] !== 0) { touched = true; break; }
              if (!touched) continue;
              if (s5.type === "ab") { var m5 = mu[s5.muIndex]; for (q = 0; q < Kq; q++) v += armLL(lik, s5.arms[q + 1], m5 + means[i4][q] + s5.Z[q][eIdx] * dx); }
              else { var qq = 0; for (q = 0; q < Kq; q++) { var rq = s5.m[q] - means[i4][q] - s5.Z[q][eIdx] * dx; for (var j = 0; j < Kq; j++) qq += rq * s5.Omega[q][j] * (s5.m[j] - means[i4][j] - s5.Z[j][eIdx] * dx); } v += -0.5 * qq; }
            }
            return v;
          }, wBeta[e3], -Infinity, Infinity); wBeta[e3] = slice.w; setMeans();
        }
      }
    }
    return { step: step, beta: beta, mu: mu, delta: delta, sd: function () { return sd; }, endAdapt: function () { adapting = false; }, rng: rng };
  }

  // deviance of the current state of a chain, and the fitted values it adds up (gemtc's dev and fitted monitors)
  function devianceTerms(mdl, ch, fitted, k0) {
    var lik = mdl.likelihood, tot = 0, p = k0 || 0, i, k;
    for (i = 0; i < mdl.studies.length; i++) {
      var s = mdl.studies[i], del = ch.delta[i];
      if (s.type === "ab") {
        var mu = ch.mu[s.muIndex];
        for (k = 0; k < s.K; k++) { var a = s.arms[k], th = mu + (k ? del[k - 1] : 0), fit = lik === "binom" ? a.n / (1 + Math.exp(-th)) : lik === "poisson" ? a.E * Math.exp(th) : th; fitted[p++] += fit; tot += armDeviance(lik, a, fit); }
      } else { for (k = 0; k < s.K - 1; k++) fitted[p++] += del[k]; tot += reDeviance(s, del); }
    }
    return tot;
  }
  function xlogy(x, y) { return x > 0 ? x * Math.log(y) : 0; }
  function armDeviance(lik, a, fit) {
    if (lik === "binom") return 2 * (xlogy(a.r, a.r / fit) + xlogy(a.n - a.r, (a.n - a.r) / (a.n - fit)));
    if (lik === "poisson") return 2 * ((fit - a.r) + xlogy(a.r, a.r / fit));
    var z = (a.m - fit) / a.e; return z * z;
  }
  function reDeviance(s, del) { var q = 0, K1 = s.K - 1; for (var k = 0; k < K1; k++) for (var j = 0; j < K1; j++) q += (s.m[k] - del[k]) * s.Omega[k][j] * (s.m[j] - del[j]); return q; }

  // ---- running the chains ----
  function start(mdl, opts) {
    opts = opts || {};
    var nChain = opts.nChain > 0 ? Math.floor(opts.nChain) : 4, nAdapt = opts.nAdapt >= 0 ? Math.floor(opts.nAdapt) : 5000, nIter = opts.nIter > 0 ? Math.floor(opts.nIter) : 20000, thin = opts.thin > 0 ? Math.floor(opts.thin) : 1;
    var seed = opts.seed == null ? 20261216 : opts.seed >>> 0, nKeep = Math.floor(nIter / thin), random = mdl.linearModel === "random";
    var run = { model: mdl, nChain: nChain, nAdapt: nAdapt, nIter: nIter, thin: thin, seed: seed, nKeep: nKeep, chains: [], beta: [], sd: [], dev: [], fitted: new Float64Array(mdl.nPoints), devSum: 0, done: 0, total: nChain * (nAdapt + nIter), c: 0, it: 0 };
    for (var c = 0; c < nChain; c++) { run.chains.push(makeChain(mdl, seed, c)); run.beta.push(new Float64Array(nKeep * mdl.nb)); run.sd.push(random ? new Float64Array(nKeep) : null); run.dev.push(new Float64Array(nKeep)); }
    return run;
  }
  // advance by at most `budget` iterations; returns true when all chains are finished
  function advance(run, budget) {
    var mdl = run.model, nb = mdl.nb;
    while (budget > 0 && run.c < run.nChain) {
      var ch = run.chains[run.c], per = run.nAdapt + run.nIter;
      while (budget > 0 && run.it < per) {
        if (run.it === run.nAdapt) ch.endAdapt();
        ch.step(); run.it++; run.done++; budget--;
        var k = run.it - run.nAdapt;
        if (k > 0 && k % run.thin === 0) {
          var j = k / run.thin - 1; if (j < run.nKeep) { run.beta[run.c].set(ch.beta, j * nb); if (run.sd[run.c]) run.sd[run.c][j] = ch.sd(); var dv = devianceTerms(mdl, ch, run.fitted, 0); run.dev[run.c][j] = dv; run.devSum += dv; }
        }
      }
      if (run.it >= per) { run.c++; run.it = 0; }
    }
    return run.c >= run.nChain;
  }
  function runSync(mdl, opts) { var r = start(mdl, opts); while (!advance(r, 1e9)) { /* until done */ } return summarise(r); }

  // ---- summaries ----
  function quantile(sorted, p) { var n = sorted.length, h = (n - 1) * p, lo = Math.floor(h), hi = Math.min(n - 1, lo + 1); return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]); }
  // effective sample size over chains (Geyer's initial monotone sequence on the pooled autocovariances) and split R-hat
  function diagnostics(chains) {
    var m = chains.length, n = chains[0].length, c, i, t;
    var means = chains.map(function (x) { var s = 0; for (i = 0; i < n; i++) s += x[i]; return s / n; }), grand = 0; means.forEach(function (v) { grand += v / m; });
    var vars = chains.map(function (x, ci) { var s = 0; for (i = 0; i < n; i++) { var d = x[i] - means[ci]; s += d * d; } return s / (n - 1); });
    var W = 0; vars.forEach(function (v) { W += v / m; });
    var Bv = 0; if (m > 1) { means.forEach(function (v) { Bv += (v - grand) * (v - grand); }); Bv = Bv * n / (m - 1); }
    var varPlus = (n - 1) / n * W + Bv / n;
    // split R-hat
    var half = Math.floor(n / 2), sm = [], sv = [];
    chains.forEach(function (x) { [0, n - half].forEach(function (o) { var s = 0, q = 0; for (i = 0; i < half; i++) s += x[o + i]; s /= half; for (i = 0; i < half; i++) { var d = x[o + i] - s; q += d * d; } sm.push(s); sv.push(q / (half - 1)); }); });
    var sW = 0, sG = 0, sB = 0; sv.forEach(function (v) { sW += v / sv.length; }); sm.forEach(function (v) { sG += v / sm.length; }); sm.forEach(function (v) { sB += (v - sG) * (v - sG); }); sB = sB * half / (sm.length - 1);
    var rhat = sW > 0 ? Math.sqrt(((half - 1) / half * sW + sB / half) / sW) : NaN;
    // autocorrelation sum
    var maxLag = Math.min(n - 2, 2000), rho = [], sumPairs = 0, prev = Infinity;
    function acov(lag) { var s = 0; for (c = 0; c < m; c++) { var x = chains[c], mu = means[c], q = 0; for (i = 0; i + lag < n; i++) q += (x[i] - mu) * (x[i + lag] - mu); s += q / n; } return s / m; }
    for (t = 0; t + 1 <= maxLag; t += 2) {
      var r0 = 1 - (W - acov(t)) / varPlus, r1 = 1 - (W - acov(t + 1)) / varPlus, pair = r0 + r1;
      if (!(pair > 0)) break; if (pair > prev) pair = prev; prev = pair; sumPairs += pair; rho.push(r0, r1);
    }
    var tau = Math.max(1 / Math.log10(m * n), -1 + 2 * sumPairs), ess = m * n / tau;
    return { rhat: rhat, ess: Math.min(ess, m * n * Math.log10(m * n)), varPlus: varPlus, W: W };
  }
  function column(name, chains) {
    var all = [], s = 0, i; chains.forEach(function (x) { for (i = 0; i < x.length; i++) { all.push(x[i]); s += x[i]; } });
    var n = all.length, mean = s / n, q = 0; for (i = 0; i < n; i++) q += (all[i] - mean) * (all[i] - mean);
    var sd = Math.sqrt(q / (n - 1)), dg = diagnostics(chains), sorted = Float64Array.from(all).sort();
    return { name: name, mean: mean, sd: sd, naiveSE: sd / Math.sqrt(n), mcse: sd / Math.sqrt(dg.ess), ess: dg.ess, rhat: dg.rhat,
      q025: quantile(sorted, 0.025), q25: quantile(sorted, 0.25), median: quantile(sorted, 0.5), q75: quantile(sorted, 0.75), q975: quantile(sorted, 0.975), n: n };
  }
  function summarise(run) {
    var mdl = run.model, nb = mdl.nb, T = mdl.trts.length, nK = run.nKeep, m = run.nChain, e, c, i, t, u;
    function betaChain(ci, ei) { var x = new Float64Array(nK), src = run.beta[ci]; for (var q = 0; q < nK; q++) x[q] = src[q * nb + ei]; return x; }
    var basic = []; for (e = 0; e < nb; e++) basic.push(column(mdl.basicNames[e], run.beta.map(function (_, ci) { return betaChain(ci, e); })));
    var sdCol = mdl.linearModel === "random" ? column("sd.d", run.sd) : null;
    // d[root, t] for every treatment and sample; relative effects of every pair; ranks
    var dch = []; for (c = 0; c < m; c++) { var arr = []; for (t = 0; t < T; t++) { var x = new Float64Array(nK); for (i = 0; i < nK; i++) { var v = 0; for (e = 0; e < nb; e++) v += mdl.B[t][e] * run.beta[c][i * nb + e]; x[i] = v; } arr.push(x); } dch.push(arr); }
    var rel = [];
    for (t = 0; t < T; t++) for (u = 0; u < T; u++) if (t !== u) rel.push(Object.assign(column("d." + mdl.trts[t] + "." + mdl.trts[u], dch.map(function (a) { var x = new Float64Array(nK); for (var q = 0; q < nK; q++) x[q] = a[u][q] - a[t][q]; return x; })), { t1: mdl.trts[t], t2: mdl.trts[u] }));
    // rank probabilities, rank 1 = largest value (gemtc's preferredDirection = 1); the other direction is the mirror image
    var counts = []; for (t = 0; t < T; t++) counts.push(new Float64Array(T));
    var idx = []; for (t = 0; t < T; t++) idx.push(t);
    for (c = 0; c < m; c++) for (i = 0; i < nK; i++) { var vals = dch[c].map(function (a) { return a[i]; }); idx.sort(function (p, q) { return vals[q] - vals[p] || p - q; }); for (t = 0; t < T; t++) counts[idx[t]][t]++; }
    var ranksHigh = counts.map(function (r) { return Array.prototype.map.call(r, function (v) { return v / (m * nK); }); });
    // covariance of the basic parameters
    var cov = []; for (e = 0; e < nb; e++) { cov.push([]); for (var f = 0; f < nb; f++) { var sxy = 0; for (c = 0; c < m; c++) for (i = 0; i < nK; i++) sxy += (run.beta[c][i * nb + e] - basic[e].mean) * (run.beta[c][i * nb + f] - basic[f].mean); cov[e].push(sxy / (m * nK - 1)); } }
    // deviance information
    var N = m * nK, Dbar = run.devSum / N, fitDev = 0, p = 0;
    mdl.studies.forEach(function (s) {
      if (s.type === "ab") for (var k = 0; k < s.K; k++) fitDev += armDeviance(mdl.likelihood, s.arms[k], run.fitted[p++] / N);
      else { var del = []; for (var k2 = 0; k2 < s.K - 1; k2++) del.push(run.fitted[p++] / N); fitDev += reDeviance(s, del); }
    });
    return { model: mdl, run: { nChain: m, nAdapt: run.nAdapt, nIter: run.nIter, thin: run.thin, seed: run.seed, kept: N }, basic: basic, sd: sdCol, relative: rel, ranksHigh: ranksHigh, cov: cov,
      dic: { Dbar: Dbar, pD: Dbar - fitDev, DIC: 2 * Dbar - fitDev, dataPoints: mdl.nPoints }, samples: { d: dch, sd: run.sd, beta: run.beta } };
  }
  // The preferred direction as "high" (larger is better) or "low". Not given (undefined, null): "high", gemtc's default.
  // Read as given by either panel of the page or by gemtc: low / lower / negative / -1, high / higher / positive / 1.
  // Anything else is refused: it used to be read as "high", which returned the mirror-image ranking without a word.
  function direction(d) {
    if (d === undefined || d === null) return "high";
    var t = typeof d === "number" || typeof d === "string" ? String(d).trim().toLowerCase() : null;
    if (t === "low" || t === "lower" || t === "negative" || t === "-1") return "low";
    if (t === "high" || t === "higher" || t === "positive" || t === "1" || t === "+1") return "high";
    throw new Error('Ranking direction not recognised: use "low" (lower values are better) or "high" (higher values are better).');
  }
  // rank probabilities and SUCRA for a preferred direction: "high" (larger is better) or "low"
  function ranking(res, dir) {
    dir = direction(dir);
    var T = res.model.trts.length, probs = res.ranksHigh.map(function (r) { return dir === "low" ? r.slice().reverse() : r.slice(); });
    return res.model.trts.map(function (t, i) { var cum = 0, s = 0; for (var k = 0; k < T - 1; k++) { cum += probs[i][k]; s += cum; } return { treatment: t, probs: probs[i], sucra: T > 1 ? s / (T - 1) : NaN, pBest: probs[i][0] }; });
  }

  api.makeRng = makeRng; api.model = model; api.logPosterior = logPosterior; api.makeChain = makeChain; api.start = start; api.advance = advance; api.summarise = summarise; api.run = runSync;
  api.ranking = ranking; api.direction = direction; api.diagnostics = diagnostics; api._chol = chol; api._quantile = quantile;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmBnmaMcmc = api;
})(typeof window !== "undefined" ? window : globalThis);
