/* shared/beta-binomial-ma.js - common-rho beta-binomial meta-analysis of odds ratios for rare events.
 *
 * Model (Kuss 2015, Stat Med 34:1097-1116; the "BBST" model of Felsch et al. 2022, BMC Med Res Methodol 22:319;
 * Bakbergenuly & Kulinskaya 2017, Stat Med 36:1715-1734): each arm j of study i
 *
 *     y_ij ~ BetaBinomial(n_ij, mu_j, rho),   logit(mu_j) = b0 + b1 * x_j   (x = 1 treatment, 0 control)
 *
 * with alpha = mu (1 - rho) / rho, beta = (1 - mu)(1 - rho) / rho, so Var(y) = n mu (1 - mu)(1 + (n - 1) rho).
 * One rho is shared by both arms; b1 is the summary log odds ratio. Arms enter as independent observations (no
 * study effect), so studies with zero events in both arms ("double-zero") contribute to the likelihood and are
 * NOT dropped. This is the model fitted by aod::betabin(cbind(y, n - y) ~ trt, ~ 1) and by
 * glmmTMB(cbind(y, n - y) ~ trt, family = betabinomial).
 *
 * Likelihood. With gamma = rho / (1 - rho) >= 0 the beta-binomial probability is written as finite products
 * (no gamma functions, exact at the binomial boundary gamma = 0):
 *     log P(y) = log C(n, y) + sum_{k<y} log(mu + k gamma) + sum_{k<n-y} log(1 - mu + k gamma)
 *                - sum_{k<n} log(1 + k gamma).
 * Maximum likelihood over (b0, b1, gamma >= 0) by projected, damped Newton with analytic first and second
 * derivatives, started from several values of rho (a coarse grid) so a local maximum is not mistaken for the
 * global one; rho = 0 (binomial) is an admissible boundary value and is reported as such.
 * Inference on b1: Wald CI from the inverse observed information (at the rho = 0 boundary, from the (b0, b1)
 * block) and a profile-likelihood CI (likelihood ratio, chi-square 1 df), with b0 and rho re-maximised at each
 * b1. A profile bound that does not close within |b1 - b1_hat| <= 30 is reported as open (infinite).
 *
 * Refusals (ok: false with a reason): non-integer, negative or non-finite counts; events > n; n < 1; fewer than
 * 2 studies; no events in any arm; zero events in every treatment arm or every control arm, or events in every
 * participant of every treatment (or control) arm (the log OR then has no finite MLE); rho at its upper bound.
 *
 * Input rows: { label, events_T, n_T, events_C, n_C }.
 */
(function (global) {
  "use strict";

  var Z975 = 1.959963984540054;            // qnorm(0.975)
  var CHI1_95 = 3.841458820694124;          // qchisq(0.95, 1)
  var GAMMA_MAX = 1e6;                      // rho = 1 - 1e-6: treated as the upper boundary
  var MAX_COUNT = 1e7;                      // largest arm accepted
  var PROFILE_SPAN = 30;                    // profile search limit on |b1 - b1_hat|
  var START_RHO = [0, 1e-4, 1e-3, 0.01, 0.05, 0.2, 0.5];

  function expit(x) { return x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)); }

  function softplus(x) { return x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)); }

  function lchoose(n, y) {
    var m = Math.min(y, n - y), s = 0;
    for (var i = 1; i <= m; i++) s += Math.log((n - m + i) / i);
    return s;
  }

  function isCount(v) { return typeof v === "number" && isFinite(v) && Math.floor(v) === v && v >= 0; }

  // Validate and turn study rows into arms. Returns { ok, arms, studies, ... } or { ok: false, error }.
  function prepare(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: "No studies were given." };
    var arms = [], studies = [], dz = [], totT = 0, nT = 0, totC = 0, nC = 0;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], lab = (r.label != null && String(r.label) !== "") ? String(r.label) : "Study " + (i + 1);
      var v = [r.events_T, r.n_T, r.events_C, r.n_C], names = ["events_T", "n_T", "events_C", "n_C"];
      for (var j = 0; j < 4; j++) {
        if (typeof v[j] !== "number" || !isFinite(v[j])) return { ok: false, error: lab + ": " + names[j] + " is not a number." };
        if (v[j] < 0) return { ok: false, error: lab + ": " + names[j] + " is negative (" + v[j] + ")." };
        if (v[j] > MAX_COUNT) return { ok: false, error: lab + ": " + names[j] + " = " + v[j] + " is larger than 10,000,000, the largest arm this page fits." };
        if (!isCount(v[j])) return { ok: false, error: lab + ": " + names[j] + " = " + v[j] + " is not a whole number; the beta-binomial likelihood is defined for counts only." };
      }
      if (v[1] < 1 || v[3] < 1) return { ok: false, error: lab + ": each arm needs at least one participant." };
      if (v[0] > v[1]) return { ok: false, error: lab + ": events_T (" + v[0] + ") exceed n_T (" + v[1] + ")." };
      if (v[2] > v[3]) return { ok: false, error: lab + ": events_C (" + v[2] + ") exceed n_C (" + v[3] + ")." };
      arms.push({ y: v[0], n: v[1], x: 1, c: lchoose(v[1], v[0]) });
      arms.push({ y: v[2], n: v[3], x: 0, c: lchoose(v[3], v[2]) });
      studies.push(lab);
      if (v[0] === 0 && v[2] === 0) dz.push(lab);
      totT += v[0]; nT += v[1]; totC += v[2]; nC += v[3];
    }
    if (rows.length < 2) return { ok: false, error: "At least 2 studies are needed: with one study the overdispersion rho is not identified." };
    if (totT + totC === 0) return { ok: false, error: "No events in any arm of any study: the data carry no information on the odds ratio." };
    if (totT === 0) return { ok: false, error: "Zero events in every treatment arm: the maximum-likelihood log odds ratio is minus infinity (separation); no finite estimate exists." };
    if (totC === 0) return { ok: false, error: "Zero events in every control arm: the maximum-likelihood log odds ratio is plus infinity (separation); no finite estimate exists." };
    if (totT === nT) return { ok: false, error: "Every treatment participant had the event: the maximum-likelihood log odds ratio is plus infinity (separation)." };
    if (totC === nC) return { ok: false, error: "Every control participant had the event: the maximum-likelihood log odds ratio is minus infinity (separation)." };
    return { ok: true, arms: arms, studies: studies, k: rows.length, doubleZero: dz,
             totals: { events_T: totT, n_T: nT, events_C: totC, n_C: nC } };
  }

  // log Gamma, digamma and trigamma for z > 0: recurrence up to z >= 10, then the asymptotic (Stirling) series,
  // truncated where the next term is below 1e-17 relative at z = 10.
  var HALF_LOG_2PI = 0.9189385332046728;
  function lgam(z) {
    var s = 0;
    while (z < 10) { s -= Math.log(z); z += 1; }
    var r = 1 / z, r2 = r * r;
    return s + (z - 0.5) * Math.log(z) - z + HALF_LOG_2PI +
      r * (1 / 12 - r2 * (1 / 360 - r2 * (1 / 1260 - r2 * (1 / 1680 - r2 * (1 / 1188 - r2 * (691 / 360360 - r2 / 156))))));
  }
  function digam(z) {
    var s = 0;
    while (z < 10) { s -= 1 / z; z += 1; }
    var r2 = 1 / (z * z);
    return s + Math.log(z) - 0.5 / z -
      r2 * (1 / 12 - r2 * (1 / 120 - r2 * (1 / 252 - r2 * (1 / 240 - r2 * (1 / 132 - r2 * (691 / 32760 - r2 / 12))))));
  }
  function trigam(z) {
    var s = 0;
    while (z < 10) { s += 1 / (z * z); z += 1; }
    var r = 1 / z, r2 = r * r;
    return s + r + 0.5 * r2 + r * r2 * (1 / 6 - r2 * (1 / 30 - r2 * (1 / 42 - r2 * (1 / 30 - r2 * (5 / 66 - r2 * (691 / 2730 - r2 * 7 / 6))))));
  }

  // N_j(m) = sum_{k<m} (k / m)^j by Faulhaber's formula, j = 0 ... SERIES + 2 (kept per m: the arms do not change
  // during a fit). Used only for m > 64, where 24 Bernoulli terms are far beyond double precision.
  var SERIES = 62, BERN = [1, -1 / 2, 1 / 6, 0, -1 / 30, 0, 1 / 42, 0, -1 / 30, 0, 5 / 66, 0, -691 / 2730, 0, 7 / 6, 0, -3617 / 510, 0,
    43867 / 798, 0, -174611 / 330, 0, 854513 / 138, 0, -236364091 / 2730];
  var POWER_SUMS = new Map();
  function powerSums(m) {
    var N = POWER_SUMS.get(m);
    if (N) return N;
    N = [];
    for (var j = 0; j <= SERIES + 2; j++) {
      var t = 1, s = 1;                                    // t = C(j + 1, i) / m^i
      for (var i = 1; i <= j && i < BERN.length; i++) { t *= (j + 2 - i) / (i * m); s += t * BERN[i]; }
      N.push(m * s / (j + 1));
    }
    if (POWER_SUMS.size > 2000) POWER_SUMS.clear();
    POWER_SUMS.set(m, N);
    return N;
  }

  // T(a, g, m) = sum_{k<m} log(a + k g) and its derivatives:
  // [T, sum 1/u, sum k/u, -sum 1/u^2, -sum k/u^2, -sum k^2/u^2] with u = a + k g.
  // Long sums with a / g <= 2 m use the closed forms through log Gamma / digamma / trigamma at z = a / g
  // (no catastrophic cancellation in that range); long near-binomial ones (a / g > 2 m, so x = m g / a < 1/2) use the
  // power series of 1 / (1 + x k / m) and its relatives, whose sums over k are the N_j above; short sums are direct.
  // Every form costs the same whatever m is: a trial of 10,000 patients must not freeze the page.
  // loga is log(a), supplied by the caller so the k = 0 term is accurate when a is tiny.
  function sumTerms(a, loga, g, m) {
    if (m <= 0) return [0, 0, 0, 0, 0, 0];
    if (m > 64 && g > 0 && a <= 2 * m * g) {
      var z = a / g, s1 = (digam(z + m) - digam(z)) / g, s2 = (trigam(z) - trigam(z + m)) / (g * g);
      var T = m * Math.log(g) + lgam(z + m) - lgam(z);
      return [T, s1, (m - a * s1) / g, -s2, -(s1 - a * s2) / g, -(m - 2 * a * s1 + a * a * s2) / (g * g)];
    }
    if (m > 64) {
      var N = powerSums(m), x = m * g / a, p = 1, A0 = 0, A1 = 0, B0 = 0, B1 = 0, B2 = 0, L = 0;
      for (var j = 0; j <= SERIES; j++) {                  // p = (-x)^j
        A0 += p * N[j]; A1 += p * N[j + 1];
        B0 += (j + 1) * p * N[j]; B1 += (j + 1) * p * N[j + 1]; B2 += (j + 1) * p * N[j + 2];
        L += p * x * N[j + 1] / (j + 1);
        p *= -x;
        if (Math.abs(p) * (j + 2) < 1e-18) break;
      }
      return [m * loga + L, A0 / a, m * A1 / a, -B0 / (a * a), -m * B1 / (a * a), -m * m * B2 / (a * a)];
    }
    var t = loga, sa = 1 / a, sg = 0, saa = -1 / (a * a), sag = 0, sgg = 0, u, iu;
    for (var k = 1; k < m; k++) {
      u = a + k * g; iu = 1 / u;
      t += Math.log(u); sa += iu; sg += k * iu; saa -= iu * iu; sag -= k * iu * iu; sgg -= k * k * iu * iu;
    }
    return [t, sa, sg, saa, sag, sgg];
  }

  // Log-likelihood with gradient and Hessian in (b0, b1, gamma).
  function evalAll(arms, b0, b1, g) {
    var ll = 0, G = [0, 0, 0], H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (var a = 0; a < arms.length; a++) {
      var A = arms[a], eta = b0 + b1 * A.x, mu = expit(eta), nu = expit(-eta);
      var P = sumTerms(mu, -softplus(-eta), g, A.y);
      var Q = sumTerms(nu, -softplus(eta), g, A.n - A.y);
      var R = sumTerms(1, 0, g, A.n);
      var s = A.c + P[0] + Q[0] - R[0];
      var dmu = P[1] - Q[1], dg = P[2] + Q[2] - R[2];
      var dmumu = P[3] + Q[3], dmug = P[4] - Q[4], dgg = P[5] + Q[5] - R[5];
      ll += s;
      var m1 = mu * nu, m2 = mu * nu * (nu - mu);
      var de = dmu * m1, dee = dmumu * m1 * m1 + dmu * m2, deg = dmug * m1, x = A.x;
      G[0] += de; G[1] += de * x; G[2] += dg;
      H[0][0] += dee; H[0][1] += dee * x; H[1][1] += dee * x * x;
      H[0][2] += deg; H[1][2] += deg * x; H[2][2] += dgg;
    }
    H[1][0] = H[0][1]; H[2][0] = H[0][2]; H[2][1] = H[1][2];
    return { ll: ll, grad: G, hess: H };
  }

  function loglik(arms, b0, b1, g) { return evalAll(arms, b0, b1, g).ll; }

  // Solve M d = r for symmetric positive-definite M by Cholesky; null if not PD.
  function cholSolve(M, r) {
    var n = r.length, L = [], i, j, k, s;
    for (i = 0; i < n; i++) { L.push(new Array(n).fill(0)); }
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) {
      s = M[i][j];
      for (k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (!(s > 0)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    var z = new Array(n);
    for (i = 0; i < n; i++) { s = r[i]; for (k = 0; k < i; k++) s -= L[i][k] * z[k]; z[i] = s / L[i][i]; }
    var d = new Array(n);
    for (i = n - 1; i >= 0; i--) { s = z[i]; for (k = i + 1; k < n; k++) s -= L[k][i] * d[k]; d[i] = s / L[i][i]; }
    return d;
  }

  function invert(M) {
    var n = M.length, out = [];
    for (var j = 0; j < n; j++) {
      var e = new Array(n).fill(0); e[j] = 1;
      var col = cholSolve(M, e);
      if (!col) return null;
      out.push(col);
    }
    return out; // symmetric
  }

  // Maximise the log-likelihood over the free parameters (mask) from p0 by projected damped Newton.
  // p = [b0, b1, gamma]; gamma >= 0.
  function maximise(arms, p0, free) {
    var p = p0.slice(), e = evalAll(arms, p[0], p[1], p[2]), it, lam = 0;
    if (!isFinite(e.ll)) return null;
    for (it = 0; it < 500; it++) {
      var F = [];
      for (var i = 0; i < 3; i++) if (free[i]) F.push(i);
      // active bound at gamma = 0
      if (free[2] && p[2] === 0 && e.grad[2] <= 0) F = F.filter(function (j) { return j !== 2; });
      if (F.length === 0) break;
      var gF = F.map(function (j) { return e.grad[j]; });
      var gmax = 0;
      for (i = 0; i < F.length; i++) gmax = Math.max(gmax, Math.abs(gF[i]) * (F[i] === 2 ? Math.max(1e-3, p[2]) : 1));
      if (gmax < 1e-11) break;
      var M = F.map(function (r) { return F.map(function (c) { return -e.hess[r][c]; }); });
      var d = null; lam = 0;
      for (var tries = 0; tries < 60 && !d; tries++) {
        var Ml = M.map(function (row, r) { return row.map(function (v, c) { return r === c ? v + lam * (1 + Math.abs(M[r][r])) : v; }); });
        d = cholSolve(Ml, gF);
        if (!d) lam = lam === 0 ? 1e-8 : lam * 10;
      }
      if (!d) return null;
      // A Newton step that would take gamma below 0: move gamma to the bound (keeping b) when that does not lower
      // the likelihood, and re-solve with gamma held at 0 on the next pass (projected Newton with an active set).
      // Backtracking along the unprojected direction instead shrinks the step to nothing before b converges.
      var gi = F.indexOf(2);
      if (gi >= 0 && p[2] > 0 && p[2] + d[gi] <= 0) {
        var e0 = evalAll(arms, p[0], p[1], 0);
        if (isFinite(e0.ll) && e0.ll >= e.ll - 1e-12 * Math.max(1, Math.abs(e.ll))) { p = [p[0], p[1], 0]; e = e0; continue; }
      }
      var t = 1, improved = false, q, e2;
      // Predicted gain of the full Newton step. Once it is below the rounding noise of the log-likelihood sum, a
      // line search on ll can no longer tell better from worse: take the (undamped) Newton step as it is.
      var pred = 0;
      for (i = 0; i < F.length; i++) pred += 0.5 * gF[i] * d[i];
      var inNoise = lam === 0 && pred < 1e-11 * Math.max(1, Math.abs(e.ll));
      for (var bt = 0; bt < 60; bt++) {
        q = p.slice();
        for (i = 0; i < F.length; i++) q[F[i]] += t * d[i];
        if (q[2] < 0) q[2] = 0;
        if (q[2] > GAMMA_MAX * 10) q[2] = GAMMA_MAX * 10;
        e2 = evalAll(arms, q[0], q[1], q[2]);
        if (isFinite(e2.ll) && (e2.ll >= e.ll - 1e-15 * Math.abs(e.ll) || (inNoise && t === 1 && e2.ll >= e.ll - 1e-10 * Math.max(1, Math.abs(e.ll))))) { improved = true; break; }
        t /= 2;
      }
      if (!improved) break;
      var change = e2.ll - e.ll;
      var stepSize = 0;
      for (i = 0; i < 3; i++) stepSize = Math.max(stepSize, Math.abs(q[i] - p[i]));
      p = q; e = e2;
      if (change < 1e-14 && stepSize < 1e-12) break;
    }
    return { p: p, e: e };
  }

  function rhoOf(g) { return g / (1 + g); }
  function gammaOf(rho) { return rho / (1 - rho); }

  // Global fit over (b0, b1, gamma) from several starting rho values; also the rho = 0 (binomial) fit.
  function fitFree(arms, fixB1) {
    var tT = 0, nT = 0, tC = 0, nC = 0;
    arms.forEach(function (a) { if (a.x) { tT += a.y; nT += a.n; } else { tC += a.y; nC += a.n; } });
    var pC = (tC + 0.5) / (nC + 1), pT = (tT + 0.5) / (nT + 1);
    var b0s = Math.log(pC / (1 - pC)), b1s = fixB1 != null ? fixB1 : Math.log(pT / (1 - pT)) - b0s;
    var free = [true, fixB1 == null, true], best = null;
    for (var s = 0; s < START_RHO.length; s++) {
      var r = maximise(arms, [b0s, b1s, gammaOf(START_RHO[s])], free);
      if (r && (!best || r.e.ll > best.e.ll)) best = r;
    }
    return best;
  }

  // Profile log-likelihood at fixed b1: maximise over b0, gamma >= 0, warm-started.
  function profileAt(arms, b1, warm) {
    var cands = [];
    if (warm) cands.push(maximise(arms, [warm[0], b1, warm[2]], [true, false, true]));
    cands.push(maximise(arms, [warm ? warm[0] : 0, b1, 0], [true, false, true]));
    var best = null;
    cands.forEach(function (r) { if (r && (!best || r.e.ll > best.e.ll)) best = r; });
    // The likelihood at a fixed b1 can have several maxima in (b0, gamma), so a warm start alone is not enough.
    var g = fitFree(arms, b1);
    if (g && (!best || g.e.ll > best.e.ll)) best = g;
    return best;
  }

  function profileBound(arms, fit, dir, target) {
    var b1hat = fit.p[1], warm = fit.p, h = Math.max(0.05, fit.se_b1 || 0.25), lo = b1hat, loR = fit, hi = null, hiR = null;
    // bracket: walk outward until the profile drops below the target
    var dist = h;
    while (true) {
      var b = b1hat + dir * Math.min(dist, PROFILE_SPAN);
      var r = profileAt(arms, b, warm);
      if (!r) return { value: NaN, open: false, failed: true };
      if (r.e.ll < target) { hi = b; hiR = r; break; }
      lo = b; loR = r; warm = r.p;
      if (dist >= PROFILE_SPAN) return { value: dir * Infinity, open: true };
      dist *= 2;
    }
    // Illinois (modified regula falsi) on the bracket [lo (above target), hi (below target)]
    var flo = loR.e.ll - target, fhi = hiR.e.ll - target, side = 0, x = lo;
    for (var it = 0; it < 200 && Math.abs(hi - lo) > 1e-10; it++) {
      x = (lo * fhi - hi * flo) / (fhi - flo);
      if (!(x > Math.min(lo, hi) && x < Math.max(lo, hi))) x = 0.5 * (lo + hi);
      var res = profileAt(arms, x, loR.p), fx = res.e.ll - target;
      if (Math.abs(fx) < 1e-12) { lo = hi = x; break; }
      if (fx > 0) { lo = x; flo = fx; loR = res; if (side === 1) fhi /= 2; side = 1; }
      else { hi = x; fhi = fx; hiR = res; if (side === -1) flo /= 2; side = -1; }
    }
    return { value: Math.abs(hi - lo) <= 1e-10 ? 0.5 * (lo + hi) : x, open: false };
  }

  function fit(rows, opts) {
    opts = opts || {};
    var prep = prepare(rows);
    if (!prep.ok) return prep;
    var arms = prep.arms;
    var best = fitFree(arms, null);
    if (!best || !isFinite(best.e.ll)) return { ok: false, error: "The likelihood could not be maximised for these data." };
    var p = best.p;
    if (p[2] >= GAMMA_MAX) return { ok: false, error: "The overdispersion rho is at its upper bound (rho -> 1: every arm is all-or-none); the model is not estimable for these data." };
    var boundary = p[2] === 0;
    var e = evalAll(arms, p[0], p[1], p[2]);
    var M = boundary ? [[-e.hess[0][0], -e.hess[0][1]], [-e.hess[1][0], -e.hess[1][1]]]
                     : e.hess.map(function (r) { return r.map(function (v) { return -v; }); });
    var V = invert(M);
    if (!V) return { ok: false, error: "The observed information is singular at the maximum: standard errors are not available for these data." };
    var se_b1 = Math.sqrt(V[1][1]), se_b0 = Math.sqrt(V[0][0]);
    var se_rho = boundary ? null : Math.sqrt(V[2][2]) / Math.pow(1 + p[2], 2);
    var out = {
      ok: true, model: "beta-binomial (common rho)", k: prep.k, n_arms: arms.length,
      double_zero: prep.doubleZero.length, double_zero_labels: prep.doubleZero, studies: prep.studies,
      b0: p[0], se_b0: se_b0, theta: p[1], se_theta: se_b1, rho: rhoOf(p[2]), se_rho: se_rho, gamma: p[2],
      boundary: boundary, loglik: e.ll, grad: e.grad.slice(),
      OR: Math.exp(p[1]), wald: { lo: p[1] - Z975 * se_b1, hi: p[1] + Z975 * se_b1 },
      z: p[1] / se_b1
    };
    out.wald.OR_lo = Math.exp(out.wald.lo); out.wald.OR_hi = Math.exp(out.wald.hi);
    out.p_wald = 2 * normSf(Math.abs(out.z));
    if (opts.profile !== false) {
      var f = { p: p, se_b1: se_b1, e: e };   // e: the bracket starts at the MLE, whose likelihood the root search reads (Codex #789)
      var target = e.ll - CHI1_95 / 2;
      var lo = profileBound(arms, f, -1, target), hi = profileBound(arms, f, +1, target);
      var r0 = profileAt(arms, 0, p);
      var lr = Math.max(0, 2 * (e.ll - r0.e.ll));
      out.profile = { lo: lo.value, hi: hi.value, lo_open: !!lo.open, hi_open: !!hi.open,
                      OR_lo: Math.exp(lo.value), OR_hi: Math.exp(hi.value),
                      failed: !!(lo.failed || hi.failed), lr0: lr, p_lr: chi1Sf(lr) };
    }
    // binomial (rho = 0) contrast: same mean model without overdispersion
    var bin = maximise(arms, [p[0], p[1], 0], [true, true, false]);
    if (bin) {
      var eb = evalAll(arms, bin.p[0], bin.p[1], 0), Vb = invert([[-eb.hess[0][0], -eb.hess[0][1]], [-eb.hess[1][0], -eb.hess[1][1]]]);
      if (Vb) {
        var sb = Math.sqrt(Vb[1][1]);
        out.binomial = { theta: bin.p[1], se_theta: sb, OR: Math.exp(bin.p[1]), OR_lo: Math.exp(bin.p[1] - Z975 * sb), OR_hi: Math.exp(bin.p[1] + Z975 * sb), loglik: eb.ll };
      }
    }
    return out;
  }

  // Standard normal upper tail (Abramowitz-Stegun 7.1.26 is too crude; use erfc via continued fraction / series).
  function normSf(z) { return 0.5 * erfc(z / Math.SQRT2); }
  function chi1Sf(x) { return x <= 0 ? 1 : erfc(Math.sqrt(x / 2)); }
  function erfc(x) {
    if (x < 0) return 2 - erfc(-x);
    if (x < 0.5) { // series for erf
      var s = 0, term = x, n = 0;
      while (Math.abs(term) > 1e-17 * Math.abs(s) || n === 0) { s += term / (2 * n + 1); n++; term *= -x * x / n; if (n > 200) break; }
      return 1 - 2 / Math.sqrt(Math.PI) * s;
    }
    // Lentz continued fraction for erfc
    var tiny = 1e-300, f = x, C = x, D = 0, i;
    for (i = 1; i < 500; i++) {
      var an = i / 2;
      D = x + an * D; D = D === 0 ? tiny : D; C = x + an / C; C = C === 0 ? tiny : C;
      D = 1 / D; var del = C * D; f *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return Math.exp(-x * x) / Math.sqrt(Math.PI) / f;
  }

  // R script that reproduces the fit with aod and glmmTMB (for "Verify in R").
  function rScript(rows) {
    var yT = [], nT = [], yC = [], nC = [];
    rows.forEach(function (r) { yT.push(r.events_T); nT.push(r.n_T); yC.push(r.events_C); nC.push(r.n_C); });
    return [
      "# Beta-binomial (common rho) meta-analysis: verify in R",
      "d <- data.frame(y = c(" + yT.join(", ") + ", " + yC.join(", ") + "),",
      "                n = c(" + nT.join(", ") + ", " + nC.join(", ") + "),",
      "                trt = rep(c(1, 0), each = " + rows.length + "))",
      "library(aod)      # phi = rho",
      "f1 <- betabin(cbind(y, n - y) ~ trt, ~ 1, data = d); summary(f1)",
      "library(glmmTMB)  # rho = 1 / (1 + sigma)",
      "f2 <- glmmTMB(cbind(y, n - y) ~ trt, family = betabinomial, data = d); summary(f2)",
      "1 / (1 + sigma(f2))",
      "confint(f2, parm = \"trt\", method = \"profile\")"
    ].join("\n");
  }

  // Text input. Every non-comment row must be "label, events_T, n_T, events_C, n_C". The first row is read as column
  // headers only when its four count fields are words; a row of missing-value tokens (NA, NaN, null, ., -, empty) is
  // data and is refused by line, never skipped (Codex #789). Numbers pass through unchanged so fit() refuses a
  // non-integer, negative or impossible count with its own reason.
  var MISSING = /^(|na|n\/a|nan|null|none|missing|\.|-)$/i;
  // What a count column's header looks like (events_T, n1, total, cases, ai, n1i, ...). Anything else in a count field
  // of the first row (Inf, N.A., unknown, ...) is a bad value, refused by line.
  var HEADER = /event|case|death|total|size|count|number|resp|success|sample|^[nrxye]([ _.]?([tcie\d]|trt|ctl|ctrl|treat|control|exp)\w*)?$|^[abcd]i?$|^n\d?i?$/i;
  function parseText(text) {
    var rows = [], errors = [], header = null, seenData = false, lines = String(text || "").split(/\r\n|\r|\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line.charAt(0) === "#") continue;
      var parts = line.split(/\s*,\s*/), where = "line " + (i + 1);
      if (!seenData && parts.length === 5 && parts.slice(1).every(function (s) { return HEADER.test(s) && !MISSING.test(s); })) {
        seenData = true; header = parts;
        // The heading is read, not skipped: counts are taken by position (events_T, n_T, events_C, n_C), so headings that name the
        // control before the treatment, or a total before the events, were assigned to the wrong arms with no error.
        var role = function (s) { var t = String(s).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/[^a-z]+/g, " ").trim(), arm = /(^| )(c|ctrl|control|placebo|comparator|usual care)( |$)/.test(t) ? "C" : /(^| )(t|trt|treat|treated|treatment|experimental|intervention|active|drug)( |$)/.test(t) ? "T" : "", kind = /(^| )(n|total|size|sample|participants|randomi[sz]ed|patients)( |$)/.test(t) ? "n" : /(^| )(e|ev|events?|cases|deaths|responders?|successes)( |$)/.test(t) ? "e" : ""; return { arm: arm, kind: kind }; };
        var want = [["e", "T"], ["n", "T"], ["e", "C"], ["n", "C"]];
        // a, b, c, d (or tp, fp, fn, tn) name the four cells of a 2x2 table: the second and fourth are non-events, not group sizes.
        if (/^(a|b|c|d)i?$/i.test(parts[1]) && /^(a|b|c|d)i?$/i.test(parts[2]) && parts.slice(1).map(function (s) { return s.toLowerCase().charAt(0); }).join("") === "abcd") { errors.push("line " + (i + 1) + ": the headings a, b, c, d name the cells of a 2x2 table, but this page reads events and the group size for each arm. Give events_T, n_T, events_C, n_C (n_T = a + b, n_C = c + d)."); continue; }
        for (var hj = 1; hj < 5; hj++) {
          var rr = role(parts[hj]), w = want[hj - 1];
          if ((rr.arm && rr.arm !== w[1]) || (rr.kind && rr.kind !== w[0])) { errors.push("line " + (i + 1) + ": the heading \"" + parts[hj] + "\" is in column " + (hj + 1) + ", where this page reads " + (w[0] === "e" ? "events" : "the group size") + " of the " + (w[1] === "T" ? "treatment" : "control") + " arm. The order must be label, events_T, n_T, events_C, n_C; reorder the columns."); break; }
        }
        continue;
      }
      seenData = true;
      if (parts.length !== 5) { errors.push(where + ": expected 5 comma-separated fields (label, events_T, n_T, events_C, n_C), found " + parts.length); continue; }
      var c = parts.slice(1).map(function (s) { return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s) ? Number(s) : NaN; });
      if (c.some(function (v) { return !isFinite(v); })) { errors.push(where + ": the four counts must be numbers (got " + parts.slice(1).join(", ") + ")"); continue; }
      rows.push({ label: parts[0], events_T: c[0], n_T: c[1], events_C: c[2], n_C: c[3] });
    }
    return { rows: rows, errors: errors, header: header };
  }

  var api = { fit: fit, parseText: parseText, prepare: prepare, loglik: loglik, evalAll: evalAll, profileAt: profileAt, rScript: rScript, _sumTerms: sumTerms,
              _erfc: erfc, CHI1_95: CHI1_95 };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmBetaBinomialMA = api;
})(typeof window !== "undefined" ? window : globalThis);
