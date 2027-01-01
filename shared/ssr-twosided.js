/* shared/ssr-twosided.js - two-sided group-sequential designs with an optional futility inner wedge, exact operating
 * characteristics by numerical integration, a two-sided simulator, and two-sided sample-size re-estimation
 * (conditional-power / "promising zone" rule on |Z|).
 *
 * Model. Information times t_1 < ... < t_K = 1 (planned information fractions); score S_k = sum of independent increments,
 * increment j ~ N(theta * dI_j, dI_j), so Z_k = S_k / sqrt(I_k). Stop at look k and reject when |Z_k| > b_k (efficacy,
 * either direction); stop for futility when |Z_k| < a_k (the inner wedge; a_k = 0 means no wedge); at the last look a_K = b_K.
 *   design()          Lan-DeMets spending (OBF "obf", Pocock "pocock", or power family {rho}) for the two-sided alpha;
 *                     optional beta spending for the wedge, binding or non-binding; returns b_k, a_k, drift, inflation
 *                     factor for the requested power, and the expected information under H0 / H1
 *   operating()       exact stage-wise stopping probabilities at any drift by Gauss-Legendre recursion over the two
 *                     continuation intervals (-b,-a) and (a,b)   [no Monte Carlo]
 *   exactTwoLook()    two looks with an information-increase rule: exact one-dimensional integral over Z_1
 *   simulate()        Monte Carlo of the same design, any K, SSR at any look, CHW or naive final statistic
 * SSR rule at look m (Chen-DeMets-Lan 2004 / Mehta-Pocock 2011 style, applied to |Z|): with the interim trend
 * theta_hat = S_m / I_m (direction of the data), conditional power CP(f) of the final test when the remaining planned
 * information is multiplied by f; if CP(1) lies in [cpLow, cpHigh) the factor is raised until CP = targetCP, limited so the
 * total information is at most maxFold times plan; otherwise f = 1. "chw" keeps the planned weights (Cui-Hung-Wang 1999),
 * so type I error is preserved; "naive" uses the ordinary statistic of the enlarged trial.
 * Boundary checks: shared/tests/unit/ssr-twosided.test.mjs compares two-sided OBF and Pocock boundaries, cumulative alpha,
 * inflation factor and expected sample size with rpact 5.0.0 and gsDesign 4.0.0. The futility wedge has no R counterpart; it is
 * checked by exact integration (alpha spent, a = 0 reduces to the plain design, large drift reduces to gsDesign's
 * one-sided type-4 probabilities) and by simulation.
 * Licence: MIT. Written from Jennison & Turnbull (2000, ch. 2-3 and 12), Lan & DeMets (1983), Cui, Hung & Wang (1999);
 * no GPL code was read or copied. Browser: window.AlmSsrTwoSided; Node: module.exports.
 */
(function (global) {
  "use strict";

  /* ---- normal functions ---- */
  function pnorm(x) {
    var z = Math.abs(x) / Math.SQRT2, e;
    if (z < 2.5) { var sum = z, term = z, n = 0; do { n++; term *= -z * z / n; sum += term / (2 * n + 1); } while (Math.abs(term) > 1e-18 * Math.abs(sum) && n < 200); e = 1 - 2 / Math.sqrt(Math.PI) * sum; }
    else { var f = 0; for (var k = 60; k >= 1; k--) f = k / 2 / (z + f); e = Math.exp(-z * z) / (Math.sqrt(Math.PI) * (z + f)); }
    return x >= 0 ? 1 - e / 2 : e / 2;
  }
  function pnormUpper(x) { return pnorm(-x); }
  function dnorm(x) { return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI); }
  function qnorm(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    var lo = -40, hi = 40, x = 0;
    for (var i = 0; i < 200; i++) { x = 0.5 * (lo + hi); if (pnorm(x) < p) lo = x; else hi = x; if (hi - lo < 1e-15 * Math.max(1, Math.abs(x))) break; }
    return 0.5 * (lo + hi);
  }

  /* ---- Gauss-Legendre ---- */
  var GL = {};
  function glRule(n) {
    if (GL[n]) return GL[n];
    var x = [], w = [], m = (n + 1) >> 1;
    for (var i = 0; i < m; i++) {
      var z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), pp, p1, p2, p3;
      for (var it = 0; it < 100; it++) {
        p1 = 1; p2 = 0;
        for (var j = 0; j < n; j++) { p3 = p2; p2 = p1; p1 = ((2 * j + 1) * z * p2 - j * p3) / (j + 1); }
        pp = n * (z * p1 - p2) / (z * z - 1);
        var dz = p1 / pp; z -= dz; if (Math.abs(dz) < 1e-15) break;
      }
      x[i] = -z; x[n - 1 - i] = z; w[i] = w[n - 1 - i] = 2 / ((1 - z * z) * pp * pp);
    }
    return (GL[n] = { x: x, w: w });
  }
  /* nodes/weights for the union of intervals, composite panels no wider than maxWidth */
  function nodesFor(intervals, maxWidth, nPer) {
    var rule = glRule(nPer || 14), xs = [], ws = [];
    intervals.forEach(function (iv) {
      var lo = iv[0], hi = iv[1]; if (!(hi > lo)) return;
      var panels = Math.max(1, Math.ceil((hi - lo) / maxWidth)), h = (hi - lo) / panels;
      for (var p = 0; p < panels; p++) {
        var c = lo + (p + 0.5) * h;
        for (var j = 0; j < rule.x.length; j++) { xs.push(c + 0.5 * h * rule.x[j]); ws.push(0.5 * h * rule.w[j]); }
      }
    });
    return { x: xs, w: ws };
  }

  /* ---- spending ---- */
  function spendFn(spec, total) {
    if (typeof spec === "string") spec = { type: spec };
    var t = spec.type, rho = spec.rho;
    if (t === "obf") { var z = qnorm(1 - total / 4); return function (u) { return u <= 0 ? 0 : u >= 1 ? total : 2 * (2 - 2 * pnorm(z / Math.sqrt(u))); }; }   // total = 2 x (one-sided Lan-DeMets OBF at total/2)
    if (t === "pocock") return function (u) { return u <= 0 ? 0 : u >= 1 ? total : total * Math.log(1 + (Math.E - 1) * u); };
    if (t === "power") return function (u) { return u <= 0 ? 0 : u >= 1 ? total : total * Math.pow(u, rho); };
    throw new Error("unknown spending function: " + t);
  }
  function betaSpendFn(spec, total) {
    // one-sided-type spending of the type II error (gsDesign/rpact conventions): OBF-type uses the normal form with total beta
    if (typeof spec === "string") spec = { type: spec };
    if (spec.type === "obf") { var z = qnorm(1 - total / 2); return function (u) { return u <= 0 ? 0 : u >= 1 ? total : 2 - 2 * pnorm(z / Math.sqrt(u)); }; }
    return spendFn(spec, total);
  }

  /* ---- exact stage-wise probabilities ---- */
  /* t: information fractions (I_K = 1 scaled by R), b[], a[]: bounds on |Z|; theta: drift per unit information (S ~ N(theta*I, I)) */
  // The searches in design() change only the bound of the last look, so the density before that look is kept (one entry per
  // look, exact inputs as the key): the same numbers without repeating the integration of the earlier looks.
  var densityCache = [];
  function operating(t, a, b, theta, o) {
    o = o || {};
    var K = t.length, nPer = o.nPer || 14, res = { rejectUpper: [], rejectLower: [], futility: [], futRaw: [], reach: [] };
    var prev = null;   // {x, w, g}: density g of S at previous look on the continuation intervals
    var reach = 1;
    for (var k = 0; k < K; k++) {
      var I = t[k], sI = Math.sqrt(I), lo = a[k] * sI, hi = b[k] * sI, dI = k ? I - t[k - 1] : I, sD = Math.sqrt(dI);
      var up = 0, dn = 0, fu = 0, mass = 1, one = !!o.oneSided, key = null, hit = null;   // oneSided: continuation (a_k, b_k) with a_k possibly < 0, no lower rejection (gsDesign type-4 layout); used to check the recursion against gsProbability
      if (k < K - 1) {
        key = [theta, nPer, one ? 1 : 0].concat(t.slice(0, k + 1), a.slice(0, k + 1), b.slice(0, k + 1)).join(",");
        hit = densityCache[k];
        if (hit && hit.key === key) {
          res.rejectUpper.push(hit.up); res.rejectLower.push(hit.dn); res.futility.push(hit.fu); res.futRaw.push(hit.fu); prev = hit.density; continue;
        }
      }
      if (k === 0) {
        up = pnormUpper((hi - theta * I) / sI); dn = one ? 0 : pnorm((-hi - theta * I) / sI); fu = one ? pnorm((lo - theta * I) / sI) : pnorm((lo - theta * I) / sI) - pnorm((-lo - theta * I) / sI);
      } else {
        mass = 0;
        for (var j = 0; j < prev.x.length; j++) {
          var m = prev.x[j] + theta * dI, wt = prev.w[j] * prev.g[j]; mass += wt;
          up += wt * pnormUpper((hi - m) / sD);
          if (one) fu += wt * pnorm((lo - m) / sD); else { dn += wt * pnorm((-hi - m) / sD); fu += wt * (pnorm((lo - m) / sD) - pnorm((-lo - m) / sD)); }
        }
      }
      res.rejectUpper.push(up); res.rejectLower.push(dn); res.futility.push(k === K - 1 ? 0 : fu); res.futRaw.push(fu);
      if (k === K - 1) { res.finalNoReject = mass - up - dn; break; }
      // density on continuation region at this look: intervals (-hi,-lo) and (lo,hi)
      var iv = one ? [[lo, hi]] : lo > 0 ? [[-hi, -lo], [lo, hi]] : [[-hi, hi]];
      var nd = nodesFor(iv, 0.6 * Math.sqrt(dI < 1e-12 ? 1e-12 : Math.min(dI, I)) * 2 + 1e-9, nPer), g = new Array(nd.x.length);
      for (var q = 0; q < nd.x.length; q++) {
        var s = nd.x[q], v;
        if (k === 0) v = dnorm((s - theta * I) / sI) / sI;
        else { v = 0; for (var j2 = 0; j2 < prev.x.length; j2++) v += prev.w[j2] * prev.g[j2] * dnorm((s - prev.x[j2] - theta * dI) / sD) / sD; }
        g[q] = v;
      }
      prev = { x: nd.x, w: nd.w, g: g };
      densityCache[k] = { key: key, up: up, dn: dn, fu: fu, density: prev };
    }
    var rej = 0; for (var i = 0; i < K; i++) rej += res.rejectUpper[i] + res.rejectLower[i];
    res.powerEither = rej; res.powerUpper = res.rejectUpper.reduce(function (s, v) { return s + v; }, 0);
    // stopping probability at each look (stop = reject either side or futility; last look: everything stops)
    res.stop = res.rejectUpper.map(function (u, i) { return u + res.rejectLower[i] + (i === K - 1 ? res.finalNoReject : res.futility[i]); });
    return res;
  }

  function expectedInfo(t, op) { var e = 0; for (var k = 0; k < t.length; k++) e += t[k] * op.stop[k]; return e; }

  // Root of a continuous f that rises from negative to positive on [lo, hi] (Brent). Without a sign change it returns the
  // end the bisection used before would have run to. About 8 evaluations instead of 45; the searches in design() are nested.
  function root(f, lo, hi, tol) {
    var a = lo, b = hi, fa = f(a), fb = f(b);
    if (!(fa < 0)) return a;
    if (!(fb > 0)) return b;
    var c = a, fc = fa, d = b - a, e = d;
    for (var it = 0; it < 200; it++) {
      if ((fb > 0) === (fc > 0)) { c = a; fc = fa; d = b - a; e = d; }
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      var tl = 2 * 2.220446049250313e-16 * Math.abs(b) + 0.5 * tol, m = 0.5 * (c - b);
      if (Math.abs(m) <= tl || fb === 0) break;
      if (Math.abs(e) >= tl && Math.abs(fa) > Math.abs(fb)) {
        var s = fb / fa, p, q, r;
        if (a === c) { p = 2 * m * s; q = 1 - s; } else { q = fa / fc; r = fb / fc; p = s * (2 * m * q * (q - r) - (b - a) * (r - 1)); q = (q - 1) * (r - 1) * (s - 1); }
        if (p > 0) q = -q; else p = -p;
        if (2 * p < Math.min(3 * m * q - Math.abs(tl * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = m; e = m; }
      } else { d = m; e = m; }
      a = b; fa = fb; b += Math.abs(d) > tl ? d : (m > 0 ? tl : -tl); fb = f(b);
    }
    return b;
  }

  /* ---- design ---- */
  function design(o) {
    var K = o.infoFracs ? o.infoFracs.length : o.K, t = o.infoFracs ? o.infoFracs.slice() : []; if (!o.infoFracs) for (var i = 1; i <= K; i++) t.push(i / K);
    if (K < 2) throw new Error("at least 2 looks");
    for (i = 0; i < K; i++) if (!(t[i] > 0) || (i && !(t[i] > t[i - 1]))) throw new Error("infoFracs must increase");
    if (Math.abs(t[K - 1] - 1) > 1e-12) throw new Error("the last information fraction must be 1");
    var alpha = o.alpha == null ? 0.05 : +o.alpha, power = o.power == null ? 0.8 : +o.power, beta = 1 - power;     // alpha is the TWO-SIDED total
    if (!(alpha > 0 && alpha < 1) || !(power > 0 && power < 1)) throw new Error("alpha and power must be in (0, 1)");
    var spend = spendFn(o.spend || "obf", alpha), nPer = o.nPer || 14;
    var powerType = o.powerType || "upper";                        // 'upper' (rpact / gsDesign convention) = reject in the direction of theta; 'either' = reject in either direction
    var fut = o.futility ? { spend: betaSpendFn(o.futility.spend || "obf", beta), binding: !!o.futility.binding } : null;

    function efficacy(aVec) {    // b_k from the H0 recursion, spending increments; continuation uses wedge aVec (binding) or none
      var b = [], inc = [];
      for (var k = 0; k < K; k++) inc.push(spend(t[k]) - (k ? spend(t[k - 1]) : 0));
      for (k = 0; k < K; k++) {
        var aa = (aVec ? aVec.slice(0, k) : new Array(k).fill(0)).concat([0]);
        b.push(root(function (x) { var op = operating(t.slice(0, k + 1), aa, b.concat([x]), 0, { nPer: nPer }); return inc[k] - op.rejectUpper[k] - op.rejectLower[k]; }, 0, 9, 1e-13));
      }
      return b;
    }
    function powerAt(b, a, psi) { var op = operating(t, a, b, psi, { nPer: nPer }); return powerType === "upper" ? op.powerUpper : op.powerEither; }
    function solvePsi(b, a) { return root(function (m) { return powerAt(b, a, m) - power; }, 0, 14, 1e-13); }

    var b = efficacy(null), a = new Array(K).fill(0), psi;
    if (!fut) psi = solvePsi(b, a);
    else {
      // wedge: a_k (k < K) spends beta under psi; psi is the drift for which the final continuation mass equals the unspent beta
      function wedgeFor(psi, bVec) {
        var aVec = [], spent = 0;
        for (var k = 0; k < K - 1; k++) {
          var target = fut.spend(t[k]) - (k ? fut.spend(t[k - 1]) : 0), lo = 0, hi = bVec[k];
          var atMax = operating(t.slice(0, k + 1), aVec.concat([bVec[k]]), bVec.slice(0, k + 1), psi, { nPer: nPer }).futRaw[k];
          if (atMax <= target) { aVec.push(bVec[k]); continue; }
          aVec.push(root(function (x) { return operating(t.slice(0, k + 1), aVec.concat([x]), bVec.slice(0, k + 1), psi, { nPer: nPer }).futRaw[k] - target; }, lo, hi, 1e-13));
        }
        aVec.push(bVec[K - 1]); return aVec;
      }
      var bCur = b, aCur;
      for (var round = 0; round < (fut.binding ? 60 : 1); round++) {
        // solve psi so that P_psi(no rejection) = beta with the wedge in force
        psi = root(function (mp) { var opn = operating(t, wedgeFor(mp, bCur), bCur, mp, { nPer: nPer }); return (powerType === "upper" ? opn.powerUpper : opn.powerEither) - power; }, 0.5, 14, 1e-12);
        aCur = wedgeFor(psi, bCur);
        if (!fut.binding) break;
        var bNew = efficacy(aCur), dmax = 0; for (i = 0; i < K; i++) dmax = Math.max(dmax, Math.abs(bNew[i] - bCur[i])); bCur = bNew; if (dmax < 1e-11) break;
      }
      b = bCur; a = aCur; a[K - 1] = b[K - 1];
    }
    var zA = qnorm(1 - alpha / 2), zB = qnorm(power);
    var inflation = Math.pow(psi / (zA + zB), 2);   // I_K / I_fixed, fixed-design information for the same two-sided alpha and power (either-direction power ~ upper-tail power)
    var op0 = operating(t, a, b, 0, { nPer: nPer }), op1 = operating(t, a, b, psi, { nPer: nPer });
    var cum = [], c = 0; for (i = 0; i < K; i++) { c += op0.rejectUpper[i] + op0.rejectLower[i]; cum.push(c); }
    return { K: K, t: t, alpha: alpha, power: power, crit: b, futilityBounds: a, drift: psi, inflation: inflation,
      cumAlphaSpent: cum, typeIError: c,
      asnH0: inflation * expectedInfo(t, op0), asnH1: inflation * expectedInfo(t, op1),   // fixed-design units, as rpact's averageSampleNumber / gsDesign's en
      op0: op0, op1: op1, binding: !!(fut && fut.binding), spec: { spend: o.spend || "obf", futility: o.futility || null, powerType: powerType } };
  }

  /* ---- SSR ---- */
  function condPower(ctx, f, zsTrend) {
    // ctx: {w: planned weights of later stages (sqrt of planned info increments), dI: planned increments, zcum: weighted sum of observed z so far,
    //       normK, bK}; later z_j ~ N(thetaHat*sqrt(f*dI_j), 1); CHW final statistic sum(w z)/normK
    var mu = 0, i;
    for (i = 0; i < ctx.dI.length; i++) mu += ctx.w[i] * zsTrend * Math.sqrt(f * ctx.dI[i]);
    var sd = ctx.sdLater, c = ctx.bK * ctx.normK;
    return pnormUpper((c - ctx.zcum - mu) / sd) + pnorm((-c - ctx.zcum - mu) / sd);
  }
  function ssrFactor(planned, m, zObs, rule) {
    // planned: {t, crit}; m: index of the SSR look (0-based); zObs: observed cumulative Z at look m; returns f >= 1
    rule = rule || {};
    var cpLow = rule.cpLow == null ? 0.36 : rule.cpLow, cpHigh = rule.cpHigh == null ? 0.8 : rule.cpHigh, maxFold = rule.maxFold == null ? 2 : rule.maxFold, target = rule.targetCP == null ? 0.8 : rule.targetCP;
    var t = planned.t, K = t.length, Im = t[m], dI = [], w = [];
    for (var j = m + 1; j < K; j++) { dI.push(t[j] - t[j - 1]); w.push(Math.sqrt(t[j] - t[j - 1])); }
    var wsum2 = 0; for (j = 0; j < K; j++) wsum2 += (j ? t[j] - t[j - 1] : t[0]);
    var normK = Math.sqrt(wsum2), thetaHat = zObs / Math.sqrt(Im);              // trend (signed, drift per unit information)
    // CHW cumulative statistic at look m is sum_{j<=m} w_j z_j / sqrt(sum w^2) with planned weights = zObs when no earlier SSR; zcum = zObs*sqrt(Im)
    var ctx = { w: w, dI: dI, zcum: zObs * Math.sqrt(Im), normK: normK, bK: planned.crit[K - 1], sdLater: Math.sqrt(w.reduce(function (s, x) { return s + x * x; }, 0)) };
    var cp1 = condPower(ctx, 1, thetaHat);
    if (!(cp1 >= cpLow && cp1 < cpHigh)) return { f: 1, cp: cp1, triggered: false };
    var fMax = (maxFold - Im) / (1 - Im);                                        // total information <= maxFold * plan
    if (!(fMax > 1)) return { f: 1, cp: cp1, triggered: false };
    if (condPower(ctx, fMax, thetaHat) < target) return { f: fMax, cp: cp1, triggered: true };
    var lo = 1, hi = fMax; for (var it = 0; it < 80; it++) { var mid = 0.5 * (lo + hi); if (condPower(ctx, mid, thetaHat) < target) lo = mid; else hi = mid; }
    return { f: hi, cp: cp1, triggered: true };
  }

  /* exact two-look: look 1 at t[0], final bound b2; optional wedge a1; returns power, ASN, probability the rule is triggered, mean factor */
  function exactTwoLook(d, theta, rule) {
    if (d.K !== 2) throw new Error("exactTwoLook needs a two-look design");
    rule = rule || {};
    var method = rule.method || "chw", t1 = d.t[0], b1 = d.crit[0], a1 = d.futilityBounds[0], b2 = d.crit[1], sI = Math.sqrt(t1);
    var upI = pnormUpper(b1 - theta * sI), dnI = pnorm(-b1 - theta * sI), futI = pnorm(a1 - theta * sI) - pnorm(-a1 - theta * sI);
    // the factor is discontinuous where conditional power crosses cpLow / cpHigh: split the integration there (cp is increasing in |z|)
    var cuts = [];
    if (!rule.off) {
      var cpAt = function (zz) { return ssrFactor(d, 0, zz, rule).cp; }, lows = [rule.cpLow == null ? 0.36 : rule.cpLow, rule.cpHigh == null ? 0.8 : rule.cpHigh];
      lows.forEach(function (lv) {
        var lo = a1 > 0 ? a1 : 0, hi = b1;
        if (cpAt(lo) < lv && cpAt(hi) >= lv) { for (var it = 0; it < 100; it++) { var mid = 0.5 * (lo + hi); if (cpAt(mid) < lv) lo = mid; else hi = mid; } cuts.push(0.5 * (lo + hi)); }
      });
    }
    function splitAt(lo, hi) { var pts = [lo].concat(cuts.filter(function (c) { return c > lo && c < hi; }), [hi]).sort(function (x, y) { return x - y; }), out = []; for (var i = 0; i + 1 < pts.length; i++) out.push([pts[i], pts[i + 1]]); return out; }
    var ivs = []; splitAt(a1 > 0 ? a1 : 0, b1).forEach(function (iv) { ivs.push(iv); ivs.push([-iv[1], -iv[0]]); });
    var nd = nodesFor(ivs, 0.4, 24), rej = upI + dnI, asn = t1 * (upI + dnI + futI), trig = 0, fsum = 0, pc = 0;
    for (var q = 0; q < nd.x.length; q++) {
      var z = nd.x[q], dens = nd.w[q] * dnorm(z - theta * sI), res = rule.off ? { f: 1, triggered: false } : ssrFactor(d, 0, z, rule), f = res.f;
      var dI = 1 - t1, mean2 = theta * Math.sqrt(f * dI), pRej;
      if (method === "chw") {
        // final z2 ~ N(mean2, 1); CHW statistic (sqrt(t1) z1 + sqrt(dI) z2) / 1 ; reject if |.| > b2
        var c = b2, base = Math.sqrt(t1) * z, sd = Math.sqrt(dI);
        pRej = pnormUpper((c - base - sd * mean2) / sd) + pnorm((-c - base - sd * mean2) / sd);
      } else {
        // naive: statistic S/sqrt(I) of the enlarged trial: (sqrt(t1) z1 + sqrt(f dI) z2) / sqrt(t1 + f dI)
        var I2 = t1 + f * dI, sdn = Math.sqrt(f * dI), basen = Math.sqrt(t1) * z;
        pRej = pnormUpper((b2 * Math.sqrt(I2) - basen - sdn * mean2) / sdn) + pnorm((-b2 * Math.sqrt(I2) - basen - sdn * mean2) / sdn);
      }
      rej += dens * pRej; asn += dens * (t1 + f * dI); pc += dens;
      if (res.triggered) { trig += dens; } fsum += dens * f;
    }
    return { power: rej, asn: asn, triggered: trig, meanFactorOnContinue: pc > 0 ? fsum / pc : 1, pContinue: pc, stopAt1: upI + dnI + futI };
  }

  /* ---- RNG and simulator ---- */
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    function sm() { s = (s + 0x9e3779b9) | 0; var t = s ^ (s >>> 16); t = Math.imul(t, 0x21f0aaad); t ^= t >>> 15; t = Math.imul(t, 0x735a2d97); return (t ^ (t >>> 15)) >>> 0; }
    var a = sm(), b = sm(), c = sm(), d = sm();
    function next() { var r = Math.imul(b, 5); r = ((r << 7) | (r >>> 25)); r = Math.imul(r, 9); var t = b << 9; c ^= a; d ^= b; b ^= c; a ^= d; c ^= t; d = (d << 11) | (d >>> 21); return r >>> 0; }
    var spare = null;
    function u() { return ((next() >>> 5) * 67108864 + (next() >>> 6) + 0.5) / 9007199254740992; }
    function norm() { if (spare !== null) { var z = spare; spare = null; return z; } var r = Math.sqrt(-2 * Math.log(u())), th = 2 * Math.PI * u(); spare = r * Math.sin(th); return r * Math.cos(th); }
    return { u: u, norm: norm };
  }
  function simulate(d, theta, o) {
    o = o || {};
    var nSim = o.nSim || 100000, r = rng(o.seed == null ? 1 : o.seed), K = d.K, t = d.t, rule = o.rule || null, m = rule && rule.look != null ? rule.look : 0, method = (rule && rule.method) || "chw";
    var rej = 0, rejU = 0, asn = 0, trig = 0, stopAt = new Array(K).fill(0), fsum = 0, nCont = 0;
    for (var s = 0; s < nSim; s++) {
      var S = 0, I = 0, zw = 0, wn = 0, f = 1, done = false, rejected = false, usedI = 0;
      for (var k = 0; k < K; k++) {
        var dI = (k ? t[k] - t[k - 1] : t[0]) * (k > m && rule ? f : 1), sD = Math.sqrt(dI);
        var inc = theta * dI + sD * r.norm(); S += inc; I += dI;
        var zk = S / Math.sqrt(I), zdec;
        if (method === "chw" && rule) { var wk = Math.sqrt(k ? t[k] - t[k - 1] : t[0]); zw += wk * (inc / sD); wn += wk * wk; zdec = zw / Math.sqrt(wn); } else zdec = zk;
        if (Math.abs(zdec) > d.crit[k]) { done = true; rejected = true; if (zdec > 0) rejU++; stopAt[k]++; usedI = I; break; }
        if (k < K - 1 && Math.abs(zdec) < d.futilityBounds[k]) { done = true; stopAt[k]++; usedI = I; break; }
        if (k === K - 1) { stopAt[k]++; usedI = I; break; }
        if (rule && k === m) { var res = ssrFactor(d, m, zdec, rule); f = res.f; if (res.triggered) trig++; fsum += f; nCont++; }
      }
      if (rejected) rej++; asn += usedI;
    }
    return { power: rej / nSim, powerUpper: rejU / nSim, asn: asn / nSim, triggered: trig / nSim, meanFactor: nCont ? fsum / nCont : 1, stopAt: stopAt.map(function (c) { return c / nSim; }), nSim: nSim };
  }

  var api = { design: design, operating: operating, exactTwoLook: exactTwoLook, ssrFactor: ssrFactor, simulate: simulate, _internal: { pnorm: pnorm, qnorm: qnorm, glRule: glRule, spendFn: spendFn } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.AlmSsrTwoSided = api;
})(typeof window !== "undefined" ? window : globalThis);
