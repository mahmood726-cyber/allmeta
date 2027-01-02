/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 4.8-0 (GPL (>= 2)); R itself (GPL-2-or-later).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* pubbias-tests: test of excess significance, a port of metafor 4.8-0 tes() (read from the metafor namespace
 * in webR: tes(), .tes.intfun(), .tes.lim(), print.tes(), and stats::prop.test(), binom.test(), uniroot()).
 *
 *   O     = number of studies with a significant z = (yi - H0) / sei at level alpha (alternative two.sided,
 *           greater or less);
 *   E     = sum of the studies' power to detect theta at that level. Without tau^2 (or tau^2 = 0) the power is
 *           a normal tail; with tau^2 > 0 (a random-effects fit) it is the power averaged over N(theta, tau^2),
 *           integrated over theta +- 5 tau with stats::integrate() (QUADPACK dqags, ported below), at metafor's
 *           default rel.tol = abs.tol = .Machine$double.eps^0.25 or a tighter one (opts.relTol; tes(..., rel.tol =));
 *   test  = "chi2" (prop.test(O, k, p = E/k, correct = FALSE)), "binom" (binom.test(O, k, p = E/k)) or
 *           "exact" (the Poisson-binomial distribution of the number of significant studies). As in tes(), the
 *           default is "exact" when the number of terms it sums is at most 10^6, otherwise "chi2". The exact
 *           distribution is computed by convolution, which equals metafor's sum over all combn() subsets;
 *   theta.lim: the theta at which the test's p-value equals tes.alpha (uniroot() with metafor's interval,
 *           extendInt and default tol, ported with R's zeroin), or for tes.alternative = "two.sided" the
 *           pair from "greater" and "less" at tes.alpha / 2. NA ("not estimable") where metafor gives NA.
 *           uniroot()'s tolerance is absolute (.Machine$double.eps^0.25 = 1.2e-4); opts.limTol sets another one,
 *           for effects on a small scale (the panel then also shows the root to a tolerance relative to the scale).
 * theta is the fixed-effect estimate (tes(yi, vi) default), the estimate of a fitted rma() model (tau^2 from
 * that fit is then used, as in tes(rma_fit)), or a value the user gives. No DOM. Validated against metafor
 * 4.8-0 on the 169-dataset corpus (hub/shared/tests/unit/b3-tes.test.mjs). */
(function (g) {
  'use strict';
  const TESTS = ['chi2', 'binom', 'exact'];
  const ALTS = ['two.sided', 'greater', 'less'];
  const DBL_EPS = 2.220446049250313e-16;
  const SQRT_EPS = Math.sqrt(DBL_EPS);
  const UNIROOT_TOL = Math.pow(DBL_EPS, 0.25);

  // ---- normal distribution ----
  // erfc by Numerical Recipes erfccheb (relative error ~1e-16).
  const COF = [-1.3026537197817094, 6.4196979235649026e-1, 1.9476473204185836e-2,
    -9.561514786808631e-3, -9.46595344482036e-4, 3.66839497852761e-4,
    4.2523324806907e-5, -2.0278578112534e-5, -1.624290004647e-6, 1.303655835580e-6,
    1.5626441722e-8, -8.5238095915e-8, 6.529054439e-9, 5.059343495e-9,
    -9.91364156e-10, -2.27365122e-10, 9.6467911e-11, 2.394038e-12, -6.886027e-12,
    8.94487e-13, 3.13092e-13, -1.12708e-13, 3.81e-16, 7.106e-15, -1.523e-15,
    -9.4e-17, 1.21e-16, -2.8e-17];
  function erfccheb(z) {
    let d = 0, dd = 0, tmp; const t = 2 / (2 + z), ty = 4 * t - 2;
    for (let j = COF.length - 1; j > 0; j--) { tmp = d; d = ty * d - dd + COF[j]; dd = tmp; }
    return t * Math.exp(-z * z + 0.5 * (COF[0] + ty * d) - dd);
  }
  // pnorm(x) (lower tail) and 1 - pnorm(x), each accurate in its own tail.
  function pnormLower(x) {
    if (Number.isNaN(x)) return NaN;
    if (x === -Infinity) return 0; if (x === Infinity) return 1;
    return x < 0 ? 0.5 * erfccheb(-x / Math.SQRT2) : 1 - 0.5 * erfccheb(x / Math.SQRT2);
  }
  const pnormUpper = (x) => pnormLower(-x);
  const dnorm = (x, m, s) => Math.exp(-0.5 * ((x - m) / s) * ((x - m) / s)) / (s * 2.5066282746310002);
  // qnorm: Wichura AS241 (PPND16), relative accuracy ~1e-16, as R's qnorm().
  function qnorm(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    const q = p - 0.5;
    if (Math.abs(q) <= 0.425) {
      const r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608) /
        (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    let r = q < 0 ? p : 1 - p, val;
    r = Math.sqrt(-Math.log(r));
    if (r <= 5) {
      r -= 1.6;
      val = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r + 1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r + 1.42343711074968357734) /
        (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r + 0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
    } else {
      r -= 5;
      val = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r + 0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r + 6.6579046435011037772) /
        (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r + 7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983220655588793769) * r + 1);
    }
    return q < 0 ? -val : val;
  }

  // ---- binomial distribution (R's dbinom_raw: Loader's saddle-point form) ----
  const LN_2PI = 1.837877066409345483560659472811;
  function lnfactSmall(n) { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; }
  function stirlerr(n) { // log(n!) - log(sqrt(2 pi n) (n/e)^n), integer n >= 0
    const S0 = 1 / 12, S1 = 1 / 360, S2 = 1 / 1260, S3 = 1 / 1680, S4 = 1 / 1188;
    if (n <= 15) return n === 0 ? 0 : lnfactSmall(n) - (n + 0.5) * Math.log(n) + n - 0.5 * LN_2PI;
    const nn = n * n;
    if (n > 500) return (S0 - S1 / nn) / n;
    if (n > 80) return (S0 - (S1 - S2 / nn) / nn) / n;
    if (n > 35) return (S0 - (S1 - (S2 - S3 / nn) / nn) / nn) / n;
    return (S0 - (S1 - (S2 - (S3 - S4 / nn) / nn) / nn) / nn) / n;
  }
  function bd0(x, np) {
    if (Math.abs(x - np) < 0.1 * (x + np)) {
      let v = (x - np) / (x + np); let s = (x - np) * v; let ej = 2 * x * v; v *= v;
      for (let j = 1; j < 1000; j++) { ej *= v; const s1 = s + ej / (2 * j + 1); if (s1 === s) return s1; s = s1; }
      return s;
    }
    return x * Math.log(x / np) + np - x;
  }
  function dbinom(x, n, p) {
    const q = 1 - p;
    if (x < 0 || x > n) return 0;
    if (p === 0) return x === 0 ? 1 : 0;
    if (q === 0) return x === n ? 1 : 0;
    if (x === 0) return n === 0 ? 1 : Math.exp(p < 0.1 ? -bd0(n, n * q) - n * p : n * Math.log(q));
    if (x === n) return Math.exp(q < 0.1 ? -bd0(n, n * p) - n * q : n * Math.log(p));
    const lc = stirlerr(n) - stirlerr(x) - stirlerr(n - x) - bd0(x, n * p) - bd0(n - x, n * q);
    const lf = LN_2PI + Math.log(x) + Math.log1p(-x / n);
    return Math.exp(lc - 0.5 * lf);
  }
  // pbinom(x, n, p, lower.tail): sum of point probabilities on the shorter side.
  function pbinom(x, n, p, lower) {
    x = Math.floor(x + 1e-7);
    if (x < 0) return lower ? 0 : 1;
    if (x >= n) return lower ? 1 : 0;
    let lo = 0, hi = 0;
    for (let i = 0; i <= x; i++) lo += dbinom(i, n, p);
    for (let i = x + 1; i <= n; i++) hi += dbinom(i, n, p);
    // the smaller sum is the accurate one; the other is its complement
    if (lower) return lo <= hi ? lo : 1 - hi;
    return hi <= lo ? hi : 1 - lo;
  }
  function binomTestP(x, n, p, alt) { // stats::binom.test()$p.value
    if (alt === 'less') return pbinom(x, n, p, true);
    if (alt === 'greater') return pbinom(x - 1, n, p, false);
    if (p === 0) return x === 0 ? 1 : 0;
    if (p === 1) return x === n ? 1 : 0;
    const relErr = 1 + 1e-7, d = dbinom(x, n, p), m = n * p;
    let pv;
    if (x === m) pv = 1;
    else if (x < m) {
      let y = 0; for (let i = Math.ceil(m); i <= n; i++) if (dbinom(i, n, p) <= d * relErr) y++;
      pv = pbinom(x, n, p, true) + pbinom(n - y, n, p, false);
    } else {
      let y = 0; for (let i = 0; i <= Math.floor(m); i++) if (dbinom(i, n, p) <= d * relErr) y++;
      pv = pbinom(y - 1, n, p, true) + pbinom(x - 1, n, p, false);
    }
    return Math.min(1, pv);
  }
  // stats::prop.test(x, n, p, alternative, correct) for one proportion: statistic and p-value.
  function propTest(x, n, p, alt, correct) {
    if (!(p > 0 && p < 1)) throw Error("prop.test: elements of 'p' must be in (0,1)");
    const yates = Math.min(correct ? 0.5 : 0, Math.abs(x - n * p));
    const e1 = n * p, e2 = n * (1 - p);
    const X2 = (Math.abs(x - e1) - yates) ** 2 / e1 + (Math.abs((n - x) - e2) - yates) ** 2 / e2;
    let pval;
    if (alt === 'two.sided') pval = 2 * pnormUpper(Math.sqrt(X2)); // pchisq(X2, 1, lower.tail = FALSE)
    else {
      const z = Math.sign(x / n - p) * Math.sqrt(X2);
      pval = alt === 'less' ? pnormLower(z) : pnormUpper(z);
    }
    return { X2, pval };
  }

  // R's sum() accumulates in extended precision; compensated (Neumaier) summation reproduces it to the last bit
  // in practice, which matters where E is within rounding of k (prop.test then divides by k - E).
  function ksum(xs) {
    let s = 0, c = 0;
    for (const x of xs) { const t = s + x; c += Math.abs(s) >= Math.abs(x) ? (s - t) + x : (x - t) + s; s = t; }
    return s + c;
  }

  // ---- stats::integrate(): QUADPACK dqags (21-point Gauss-Kronrod, bisection, epsilon-algorithm extrapolation),
  // ported from R's integrate.c (rdqagse, rdqk21, rdqpsrt, rdqelg) so that the power under tau^2 > 0 is the value
  // metafor gets, including with its default rel.tol = abs.tol = .Machine$double.eps^0.25. ----
  const XGK = [0.995657163025808080735527280689003, 0.973906528517171720077964012084452, 0.930157491355708226001207180059508,
    0.865063366688984510732096688423493, 0.780817726586416897063717578345042, 0.679409568299024406234327365114874,
    0.562757134668604683339000099272694, 0.433395394129247190799265943165784, 0.294392862701460198131126603103866,
    0.148874338981631210884826001129720, 0];
  const WGK = [0.011694638867371874278064396062192, 0.032558162307964727478818972459390, 0.054755896574351996031381300244580,
    0.075039674810919952767043140916190, 0.093125454583697605535065465083366, 0.109387158802297641899210590325805,
    0.123491976262065851077208005047788, 0.134709217311473325928054001771707, 0.142775938577060080797094273138717,
    0.147739104901338491374841515972068, 0.149445554002916905664936468389821];
  const WG = [0.066671344308688137593568809893332, 0.149451349150580593145776339657697, 0.219086362515982043995534934228163,
    0.269266719309996355091226921569469, 0.295524224714752870173892994651338];
  const DBL_MIN = 2.2250738585072014e-308;
  function qk21(f, a, b) {
    const centr = (a + b) * 0.5, hlgth = (b - a) * 0.5, dhlgth = Math.abs(hlgth);
    const fv1 = new Array(10), fv2 = new Array(10);
    let resg = 0;
    const fc = f(centr);
    let resk = WGK[10] * fc, resabs = Math.abs(resk);
    for (let j = 1; j <= 5; j++) {
      const jtw = 2 * j, absc = hlgth * XGK[jtw - 1], f1 = f(centr - absc), f2 = f(centr + absc);
      fv1[jtw - 1] = f1; fv2[jtw - 1] = f2;
      const fsum = f1 + f2;
      resg += WG[j - 1] * fsum; resk += WGK[jtw - 1] * fsum; resabs += WGK[jtw - 1] * (Math.abs(f1) + Math.abs(f2));
    }
    for (let j = 1; j <= 5; j++) {
      const jtwm1 = 2 * j - 1, absc = hlgth * XGK[jtwm1 - 1], f1 = f(centr - absc), f2 = f(centr + absc);
      fv1[jtwm1 - 1] = f1; fv2[jtwm1 - 1] = f2;
      const fsum = f1 + f2;
      resk += WGK[jtwm1 - 1] * fsum; resabs += WGK[jtwm1 - 1] * (Math.abs(f1) + Math.abs(f2));
    }
    const reskh = resk * 0.5;
    let resasc = WGK[10] * Math.abs(fc - reskh);
    for (let j = 1; j <= 10; j++) resasc += WGK[j - 1] * (Math.abs(fv1[j - 1] - reskh) + Math.abs(fv2[j - 1] - reskh));
    const result = resk * hlgth;
    resabs *= dhlgth; resasc *= dhlgth;
    let abserr = Math.abs((resk - resg) * hlgth);
    if (resasc !== 0 && abserr !== 0) abserr = resasc * Math.min(1, Math.pow(abserr * 200 / resasc, 1.5));
    if (resabs > DBL_MIN / (DBL_EPS * 50)) abserr = Math.max(DBL_EPS * 50 * resabs, abserr);
    return { result, abserr, resabs, resasc };
  }
  // rdqpsrt: maintain the descending ordering of error estimates (1-based arrays, state object st).
  function qpsrt(limit, last, st, elist, iord) {
    let errmax, i, isucc, jbnd, jupbn, k;
    if (last <= 2) { iord[1] = 1; iord[2] = 2; }
    else {
      errmax = elist[st.maxerr];
      if (st.nrmax > 1) {
        const ido = st.nrmax - 1;
        for (i = 1; i <= ido; i++) {
          isucc = iord[st.nrmax - 1];
          if (errmax <= elist[isucc]) break;
          iord[st.nrmax] = isucc; st.nrmax--;
        }
      }
      jupbn = last > Math.floor(limit / 2) + 2 ? limit + 3 - last : last;
      const errmin = elist[last];
      jbnd = jupbn - 1;
      const ibeg = st.nrmax + 1;
      let placed = false;
      if (ibeg <= jbnd) {
        for (i = ibeg; i <= jbnd; i++) {
          isucc = iord[i];
          if (errmax >= elist[isucc]) {
            iord[i - 1] = st.maxerr;
            k = jbnd;
            let done = false;
            for (let j = i; j <= jbnd; j++) {
              isucc = iord[k];
              if (errmin < elist[isucc]) { iord[k + 1] = last; done = true; break; }
              iord[k + 1] = isucc; k--;
            }
            if (!done) iord[i] = last;
            placed = true; break;
          }
          iord[i - 1] = isucc;
        }
      }
      if (!placed) { iord[jbnd] = st.maxerr; iord[jupbn] = last; }
    }
    st.maxerr = iord[st.nrmax];
    st.errmax = elist[st.maxerr];
  }
  // rdqelg: epsilon algorithm. ep: { n, epstab (1-based, 52+), res3la (1-based), nres }.
  function qelg(ep) {
    const epstab = ep.epstab, res3la = ep.res3la, oflow = Number.MAX_VALUE;
    let result, abserr, n = ep.n;
    ep.nres++;
    abserr = oflow;
    result = epstab[n];
    if (n >= 3) {
      const limexp = 50;
      epstab[n + 2] = epstab[n];
      const newelm = Math.floor((n - 1) / 2);
      epstab[n] = oflow;
      const num = n;
      let k1 = n;
      let converged = false;
      for (let i = 1; i <= newelm; i++) {
        const k2 = k1 - 1, k3 = k1 - 2;
        let res = epstab[k1 + 2];
        const e0 = epstab[k3], e1 = epstab[k2], e2 = res;
        const e1abs = Math.abs(e1), delta2 = e2 - e1, err2 = Math.abs(delta2);
        const tol2 = Math.max(Math.abs(e2), e1abs) * DBL_EPS;
        const delta3 = e1 - e0, err3 = Math.abs(delta3);
        const tol3 = Math.max(e1abs, Math.abs(e0)) * DBL_EPS;
        if (err2 <= tol2 && err3 <= tol3) { result = res; abserr = err2 + err3; converged = true; break; }
        const e3 = epstab[k1];
        epstab[k1] = e1;
        const delta1 = e1 - e3, err1 = Math.abs(delta1);
        const tol1 = Math.max(e1abs, Math.abs(e3)) * DBL_EPS;
        let omit = err1 <= tol1 || err2 <= tol2 || err3 <= tol3, ss = 0;
        if (!omit) { ss = 1 / delta1 + 1 / delta2 - 1 / delta3; if (!(Math.abs(ss * e1) > 1e-4)) omit = true; }
        if (omit) { n = i + i - 1; break; }
        res = e1 + 1 / ss;
        epstab[k1] = res;
        k1 -= 2;
        const error = err2 + Math.abs(res - e2) + err3;
        if (error <= abserr) { abserr = error; result = res; }
      }
      if (!converged) {
        if (n === limexp) n = 2 * Math.floor(limexp / 2) - 1;
        let ib = num % 2 === 0 ? 2 : 1;
        const ie = newelm + 1;
        for (let i = 1; i <= ie; i++) { const ib2 = ib + 2; epstab[ib] = epstab[ib2]; ib = ib2; }
        if (num !== n) { let indx = num - n + 1; for (let i = 1; i <= n; i++) { epstab[i] = epstab[indx]; indx++; } }
        if (ep.nres >= 4) {
          abserr = Math.abs(result - res3la[3]) + Math.abs(result - res3la[2]) + Math.abs(result - res3la[1]);
          res3la[1] = res3la[2]; res3la[2] = res3la[3]; res3la[3] = result;
        } else { res3la[ep.nres] = result; abserr = oflow; }
      }
    }
    abserr = Math.max(abserr, 5 * DBL_EPS * Math.abs(result));
    ep.n = n;
    return { result, abserr };
  }
  // integrate(f, a, b, rel.tol = relTol, abs.tol = relTol, subdivisions = 100)$value (finite a, b)
  function integrate(f, a, b, relTol) {
    const epsabs = relTol, epsrel = relTol, limit = 100, oflow = Number.MAX_VALUE;
    const alist = new Array(limit + 2).fill(0), blist = new Array(limit + 2).fill(0), rlist = new Array(limit + 2).fill(0),
      elist = new Array(limit + 2).fill(0), iord = new Array(limit + 2).fill(0);
    let ier = 0, result, abserr;
    alist[1] = a; blist[1] = b;
    const q0 = qk21(f, a, b);
    result = q0.result; abserr = q0.abserr;
    const defabs = q0.resabs, resabs0 = q0.resasc;
    const dres = Math.abs(result);
    let errbnd = Math.max(epsabs, epsrel * dres);
    let last = 1;
    rlist[1] = result; elist[1] = abserr; iord[1] = 1;
    if (abserr <= DBL_EPS * 100 * defabs && abserr > errbnd) ier = 2;
    if (ier !== 0 || (abserr <= errbnd && abserr !== resabs0) || abserr === 0) return result;
    const ep = { n: 2, epstab: new Array(56).fill(0), res3la: [0, 0, 0, 0], nres: 0 };
    ep.epstab[1] = result;
    const st = { maxerr: 1, errmax: abserr, nrmax: 1 };
    let area = result, errsum = abserr;
    abserr = oflow;
    let ktmin = 0, extrap = false, noext = false, ierro = 0, iroff1 = 0, iroff2 = 0, iroff3 = 0;
    const ksgn = dres >= (1 - 50 * DBL_EPS) * defabs ? 1 : -1;
    let small = 0, erlarg = 0, ertest = 0, correc = 0, erlast, a1, b1, a2, b2;
    let toSum = false;
    for (last = 2; last <= limit; last++) {
      a1 = alist[st.maxerr]; b1 = (alist[st.maxerr] + blist[st.maxerr]) * 0.5; a2 = b1; b2 = blist[st.maxerr];
      erlast = st.errmax;
      const q1 = qk21(f, a1, b1), q2 = qk21(f, a2, b2);
      const area1 = q1.result, error1 = q1.abserr, defab1 = q1.resasc, area2 = q2.result, error2 = q2.abserr, defab2 = q2.resasc;
      const area12 = area1 + area2, erro12 = error1 + error2;
      errsum = errsum + erro12 - st.errmax;
      area = area + area12 - rlist[st.maxerr];
      if (!(defab1 === error1 || defab2 === error2)) {
        if (Math.abs(rlist[st.maxerr] - area12) <= Math.abs(area12) * 1e-5 && erro12 >= st.errmax * 0.99) { if (extrap) iroff2++; else iroff1++; }
        if (last > 10 && erro12 > st.errmax) iroff3++;
      }
      rlist[st.maxerr] = area1; rlist[last] = area2;
      errbnd = Math.max(epsabs, epsrel * Math.abs(area));
      if (iroff1 + iroff2 >= 10 || iroff3 >= 20) ier = 2;
      if (iroff2 >= 5) ierro = 3;
      if (last === limit) ier = 1;
      if (Math.max(Math.abs(a1), Math.abs(b2)) <= (DBL_EPS * 100 + 1) * (Math.abs(a2) + DBL_MIN * 1e3)) ier = 4;
      if (error2 > error1) {
        alist[st.maxerr] = a2; alist[last] = a1; blist[last] = b1;
        rlist[st.maxerr] = area2; rlist[last] = area1; elist[st.maxerr] = error2; elist[last] = error1;
      } else {
        alist[last] = a2; blist[st.maxerr] = b1; blist[last] = b2; elist[st.maxerr] = error1; elist[last] = error2;
      }
      qpsrt(limit, last, st, elist, iord);
      if (errsum <= errbnd) { toSum = true; break; }
      if (ier !== 0) break;
      if (last === 2) { small = Math.abs(b - a) * 0.375; erlarg = errsum; ertest = errbnd; ep.epstab[2] = area; continue; }
      if (noext) continue;
      erlarg -= erlast;
      if (Math.abs(b1 - a1) > small) erlarg += erro12;
      if (!extrap) {
        if (Math.abs(blist[st.maxerr] - alist[st.maxerr]) > small) continue;
        extrap = true; st.nrmax = 2;
      }
      let jumped = false;
      if (ierro !== 3 && erlarg > ertest) {
        const id = st.nrmax;
        let jupbnd = last;
        if (last > Math.floor(limit / 2) + 2) jupbnd = limit + 3 - last;
        for (let k = id; k <= jupbnd; k++) {
          st.maxerr = iord[st.nrmax]; st.errmax = elist[st.maxerr];
          if (Math.abs(blist[st.maxerr] - alist[st.maxerr]) > small) { jumped = true; break; }
          st.nrmax++;
        }
      }
      if (jumped) continue;
      ep.n++;
      ep.epstab[ep.n] = area;
      const el = qelg(ep);
      const reseps = el.result, abseps = el.abserr;
      ktmin++;
      if (ktmin > 5 && abserr < errsum * 0.001) ier = 5;
      if (abseps < abserr) {
        ktmin = 0; abserr = abseps; result = reseps; correc = erlarg;
        ertest = Math.max(epsabs, epsrel * Math.abs(reseps));
        if (abserr <= ertest) break;
      }
      if (ep.n === 1) noext = true;
      if (ier === 5) break;
      st.maxerr = iord[1]; st.errmax = elist[st.maxerr]; st.nrmax = 1;
      extrap = false; small *= 0.5; erlarg = errsum;
    }
    if (last > limit) last = limit;
    const globalSum = () => { let r = 0; for (let k = 1; k <= last; k++) r += rlist[k]; return r; };
    if (toSum) return globalSum();
    // L100: set final result and error estimate
    if (abserr === oflow) return globalSum();
    if (ier + ierro !== 0) {
      if (ierro === 3) abserr += correc;
      if (ier === 0) ier = 3;
      if (result === 0 || area === 0) {
        if (abserr > errsum) return globalSum();
        if (area === 0) return result;
      } else if (abserr / Math.abs(result) > errsum / Math.abs(area)) return globalSum();
    }
    return result; // L110 (divergence test only sets ier)
  }

  // Power of the study's z test at its level, given true effect x.
  function powerAt(x, sei, H0, alt, crit) {
    const m = (x - H0) / sei;
    if (alt === 'two.sided') return pnormUpper(crit - m) + pnormLower(-crit - m);
    if (alt === 'greater') return pnormUpper(crit - m);
    return pnormLower(crit - m);
  }

  // Poisson-binomial point probabilities P(O = j), j = 0..k.
  function poisBinom(pow) {
    let d = [1];
    for (const p of pow) {
      const n = new Array(d.length + 1).fill(0);
      for (let j = 0; j < d.length; j++) { n[j] += d[j] * (1 - p); n[j + 1] += d[j] * p; }
      d = n;
    }
    return d;
  }
  function chooseSum(k, js) {
    let tot = 0;
    for (const j of js) { let c = 1; const m = Math.min(j, k - j); for (let i = 1; i <= m; i++) c = c * (k - m + i) / i; tot += c; }
    return tot;
  }

  // One tes() evaluation without the limit search. theta: number (single) or null (estimated, fixed-effect weights).
  function core(yi, vi, o) {
    const k = yi.length, H0 = o.H0, alt = o.alternative, alpha = o.alpha;
    const crit = alt === 'two.sided' ? qnorm(1 - alpha / 2) : alt === 'greater' ? qnorm(1 - alpha) : qnorm(alpha);
    const sei = vi.map(Math.sqrt), zi = yi.map((y, i) => (y - H0) / sei[i]);
    const hasTau = o.tau2 !== null && o.tau2 !== undefined && o.tau2 > 0;
    let theta = o.theta;
    if (theta === null || theta === undefined) {
      const wi = vi.map((v) => 1 / (hasTau ? v + o.tau2 : v));
      theta = ksum(yi.map((y, i) => y * wi[i])) / ksum(wi); // metafor's .wmean()
    }
    let pow;
    if (!hasTau) pow = sei.map((s) => powerAt(theta, s, H0, alt, crit));
    else {
      const tau = Math.sqrt(o.tau2);
      pow = sei.map((s) => integrate((x) => powerAt(x, s, H0, alt, crit) * dnorm(x, theta, tau), theta - 5 * tau, theta + 5 * tau, o.relTol));
    }
    const sig = zi.map((z) => (alt === 'two.sided' ? Math.abs(z) >= crit : alt === 'greater' ? z >= crit : z <= crit));
    const E = ksum(pow), O = sig.filter(Boolean).length;
    const ta = o.tesAlternative;
    const js = []; const j0 = ta === 'greater' ? O : 0, j1 = ta === 'less' ? O : k;
    for (let j = j0; j <= j1; j++) js.push(j);
    let test = o.test, autoTest = false;
    if (!test) { test = chooseSum(k, js) <= 1e6 ? 'exact' : 'chi2'; autoTest = true; }
    let X2 = NaN, pval;
    if (test === 'chi2') { const r = propTest(O, k, E / k, ta, !!o.correct); X2 = r.X2; pval = r.pval; }
    else if (test === 'binom') {
      const p = E / k;
      if (!(p >= 0 && p <= 1)) throw Error("binom.test: 'p' must be a single number between 0 and 1");
      pval = binomTestP(O, k, p, ta);
    } else {
      const prj = poisBinom(pow).slice(j0, j1 + 1);
      if (ta === 'two.sided') { const ref = prj[O] + SQRT_EPS; pval = ksum(prj.filter((v) => v <= ref)); }
      else pval = ksum(prj);
      if (pval > 1) pval = 1;
    }
    return { k, O, E, OEratio: O / E, test, autoTest, X2, pval, power: pow, sig, theta, crit };
  }

  // ---- stats::uniroot() with extendInt, and R's zeroin (R_zeroin2) ----
  function zeroin2(f, ax, bx, fa, fb, tol, maxit) {
    let a = ax, b = bx, c = a, fc = fa;
    maxit = maxit + 1;
    if (fa === 0) return a;
    if (fb === 0) return b;
    while (maxit--) {
      const prevStep = b - a;
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      const tolAct = 2 * DBL_EPS * Math.abs(b) + tol / 2;
      let newStep = (c - b) / 2;
      if (Math.abs(newStep) <= tolAct || fb === 0) return b;
      if (Math.abs(prevStep) >= tolAct && Math.abs(fa) > Math.abs(fb)) {
        let p, q; const cb = c - b;
        if (a === c) { const t1 = fb / fa; p = cb * t1; q = 1 - t1; }
        else { q = fa / fc; const t1 = fb / fc, t2 = fb / fa; p = t2 * (cb * q * (q - t1) - (b - a) * (t1 - 1)); q = (q - 1) * (t1 - 1) * (t2 - 1); }
        if (p > 0) q = -q; else p = -p;
        if (p < (0.75 * cb * q - Math.abs(tolAct * q) / 2) && p < Math.abs(prevStep * q / 2)) newStep = p / q;
      }
      if (Math.abs(newStep) < tolAct) newStep = newStep > 0 ? tolAct : -tolAct;
      a = b; fa = fb;
      b += newStep; fb = fcall(f, b);
      if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) { c = a; fc = fa; }
    }
    return b; // not converged: uniroot() warns and returns the last iterate
  }
  // f values as R's zeroin wrapper sees them: NA is an error, +-Inf become +-DBL_MAX.
  function fcall(f, x) {
    const v = f(x);
    if (Number.isNaN(v)) throw Error('f() value is NA');
    if (v === Infinity) return Number.MAX_VALUE;
    if (v === -Infinity) return -Number.MAX_VALUE;
    return v;
  }
  function uniroot(f, lower, upper, extendInt, tol, maxiter) {
    if (!(lower < upper)) throw Error('lower < upper  is not fulfilled');
    let fl = f(lower), fu = f(upper);
    if (Number.isNaN(fl) || Number.isNaN(fu)) throw Error('f() at an end point is NA');
    const Sig = extendInt === 'upX' ? 1 : extendInt === 'downX' ? -1 : 0;
    const trunc = (x) => Math.max(Math.min(x, Number.MAX_VALUE), -Number.MAX_VALUE);
    const doX = Sig !== 0 && (Sig * trunc(fl) > 0 || Sig * trunc(fu) < 0);
    let it = 0;
    if (doX) {
      const Delta = (u) => 0.01 * Math.max(1e-4, Math.abs(u));
      let delta = Delta(lower);
      while (Sig * fl > 0) { if (++it > maxiter) throw Error('no sign change found'); lower -= delta; fl = f(lower); delta *= 2; }
      delta = Delta(upper);
      while (Sig * fu < 0) { if (++it > maxiter) throw Error('no sign change found'); upper += delta; fu = f(upper); delta *= 2; }
    }
    if (!(Math.sign(fl) * Math.sign(fu) <= 0)) throw Error('no sign change');
    return zeroin2((x) => f(x), lower, upper, trunc(fl), trunc(fu), tol, maxiter);
  }

  function normOpts(o) {
    o = Object.assign({ H0: 0, alternative: 'two.sided', alpha: 0.05, theta: null, tau2: null, test: null,
      tesAlternative: 'greater', tesAlpha: 0.1, correct: false, findLim: true, limTol: UNIROOT_TOL, relTol: UNIROOT_TOL },
      Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== undefined)));
    if (!(o.relTol > 0)) throw Error('relTol must be > 0.');
    if (!(o.limTol > 0)) throw Error('limTol must be > 0.');
    if (!ALTS.includes(o.alternative)) throw Error('Unknown alternative "' + o.alternative + '".');
    if (!ALTS.includes(o.tesAlternative)) throw Error('Unknown tes alternative "' + o.tesAlternative + '".');
    if (o.test && !TESTS.includes(o.test)) throw Error('Unknown test "' + o.test + '".');
    if (!(o.alpha > 0 && o.alpha < 1)) throw Error('alpha must be > 0 and < 1.');
    if (!(o.tesAlpha > 0 && o.tesAlpha < 1)) throw Error('tes alpha must be > 0 and < 1.');
    if (!Number.isFinite(o.H0)) throw Error('H0 must be a finite number.');
    if (o.theta !== null && !Number.isFinite(o.theta)) throw Error('theta must be a finite number.');
    if (o.tau2 !== null && !(o.tau2 >= 0 && Number.isFinite(o.tau2))) throw Error('tau^2 must be a finite number >= 0.');
    return o;
  }

  // The limit estimate for one-sided tes.alternative (metafor's find.lim block). Returns a number or NaN (NA).
  function limitOneSided(yi, vi, o, test, theta1) {
    const base = Object.assign({}, o, { test, findLim: false });
    const f = (th) => core(yi, vi, Object.assign({}, base, { theta: th })).pval - o.tesAlpha;
    const diffH0 = f(o.H0); // metafor evaluates this outside try(): an error here stops tes()
    const up = o.tesAlternative === 'greater';
    if (up ? diffH0 >= 0 : diffH0 <= 0) return NaN;
    const ge = theta1 >= o.H0;
    const lo = ge ? o.H0 : theta1, hi = ge ? theta1 : o.H0;
    const ext = (up === ge) ? 'upX' : 'downX';
    // f errors (prop.test with E/k outside (0,1), NA) make uniroot() fail; metafor's try() then gives NA.
    const safe = (th) => { try { return f(th); } catch (e) { return NaN; } };
    try { return uniroot(safe, lo, hi, ext, o.limTol, 1000); } catch (e) { return NaN; }
  }

  // tes(yi, vi, ...) with metafor's defaults. o.theta: single value or null (fixed-effect estimate);
  // o.tau2: tau^2 of a random-effects fit (as tes(rma_fit) passes it) or null.
  function tes(yi, vi, opts) {
    const o = normOpts(opts);
    if (!Array.isArray(yi) || !Array.isArray(vi) || yi.length !== vi.length) throw Error('yi and vi must have the same length.');
    const k = yi.length;
    if (k === 0) throw Error('Stopped because k = 0.');
    for (let i = 0; i < k; i++) {
      if (!Number.isFinite(yi[i])) throw Error('Effect ' + (i + 1) + ' is not a finite number.');
      if (!(vi[i] > 0 && Number.isFinite(vi[i]))) throw Error('Study ' + (i + 1) + ' has a sampling variance that is not positive and finite.');
    }
    const res = core(yi, vi, o);
    res.thetaLim = null;
    if (o.findLim) {
      const theta1 = res.theta;
      if (o.tesAlternative !== 'two.sided') res.thetaLim = [limitOneSided(yi, vi, o, res.test, theta1)];
      else {
        const half = o.tesAlpha / 2;
        res.thetaLim = [limitOneSided(yi, vi, Object.assign({}, o, { tesAlternative: 'greater', tesAlpha: half, theta: theta1 }), res.test, theta1),
          limitOneSided(yi, vi, Object.assign({}, o, { tesAlternative: 'less', tesAlpha: half, theta: theta1 }), res.test, theta1)];
      }
    }
    res.tesAlternative = o.tesAlternative; res.tesAlpha = o.tesAlpha; res.alternative = o.alternative; res.alpha = o.alpha; res.H0 = o.H0;
    res.tau2 = o.tau2;
    return res;
  }

  // The R call that reproduces a run. src: { kind: 'FE' | 'RE' | 'value', method, theta }.
  function rCall(o, src) {
    const a = [];
    if (o.H0 !== 0 && o.H0 !== undefined) a.push('H0 = ' + o.H0);
    if (o.alternative && o.alternative !== 'two.sided') a.push('alternative = "' + o.alternative + '"');
    if (o.alpha !== undefined && o.alpha !== 0.05) a.push('alpha = ' + o.alpha);
    if (src.kind === 'value') a.push('theta = ' + src.theta);
    if (o.test) a.push('test = "' + o.test + '"');
    if (o.tesAlternative && o.tesAlternative !== 'greater') a.push('tes.alternative = "' + o.tesAlternative + '"');
    if (o.tesAlpha !== undefined && o.tesAlpha !== 0.1) a.push('tes.alpha = ' + o.tesAlpha);
    if (o.correct) a.push('correct = TRUE');
    if (src.kind === 'RE' && o.relTol !== undefined && o.relTol !== UNIROOT_TOL) a.push('rel.tol = ' + o.relTol);
    const extra = a.length ? ', ' + a.join(', ') : '';
    if (src.kind === 'RE') {
      return 'fit <- rma(yi, vi, method = "' + src.method + '", control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000))\ntes(fit' + extra + ')';
    }
    return 'tes(yi, vi' + extra + ')';
  }

  const api = { tes, rCall, TESTS, ALTS, UNIROOT_TOL, _internal: { qnorm, pnormLower, pnormUpper, dbinom, pbinom, binomTestP, propTest, integrate, uniroot, poisBinom, chooseSum } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.AlmTes = api;
})(typeof window !== 'undefined' ? window : globalThis);
