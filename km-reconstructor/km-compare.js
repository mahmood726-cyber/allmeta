/* km-reconstructor/km-compare.js - two-arm comparison of reconstructed IPD, as R IPDfromKM::survreport(arms = 2)
 * reports it: the Cox proportional-hazards log hazard ratio of arm 2 versus arm 1 with its standard error
 * (survival::coxph, Efron ties, the default), the hazard ratio with its 95% Wald CI, the coxph score test
 * (survreport's "Logrank test p-value", summary(coxph)$sctest) and the survival::survdiff log-rank test.
 * Times are first merged as survival's aeqSurv() does (timefix = TRUE in coxph / survdiff).
 * Pure functions, no DOM: index.html calls AlmKmCompare.compare(arm1Ipd, arm2Ipd); tests/b5_two_arm.test.cjs checks
 * every number against R on fixtures/b5-two-arm.R. MIT, like the rest of the page (it is not derived from IPDfromKM).
 */
(function (root) {
  "use strict";
  var Z975 = 1.959963984540054;               // qnorm(0.975)

  // survival::aeqSurv: sorted unique finite times; a gap <= sqrt(eps), or <= sqrt(eps) * mean(|time|), ties them to
  // the earlier time
  function timefix(times) {
    var tol = Math.sqrt(2.220446049250313e-16);
    var y = Array.from(new Set(times.filter(Number.isFinite))).sort(function (a, b) { return a - b; });
    if (y.length < 2) return times.slice();
    var mean = y.reduce(function (s, v) { return s + Math.abs(v) / y.length; }, 0);   // not sum / n: the sum can overflow
    var cuts = [y[0]], tied = false;
    for (var i = 1; i < y.length; i++) {
      var dy = y[i] - y[i - 1];
      if (dy <= tol || dy / mean <= tol) tied = true; else cuts.push(y[i]);
    }
    if (!tied) return times.slice();
    return times.map(function (t) {            // findInterval(t, cuts): the last cut <= t
      var lo = 0, hi = cuts.length - 1;
      while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (cuts[mid] <= t) lo = mid; else hi = mid - 1; }
      return cuts[lo];
    });
  }

  // P(chi-square with 1 df > x) = erfc(sqrt(x / 2)) = Q(1/2, x/2), regularised upper incomplete gamma
  // (series / continued fraction, relative error ~1e-15)
  function pchisq1Upper(x) {
    if (!(x >= 0)) return NaN;
    if (x === 0) return 1;
    var a = 0.5, z = x / 2, lg = 0.5723649429247001;   // lgamma(1/2) = log(sqrt(pi))
    if (z < a + 1) {
      var ap = a, sum = 1 / a, del = sum;
      for (var n = 0; n < 1000; n++) { ap += 1; del *= z / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-17) break; }
      return 1 - sum * Math.exp(-z + a * Math.log(z) - lg);
    }
    var b = z + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
    for (var i = 1; i < 1000; i++) {
      var an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; var dl = d * c; h *= dl; if (Math.abs(dl - 1) < 1e-17) break;
    }
    return Math.exp(-z + a * Math.log(z) - lg) * h;
  }

  // rows {time, event, x}: per distinct event time, the risk set and the deaths, after timefix
  function eventTimes(rows) {
    var tf = timefix(rows.map(function (r) { return r.time; }));
    var d = rows.map(function (r, i) { return { t: tf[i], e: r.event === 1 ? 1 : 0, x: r.x }; });
    var ts = Array.from(new Set(d.filter(function (r) { return r.e === 1; }).map(function (r) { return r.t; })))
      .sort(function (a, b) { return a - b; });
    return ts.map(function (t) {
      var n = 0, n1 = 0, dd = 0, d1 = 0;
      d.forEach(function (r) {
        if (r.t >= t) { n++; n1 += r.x; }
        if (r.t === t && r.e === 1) { dd++; d1 += r.x; }
      });
      return { n: n, n1: n1, d: dd, d1: d1 };
    });
  }

  // Efron partial log-likelihood of a single 0/1 covariate, with its score and information
  // For beta > 0 every sum is scaled by exp(-beta) (log A gains beta back), so exp(beta) never overflows: a first
  // Newton step of ~+800 gave exp(beta) = Inf, a NaN likelihood that was accepted, and "HR NaN" reported as
  // estimable (Codex review of #826).
  function efron(ev, beta) {
    var pos = beta > 0, eb = Math.exp(pos ? -beta : beta), c0 = pos ? eb : 1, c1 = pos ? 1 : eb, ll = 0, u = 0, inf = 0;
    ev.forEach(function (k) {
      var s0R = (k.n - k.n1) * c0 + k.n1 * c1, s1R = k.n1 * c1;   // sums over the risk set of exp(bx) and x exp(bx)
      var s0D = (k.d - k.d1) * c0 + k.d1 * c1, s1D = k.d1 * c1;   // the same over the deaths (both x exp(-beta) if beta > 0)
      ll += beta * k.d1; u += k.d1;
      for (var r = 0; r < k.d; r++) {
        var f = r / k.d, A = s0R - f * s0D, B = s1R - f * s1D, m = B / A;
        ll -= Math.log(A) + (pos ? beta : 0); u -= m; inf += m - m * m;   // x^2 = x for a 0/1 covariate
      }
    });
    return { ll: ll, u: u, inf: inf };
  }

  function cox(rows) {
    var ev = eventTimes(rows);
    var d1 = ev.reduce(function (s, k) { return s + k.d1; }, 0), d = ev.reduce(function (s, k) { return s + k.d; }, 0);
    var f0 = efron(ev, 0);
    var scoreChisq = f0.inf > 0 ? f0.u * f0.u / f0.inf : NaN;
    var out = { events: d, scoreChisq: scoreChisq, scoreP: pchisq1Upper(scoreChisq), loglik0: f0.ll };
    // Monotone partial likelihood (complete separation): the coefficient is infinite. With a 0/1 covariate
    // the likelihood rises without bound towards +inf when every arm-1 death happens with no arm-2 subject
    // at risk, and towards -inf when every arm-2 death happens with no arm-1 subject at risk. This covers
    // "all events in one arm" and also events in both arms that never overlap in time (arm 1 dies out
    // before arm 2's deaths): Newton then stopped at log HR -21.7, SE 29433, reported as estimable,
    // where coxph warns that the coefficient may be infinite (Codex review of #762/#826/#830).
    var towardsPlus = ev.every(function (k) { return k.d - k.d1 === 0 || k.n1 === 0; });
    var towardsMinus = ev.every(function (k) { return k.d1 === 0 || k.n - k.n1 === 0; });
    if (d1 === 0 || d1 === d || towardsPlus || towardsMinus) {
      out.estimable = false; out.separation = towardsPlus ? "+inf" : "-inf"; return out;
    }
    // survival's coxfit6 iteration (coxph.control: eps 1e-9, iter.max 20), so the estimate is coxph's, not only the
    // likelihood maximum: Newton steps from 0; stop when |1 - previous loglik / new loglik| <= eps (not while halving);
    // a step that lowers the loglik is halved back towards the last accepted beta. The SE is from the final beta.
    // A step to a non-finite loglik or a non-finite beta counts as a decrease and is halved. The fit is reported only
    // when it converged (coxph's criterion) to a finite beta with a positive information; otherwise it is not
    // estimable rather than shown as numbers (Codex #826: "HR NaN (95% CI NaN to NaN)" with estimable true).
    var beta = 0, ll = f0.ll, nb = f0.u / f0.inf, f = efron(ev, nb), halving = false, converged = false;
    for (var it = 1; it <= 20; it++) {
      var bad = !Number.isFinite(nb) || !Number.isFinite(f.ll);
      if (!bad && Math.abs(1 - ll / f.ll) <= 1e-9 && !halving) { beta = nb; converged = true; break; }
      if (it === 20) { beta = nb; break; }
      if (bad || f.ll < ll) { halving = true; nb = Number.isFinite(nb) ? (nb + beta) / 2 : beta + (nb > 0 ? 1 : -1); }
      else { halving = false; ll = f.ll; beta = nb; nb = beta + f.u / f.inf; }
      f = efron(ev, nb);
    }
    var se = 1 / Math.sqrt(f.inf);
    if (!converged || !Number.isFinite(beta) || !Number.isFinite(se) || !(f.inf > 0)) {
      out.estimable = false; out.separation = null; out.notConverged = true; return out;
    }
    out.estimable = true; out.beta = beta; out.se = se; out.loglik = f.ll;
    out.hr = Math.exp(beta); out.lo = Math.exp(beta - Z975 * se); out.hi = Math.exp(beta + Z975 * se);
    out.waldP = pchisq1Upper((beta / se) * (beta / se));
    return out;
  }

  // survival::survdiff(rho = 0): observed and expected events per arm, chi-square on 1 df
  function logrank(rows) {
    var ev = eventTimes(rows), o1 = 0, e1 = 0, v = 0, dAll = 0;
    ev.forEach(function (k) {
      o1 += k.d1; e1 += k.d * k.n1 / k.n; dAll += k.d;
      if (k.n > 1) v += k.d * (k.n1 / k.n) * (1 - k.n1 / k.n) * (k.n - k.d) / (k.n - 1);
    });
    var chisq = v > 0 ? (o1 - e1) * (o1 - e1) / v : NaN;
    return { observed: [dAll - o1, o1], expected: [dAll - e1, e1], chisq: chisq, p: pchisq1Upper(chisq) };
  }

  // arm1, arm2: [{time, event}] as reconstructed; arm 2 versus arm 1 (survreport codes treat 1 and 2 the same way)
  function compare(arm1, arm2) {
    if (!arm1 || !arm2 || !arm1.length || !arm2.length) throw new Error("both arms need a reconstruction");
    var rows = arm1.map(function (r) { return { time: r.time, event: r.event, x: 0 }; })
      .concat(arm2.map(function (r) { return { time: r.time, event: r.event, x: 1 }; }));
    return { n: [arm1.length, arm2.length], cox: cox(rows), logrank: logrank(rows) };
  }

  root.AlmKmCompare = { compare: compare, cox: cox, logrank: logrank, timefix: timefix, pchisq1Upper: pchisq1Upper };
})(typeof window !== "undefined" ? window : globalThis);
