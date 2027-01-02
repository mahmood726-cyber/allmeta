/* Posterior and prior predictive p-values for the Bayesian random-effects model,
 * after R package bayesmeta, function pppvalue() (Roever 2020, J Stat Softw 93(6);
 * Gelman et al., Bayesian Data Analysis 3e, ch. 6; Meng 1994, Ann Stat 22(3)).
 *
 *   y_i ~ N(theta_i, sigma_i^2),  theta_i ~ N(mu, tau^2),  tau ~ p(tau),  mu ~ N(m0, s0^2) or flat.
 *
 * Null hypothesis on mu or on tau (the study-specific theta_i are not covered here). For each Monte
 * Carlo replicate: draw (mu, tau) from the null domain's conditional posterior (or prior), draw
 * theta and y, re-analyse y with the same priors and compute the statistic. The p-value is the
 * share of replicates in the rejection region defined by the statistic's observed value.
 *
 * Engine: quadrature in u = log(tau): cubic-Hermite cumulative masses for sampling,
 * 20-point Gauss-Legendre panels for posterior CDFs, mixtures and moments. Log-normal
 * bounds cover mass and both moment tails; narrow priors also scale spacing to sdlog.
 * Decreasing proper priors bound lower omitted mass using their density at zero;
 * exponential upper bounds cover at least 50 inverse-rate scales. Power-tail
 * priors extend the shared integration/sampling grid until omitted prior mass is negligible.
 * Posterior quadrature and conditional sampling for all priors are checked on bisected grids and refused if unconverged. Finite power-tail
 * moments extend past the normal effect-prior scale and check the posterior tail
 * slope before applying an asymptotic correction beyond the grid.
 * Variances use centered moments. tau priors are those of bayes-full.js.
 *
 * Randomness: replicate i uses mulberry32((seed >>> 0) + i) and inverse-CDF normals, so a fixed safe integer seed
 * reproduces the result exactly in this browser or in node; it does not reproduce R's streams, so
 * agreement with R is agreement in distribution; deterministic statistics agree within
 * numerical integration tolerances. The rank tail rule agrees for finite statistics.
 */
(function (root) {
  'use strict';
  var BF = (typeof module !== 'undefined' && module.exports) ? require('./bayes-full.js') : root.BayesFull;
  var LOG2PI = Math.log(2 * Math.PI), STEP = 0.05, UDOWN = 18, UUP = 25;

  function pnorm(x) { return BF.pnorm(x); }
  function legendre01(n) {            // Gauss-Legendre nodes and weights on (0, 1), weights sum to 1
    var x = [], w = [];
    for (var i = 0; i < n; i++) {
      var z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), pp = 1;
      for (var j = 0; j < 100; j++) {
        var p1 = 1, p2 = 0, p3;
        for (var k = 1; k <= n; k++) { p3 = p2; p2 = p1; p1 = ((2 * k - 1) * z * p2 - (k - 1) * p3) / k; }
        pp = n * (z * p1 - p2) / (z * z - 1); var dz = p1 / pp; z -= dz; if (Math.abs(dz) < 1e-16) break;
      }
      x.push((1 - z) / 2); w.push(1 / ((1 - z * z) * pp * pp));
    }
    return { nodes: x, w: w };
  }
  // Wichura AS241 (PPND16), relative accuracy ~1e-16
  function qnorm(p) {
    if (!(p > 0)) return -Infinity;
    if (!(p < 1)) return Infinity;
    var q = p - 0.5, r, v;
    if (Math.abs(q) <= 0.425) {
      r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608) /
        (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    r = q < 0 ? p : 1 - p;
    r = Math.sqrt(-Math.log(r));
    if (r <= 5) {
      r -= 1.6;
      v = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r + 1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r + 1.42343711074968357734) /
        (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r + 0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
    } else {
      r -= 5;
      v = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r + 0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r + 6.6579046435011037772) /
        (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r + 7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983220655588793769) * r + 1);
    }
    return q < 0 ? -v : v;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- a density on the u = log(tau) grid: cumulative masses and inverse ----
  // g[j] = (unnormalised) density in u at node j. Returns {cdf(t), quantile(p), total}.
  function makeCum(u, g) {
    var n = u.length, h = u[1] - u[0], d = new Array(n);
    for (var j = 0; j < n; j++) {
      d[j] = j === 0 ? (g[1] - g[0]) / h : j === n - 1 ? (g[n - 1] - g[n - 2]) / h : (g[j + 1] - g[j - 1]) / (2 * h);
    }
    var F = new Array(n); F[0] = 0;
    for (var i = 0; i < n - 1; i++) F[i + 1] = F[i] + Math.max(0, h * (0.5 * (g[i] + g[i + 1]) + h * (d[i] - d[i + 1]) / 12));
    var tot = F[n - 1];
    if (!(tot > 0) || !Number.isFinite(tot)) throw new Error('Sampling density has no finite positive mass.');
    function within(i, s) {          // mass from node i to node i + s (s in [0,1])
      var a = g[i], b = h * d[i], c = g[i + 1], dd = h * d[i + 1];
      var A = -3 * a + 3 * c - 2 * b - dd, B = 2 * a - 2 * c + b + dd;
      return h * (a * s + b * s * s / 2 + A * s * s * s / 3 + B * s * s * s * s / 4);
    }
    var masses = new Array(n); for (var q = 0; q < n; q++) masses[q] = q < n - 1 ? F[q + 1] - F[q] : 0;
    return {
      total: tot, masses: masses,
      cdfU: function (x) {
        if (x <= u[0]) return 0; if (x >= u[n - 1]) return 1;
        var i = Math.min(n - 2, Math.floor((x - u[0]) / h));
        var w = Math.min(Math.max(within(i, (x - u[i]) / h), 0), F[i + 1] - F[i]);
        return Math.min(1, Math.max(0, (F[i] + w) / tot));
      },
      quantile: function (p) {
        if (p <= 0) return 0; if (p >= 1) return Infinity;
        var target = p * tot, lo = 0, hi = n - 1;
        while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (F[mid] <= target) lo = mid; else hi = mid; }
        var a = 0, b = 1;
        for (var it = 0; it < 80; it++) { var m = 0.5 * (a + b); if (F[lo] + within(lo, m) < target) a = m; else b = m; }
        return Math.exp(u[lo] + 0.5 * (a + b) * h);
      }
    };
  }

  function normMixCdf(x, m, s, w) {
    var c = 0;
    for (var j = 0; j < m.length; j++) c += w[j] * pnorm((x - m[j]) / s[j]);
    return c;
  }
  function normMixQuantile(p, m, s, w) {
    var lo = Infinity, hi = -Infinity;
    for (var j = 0; j < m.length; j++) { if (w[j] < 1e-300) continue; lo = Math.min(lo, m[j] - 40 * s[j]); hi = Math.max(hi, m[j] + 40 * s[j]); }
    for (var it = 0; it < 1100 && hi - lo > 1e-14 * Math.max(1, Math.abs(lo) + Math.abs(hi)); it++) {
      var mid = 0.5 * (lo + hi);
      if (normMixCdf(mid, m, s, w) < p) lo = mid; else hi = mid;
    }
    return 0.5 * (lo + hi);
  }

  function setup(studies, opts) {
    var y = [], se = [];
    studies.forEach(function (s, i) {
      var yy = Number(s.est != null ? s.est : s.y), ss = Number(s.se);
      if (!Number.isFinite(yy)) throw new Error('Study ' + (i + 1) + ': estimate is not a finite number.');
      if (!(ss > 0) || !Number.isFinite(ss)) throw new Error('Study ' + (i + 1) + ': SE must be positive.');
      y.push(yy); se.push(ss);
    });
    var k = y.length;
    if (k < 1) throw new Error('At least one study is required.');
    var mp = opts.muPrior || { type: 'flat' };
    var flat = mp.type !== 'normal';
    if (!flat && (mp.mean == null || String(mp.mean).trim() === '')) throw new Error('Effect prior needs a finite mean and a positive SD.');
    var m0 = flat ? 0 : Number(mp.mean), s0 = flat ? Infinity : Number(mp.sd);
    if (!flat && (!Number.isFinite(m0) || !(s0 > 0) || !Number.isFinite(s0))) throw new Error('Effect prior needs a finite mean and a positive SD.');
    var A0 = flat ? 0 : 1 / (s0 * s0);
    var tauSpec = opts.tauPrior || { type: 'halfnormal', scale: 0.5 };
    var prior = BF.makePrior(tauSpec, se);
    var v = se.map(function (s) { return s * s; });
    var sc = Math.sqrt(v.reduce(function (a, x) { return a + x; }, 0) / k);
    var uLo = Math.log(sc) - UDOWN, uHi = Number.isFinite(prior.upper) ? Math.log(prior.upper) : Math.log(sc) + UUP;
    // For these decreasing proper densities, P(tau < L) <= L * p(0).
    // Evaluating p(L) instead can miss almost the entire prior when L is
    // already far above its scale (notably small-scale half-t priors).
    var logAtZero = prior.logd(0);
    if (prior.proper && Number.isFinite(logAtZero)) {
      uLo = Math.min(uLo, Math.log(1e-14) - logAtZero);
    }
    if (prior.type === 'exponential') {
      // At rate*tau = 50 the omitted mass and first two scaled moments
      // are bounded by exp(-50) * (50^2 + 2*50 + 2) < 6e-19.
      uHi = Math.max(uHi, Math.log(50) - Math.log(Number(tauSpec.rate)));
    }
    if (prior.type === 'halfnormal') {
      // Cover the specified prior as well as the data scale: below exp(-30)
      // scales and above 12 scales, omitted prior mass and scaled moments are negligible.
      var logScale = Math.log(Number(tauSpec.scale));
      uLo = Math.min(uLo, logScale - 30);
      uHi = Math.max(uHi, logScale + Math.log(12));
    }
    // CDFs, quantiles and prior draws must cover the same tail as the moments.
    // For a proper power tail p(t) ~ t^-a, remaining mass is t*p(t)/(a-1).
    // Grow the shared grid, rather than renormalising a materially truncated distribution.
    if (prior.proper && Number.isFinite(prior.tail) && prior.tail > 1) {
      var rate = prior.tail - 1;
      for (var grow = 0; grow < 8; grow++) {
        var logTail = prior.logd(Math.exp(uHi)) + uHi - Math.log(rate);
        if (prior.type === 'halfcauchy' || prior.type === 'halft') {
          // With nu = rate and s = scale, (1 + t^2/(nu*s^2))^(-(nu+1)/2)
          // <= (t/(s*sqrt(nu)))^(-(nu+1)). Integrating this envelope gives
          // an upper mass bound for every T, even when T is below the prior scale.
          logTail = logAtZero + (rate + 1) * (Math.log(Number(tauSpec.scale)) + 0.5 * Math.log(rate))
            - rate * uHi - Math.log(rate);
        }
        if (logTail <= Math.log(1e-12)) break;
        uHi += Math.max(1, (logTail - Math.log(1e-12)) / rate);
        if (uHi > 300) throw new Error('Tau integration tail is outside numerical resolution.');
      }
      if (!(logTail <= Math.log(1e-12))) throw new Error('Tau integration tail has not converged.');
    }
    if (!flat && Number.isFinite(prior.tail) && !Number.isFinite(prior.upper)) {
      // The normal effect prior adds one power to the eventual posterior tail
      // only once tau >> sqrt(k) * s0. Small omitted probability before that
      // transition does not bound omitted moments. At this endpoint the data's
      // conditional precision is at most exp(-24) times the prior precision.
      uHi = Math.max(uHi, Math.log(s0) + 0.5 * Math.log(k) + 12);
      if (uHi > 300) throw new Error('Tau integration tail is outside numerical resolution.');
    }
    var step = Number.isFinite(prior.upper) ? STEP / 8 : STEP;           // a bounded prior can leave the density rising steeply at its upper end
    var PW = 0.25, lognormal = prior.type === 'lognormal';
    if (lognormal) {
      var sdlog = Number(opts.tauPrior.sdlog), meanlog = Number(opts.tauPrior.meanlog);
      // Multiplication by tau^r shifts the normal density in log(tau) by r*sdlog^2.
      // Cover r=0,1,2, not just prior mass: small omitted mass can dominate moments.
      uLo = meanlog - 12 * sdlog; uHi = meanlog + 2 * sdlog * sdlog + 12 * sdlog;
      if (sdlog < STEP) { step = sdlog / 8; PW = sdlog; }
    }
    if (!(uHi > uLo) || !(Math.exp(uLo) > 0) || !Number.isFinite(Math.exp(uHi))) throw new Error('Tau integration bounds are outside numerical resolution.');
    var nn = Math.max(8, Math.round((uHi - uLo) / step) + 1), h = (uHi - uLo) / (nn - 1);
    var u = new Array(nn), tau = new Array(nn);
    for (var j = 0; j < nn; j++) { u[j] = uLo + j * h; tau[j] = Math.exp(u[j]); }
    if (Number.isFinite(prior.upper)) { u[nn - 1] = Math.log(prior.upper); tau[nn - 1] = prior.upper; }   // exp(log(upper)) can land above upper and zero the end node
    var lpri = tau.map(function (t) { return prior.logd(t); });
    var b = prior.tail + (k - 1) + (flat ? 0 : 1);
    if (Number.isFinite(prior.upper)) b = Infinity;
    if (!(b > 1)) throw new Error('Posterior is improper: ' + prior.describe + ' with ' + (flat ? 'a flat effect prior' : 'this effect prior') + ' and k = ' + k + '.');
    // Gauss-Legendre panels (as bayes-full.js) for the mixture of mu and the moments of tau: spectrally accurate,
    // also when the density is cut off at a bounded prior's upper limit
    var np = Math.max(1, Math.ceil((uHi - uLo) / PW)), ph = (uHi - uLo) / np, G20 = GL20, uG = [], tG = [], wG = [];
    for (var pp = 0; pp < np; pp++) for (var gi = 0; gi < 20; gi++) {
      var ug = uLo + (pp + 0.5) * ph + 0.5 * ph * (2 * G20.nodes[gi] - 1); uG.push(ug); tG.push(Math.exp(ug)); wG.push(0.5 * ph * 2 * G20.w[gi]);
    }
    var lpriG = tG.map(function (t) { return prior.logd(t); });
    var ctx = { y: y, se: se, v: v, k: k, flat: flat, m0: m0, s0: s0, A0: A0, prior: prior, u: u, tau: tau, lpri: lpri, h: h, nn: nn, b: b };
    function checkBounds(g) {
      var peak = Math.max.apply(null, g);
      if (g[0] > 1e-12 * peak ||
          ((lognormal || prior.type === 'halfnormal' || prior.type === 'exponential') && g[nn - 1] > 1e-12 * peak)) {
        throw new Error('Tau quadrature has appreciable boundary mass; integration has not converged.');
      }
    }

    // posterior of (tau, mu) for data yy: tau cumulative + conditional normals
    ctx.analyse = function (yy) {
      if (yy.length !== k || !yy.every(Number.isFinite)) throw new Error('Analysed data must be finite and match the study count.');
      var origin = yy[0];
      var lp = new Array(nn), cm = new Array(nn), cs = new Array(nn), C = -Infinity;
      for (var j = 0; j < nn; j++) {
        var t2 = tau[j] * tau[j], A = A0, B = (m0 - origin) * A0, w;
        for (var i = 0; i < k; i++) { w = 1 / (v[i] + t2); A += w; B += w * (yy[i] - origin); }
        var m = origin + B / A, ll = 0;
        for (i = 0; i < k; i++) { var V = v[i] + t2, r = yy[i] - m; ll -= 0.5 * (LOG2PI + Math.log(V) + r * r / V); }
        if (!flat) ll -= 0.5 * (LOG2PI - Math.log(A0) + A0 * (m0 - m) * (m0 - m));
        ll += 0.5 * (LOG2PI - Math.log(A));
        lp[j] = ll + lpri[j]; cm[j] = m; cs[j] = Math.sqrt(1 / A);
        if (lp[j] > C) C = lp[j];
      }
      var g = new Array(nn), Z = 0;
      for (j = 0; j < nn; j++) { g[j] = Number.isFinite(lp[j]) ? Math.exp(lp[j] - C + u[j]) : 0; Z += g[j]; }
      checkBounds(g);
      var cum = makeCum(u, g);
      // mixture over the Gauss-Legendre nodes
      var nG = uG.length, cmG = new Array(nG), csG = new Array(nG), lG = new Array(nG), CG = C;
      for (j = 0; j < nG; j++) {
        var tt = tG[j], t2g = tt * tt, Ag = A0, Bg = (m0 - origin) * A0, wg;
        for (i = 0; i < k; i++) { wg = 1 / (v[i] + t2g); Ag += wg; Bg += wg * (yy[i] - origin); }
        var mg = origin + Bg / Ag, llg = 0;
        for (i = 0; i < k; i++) { var Vg = v[i] + t2g, rg = yy[i] - mg; llg -= 0.5 * (LOG2PI + Math.log(Vg) + rg * rg / Vg); }
        if (!flat) llg -= 0.5 * (LOG2PI - Math.log(A0) + A0 * (m0 - mg) * (m0 - mg));
        llg += 0.5 * (LOG2PI - Math.log(Ag));
        lG[j] = llg + lpriG[j]; cmG[j] = mg; csG[j] = Math.sqrt(1 / Ag);
        if (lG[j] > CG) CG = lG[j];
      }
      var wts = new Array(nG), ZG = 0;
      for (j = 0; j < nG; j++) { wts[j] = Number.isFinite(lG[j]) ? wG[j] * tG[j] * Math.exp(lG[j] - CG) : 0; ZG += wts[j]; }
      if (!(ZG > 0) || !Number.isFinite(ZG)) throw new Error('Posterior quadrature has no finite positive mass.');
      for (j = 0; j < nG; j++) wts[j] /= ZG;
      cm = cmG; cs = csG;
      // tau CDF / quantiles from the same Gauss-Legendre panels: panel masses, partial panel by GL on [panel start, u]
      var pmass = new Array(np).fill(0), pcum = [0];
      for (j = 0; j < nG; j++) pmass[Math.floor(j / 20)] += wts[j];
      for (var q = 0; q < np; q++) pcum.push(pcum[q] + pmass[q]);
      var dens = function (t) {                      // posterior density of tau in the same scale as the panel weights (per unit u: t * p(t))
        var t2 = t * t, A = A0, B = (m0 - origin) * A0, w, i;
        for (i = 0; i < k; i++) { w = 1 / (v[i] + t2); A += w; B += w * (yy[i] - origin); }
        var m = origin + B / A, ll = 0;
        for (i = 0; i < k; i++) { var V = v[i] + t2, r = yy[i] - m; ll -= 0.5 * (LOG2PI + Math.log(V) + r * r / V); }
        if (!flat) ll -= 0.5 * (LOG2PI - Math.log(A0) + A0 * (m0 - m) * (m0 - m));
        ll += 0.5 * (LOG2PI - Math.log(A)) + prior.logd(t);
        return Number.isFinite(ll) ? t * Math.exp(ll - CG) / ZG : 0;
      };
      {
        // Independent panel bisection must agree before reporting summaries or sampling.
        // Center the second moment to retain sensitivity to a very small posterior SD.
        var meanCheck = 0, varCheck = 0, fineMass = 0, fineMean = 0, fineVar = 0;
        for (j = 0; j < nG; j++) meanCheck += wts[j] * tG[j];
        for (j = 0; j < nG; j++) varCheck += wts[j] * Math.pow(tG[j] - meanCheck, 2);
        for (var panel = 0; panel < 2 * np; panel++) {
          for (var node = 0; node < 20; node++) {
            var tf = Math.exp(uLo + (panel + G20.nodes[node]) * ph / 2);
            var wf = ph / 2 * G20.w[node] * dens(tf);
            fineMass += wf; fineMean += wf * (tf - meanCheck);
            fineVar += wf * Math.pow(tf - meanCheck, 2);
          }
        }
        if (!Number.isFinite(fineMass) || Math.abs(fineMass - 1) > 1e-7 ||
            Math.abs(fineMean / fineMass) > 1e-5 * Math.sqrt(varCheck) ||
            Math.abs(fineVar / fineMass - varCheck) > 1e-5 * varCheck) {
          throw new Error('Tau quadrature has not converged for this concentrated posterior.');
        }
      }
      var cdfU = function (x) {
        if (x <= uLo) return 0; if (x >= uHi) return 1;
        var p = Math.min(np - 1, Math.floor((x - uLo) / ph)), a = uLo + p * ph, hh = x - a, part = 0;
        for (var g2 = 0; g2 < 20; g2++) part += 0.5 * hh * 2 * G20.w[g2] * dens(Math.exp(a + hh * G20.nodes[g2]));
        return Math.min(1, Math.max(pcum[p], pcum[p] + part));
      };
      var qU = function (pr) {
        if (pr <= 0) return 0; if (pr >= 1) return Number.isFinite(prior.upper) ? prior.upper : Infinity;
        var lo = uLo, hi = uHi;
        for (var it = 0; it < 80 && hi - lo > 1e-13; it++) { var mid = 0.5 * (lo + hi); if (cdfU(mid) < pr) lo = mid; else hi = mid; }
        return Math.exp(0.5 * (lo + hi));
      };
      function conditional(t) {
        var A = A0, B = (m0 - origin) * A0;
        for (var i = 0; i < k; i++) { var w = 1 / (v[i] + t * t); A += w; B += w * (yy[i] - origin); }
        return { mean: origin + B / A, sd: Math.sqrt(1 / A) };
      }
      // At T the posterior is asymptotically tau^-b. The omitted rth moment is
      // density-in-log-tau(T) * f(T) / (b - 1 - r), including its normalising mass.
      var T = Math.exp(uHi), tailDensity = Number.isFinite(b) ? dens(T) : 0;
      // Grid bisection checks resolution, not truncation. Verify the eventual
      // density exponent at the boundary for each observed/replicated dataset.
      if (tailDensity > 0) {
        var tailSlope = Math.log(dens(T / Math.E) / tailDensity);
        if (!Number.isFinite(tailSlope) || Math.abs(tailSlope - (b - 1)) > 1e-6) {
          throw new Error('Posterior tau tail has not converged to its asymptotic exponent.');
        }
      }
      var cT = conditional(T), cTe = conditional(T / Math.E);
      function tailOf(f) {
        if (!(tailDensity > 0)) return 0;
        var fT = f(T, cT.mean, cT.sd), fe = f(T / Math.E, cTe.mean, cTe.sd);
        if (fT === 0) return 0;
        var ratio = fT / fe, r = ratio > 0 && Number.isFinite(ratio) ? Math.log(ratio) : 0;
        return b > 1 + r ? tailDensity * fT / (b - 1 - r) : Infinity;
      }
      var tailMass = tailDensity / (b - 1);
      if (!Number.isFinite(b)) tailMass = 0;
      if (tailMass > 1e-10) throw new Error('Tau quadrature has appreciable omitted tail mass; integration has not converged.');
      function average(f) {
        var tot = 0;
        for (var j = 0; j < nG; j++) tot += wts[j] * f(tG[j], cm[j], cs[j]);
        return (tot + tailOf(f)) / (1 + tailMass);
      }
      var self = {
        m: cm, s: cs, w: wts, cum: cum,
        tauCdf: function (t) { return t <= 0 ? 0 : cdfU(Math.log(t)); },
        tauQuantile: function (p) { return qU(p); },
        muCdf: function (x) { return normMixCdf(x, cm, cs, wts); },
        muQuantile: function (p) { return normMixQuantile(p, cm, cs, wts); },
        tauMoment: function (r) { return b <= r + 1 ? Infinity : average(function (t) { return Math.pow(t, r); }); },
        tauVar: function () { var mean = self.tauMoment(1); return b <= 3 ? Infinity : average(function (t) { return (t - mean) * (t - mean); }); },
        muMean: function () { return origin + average(function (t, m) { return m - origin; }); },
        muVar: function () { var mu = self.muMean(); return flat && b <= 3 ? Infinity : average(function (t, m, s) { return s * s + (m - mu) * (m - mu); }); },
        tauCondMoment: conditional
      };
      return self;
    };
    // conditional density of tau given mu = mv (data: the observed y)
    ctx.tauGivenMu = function (mv) {
      var g = new Array(nn), C = -Infinity, lp = new Array(nn);
      function logDensity(t) {
        var t2 = t * t, ll = prior.logd(t);
        for (var i = 0; i < k; i++) { var V = v[i] + t2, r = y[i] - mv; ll -= 0.5 * (LOG2PI + Math.log(V) + r * r / V); }
        return ll;
      }
      for (var j = 0; j < nn; j++) {
        var ll = logDensity(tau[j]);
        lp[j] = ll; if (ll > C) C = ll;
      }
      for (j = 0; j < nn; j++) g[j] = Number.isFinite(lp[j]) ? Math.exp(lp[j] - C + u[j]) : 0;
      checkBounds(g);
      // Conditioning on a distant mu can move tau far beyond the marginal
      // grid, including for improper/power-tail priors. Bisection on that
      // same interval cannot detect the missing mass: refuse before drawing.
      if (!Number.isFinite(prior.upper) && g[nn - 1] > 1e-12 * Math.max.apply(null, g)) {
        throw new Error('Conditional tau sampling has appreciable upper boundary mass; integration has not converged.');
      }
      var cum = makeCum(u, g);
      // The marginal posterior check does not certify tau | mu. Check the
      // actual sampling interpolant's mass and CDF on a bisected grid too.
      // Unbounded priors start with a coarser grid; allow at most five checks.
      var uc = u, gc = g, checks = Number.isFinite(prior.upper) ? 1 : 5;
      for (var refinement = 0; refinement < checks; refinement++) {
        var uf = [], gf = [];
        for (j = 0; j < uc.length - 1; j++) {
          var mid = (uc[j] + uc[j + 1]) / 2, lm = logDensity(Math.exp(mid));
          uf.push(uc[j], mid); gf.push(gc[j], Number.isFinite(lm) ? Math.exp(lm - C + mid) : 0);
        }
        uf.push(uc[uc.length - 1]); gf.push(gc[gc.length - 1]);
        var fine = makeCum(uf, gf), error = Math.abs(cum.total / fine.total - 1);
        for (j = 1; j < uf.length - 1; j++) error = Math.max(error, Math.abs(cum.cdfU(uf[j]) - fine.cdfU(uf[j])));
        if (Number.isFinite(error) && error <= 1e-6) return cum;
        uc = uf; gc = gf; cum = fine;
      }
      throw new Error('Conditional tau sampling has not converged for this prior.');
    };
    ctx.priorCum = function () {
      var g = lpri.map(function (l, j) { return Number.isFinite(l) ? Math.exp(l + u[j]) : 0; });
      return makeCum(u, g);
    };
    return ctx;
  }

  // keep this panel's inputs out of the page's saved draft: the page installs autosave with fixed selectors,
  // so they are narrowed here (this file loads before the page's own ready handler runs)
  if (root.AlmAutosave && typeof root.AlmAutosave.install === 'function' && !root.AlmAutosave.__pppWrapped) {
    var inst = root.AlmAutosave.install;
    root.AlmAutosave.install = function (o) {
      if (o && o.appKey === 'bayesian-ma' && Array.isArray(o.selectors)) o = Object.assign({}, o, { selectors: o.selectors.map(function (s) { return s + ':not([data-alm-noautosave] *)'; }) });
      return inst.call(this, o);
    };
    root.AlmAutosave.__pppWrapped = true;
  }
  var GL20 = legendre01(20);
  var STATS = ['median', 'mean', 't', 'q', 'cdf'];
  function cochranQ(yy, se) {
    // Center before weighting: a singleton (or identical estimates) has exactly zero residuals.
    var origin = yy[0], sw = 0, swy = 0, i; for (i = 0; i < yy.length; i++) { var w = 1 / (se[i] * se[i]); sw += w; swy += w * (yy[i] - origin); }
    var yh = swy / sw, Q = 0; for (i = 0; i < yy.length; i++) Q += Math.pow(((yy[i] - origin) - yh) / se[i], 2);
    return Q;
  }

  // the tail rule of bayesmeta::pppvalue (rank-based, equal-tailed for two.tailed)
  function tailsOf(stat, observed, region) {
    if (!Number.isFinite(observed) || !stat.length || !stat.every(Number.isFinite)) throw new Error('Observed and simulated statistics must all be finite.');
    var n = stat.length, tail = new Array(n), i;
    for (i = 0; i < n; i++) tail[i] = 'no';
    var low = stat.map(function (s) { return s <= observed; }), up = stat.map(function (s) { return s >= observed; });
    var sl = low.reduce(function (a, x) { return a + (x ? 1 : 0); }, 0), su = up.reduce(function (a, x) { return a + (x ? 1 : 0); }, 0);
    function rank(ties) {
      var idx = stat.map(function (s, i) { return i; }).sort(function (a, b) { return stat[a] - stat[b]; });
      var r = new Array(n), p = 0;
      while (p < idx.length) {
        var q = p; while (q + 1 < idx.length && stat[idx[q + 1]] === stat[idx[p]]) q++;
        for (var z = p; z <= q; z++) r[idx[z]] = ties === 'min' ? p + 1 : q + 1;
        p = q + 1;
      }
      return r;
    }
    if (region === 'lower.tail') { for (i = 0; i < n; i++) if (low[i]) tail[i] = 'lower'; }
    else if (region === 'upper.tail') { for (i = 0; i < n; i++) if (up[i]) tail[i] = 'upper'; }
    else if (su < sl) {
      for (i = 0; i < n; i++) if (up[i]) tail[i] = 'upper';
      var rk = rank('min'); for (i = 0; i < n; i++) if (rk[i] <= su) tail[i] = 'lower';
    } else {
      for (i = 0; i < n; i++) if (low[i]) tail[i] = 'lower';
      var rk2 = rank('max'); for (i = 0; i < n; i++) if (rk2[i] > n - sl) tail[i] = 'upper';
    }
    var nt = 0; for (i = 0; i < n; i++) if (tail[i] !== 'no') nt++;
    return { tail: tail, nTail: nt, p: nt / n };
  }

  function checkStatisticMoments(ctx, parameter, stat) {
    // Analytic existence checks must apply to both exported statistic APIs.
    if (stat === 'mean' || stat === 't') {
      if (parameter === 'mu') {
        if (ctx.flat && ctx.b <= (stat === 't' ? 3 : 2)) throw new Error('The posterior ' + (stat === 't' ? 'SD' : 'mean') + ' of mu does not exist under this tau prior with a flat effect prior; use the median or CDF statistic.');
      } else if (ctx.b <= (stat === 't' ? 3 : 2)) throw new Error('The posterior ' + (stat === 't' ? 'SD' : 'mean') + ' of tau does not exist under this prior; use the median or CDF statistic.');
    }
  }

  function pppvalue(studies, o) {
    o = o || {};
    var parameter = o.parameter || 'mu', alt = o.alternative || 'two.sided';
    if (parameter !== 'mu' && parameter !== 'tau') throw new Error('parameter must be "mu" or "tau" (study-specific effects are not covered).');
    if (['two.sided', 'less', 'greater'].indexOf(alt) < 0) throw new Error('alternative must be two.sided, less or greater.');
    var value = o.value == null ? 0 : Number(o.value);
    if (!Number.isFinite(value) || (typeof o.value === 'string' && !o.value.trim())) throw new Error('value must be a finite number.');
    if (parameter === 'tau' && value < 0) throw new Error('value must be non-negative for tau.');
    var stat = String(o.statistic == null ? 'median' : o.statistic).toLowerCase();
    if (STATS.indexOf(stat) < 0) throw new Error('statistic must be one of ' + STATS.join(', ') + '.');
    var n = o.n == null ? 1000 : Math.round(Number(o.n));
    if (!(n >= 1) || n > 200000) throw new Error('n must be between 1 and 200000.');
    var seed = o.seed == null ? Math.floor(Math.random() * 2147483647) : Number(o.seed);
    if (!Number.isSafeInteger(seed) || (typeof o.seed === 'string' && !o.seed.trim())) throw new Error('seed must be a safe integer.');
    var streamSeed = seed >>> 0;
    var usePrior = !!o.prior;
    var ctx = setup(studies, o);
    var k = ctx.k;
    if (usePrior && (!ctx.prior.proper || ctx.flat)) throw new Error('Prior predictive p-values require proper priors for the effect (normal) and for tau.');
    checkStatisticMoments(ctx, parameter, stat);
    var region = o.rejection;
    if (region != null && ['upper.tail', 'lower.tail', 'two.tailed'].indexOf(region) < 0) throw new Error('rejection must be upper.tail, lower.tail or two.tailed.');
    if (!region) {
      if (stat === 'q') region = 'upper.tail';
      else if (stat === 'cdf') region = alt === 'two.sided' ? 'two.tailed' : alt === 'less' ? 'upper.tail' : 'lower.tail';
      else region = alt === 'two.sided' ? 'two.tailed' : alt === 'less' ? 'lower.tail' : 'upper.tail';
    }
    var post = ctx.analyse(ctx.y);
    function statOf(an, yy) {
      if (stat === 'q') return cochranQ(yy, ctx.se);
      if (parameter === 'mu') {
        if (stat === 'median') return an.muQuantile(0.5);
        if (stat === 'mean') return an.muMean();
        if (stat === 't') return (an.muMean() - value) / Math.sqrt(an.muVar());
        return an.muCdf(value);
      }
      if (stat === 'median') return an.tauQuantile(0.5);
      if (stat === 'mean') return an.tauMoment(1);
      if (stat === 't') return (an.tauMoment(1) - value) / Math.sqrt(an.tauVar());
      return an.tauCdf(value);
    }
    var observed = stat === 'q' ? cochranQ(ctx.y, ctx.se) : statOf(post, ctx.y);
    if (!Number.isFinite(observed)) throw new Error('Observed statistic must be finite.');
    if (parameter === 'tau' && value === 0 && stat === 'cdf') throw new Error('The CDF statistic at tau = 0 is not meaningful.');
    // quantile of the hypothesised value (single-tailed sampling)
    var pq = null, priorTau = null;
    if (usePrior) priorTau = ctx.priorCum();
    var zeroTauNull = parameter === 'tau' && value === 0 && alt === 'greater';
    if (alt !== 'two.sided' && !zeroTauNull) {
      if (parameter === 'mu') pq = usePrior ? pnorm((value - ctx.m0) / ctx.s0) : post.muCdf(value);
      else pq = usePrior ? priorTau.cdfU(value > 0 ? Math.log(value) : -Infinity) : post.tauCdf(value);
      if (!Number.isFinite(pq) || pq < 0 || pq > 1 || (alt === 'less' ? pq === 1 : pq === 0)) {
        throw new Error('Null domain has zero or numerically unresolved conditional probability.');
      }
    }
    var rep = { tau: [], mu: [], statistic: [], y: [] };
    var cache = {};
    for (var i = 1; i <= n; i++) {
      var rng = mulberry32(streamSeed + i), rtau, rmu;
      var U = function () { var x = rng(); return x > 0 ? x : 1e-16; };
      if (parameter === 'mu') {
        if (alt === 'two.sided') rmu = value;
        else {
          var uu = alt === 'less' ? pq + (1 - pq) * U() : pq * U();
          if (!(uu > 0 && uu < 1)) throw new Error('Null-domain conditional probability is outside numerical resolution.');
          rmu = usePrior ? ctx.m0 + ctx.s0 * qnorm(uu) : post.muQuantile(uu);
        }
        if (usePrior) rtau = priorTau.quantile(U());
        else { var key = String(rmu); var cum = cache[key] || (cache[key] = ctx.tauGivenMu(rmu)); rtau = cum.quantile(U()); }
      } else {
        if (alt === 'two.sided' || zeroTauNull) rtau = value;
        else {
          var up = alt === 'less' ? pq + (1 - pq) * U() : pq * U();
          if (!(up > 0 && up < 1)) throw new Error('Null-domain conditional probability is outside numerical resolution.');
          rtau = usePrior ? priorTau.quantile(up) : post.tauQuantile(up);
        }
        if (usePrior) rmu = ctx.m0 + ctx.s0 * qnorm(U());
        else { var cmo = post.tauCondMoment(rtau); rmu = cmo.mean + cmo.sd * qnorm(U()); }
      }
      var tested = parameter === 'mu' ? rmu : rtau;
      if (!Number.isFinite(rmu) || !Number.isFinite(rtau) || rtau < 0 ||
          (alt === 'less' && tested < value) || (alt === 'greater' && tested > value)) {
        throw new Error('Simulated parameters must be finite and inside the null domain.');
      }
      var yy = new Array(k);
      for (var j = 0; j < k; j++) { var th = rmu + rtau * qnorm(U()); yy[j] = th + ctx.se[j] * qnorm(U()); }
      if (!yy.every(Number.isFinite)) throw new Error('Simulated data must all be finite.');
      var sv = stat === 'q' ? cochranQ(yy, ctx.se) : statOf(ctx.analyse(yy), yy);
      if (!Number.isFinite(sv)) throw new Error('Simulated statistics must all be finite.');
      rep.tau.push(rtau); rep.mu.push(rmu); rep.statistic.push(sv); rep.y.push(yy);
    }
    var tl = tailsOf(rep.statistic, observed, region);
    // Two-tailed ranks mirror the smaller tail count; the assignments are not independent.
    var mcse = region === 'two.tailed' ? 2 * Math.sqrt((tl.p / 2) * (1 - tl.p / 2) / n) : Math.sqrt(tl.p * (1 - tl.p) / n);
    return {
      p: tl.p, observed: observed, statistic: stat, parameter: parameter, value: value, alternative: alt,
      rejection: region, prior: usePrior, n: n, seed: seed, nTail: tl.nTail, mcse: mcse,
      replicates: rep, tails: tl.tail
    };
  }

  // statistic of an arbitrary data set under the same priors (used to check against R replicates)
  function statisticOf(studies, yy, o) {
    o = o || {};
    var ctx = setup(studies, o), stat = String(o.statistic || 'median').toLowerCase(), parameter = o.parameter || 'mu', value = o.value || 0;
    checkStatisticMoments(ctx, parameter, stat);
    var an = ctx.analyse(yy);
    if (stat === 'q') return cochranQ(yy, ctx.se);
    if (parameter === 'mu') {
      if (stat === 'median') return an.muQuantile(0.5);
      if (stat === 'mean') return an.muMean();
      if (stat === 't') return (an.muMean() - value) / Math.sqrt(an.muVar());
      return an.muCdf(value);
    }
    if (stat === 'median') return an.tauQuantile(0.5);
    if (stat === 'mean') return an.tauMoment(1);
    if (stat === 't') return (an.tauMoment(1) - value) / Math.sqrt(an.tauVar());
    return an.tauCdf(value);
  }

  // ---------- optional panel (uses the priors chosen in the Full Bayesian panel) ----------
  var escapeHtml = function (v) { return String(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function fmt(x) { return Number.isFinite(x) ? String(Number(x.toPrecision(6))) : 'n/a'; }
  function renderResult(r) {
    var tails = { 'upper.tail': 'upper tail', 'lower.tail': 'lower tail', 'two.tailed': 'both tails (equal-tailed)' };
    var relation = r.alternative === 'greater' ? '\u2264' : r.alternative === 'less' ? '\u2265' : '=';
    return '<table><caption>' + (r.prior ? 'Prior' : 'Posterior') + ' predictive p-value, ' + (r.alternative === 'two.sided' ? 'two-sided' : 'one-sided (' + r.alternative + ')') + '</caption>' +
      '<tbody><tr><th scope="row">Null hypothesis</th><td>' + (r.parameter === 'mu' ? 'effect (mu)' : 'heterogeneity (tau)') + ' ' + relation + ' ' + fmt(r.value) + '</td></tr>' +
      '<tr><th scope="row">Statistic</th><td>' + escapeHtml(r.statistic === 'q' ? 'Cochran Q' : r.statistic) + ', observed ' + fmt(r.observed) + '</td></tr>' +
      '<tr><th scope="row">Rejection region</th><td>' + tails[r.rejection] + '</td></tr>' +
      '<tr><th scope="row">Monte Carlo replicates</th><td>' + r.n + ' (seed ' + r.seed + ')</td></tr>' +
      '<tr><th scope="row">p-value</th><td><strong>' + (r.nTail ? fmt(r.p) : 'below ' + fmt((r.rejection === 'two.tailed' ? 2 : 1) / r.n)) + '</strong> (' + r.nTail + ' of ' + r.n + ' replicates in the rejection region' + (r.nTail ? '; Monte Carlo SE about ' + fmt(r.mcse) : '; more replicates are needed for a smaller value') + ')</td></tr></tbody></table>' +
      '<p>Replicates are random, so the p-value is reproducible for a fixed seed on this page but is not the same stream as R. Use at least 1000 replicates.</p>';
  }
  function mount(d) {
    var s = d.createElement('section');
    s.id = 'ppp-panel'; s.setAttribute('aria-label', 'Predictive p-values'); s.setAttribute('data-alm-noautosave', '');
    var inp = function (id, label, val, extra) { return '<label>' + escapeHtml(label) + ' <input id="ppp-' + id + '" type="number" step="any" value="' + val + '"' + (extra || '') + '></label> '; };
    var sel = function (id, label, opts) { return '<label>' + escapeHtml(label) + ' <select id="ppp-' + id + '">' + opts.map(function (o) { return '<option value="' + o + '">' + escapeHtml(o) + '</option>'; }).join('') + '</select></label> '; };
    s.innerHTML = '<details><summary>Predictive p-values (bayesmeta pppvalue)</summary>' +
      '<p>Tests a value of the effect mu or of the heterogeneity tau by simulation: data sets are drawn under the hypothesis (from the posterior, or the prior), re-analysed, and the observed statistic is compared with the simulated ones. It uses the tau prior and effect prior set in the Full Bayesian panel above. Study-specific effects are not covered. With 1000 replicates it can take several seconds, and longer with more; the page does not respond meanwhile.</p>' +
      sel('param', 'Parameter', ['mu', 'tau']) + inp('value', 'Hypothesised value', '0') +
      sel('alt', 'Alternative', ['two.sided', 'less', 'greater']) + sel('stat', 'Statistic', STATS) +
      inp('n', 'Replicates', '1000', ' min="1" max="20000"') + inp('seed', 'Seed', '1') +
      '<label><input id="ppp-prior" type="checkbox"> Prior predictive (needs a normal effect prior)</label> ' +
      '<button type="button" id="ppp-run">Run predictive p-value</button><div id="ppp-result" aria-live="polite"></div></details>';
    d.body.appendChild(s);
    var get = function (id) { return d.getElementById('ppp-' + id); }, out = get('result');
    var last = null;
    get('run').addEventListener('click', function () {
      out.textContent = 'Running\u2026'; last = null; api.last = null; get('run').disabled = true;
      // let the message paint before the simulation holds the page
      var go = function () { try { runNow(); } finally { get('run').disabled = false; } };
      if (root.document) root.setTimeout(go, 20); else go();
    });
    function runNow() {
      try {
        var BFm = root.BayesFull || BF, g = function (id) { return d.getElementById('bf-' + id); };
        var parsed = root.BayesInput.parseStudies(d.getElementById('f-data').value);
        if (parsed.warnings.length) throw new Error('Not run. Correct or remove: ' + parsed.warnings.join('; '));
        if (!parsed.studies.length) throw new Error('No valid study rows.');
        var o = BFm.readOptions(g);
        var n = Number(get('n').value);
        if (!(n >= 1 && n <= 20000)) throw new Error('Replicates must be between 1 and 20000 on this page.');
        var r = pppvalue(parsed.studies, { parameter: get('param').value, value: get('value').value, alternative: get('alt').value, statistic: get('stat').value, n: n, seed: get('seed').value, prior: get('prior').checked, tauPrior: o.tauPrior, muPrior: o.muPrior });
        last = r; api.last = r;
        out.innerHTML = renderResult(r);
      } catch (e) { api.last = null; out.textContent = e.message; }
    }
    var invalidate = function () { if (out.innerHTML || out.textContent) { api.last = null; out.textContent = 'Inputs changed. Run the predictive p-value again.'; } };
    s.addEventListener('input', invalidate); s.addEventListener('change', invalidate);
    var fd = d.getElementById('f-data'); if (fd) fd.addEventListener('input', invalidate);
    d.addEventListener('click', function (e) { if (e.target && /^btn-(?!r-)/.test(e.target.id || '')) invalidate(); });
    d.addEventListener('change', function (e) { if (e.target && e.target.id === 'file-import') invalidate(); });
    var bp = d.getElementById('bf-panel'); if (bp) { bp.addEventListener('input', invalidate); bp.addEventListener('change', invalidate); }
  }

  var api = { pppvalue: pppvalue, statisticOf: statisticOf, tailsOf: tailsOf, qnorm: qnorm, STATS: STATS, mount: mount, renderResult: renderResult, last: null };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.BayesPpp = api;
    if (root.document && root.document.addEventListener) root.document.addEventListener('DOMContentLoaded', function () { mount(root.document); });
  }
})(typeof window !== 'undefined' ? window : globalThis);
