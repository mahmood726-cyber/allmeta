/* shared/recurrent-events-ma.js - meta-analysis of recurrent-event counts (repeated hospitalisations, exacerbations,
 * infections, disease episodes) from aggregate data: events and person-time per arm.
 *
 * Methods
 *   Per study: log incidence rate ratio y = log(eT/tT) - log(eC/tC) (treatment vs control). 0.5 is added to both
 *   counts only when one arm has zero events (metafor escalc add = 1/2, to = "only0"); a study with zero events in
 *   both arms carries no information on the ratio and is dropped and named (escalc drop00 = TRUE).
 *   Two variances for y:
 *     Poisson           v_P  = 1/eT + 1/eC                       (Cochrane Handbook v6.5, 6.7.1; escalc "IRR")
 *     negative binomial v_NB = 1/eT + phi/nT + 1/eC + phi/nC     (per-patient variance mu + phi*mu^2; Keene et al.
 *                       2007 Pharm Stat 6:89-97; Zhu & Lakkis 2014 Stat Med 33:376-387, per group (1/mu+k)/n)
 *     or, when a study reports a rate ratio with 95% CI from a negative-binomial model, y = log(rr) and
 *     v = ((log hi - log lo) / (2 * 1.959964))^2.
 *   Why v_P is too small for recurrent events: the Poisson variance assumes every event is independent. When the
 *   same patients account for many events (frail patients are readmitted again and again), the count's variance
 *   is mu + phi*mu^2, not mu, so the information is closer to the number of PATIENTS than to the number of EVENTS.
 *   v_NB adds that patient-level term back; with unequal follow-up the exact term is phi*sum(t_i^2)/T^2 >= phi/n,
 *   so v_NB is still a lower bound.
 *   Two-stage pooling: REML tau^2 by metafor's Fisher scoring (Hedges start, threshold 1e-5, step halving, the
 *   ll0 check), Wald CI, and a prediction interval mu +/- qt(.975, k-1) * sqrt(tau^2 + se^2) (undefined for k < 2).
 *   One-stage Poisson-normal GLMM conditional on the study totals (metafor rma.glmm measure "IRR", model "CM.EL";
 *   Stijnen, Hamza & Ozdemir 2010 Stat Med 29:3046-3067; Bagos & Nikolopoulos 2009 Int J Biostat 5(1):21):
 *     eT | eT + eC ~ Binomial(eT + eC, p_i), logit p_i = theta_i + log(tT/tC), theta_i ~ N(mu, tau^2),
 *   maximum likelihood with the integral over theta_i by 40-point adaptive Gauss-Hermite quadrature (exact to
 *   rounding for these log-concave integrands), profile over tau (grid then golden section) with Newton steps for mu.
 *   Like every Poisson model it ignores within-patient clustering: its SE is a Poisson SE.
 *
 * Rows: { label, eT, tT, nT, eC, tC, nC, phi, rr, lo, hi } (nT, nC, phi, rr, lo, hi may be null).
 */
(function (global) {
  "use strict";

  var Z975 = 1.959963984540054;
  var REML_THRESHOLD = 1e-5, REML_MAXITER = 100, LL0_TOL = Math.pow(2.220446049250313e-16, 0.25);
  var GH_N = 40;

  // ---------- special functions ----------
  // log Gamma: Lanczos approximation, g = 607/128, 15 terms (Godfrey), relative error ~1e-15.
  var LG = [0.99999999999999709182, 57.156235665862923517, -59.597960355475491248, 14.136097974741747174,
    -0.49191381609762019978, 0.33994649984811888699e-4, 0.46523628927048575665e-4, -0.98374475304879564677e-4,
    0.15808870322491248884e-3, -0.21026444172410488319e-3, 0.21743961811521264320e-3, -0.16431810653676389022e-3,
    0.84418223983852743293e-4, -0.26190838401581408670e-4, 0.36899182659531622704e-5];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    if (x === 1 || x === 2) return 0;
    x -= 1; var a = LG[0], t = x + 607 / 128 + 0.5;
    for (var i = 1; i < 15; i++) a += LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // log n! for whole n: cumulative sum of logs (exact to rounding) below 1000, lgamma above.
  var LF = [0];
  function lfact(n) {
    if (n < 1000) { while (LF.length <= n) LF.push(LF[LF.length - 1] + Math.log(LF.length)); return LF[n]; }
    return lgamma(n + 1);
  }  function betacf(a, b, x) {
    var MAXIT = 500, EPS = 1e-16, FPMIN = 1e-300;
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; var h = d;
    for (var m = 1; m <= MAXIT; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  }
  function ibeta(a, b, x) {        // regularised incomplete beta I_x(a, b)
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function pt(t, df) {             // P(T <= t)
    var x = df / (df + t * t), tail = 0.5 * ibeta(df / 2, 0.5, x);
    return t > 0 ? 1 - tail : tail;
  }
  function qt(p, df) {
    if (!(df > 0) || !(p > 0 && p < 1)) return NaN;
    if (df === 1) return Math.tan(Math.PI * (p - 0.5));
    if (df === 2) { var a = 2 * p - 1; return a * Math.sqrt(2 / (1 - a * a)); }
    var lo = -1e4, hi = 1e4;
    for (var i = 0; i < 300; i++) { var mid = 0.5 * (lo + hi); if (pt(mid, df) < p) lo = mid; else hi = mid; if (hi - lo < 1e-14 * Math.max(1, Math.abs(mid))) break; }
    return 0.5 * (lo + hi);
  }
  function plogis(e) { return e >= 0 ? 1 / (1 + Math.exp(-e)) : Math.exp(e) / (1 + Math.exp(e)); }
  function log1pexp(x) { return x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)); }
  function lchoose(n, k) { return lfact(n) - lfact(k) - lfact(n - k); }

  // Gauss-Hermite nodes/weights for integrals against exp(-x^2) (Numerical Recipes gauher).
  function gaussHermite(n) {
    var x = new Array(n), w = new Array(n), m = (n + 1) >> 1, z = 0, pp = 0, PIM4 = 0.7511255444649425;
    for (var i = 0; i < m; i++) {
      if (i === 0) z = Math.sqrt(2 * n + 1) - 1.85575 * Math.pow(2 * n + 1, -0.16667);
      else if (i === 1) z -= 1.14 * Math.pow(n, 0.426) / z;
      else if (i === 2) z = 1.86 * z - 0.86 * x[0];
      else if (i === 3) z = 1.91 * z - 0.91 * x[1];
      else z = 2 * z - x[i - 2];
      for (var it = 0; it < 100; it++) {
        var p1 = PIM4, p2 = 0;
        for (var j = 0; j < n; j++) { var p3 = p2; p2 = p1; p1 = z * Math.sqrt(2 / (j + 1)) * p2 - Math.sqrt(j / (j + 1)) * p3; }
        pp = Math.sqrt(2 * n) * p2; var z1 = z; z = z1 - p1 / pp;
        if (Math.abs(z - z1) <= 1e-15) break;
      }
      x[i] = z; x[n - 1 - i] = -z; w[i] = 2 / (pp * pp); w[n - 1 - i] = w[i];
    }
    return { x: x, w: w };
  }
  var GH = gaussHermite(GH_N);

  // ---------- input validation ----------
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isCount(v) { return isNum(v) && Math.floor(v) === v && v >= 0; }
  function blank(v) { return v === null || v === undefined || (typeof v === "number" && isNaN(v)); }

  function validate(rowsIn) {
    var errors = [], rows = [];
    if (!Array.isArray(rowsIn) || rowsIn.length === 0) return { rows: [], errors: ["no studies entered"] };
    rowsIn.forEach(function (r, i) {
      var lab = (r && r.label != null && String(r.label).trim() !== "") ? String(r.label) : "row " + (i + 1);
      var e = [];
      if (!isCount(r.eT) || !isCount(r.eC)) e.push("event counts must be whole numbers >= 0");
      if (!isNum(r.tT) || !isNum(r.tC) || r.tT <= 0 || r.tC <= 0) e.push("person-time must be a number above 0 in both arms");
      var nT = blank(r.nT) ? null : r.nT, nC = blank(r.nC) ? null : r.nC;
      if ((nT !== null && !(isCount(nT) && nT >= 1)) || (nC !== null && !(isCount(nC) && nC >= 1))) e.push("patient numbers must be whole numbers >= 1");
      var phi = blank(r.phi) ? null : r.phi;
      if (phi !== null) {
        if (!isNum(phi) || phi < 0) e.push("the overdispersion phi must be a number >= 0");
        else if (nT === null || nC === null) e.push("phi needs the number of patients in both arms");
      }
      var rr = blank(r.rr) ? null : r.rr, lo = blank(r.lo) ? null : r.lo, hi = blank(r.hi) ? null : r.hi;
      var nci = (rr !== null) + (lo !== null) + (hi !== null);
      if (nci !== 0 && nci !== 3) e.push("a reported rate ratio needs all three of rr, lower and upper limit");
      else if (nci === 3 && !(isNum(rr) && isNum(lo) && isNum(hi) && lo > 0 && lo < rr && rr < hi)) e.push("a reported rate ratio needs 0 < lower < rr < upper");
      if (e.length) errors.push(lab + ": " + e.join("; "));
      else rows.push({ label: lab, eT: r.eT, tT: r.tT, nT: nT, eC: r.eC, tC: r.tC, nC: nC, phi: phi, rr: rr, lo: lo, hi: hi });
    });
    return { rows: rows, errors: errors };
  }

  // ---------- per-study effects ----------
  function perStudy(rows) {
    var out = [], dropped = [];
    rows.forEach(function (r) {
      if (r.eT === 0 && r.eC === 0) { dropped.push(r.label); return; }
      var corr = (r.eT === 0 || r.eC === 0), a = r.eT + (corr ? 0.5 : 0), c = r.eC + (corr ? 0.5 : 0);
      var y = Math.log(a / r.tT) - Math.log(c / r.tC);
      var vP = 1 / a + 1 / c;
      var yNB = y, vNB = vP, src = "poisson";
      if (r.rr !== null) {
        yNB = Math.log(r.rr); var s = (Math.log(r.hi) - Math.log(r.lo)) / (2 * Z975); vNB = s * s; src = "ci";
      } else if (r.phi !== null) {
        vNB = 1 / a + r.phi / r.nT + 1 / c + r.phi / r.nC; src = "phi";
      }
      out.push({ label: r.label, y: y, vP: vP, yNB: yNB, vNB: vNB, nbSource: src, corrected: corr,
                 rateT: r.eT / r.tT, rateC: r.eC / r.tC });
    });
    return { studies: out, dropped00: dropped };
  }

  // ---------- two-stage REML (metafor rma.uni algorithm) ----------
  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function remlLL(y, v, tau2) {
    var w = v.map(function (vi) { return 1 / (vi + tau2); }), sw = sum(w);
    var mu = sum(w.map(function (wi, i) { return wi * y[i]; })) / sw;
    var rss = sum(w.map(function (wi, i) { return wi * (y[i] - mu) * (y[i] - mu); }));
    return -0.5 * (y.length - 1) * Math.log(2 * Math.PI) - 0.5 * sum(v.map(function (vi) { return Math.log(vi + tau2); })) - 0.5 * Math.log(sw) - 0.5 * rss;
  }
  // Used when Fisher scoring cycles (metafor's rma stops there too): the best point of a fine grid over tau^2, then
  // bisection on the REML score between its neighbours.
  function remlSearch(y, v) {
    var top = Math.pow(Math.max.apply(null, y) - Math.min.apply(null, y), 2) + Math.max.apply(null, v);
    var lo0 = 1e-6 * Math.min.apply(null, v), g = [0], n = 1000, best = 0, i;
    for (i = 0; i <= n; i++) g.push(lo0 * Math.pow(y.length * top / lo0, i / n));
    var ll = g.map(function (t) { return remlLL(y, v, t); });
    for (i = 1; i < g.length; i++) if (ll[i] > ll[best]) best = i;
    if (!isFinite(ll[best]) || best === g.length - 1) return { tau2: NaN, iterations: n, converged: false };
    if (best === 0) return { tau2: 0, iterations: n, converged: true };
    var score = function (t) {
      var w = v.map(function (vi) { return 1 / (vi + t); }), sw = sum(w), mu = sum(w.map(function (wi, j) { return wi * y[j]; })) / sw;
      return sum(w.map(function (wi, j) { return wi * wi * (y[j] - mu) * (y[j] - mu); })) - sw + sum(w.map(function (wi) { return wi * wi; })) / sw;
    };
    var a = g[best - 1], b = g[best + 1];
    for (i = 0; i < 100; i++) { var m = 0.5 * (a + b); if (score(m) > 0) a = m; else b = m; }
    return { tau2: 0.5 * (a + b), iterations: n, converged: true };
  }
  function remlTau2(y, v) {
    var k = y.length, ybar = sum(y) / k;
    var rss = sum(y.map(function (yi) { return (yi - ybar) * (yi - ybar); }));
    var tau2 = Math.max(0, (rss - (sum(v) - sum(v) / k)) / (k - 1));   // Hedges (HE) start
    var change = REML_THRESHOLD + 1, iter = 0, conv = true;
    while (change > REML_THRESHOLD) {
      iter++; var old = tau2;
      var w = v.map(function (vi) { return 1 / (vi + tau2); }), sw = sum(w);
      var mu = sum(w.map(function (wi, i) { return wi * y[i]; })) / sw;
      var sw2 = sum(w.map(function (wi) { return wi * wi; })), sw3 = sum(w.map(function (wi) { return wi * wi * wi; }));
      var yPPy = sum(w.map(function (wi, i) { return wi * wi * (y[i] - mu) * (y[i] - mu); }));
      var trP = sw - sw2 / sw, trPP = sw2 - 2 * sw3 / sw + (sw2 * sw2) / (sw * sw);
      var adj = (yPPy - trP) / trPP;
      if (!isFinite(adj)) adj = 0;
      while (tau2 + adj < 0) adj /= 2;
      tau2 = tau2 + adj; change = Math.abs(old - tau2);
      if (iter > REML_MAXITER) { conv = false; break; }
    }
    if (!conv) return remlSearch(y, v);
    if (tau2 > REML_THRESHOLD && remlLL(y, v, 0) - remlLL(y, v, tau2) > LL0_TOL) tau2 = 0;
    return { tau2: tau2, iterations: iter, converged: true };
  }

  function pool(y, v) {
    var k = y.length;
    if (k < 2) return { ok: false, k: k, error: "random-effects pooling needs at least 2 studies (" + k + " left after dropping studies with no events)" };
    var t = remlTau2(y, v);
    if (!t.converged) return { ok: false, k: k, error: "the REML estimate of tau^2 was not found" };
    var w = v.map(function (vi) { return 1 / (vi + t.tau2); }), sw = sum(w);
    var mu = sum(w.map(function (wi, i) { return wi * y[i]; })) / sw, se = Math.sqrt(1 / sw);
    var w0 = v.map(function (vi) { return 1 / vi; }), sw0 = sum(w0);
    var mu0 = sum(w0.map(function (wi, i) { return wi * y[i]; })) / sw0;
    var Q = sum(w0.map(function (wi, i) { return wi * (y[i] - mu0) * (y[i] - mu0); }));
    var vtyp = (k - 1) * sw0 / (sw0 * sw0 - sum(w0.map(function (wi) { return wi * wi; })));
    var I2 = 100 * t.tau2 / (t.tau2 + vtyp);
    var tq = qt(0.975, k - 1), sp = Math.sqrt(t.tau2 + se * se);
    return { ok: true, k: k, mu: mu, se: se, tau2: t.tau2, ci_lb: mu - Z975 * se, ci_ub: mu + Z975 * se,
             pi_lb: mu - tq * sp, pi_ub: mu + tq * sp, pi_df: k - 1, Q: Q, I2: I2, iterations: t.iterations,
             z: mu / se };
  }

  // ---------- one-stage conditional Poisson-normal GLMM (CM.EL) ----------
  // Per-study log marginal likelihood and its first two derivatives in mu (posterior moments of the score).
  function studyCMEL(x, m, off, mu, tau) {
    // log dbinom(x; m, plogis(eta)) on the logit scale (stable for extreme eta); the constant is computed once, not per node
    var lc = lchoose(m, x), ldb = function (eta) { return lc + x * eta - m * log1pexp(eta); };
    if (tau === 0) {
      var eta = mu + off, p = plogis(eta);
      return { ll: ldb(eta), d1: x - m * p, d2: -m * p * (1 - p) };
    }
    // mode of the concave g(z) = log f(x | mu + tau z) + log phi(z): g' is decreasing, so Newton on g' is kept inside
    // a bracket of its root (bisection when a step leaves it). Plain Newton oscillated for large tau and the last
    // iterate was used (Codex #795); an unconverged search is reported, never used.
    var z = 0, zlo = -Infinity, zhi = Infinity, conv = false;
    for (var it = 0; it < 300; it++) {
      var pz = plogis(mu + tau * z + off), g1 = tau * (x - m * pz) - z, g2 = -tau * tau * m * pz * (1 - pz) - 1;
      if (g1 === 0) { conv = true; break; }
      if (g1 > 0) zlo = z; else zhi = z;
      var zn = z - g1 / g2;
      // Newton can also creep along one end of the bracket; after 20 steps halve it instead.
      if (!(zn > zlo && zn < zhi) || (it >= 20 && isFinite(zlo) && isFinite(zhi))) zn = isFinite(zlo) && isFinite(zhi) ? 0.5 * (zlo + zhi) : z + (g1 > 0 ? 1 : -1) * (1 + Math.abs(z));
      var dz = Math.abs(zn - z);
      z = zn;
      if (dz < 1e-12 * Math.max(1, Math.abs(z)) || zhi - zlo < 1e-12 * Math.max(1, Math.abs(z))) { conv = true; break; }
    }
    if (!conv) return { ll: NaN, d1: NaN, d2: NaN, unconverged: true };
    var pm = plogis(mu + tau * z + off), s = 1 / Math.sqrt(tau * tau * m * pm * (1 - pm) + 1);
    var lv = new Array(GH_N), sc = new Array(GH_N), info = new Array(GH_N), mx = -Infinity;
    if (tau > 0.7) {
      // For a large tau a study with all or none of its events in one arm has an integrand far from normal, and
      // Gauss-Hermite nodes misjudge it. The log integrand is concave: cover it to exp(-40) below its mode and use the
      // trapezoid rule, which converges exponentially for a smooth function that vanishes at both ends.
      var g = function (zz) { return ldb(mu + tau * zz + off) - 0.5 * zz * zz; }, g0 = g(z), ends = [-1, 1].map(function (dir) {
        var w = s; while (g(z + dir * w) > g0 - 40) w *= 1.5;
        return z + dir * w;
      });
      var NT = 400, ht = (ends[1] - ends[0]) / NT, A0 = 0, A1 = 0, A2 = 0, AI = 0;
      for (var q = 0; q <= NT; q++) {
        var zq = ends[0] + q * ht, pq = plogis(mu + tau * zq + off), wq = Math.exp(g(zq) - g0), u = x - m * pq;
        A0 += wq; A1 += wq * u; A2 += wq * u * u; AI += wq * m * pq * (1 - pq);
      }
      return { ll: g0 + Math.log(A0 * ht) - 0.5 * Math.log(2 * Math.PI), d1: A1 / A0, d2: -AI / A0 + (A2 / A0 - (A1 / A0) * (A1 / A0)) };
    }
    for (var i = 0; i < GH_N; i++) {
      var zi = z + Math.SQRT2 * s * GH.x[i], e = mu + tau * zi + off, p = plogis(e);
      lv[i] = Math.log(GH.w[i]) + GH.x[i] * GH.x[i] + ldb(e) - 0.5 * zi * zi;
      sc[i] = x - m * p; info[i] = m * p * (1 - p);
      if (lv[i] > mx) mx = lv[i];
    }
    var S = 0, S1 = 0, S2 = 0, SI = 0;
    for (var j = 0; j < GH_N; j++) { var wj = Math.exp(lv[j] - mx); S += wj; S1 += wj * sc[j]; S2 += wj * sc[j] * sc[j]; SI += wj * info[j]; }
    var E1 = S1 / S, E2 = S2 / S, EI = SI / S;
    return { ll: mx + Math.log(S) + Math.log(Math.SQRT2 * s) - 0.5 * Math.log(2 * Math.PI), d1: E1, d2: -EI + (E2 - E1 * E1) };
  }
  function cmelLL(d, mu, tau) {
    var ll = 0, d1 = 0, d2 = 0;
    for (var i = 0; i < d.length; i++) { var r = studyCMEL(d[i].x, d[i].m, d[i].off, mu, tau); ll += r.ll; d1 += r.d1; d2 += r.d2; }
    return { ll: ll, d1: d1, d2: d2 };
  }
  function profileMu(d, tau, mu0) {
    var mu = mu0, r = cmelLL(d, mu, tau);
    for (var it = 0; it < 200; it++) {
      var step = -r.d1 / r.d2, lim = 2;
      if (!isFinite(step)) break;
      if (Math.abs(step) > lim) step = step > 0 ? lim : -lim;
      var mu1 = mu + step, r1 = cmelLL(d, mu1, tau), h = 0;
      while (r1.ll < r.ll - 1e-12 && h < 40) { step /= 2; mu1 = mu + step; r1 = cmelLL(d, mu1, tau); h++; }
      mu = mu1; r = r1;
      if (Math.abs(step) < 1e-11) break;
    }
    return { mu: mu, ll: r.ll, d2: r.d2 };
  }

  function fitCMEL(rows) {
    var d = [], dropped = [];
    rows.forEach(function (r) {
      if (r.eT + r.eC === 0) { dropped.push(r.label); return; }
      d.push({ label: r.label, x: r.eT, m: r.eT + r.eC, off: Math.log(r.tT / r.tC) });
    });
    if (d.length < 2) return { ok: false, error: "the one-stage model needs at least 2 studies with events (" + d.length + " left)", dropped00: dropped };
    if (d.every(function (s) { return s.x === 0; }) || d.every(function (s) { return s.x === s.m; })) {
      return { ok: false, dropped00: dropped, error: "every study has zero events in the " +
        (d.every(function (s) { return s.x === 0; }) ? "treatment" : "control") +
        " arm, so the maximum-likelihood rate ratio is " + (d.every(function (s) { return s.x === 0; }) ? "0" : "infinite") +
        " (separation): no finite estimate exists. The two-stage analyses above use the 0.5 correction instead." };
    }
    // One event per study and one follow-up ratio: each study is a single Bernoulli trial with the same offset, so the
    // likelihood depends on (mu, tau) only through the marginal event probability; every point on that ridge fits
    // equally well and no estimate of mu, tau or SE(mu) exists (Codex #795).
    if (d.every(function (s) { return s.m === 1 && Math.abs(s.off - d[0].off) < 1e-12; })) {
      return { ok: false, dropped00: dropped, error: "every study has a single event and the same follow-up ratio, so the " +
        "mean and the between-study variance are not identifiable (only the overall event proportion is); no one-stage " +
        "random-effects estimate is reported" };
    }
    // start: pooled conditional (tau = 0) estimate
    var start = Math.log(sum(d.map(function (s) { return s.x; })) / sum(d.map(function (s) { return s.m - s.x; }))) -
                Math.log(sum(d.map(function (s) { return Math.exp(s.off); })) / d.length);
    if (!isFinite(start)) start = 0;
    var p0 = profileMu(d, 0, start), best = { tau: 0, mu: p0.mu, ll: p0.ll }, prev = p0.mu;
    var grid = [], TMAX = 6, STEP = 0.05;
    for (var t = STEP; t <= TMAX + 1e-12; t += STEP) grid.push(t);
    var prof = [{ tau: 0, mu: p0.mu, ll: p0.ll }];
    grid.forEach(function (tau) { var p = profileMu(d, tau, prev); prev = p.mu; prof.push({ tau: tau, mu: p.mu, ll: p.ll }); if (p.ll > best.ll) best = { tau: tau, mu: p.mu, ll: p.ll }; });
    if (prof.some(function (q) { return !isFinite(q.ll); })) return { ok: false, dropped00: dropped, error: "the one-stage likelihood could not be evaluated reliably (the quadrature mode search did not converge); no one-stage estimate is reported" };
    // The likelihood can still be rising at TMAX without tau being unidentified: go on, in steps of 2%.
    if (best.tau >= TMAX - 1e-9) {
      TMAX = 30; STEP = 0.02 * TMAX;
      for (var t2 = best.tau * 1.02; t2 < TMAX * 1.02; t2 *= 1.02) {
        var pw = profileMu(d, Math.min(t2, TMAX), prev); prev = pw.mu;
        if (!isFinite(pw.ll)) return { ok: false, dropped00: dropped, error: "the one-stage likelihood could not be evaluated reliably; no one-stage estimate is reported" };
        prof.push({ tau: Math.min(t2, TMAX), mu: pw.mu, ll: pw.ll });
        if (pw.ll > best.ll) best = { tau: Math.min(t2, TMAX), mu: pw.mu, ll: pw.ll };
      }
    }
    if (best.tau >= TMAX - 1e-9) return { ok: false, dropped00: dropped, error: "no finite maximum was found for the between-study SD (the likelihood still rises at tau = " + TMAX + ", where the search stops)" };
    {                                 // golden section on [tau - STEP, tau + STEP], also next to 0 when 0 wins the
                                      // coarse grid: a maximum inside (0, STEP) is otherwise missed (Codex #795)
      var a = Math.max(0, best.tau - STEP), b = best.tau + STEP, gr = (Math.sqrt(5) - 1) / 2, mguess = best.mu;
      var f = function (tt) { var p = profileMu(d, tt, mguess); return p; };
      var c1 = b - gr * (b - a), c2 = a + gr * (b - a), f1 = f(c1), f2 = f(c2);
      while (b - a > 1e-9) {
        if (f1.ll > f2.ll) { b = c2; c2 = c1; f2 = f1; c1 = b - gr * (b - a); f1 = f(c1); }
        else { a = c1; c1 = c2; f1 = f2; c2 = a + gr * (b - a); f2 = f(c2); }
      }
      var tt = 0.5 * (a + b), pf = f(tt);
      if (!isFinite(pf.ll)) return { ok: false, dropped00: dropped, error: "the one-stage likelihood could not be evaluated reliably; no one-stage estimate is reported" };
      if (pf.ll > best.ll) best = { tau: tt, mu: pf.mu, ll: pf.ll };
      if (p0.ll >= best.ll) best = { tau: 0, mu: p0.mu, ll: p0.ll };
    }
    // SE of mu: inverse of the observed information in (mu, tau) when tau > 0, else conditional on tau = 0
    var se, seMethod;
    var h = 1e-4 * Math.max(1, best.tau);
    if (best.tau > 2 * h) {
      var L = function (mu, tau) { return cmelLL(d, mu, tau).ll; };
      var hm = 1e-4;
      var Hmm = cmelLL(d, best.mu, best.tau).d2;
      var Htt = (L(best.mu, best.tau + h) - 2 * best.ll + L(best.mu, best.tau - h)) / (h * h);
      var Hmt = (L(best.mu + hm, best.tau + h) - L(best.mu + hm, best.tau - h) - L(best.mu - hm, best.tau + h) + L(best.mu - hm, best.tau - h)) / (4 * hm * h);
      var det = Hmm * Htt - Hmt * Hmt;
      se = Math.sqrt(-Htt / det); seMethod = "observed information in (mu, tau)";
      if (!(det > 0 && isFinite(se))) { se = Math.sqrt(-1 / Hmm); seMethod = "conditional on tau"; }
    } else { se = Math.sqrt(-1 / cmelLL(d, best.mu, 0).d2); seMethod = "conditional on tau = 0 (boundary)"; }
    var k = d.length, tau2 = best.tau * best.tau, tq = qt(0.975, k - 1), sp = Math.sqrt(tau2 + se * se);
    return { ok: true, k: k, dropped00: dropped, mu: best.mu, se: se, tau2: tau2, loglik: best.ll,
             ci_lb: best.mu - Z975 * se, ci_ub: best.mu + Z975 * se, pi_lb: best.mu - tq * sp, pi_ub: best.mu + tq * sp,
             pi_df: k - 1, boundary: best.tau === 0, se_method: seMethod, profile: prof };
  }

  // ---------- whole analysis ----------
  function analyse(rowsIn) {
    var v = validate(rowsIn);
    if (v.errors.length) return { ok: false, errors: v.errors };
    var ps = perStudy(v.rows), st = ps.studies;
    var res = { ok: true, studies: st, dropped00: ps.dropped00, k_entered: v.rows.length, k: st.length };
    res.poisson = pool(st.map(function (s) { return s.y; }), st.map(function (s) { return s.vP; }));
    var anyNB = st.some(function (s) { return s.nbSource !== "poisson"; });
    if (anyNB) {
      res.nb = pool(st.map(function (s) { return s.yNB; }), st.map(function (s) { return s.vNB; }));
      res.nbPoissonOnly = st.filter(function (s) { return s.nbSource === "poisson"; }).map(function (s) { return s.label; });
    } else res.nb = null;
    res.cmel = fitCMEL(v.rows);
    return res;
  }

  // ---------- text input ----------
  // label, events_T, time_T, n_T, events_C, time_C, n_C [, phi [, rr, lower, upper]]; blank or NA for missing.
  function parseText(text) {
    var rows = [], errors = [], lines = String(text).split(/\r\n|\r|\n/), seen = false;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim(); if (!line || line.charAt(0) === "#") continue;
      var parts = line.split(/\s*,\s*/), where = "line " + (i + 1);
      // header only when the fields are words; a row of NA / blanks is data and is refused below
      if (!seen && parts.length >= 7 && parts.slice(1).every(function (s) { return !/\d/.test(s) && !/^(|na|n\/a|nan|null|\.|-)$/i.test(s); })) { seen = true; continue; }
      seen = true;
      if (!(parts.length === 7 || parts.length === 8 || parts.length === 11)) {
        errors.push(where + ": expected 7, 8 or 11 comma-separated fields (label, events_T, time_T, n_T, events_C, time_C, n_C [, phi [, rr, lower, upper]]), found " + parts.length); continue;
      }
      var bad = false, num = parts.slice(1).map(function (s) {
        if (s === "" || /^na$/i.test(s)) return null;
        if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) { bad = true; return null; }
        return Number(s);
      });
      if (bad) { errors.push(where + ": fields after the label must be numbers, or blank / NA where optional"); continue; }
      if (num[0] === null || num[1] === null || num[3] === null || num[4] === null) { errors.push(where + ": events and person-time are required in both arms"); continue; }
      rows.push({ label: parts[0], eT: num[0], tT: num[1], nT: num[2], eC: num[3], tC: num[4], nC: num[5],
                  phi: parts.length >= 8 ? num[6] : null, rr: parts.length === 11 ? num[7] : null,
                  lo: parts.length === 11 ? num[8] : null, hi: parts.length === 11 ? num[9] : null });
    }
    return { rows: rows, errors: errors };
  }

  // ---------- "Verify in R" script ----------
  // Mirrors analyse(): the overdispersion-corrected analysis takes a reported NB rate ratio and CI first, then phi,
  // then the Poisson variance (Codex #795: the export used counts and phi only, so reported CIs were dropped).
  function rScript(rows) {
    var num = function (v) { return v === null || v === undefined ? "NA" : String(v); }, L = [];
    L.push("library(metafor)");
    L.push("d <- data.frame(label = c(" + rows.map(function (r) { return JSON.stringify(String(r.label)); }).join(", ") + "),");
    ["eT", "tT", "nT", "eC", "tC", "nC", "phi", "rr", "lo", "hi"].forEach(function (f, i, a) {
      L.push("  " + f + " = c(" + rows.map(function (r) { return num(r[f]); }).join(", ") + ")" + (i < a.length - 1 ? "," : ")"));
    });
    L.push("# two-stage, Poisson variance (studies with no events in both arms dropped)");
    L.push("es <- escalc(measure = \"IRR\", x1i = eT, t1i = tT, x2i = eC, t2i = tC, data = d, drop00 = TRUE)");
    L.push("f <- rma(yi, vi, data = es, method = \"REML\"); print(f)");
    L.push("k <- f$k; pi_t <- c(f$beta) + c(-1, 1) * qt(0.975, k - 1) * sqrt(f$tau2 + f$se^2)");
    L.push("print(exp(pi_t))   # predict(f) uses z, not t(k-1)");
    L.push("# two-stage, overdispersion-corrected: a reported NB rate ratio and 95% CI if given, else");
    L.push("# 1/eT + phi/nT + 1/eC + phi/nC, else the Poisson variance (0.5 added when one arm is 0)");
    L.push("z <- (d$eT == 0 | d$eC == 0) * 0.5; a <- d$eT + z; b <- d$eC + z");
    L.push("ynb <- ifelse(is.na(d$rr), log(a/d$tT) - log(b/d$tC), log(d$rr))");
    L.push("vnb <- ifelse(!is.na(d$rr), ((log(d$hi) - log(d$lo)) / (2 * qnorm(0.975)))^2,");
    L.push("              1/a + 1/b + ifelse(is.na(d$phi), 0, d$phi/d$nT + d$phi/d$nC))");
    L.push("keep <- !(d$eT == 0 & d$eC == 0)");
    L.push("print(rma(ynb, vnb, subset = keep, method = \"REML\"))");
    L.push("# one-stage conditional Poisson-normal GLMM");
    L.push("print(rma.glmm(measure = \"IRR\", model = \"CM.EL\", x1i = eT, t1i = tT, x2i = eC, t2i = tC, data = d))");
    return L.join("\n");
  }

  var api = { analyse: analyse, rScript: rScript, validate: validate, perStudy: perStudy, pool: pool, remlTau2: remlTau2,
              fitCMEL: fitCMEL, parseText: parseText, qt: qt, pt: pt, _studyCMEL: studyCMEL, _cmelLL: cmelLL };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmRecurrentEventsMA = api;
})(typeof window !== "undefined" ? window : globalThis);
