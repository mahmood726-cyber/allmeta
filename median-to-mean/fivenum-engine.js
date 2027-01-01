// SPDX-License-Identifier: GPL-2.0-or-later
// Ported in part or in full from: metafor 4.8-0 (GPL (>= 2)); R itself (GPL-2-or-later).
// Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
// median-to-mean/fivenum-engine.js -- metafor::conv.fivenum (metafor 4.8-0) for one or many studies.
//
// What it adds to the page (B8): the estimator choices of conv.fivenum beyond Luo/Wan/Shi --
//   means: "hozo2005" (Hozo et al. 2005), "wan2014", "walter2007" (median), "bland2015", "luo2016";
//   SDs:   "hozo2005", "wan2014", "walter2007" (range / expected standard normal range), "bland2015", "shi2020";
// dist = "lnorm" (Shi et al. 2020b, log-normal), the Shi et al. (2023) skewness test (test = TRUE drops a study whose
// quantiles are significantly skewed) and conv.fivenum's case rules: case 1 = min/median/max, case 2 = q1/median/q3,
// case 3 = all five; any other pattern of supplied values gives no estimate. Studies with n < 5 are excluded.
// Transliterated from deparse(metafor::conv.fivenum) in metafor 4.8-0, operation for operation where it matters.
// Deliberate differences (documented, never silent):
//  * R stops the whole call on the first unordered row or the first non-positive value under dist = "lnorm";
//    convFivenum() does the same, fivenumRows() instead reports the error on that row and estimates the others.
//  * The log-normal back-transformed SD is computed in a cancellation-free form (same value; R's literal
//    difference of two exponentials collapses for a log-scale SD near 0).
// Methods "qe", "bc", "mln" (estmeansd) are computed by fivenum-estmeansd.js, with conv.fivenum's rules for them (same
// method for mean and SD, skewness test off except for qe rows with negative values, non-positive values refused for
// bc/mln). Not implemented: "blue" (metaBLUE) -- it throws.
(function (root) {
  "use strict";
  var DBL_EPSILON = 2.220446049250313e-16, DBL_MIN = 2.2250738585072014e-308, DBL_MAX = 1.7976931348623157e308;

  // ---- R's pnorm (src/nmath/pnorm.c, Cody 1969), lower tail; copied from shared/copas-core.js.
  var PN_A = [2.2352520354606839287, 161.02823106855587881, 1067.6894854603709582, 18154.981253343561249, 0.065682337918207449113];
  var PN_B = [47.20258190468824187, 976.09855173777669322, 10260.932208618978205, 45507.789335026729956];
  var PN_C = [0.39894151208813466764, 8.8831497943883759412, 93.506656132177855979, 597.27027639480026226, 2494.5375852903726711,
    6848.1904505362823326, 11602.651437647350124, 9842.7148383839780218, 1.0765576773720192317e-8];
  var PN_D = [22.266688044328115691, 235.38790178262499861, 1519.377599407554805, 6485.558298266760755, 18615.571640885098091,
    34900.952721145977266, 38912.003286093271411, 19685.429676859990727];
  var PN_P = [0.21589853405795699, 0.1274011611602473639, 0.022235277870649807, 0.001421619193227893466, 2.9112874951168792e-5,
    0.02307344176494017303];
  var PN_Q = [1.28426009614491121, 0.468238212480865118, 0.0659881378689285515, 0.00378239633202758244, 7.29751555083966205e-5];
  var M_SQRT_32 = 5.656854249492380195206754896838, M_1_SQRT_2PI = 0.398942280401432677939946059934;
  function pnorm(x) {
    if (x !== x) return x;
    if (!isFinite(x)) return x < 0 ? 0 : 1;
    var xden, xnum, temp, del, xsq, y = Math.abs(x), i, cum;
    if (y <= 0.67448975) {
      if (y > DBL_EPSILON * 0.5) {
        xsq = x * x; xnum = PN_A[4] * xsq; xden = xsq;
        for (i = 0; i < 3; ++i) { xnum = (xnum + PN_A[i]) * xsq; xden = (xden + PN_B[i]) * xsq; }
      } else { xnum = xden = 0.0; }
      temp = x * (xnum + PN_A[3]) / (xden + PN_B[3]);
      return 0.5 + temp;
    }
    if (y <= M_SQRT_32) {
      xnum = PN_C[8] * y; xden = y;
      for (i = 0; i < 7; ++i) { xnum = (xnum + PN_C[i]) * y; xden = (xden + PN_D[i]) * y; }
      temp = (xnum + PN_C[7]) / (xden + PN_D[7]);
      xsq = Math.trunc(y * 16) / 16; del = (y - xsq) * (y + xsq);
      cum = Math.exp(-xsq * (xsq / 2)) * Math.exp(-(del / 2)) * temp;
      return x > 0 ? 1.0 - cum : cum;
    }
    if (-38.4674 < x && x < 8.2924) {
      xsq = 1.0 / (x * x); xnum = PN_P[5] * xsq; xden = xsq;
      for (i = 0; i < 4; ++i) { xnum = (xnum + PN_P[i]) * xsq; xden = (xden + PN_Q[i]) * xsq; }
      temp = xsq * (xnum + PN_P[4]) / (xden + PN_Q[4]);
      temp = (M_1_SQRT_2PI - temp) / y;
      xsq = Math.trunc(x * 16) / 16; del = (x - xsq) * (x + xsq);
      cum = Math.exp(-xsq * (xsq / 2)) * Math.exp(-(del / 2)) * temp;
      return x > 0 ? 1.0 - cum : cum;
    }
    return x > 0 ? 1 : 0;
  }

  // ---- R's qnorm (Wichura AS241), as in index.html.
  function qnorm(p) {
    if (!(p >= 0 && p <= 1)) return NaN;
    if (p === 0) return -Infinity;
    if (p >= 1) return Infinity;
    var q = p - 0.5, r, val;
    if (Math.abs(q) <= 0.425) {
      r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608)
        / (((((((r * 5226.495278852854561 + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    r = q < 0 ? p : 1 - p;
    r = Math.sqrt(-Math.log(r));
    if (r <= 5) {
      r -= 1.6;
      val = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r + 1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r + 1.42343711074968357734)
        / (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r + 0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
    } else {
      r -= 5;
      val = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r + 0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r + 6.6579046435011037772)
        / (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r + 7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983220655588793769) * r + 1);
    }
    return q < 0 ? -val : val;
  }

  // R's x^y for doubles (arithmetic.c R_POW): y == 2 is x * x, otherwise pow().
  function rpow(x, y) { return y === 2 ? x * x : (x === 1 || y === 0) ? 1 : Math.pow(x, y); }

  // ---- R's integrate(f, -Inf, Inf): QUADPACK dqagi (R src/appl/integrate.c), defaults rel.tol = abs.tol =
  // .Machine$double.eps^0.25, subdivisions = 100. Returns {value, abserr, ier}; ier != 0 is an error in R.
  var XGK = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926,
    0.741531185599394439863864773280788, 0.586087235467691130294144845693013, 0.405845151377397166906606412076961,
    0.207784955007898467600689403773245, 0.0];
  var WGK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518,
    0.140653259715525918745189590510238, 0.169004726639267902826583426598550, 0.190350578064785409913256402421014,
    0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
  var WG = [0.0, 0.129484966168869693270611432679082, 0.0, 0.279705391489276667901467771423780, 0.0,
    0.381830050505118944950369775488975, 0.0, 0.417959183673469387755102040816327];

  function NonFinite() { this.message = "non-finite function value"; }

  // dqk15i for inf = 2 (both limits infinite), boun = 0.
  function qk15i(f, a, b) {
    var dinf = 1, boun = 0, centr = 0.5 * (a + b), hlgth = 0.5 * (b - a), xs = [], j;
    var tabsc1 = boun + dinf * (1 - centr) / centr;
    xs.push(tabsc1);
    var absc1 = [], absc2 = [];
    for (j = 0; j < 7; j++) {
      var absc = hlgth * XGK[j], a1 = centr - absc, a2 = centr + absc;
      absc1.push(a1); absc2.push(a2);
      xs.push(boun + dinf * (1 - a1) / a1); xs.push(boun + dinf * (1 - a2) / a2);
    }
    // R evaluates f once on the 15 points and once on their negatives (vectorised); same values here.
    var v1 = xs.map(f), v2 = xs.map(function (x) { return f(-x); });
    for (j = 0; j < 15; j++) if (!isFinite(v1[j]) || !isFinite(v2[j])) throw new NonFinite();
    var fval1 = v1[0] + v2[0];
    var fc = (fval1 / centr) / centr;
    var resg = WG[7] * fc, resk = WGK[7] * fc, resabs = Math.abs(resk), fv1 = [], fv2 = [];
    for (j = 0; j < 7; j++) {
      var f1 = v1[1 + 2 * j] + v2[1 + 2 * j], f2 = v1[2 + 2 * j] + v2[2 + 2 * j];
      f1 = (f1 / absc1[j]) / absc1[j]; f2 = (f2 / absc2[j]) / absc2[j];
      fv1[j] = f1; fv2[j] = f2;
      var fsum = f1 + f2;
      resg += WG[j] * fsum; resk += WGK[j] * fsum; resabs += WGK[j] * (Math.abs(f1) + Math.abs(f2));
    }
    var reskh = resk * 0.5, resasc = WGK[7] * Math.abs(fc - reskh);
    for (j = 0; j < 7; j++) resasc += WGK[j] * (Math.abs(fv1[j] - reskh) + Math.abs(fv2[j] - reskh));
    var result = resk * hlgth;
    resasc *= hlgth; resabs *= hlgth;
    var abserr = Math.abs((resk - resg) * hlgth);
    if (resasc !== 0 && abserr !== 0) abserr = resasc * Math.min(1, Math.pow(200 * abserr / resasc, 1.5));
    if (resabs > DBL_MIN / (50 * DBL_EPSILON)) abserr = Math.max(DBL_EPSILON * 50 * resabs, abserr);
    return { result: result, abserr: abserr, resabs: resabs, resasc: resasc };
  }

  // dqpsrt; arrays 1-based (index 0 unused). s = {maxerr, ermax, nrmax}.
  function qpsrt(limit, last, s, elist, iord) {
    var i, j, k, isucc, errmax, errmin, jbnd, jupbn, ibeg;
    if (last <= 2) { iord[1] = 1; iord[2] = 2; }
    else {
      errmax = elist[s.maxerr];
      if (s.nrmax !== 1) {
        var ido = s.nrmax - 1;
        for (i = 1; i <= ido; i++) {
          isucc = iord[s.nrmax - 1];
          if (errmax <= elist[isucc]) break;
          iord[s.nrmax] = isucc; s.nrmax--;
        }
      }
      jupbn = last;
      if (last > Math.trunc(limit / 2) + 2) jupbn = limit + 3 - last;
      errmin = elist[last];
      jbnd = jupbn - 1; ibeg = s.nrmax + 1;
      var inserted = false;
      if (ibeg <= jbnd) {
        for (i = ibeg; i <= jbnd; i++) {
          isucc = iord[i];
          if (errmax >= elist[isucc]) {
            iord[i - 1] = s.maxerr;
            k = jbnd;
            var placed = false;
            for (j = i; j <= jbnd; j++) {
              isucc = iord[k];
              if (errmin < elist[isucc]) { iord[k + 1] = last; placed = true; break; }
              iord[k + 1] = isucc; k--;
            }
            if (!placed) iord[i] = last;
            inserted = true; break;
          }
          iord[i - 1] = isucc;
        }
      }
      if (!inserted) { iord[jbnd] = s.maxerr; iord[jupbn] = last; }
    }
    s.maxerr = iord[s.nrmax]; s.ermax = elist[s.maxerr];
  }

  // dqelg (epsilon algorithm); epstab, res3la 1-based. e = {n, nres}. Returns {result, abserr}.
  function qelg(e, epstab, res3la) {
    var n = e.n, i, ib, ib2, ie, indx, k1, k2, k3, newelm, num, limexp = 50;
    var abserr, result, delta1, delta2, delta3, e0, e1, e1abs, e2, e3, epsinf, err1, err2, err3, error, res, ss, tol1, tol2, tol3;
    e.nres++;
    abserr = DBL_MAX;
    result = epstab[n];
    if (n < 3) { abserr = Math.max(abserr, 5 * DBL_EPSILON * Math.abs(result)); return { result: result, abserr: abserr }; }
    epstab[n + 2] = epstab[n];
    newelm = Math.trunc((n - 1) / 2);
    epstab[n] = DBL_MAX;
    num = n; k1 = n;
    var done = false;
    for (i = 1; i <= newelm; i++) {
      k2 = k1 - 1; k3 = k1 - 2;
      res = epstab[k1 + 2];
      e0 = epstab[k3]; e1 = epstab[k2]; e2 = res;
      e1abs = Math.abs(e1); delta2 = e2 - e1; err2 = Math.abs(delta2);
      tol2 = Math.max(Math.abs(e2), e1abs) * DBL_EPSILON;
      delta3 = e1 - e0; err3 = Math.abs(delta3);
      tol3 = Math.max(e1abs, Math.abs(e0)) * DBL_EPSILON;
      if (err2 <= tol2 && err3 <= tol3) {
        result = res; abserr = err2 + err3;
        abserr = Math.max(abserr, 5 * DBL_EPSILON * Math.abs(result));
        e.n = n; return { result: result, abserr: abserr };
      }
      e3 = epstab[k1]; epstab[k1] = e1;
      delta1 = e1 - e3; err1 = Math.abs(delta1);
      tol1 = Math.max(e1abs, Math.abs(e3)) * DBL_EPSILON;
      if (err1 <= tol1 || err2 <= tol2 || err3 <= tol3) { n = i + i - 1; done = true; break; }
      ss = 1 / delta1 + 1 / delta2 - 1 / delta3;
      epsinf = Math.abs(ss * e1);
      if (epsinf <= 1e-4) { n = i + i - 1; done = true; break; }
      res = e1 + 1 / ss;
      epstab[k1] = res;
      k1 -= 2;
      error = err2 + Math.abs(res - e2) + err3;
      if (error > abserr) continue;
      abserr = error; result = res;
    }
    void done;
    if (n === limexp) n = 2 * Math.trunc(limexp / 2) - 1;
    ib = (Math.trunc(num / 2) * 2 === num) ? 2 : 1;
    ie = newelm + 1;
    for (i = 1; i <= ie; i++) { ib2 = ib + 2; epstab[ib] = epstab[ib2]; ib = ib2; }
    if (num !== n) { indx = num - n + 1; for (i = 1; i <= n; i++) { epstab[i] = epstab[indx]; indx++; } }
    if (e.nres < 4) {
      res3la[e.nres] = result; abserr = DBL_MAX;
    } else {
      abserr = Math.abs(result - res3la[3]) + Math.abs(result - res3la[2]) + Math.abs(result - res3la[1]);
      res3la[1] = res3la[2]; res3la[2] = res3la[3]; res3la[3] = result;
    }
    abserr = Math.max(abserr, 5 * DBL_EPSILON * Math.abs(result));
    e.n = n;
    return { result: result, abserr: abserr };
  }

  // dqagie with inf = 2. Returns {value, abserr, ier, subdivisions}; throws NonFinite like R's integrate.
  function integrateInf(f, epsabs, epsrel, limit) {
    if (epsabs === undefined) epsabs = Math.pow(DBL_EPSILON, 0.25);
    if (epsrel === undefined) epsrel = Math.pow(DBL_EPSILON, 0.25);
    if (limit === undefined) limit = 100;
    var alist = [0], blist = [0], rlist = [0], elist = [0], iord = [0], rlist2 = [0], res3la = [0, 0, 0, 0];
    var ier = 0, last = 0, result = 0, abserr = 0;
    alist[1] = 0; blist[1] = 1; rlist[1] = 0; elist[1] = 0; iord[1] = 0;
    if (epsabs <= 0 && epsrel < Math.max(50 * DBL_EPSILON, 0.5e-28)) return { value: 0, abserr: 0, ier: 6, subdivisions: 0 };
    var r0 = qk15i(f, 0, 1), defabs = r0.resabs, resabs = r0.resasc;
    result = r0.result; abserr = r0.abserr;
    last = 1; rlist[1] = result; elist[1] = abserr; iord[1] = 1;
    var dres = Math.abs(result), errbnd = Math.max(epsabs, epsrel * dres);
    if (abserr <= 100 * DBL_EPSILON * defabs && abserr > errbnd) ier = 2;
    if (limit === 1) ier = 1;
    var finish = function (lab) {
      // lab 115: sum rlist; lab 130: as is
      if (lab === 115) { result = 0; for (var k = 1; k <= last; k++) result += rlist[k]; abserr = errsum; }
      if (ier > 2) ier--;
      return { value: result, abserr: abserr, ier: ier, subdivisions: last };
    };
    var errsum;
    if (ier !== 0 || (abserr <= errbnd && abserr !== resabs) || abserr === 0) return finish(130);
    rlist2[1] = result;
    var errmax = abserr, maxerr = 1, area = result; errsum = abserr; abserr = DBL_MAX;
    var nrmax = 1, ktmin = 0, extrap = false, noext = false, ierro = 0, iroff1 = 0, iroff2 = 0, iroff3 = 0;
    var ksgn = -1; if (dres >= (1 - 50 * DBL_EPSILON) * defabs) ksgn = 1;
    var small = 0, erlarg = 0, ertest = 0, correc = 0;
    var eg = { n: 2, nres: 0 };
    var st = { maxerr: maxerr, ermax: errmax, nrmax: nrmax };
    var label = 0;   // 0 = loop ended normally, 100, 115
    for (last = 2; last <= limit; last++) {
      var a1 = alist[st.maxerr], b1 = 0.5 * (alist[st.maxerr] + blist[st.maxerr]), a2 = b1, b2 = blist[st.maxerr];
      var erlast = st.ermax;
      var q1 = qk15i(f, a1, b1), q2 = qk15i(f, a2, b2);
      var area1 = q1.result, error1 = q1.abserr, defab1 = q1.resasc, area2 = q2.result, error2 = q2.abserr, defab2 = q2.resasc;
      var area12 = area1 + area2, erro12 = error1 + error2;
      errsum = errsum + erro12 - st.ermax;
      area = area + area12 - rlist[st.maxerr];
      if (defab1 !== error1 && defab2 !== error2) {
        if (Math.abs(rlist[st.maxerr] - area12) <= 1e-5 * Math.abs(area12) && erro12 >= 0.99 * st.ermax) {
          if (extrap) iroff2++; else iroff1++;
        }
        if (last > 10 && erro12 > st.ermax) iroff3++;
      }
      rlist[st.maxerr] = area1; rlist[last] = area2;
      errbnd = Math.max(epsabs, epsrel * Math.abs(area));
      if (iroff1 + iroff2 >= 10 || iroff3 >= 20) ier = 2;
      if (iroff2 >= 5) ierro = 3;
      if (last === limit) ier = 1;
      if (Math.max(Math.abs(a1), Math.abs(b2)) <= (1 + 100 * DBL_EPSILON) * (Math.abs(a2) + 1000 * DBL_MIN)) ier = 4;
      if (error2 > error1) {
        alist[st.maxerr] = a2; alist[last] = a1; blist[last] = b1;
        rlist[st.maxerr] = area2; rlist[last] = area1;
        elist[st.maxerr] = error2; elist[last] = error1;
      } else {
        alist[last] = a2; blist[st.maxerr] = b1; blist[last] = b2;
        elist[st.maxerr] = error1; elist[last] = error2;
      }
      qpsrt(limit, last, st, elist, iord);
      if (errsum <= errbnd) { label = 115; break; }
      if (ier !== 0) { label = 100; break; }
      if (last === 2) { small = 0.375; erlarg = errsum; ertest = errbnd; rlist2[2] = area; continue; }
      if (noext) continue;
      erlarg -= erlast;
      if (Math.abs(b1 - a1) > small) erlarg += erro12;
      if (!extrap) {
        if (Math.abs(blist[st.maxerr] - alist[st.maxerr]) > small) continue;
        extrap = true; st.nrmax = 2;
      }
      var skipExtrap = false;
      if (ierro !== 3 && erlarg > ertest) {
        var id = st.nrmax, jupbnd = last;
        if (last > 2 + Math.trunc(limit / 2)) jupbnd = limit + 3 - last;
        for (var kk = id; kk <= jupbnd; kk++) {
          st.maxerr = iord[st.nrmax]; st.ermax = elist[st.maxerr];
          if (Math.abs(blist[st.maxerr] - alist[st.maxerr]) > small) { skipExtrap = true; break; }
          st.nrmax++;
        }
      }
      if (skipExtrap) continue;
      eg.n++;
      rlist2[eg.n] = area;
      var ex = qelg(eg, rlist2, res3la);
      var reseps = ex.result, abseps = ex.abserr;
      ktmin++;
      if (ktmin > 5 && abserr < 1e-3 * errsum) ier = 5;
      if (abseps < abserr) {
        ktmin = 0; abserr = abseps; result = reseps; correc = erlarg;
        ertest = Math.max(epsabs, epsrel * Math.abs(reseps));
        if (abserr <= ertest) { label = 100; break; }
      }
      if (eg.n === 1) noext = true;
      if (ier === 5) { label = 100; break; }
      st.maxerr = iord[1]; st.ermax = elist[st.maxerr]; st.nrmax = 1;
      extrap = false; small *= 0.5; erlarg = errsum;
    }
    if (last > limit) last = limit;
    if (label === 115) return finish(115);
    // label 100 (also reached when the loop runs out)
    if (abserr === DBL_MAX) return finish(115);
    if (ier + ierro !== 0) {
      if (ierro === 3) abserr += correc;
      if (ier === 0) ier = 3;
      if (result !== 0 && area !== 0) {
        if (abserr / Math.abs(result) > errsum / Math.abs(area)) return finish(115);
      } else if (abserr > errsum) return finish(115);
      else if (area === 0) return finish(130);
    }
    if (ksgn === -1 && Math.max(Math.abs(result), Math.abs(area)) <= defabs * 0.01) return finish(130);
    if (0.01 > result / area || result / area > 100 || errsum > Math.abs(area)) ier = 6;
    return finish(130);
  }

  // Walter & Yao (2007): E(range) of n standard normals, as conv.fivenum computes it with integrate().
  // Returns NaN where R's integrate() stops with an error (conv.fivenum then leaves the SD missing).
  function expectedRange(n) {
    var f = function (x) { var alpha = pnorm(x); return 1 - rpow(1 - alpha, n) - rpow(alpha, n); };
    try {
      var r = integrateInf(f);
      return r.ier === 0 ? r.value : NaN;
    } catch (e) {
      if (e instanceof NonFinite) return NaN;
      throw e;
    }
  }

  var MEAN_METHODS = ["luo/wan/shi", "luo2016", "wan2014", "hozo2005", "walter2007", "bland2015"];
  var SD_METHODS = ["luo/wan/shi", "shi2020", "wan2014", "hozo2005", "walter2007", "bland2015"];
  var UNAVAILABLE = { blue: "metaBLUE::BLUE_s" };
  var ESTMEANSD = { qe: true, bc: true, mln: true };
  function estmeansdEngine() {
    return (typeof module === "object" && module.exports) ? require("./fivenum-estmeansd.js") : root.M2MEstmeansd;
  }
  // conv.fivenum with method "qe"/"bc"/"mln": estmeansd::<m>.mean.sd on the untransformed values, inside try():
  // an estmeansd error leaves mean and SD missing (and, for qe, the distribution).
  function viaEstmeansd(out, m, s) {
    var r = estmeansdEngine().estimate(m, { min: s[0], q1: s[1], median: s[2], q3: s[3], max: s[4], n: s[5] });
    if (r.failed) { out.notes.push("estmeansd " + m + ".mean.sd fails here (" + r.failed + "); conv.fivenum leaves mean and SD missing");
      if (m === "qe") out.dist = null; return out; }
    out.mean = r.mean; out.sd = r.sd; out.estmeansd = r;
    (r.warnings || []).forEach(function (w) { out.notes.push("estmeansd " + m + ": " + w); });
    if (m === "qe") out.dist = r.dist === "log-normal" ? "lnorm" : r.dist;
    return out;
  }

  function resolveMethod(method) {
    var m = Array.isArray(method) ? method.slice(0, 2) : [method == null ? "default" : method];
    if (m.length === 1) m.push(m[0]);
    m = m.map(function (x) { x = String(x).toLowerCase(); return x === "default" ? "luo/wan/shi" : x; });
    for (var i = 0; i < 2; i++) {
      if (UNAVAILABLE[m[i]]) throw new Error("method '" + m[i] + "' needs " + UNAVAILABLE[m[i]] + "; it is not implemented in this page.");
      if ((i === 0 ? MEAN_METHODS : SD_METHODS).indexOf(m[i]) < 0 && !ESTMEANSD[m[i]]) throw new Error("Unknown 'method' specified: " + m[i] + ".");
    }
    // R checks this for the mean method only; an estmeansd SD method with another mean method stops later in R
    // (object 'tmp' not found), so both directions are refused here with R's message.
    if ((ESTMEANSD[m[0]] || ESTMEANSD[m[1]]) && m[0] !== m[1]) throw new Error("Must use the same 'method' for estimating means and SDs.");
    return m;
  }

  function isNA(x) { return x === null || x === undefined || (typeof x === "number" && x !== x); }
  function num(x) { return isNA(x) ? NaN : +x; }

  // One study. s = {min, q1, median, q3, max, n, dist}; opts = {method: [m1, m2] (resolved), transf, test}.
  // Returns {case, mean, sd, tval, crit, sig, dist, excluded, error, notes}.
  function oneStudy(s, method, transf, test) {
    var mn = num(s.min), q1 = num(s.q1), md = num(s.median), q3 = num(s.q3), mx = num(s.max), n = num(s.n);
    var dist = s.dist === "lnorm" ? "lnorm" : "norm";
    var out = { case: null, mean: NaN, sd: NaN, tval: NaN, crit: NaN, sig: null, dist: dist, excluded: false, error: null, notes: [] };
    if (n < 5) {   // include[which(n < 5)] <- FALSE: every value set to NA
      out.excluded = true; out.notes.push("excluded: n < 5 (conv.fivenum needs n >= 5)");
      return out;
    }
    if ((method[0] === "bc" || method[0] === "mln") && [mn, q1, md, q3, mx].some(function (x) { return x <= 0; })) {
      out.error = "Cannot use method with non-positive values"; out.errorWhere = " (found in row "; return out;
    }
    var raw = [mn, q1, md, q3, mx, n];
    var vals = [mn, q1, md, q3, mx].filter(function (x) { return x === x; });
    for (var i = 1; i < vals.length; i++) if (vals[i] < vals[i - 1]) { out.error = "Found 'min <= q1 <= median <= q3 <= max' not true"; out.errorWhere = " in row "; return out; }
    var c1 = mn === mn && q1 !== q1 && q3 !== q3 && mx === mx;
    var c2 = mn !== mn && q1 === q1 && q3 === q3 && mx !== mx;
    var c3 = mn === mn && q1 === q1 && q3 === q3 && mx === mx;
    if (dist === "lnorm") {
      if ([mn, q1, md, q3, mx].some(function (x) { return x <= 0; })) {
        out.error = "Cannot assume a log-normal distribution with non-positive values"; out.errorWhere = " (found in row "; return out;
      }
      mn = Math.log(mn); q1 = Math.log(q1); md = Math.log(md); q3 = Math.log(q3); mx = Math.log(mx);
    }
    var m1 = method[0], m2 = method[1], xi, eta, w, mean = NaN, sd = NaN, z, s4;
    var ln2 = rpow(Math.log(n), 2);
    if (c1) {
      out.case = 1;
      out.tval = Math.abs((mn + mx - 2 * md) / (mx - mn));
      out.crit = 1 / Math.log(n + 9) + 2.5 / (n + 1);
      out.sig = out.tval >= out.crit;
      if (test && out.sig) return skipped(out);
      if (ESTMEANSD[method[0]]) return viaEstmeansd(out, method[0], raw);
      if (m1 === "luo/wan/shi" || m1 === "luo2016") { w = 4 / (4 + rpow(n, 0.75)); mean = w * (mn + mx) / 2 + (1 - w) * md; }
      if (m1 === "hozo2005") mean = n !== n ? NaN : n <= 25 ? (mn + 2 * md + mx) / 4 : md;
      if (m1 === "wan2014") mean = (mn + 2 * md + mx) / 4;
      if (m1 === "walter2007") mean = md;
      if (m2 === "luo/wan/shi" || m2 === "wan2014") {
        xi = 2 * qnorm((n - 0.375) / (n + 0.25));
        z = dist === "norm" ? 1 : 1.01 + 0.25 / ln2;
        sd = (mx - mn) / xi * (1 / Math.sqrt(z));
      }
      if (m2 === "hozo2005") {
        if (n !== n) sd = NaN;
        else if (n <= 15) sd = 1 / Math.sqrt(12) * Math.sqrt(rpow(mn - 2 * md + mx, 2) / 4 + rpow(mx - mn, 2));
        else if (n <= 70) sd = (mx - mn) / 4;
        else sd = (mx - mn) / 6;
      }
      if (m2 === "walter2007") {
        var d = expectedRange(n);
        if (d !== d) { out.mean = mean; out.notes.push("SD not estimated: R's integrate() fails for this n"); return out; }
        sd = (mx - mn) / d;
      }
      if (dist === "lnorm" && transf) s4 = rpow((mx - mn) / xi, 4) / (1 + 2.23 / ln2);
      return finish(out, mean, sd, dist === "lnorm" && transf, n, s4, [0.565, 0.37, 2.26, 5.92, 1.48]);
    }
    if (c2) {
      out.case = 2;
      out.tval = Math.abs((q1 + q3 - 2 * md) / (q3 - q1));
      out.crit = 2.65 / Math.sqrt(n) - 6 / rpow(n, 2);
      out.sig = out.tval >= out.crit;
      if (test && out.sig) return skipped(out);
      if (ESTMEANSD[method[0]]) return viaEstmeansd(out, method[0], raw);
      if (m1 === "luo/wan/shi" || m1 === "luo2016") { w = 0.7 + 0.39 / n; mean = w * (q1 + q3) / 2 + (1 - w) * md; }
      if (m1 === "wan2014") mean = (q1 + md + q3) / 3;
      if (m2 === "luo/wan/shi" || m2 === "wan2014") {
        eta = 2 * qnorm((0.75 * n - 0.125) / (n + 0.25));
        z = dist === "norm" ? 1 : 1 + 1.58 / n;
        sd = (q3 - q1) / eta * (1 / Math.sqrt(z));
      }
      if (dist === "lnorm" && transf) s4 = rpow((q3 - q1) / eta, 4) / (1 + 19.2 / rpow(n, 1.2));
      return finish(out, mean, sd, dist === "lnorm" && transf, n, s4, [0.57, 0.75, 2.28, 12, 3]);
    }
    if (c3) {
      out.case = 3;
      out.tval = Math.max(2.65 * Math.log(0.6 * n) / Math.sqrt(n) * Math.abs((mn + mx - 2 * md) / (mx - mn)),
        Math.abs((q1 + q3 - 2 * md) / (q3 - q1)));
      // R's max() returns NaN if any argument is NaN; Math.max does the same.
      out.crit = 3 / Math.sqrt(n) - 40 / rpow(n, 3);
      out.sig = out.tval >= out.crit;
      if (test && out.sig) return skipped(out);
      if (ESTMEANSD[method[0]]) return viaEstmeansd(out, method[0], raw);
      if (m1 === "luo/wan/shi" || m1 === "luo2016") {
        var w1 = 2.2 / (2.2 + rpow(n, 0.75)), w2 = 0.7 - 0.72 / rpow(n, 0.55);
        mean = w1 * (mn + mx) / 2 + w2 * (q1 + q3) / 2 + (1 - w1 - w2) * md;
      }
      if (m1 === "wan2014" || m1 === "bland2015") mean = (mn + 2 * q1 + 2 * md + 2 * q3 + mx) / 8;
      if (m2 === "luo/wan/shi" || m2 === "shi2020" || m2 === "wan2014") {
        xi = 2 * qnorm((n - 0.375) / (n + 0.25));
        eta = 2 * qnorm((0.75 * n - 0.125) / (n + 0.25));
      }
      if (m2 === "luo/wan/shi" || m2 === "shi2020") {
        w = 1 / (1 + 0.07 * rpow(n, 0.6));
        z = dist === "norm" ? 1 : 1 + 0.28 / ln2;
        sd = (w * (mx - mn) / xi + (1 - w) * (q3 - q1) / eta) * (1 / Math.sqrt(z));
      }
      if (m2 === "wan2014") sd = 1 / 2 * ((mx - mn) / xi + (q3 - q1) / eta);
      if (m2 === "bland2015") {
        sd = Math.sqrt((rpow(mn, 2) + 2 * rpow(q1, 2) + 2 * rpow(md, 2) + 2 * rpow(q3, 2) + rpow(mx, 2)) / 16 +
          (mn * q1 + q1 * md + md * q3 + q3 * mx) / 8 - rpow(mn + 2 * q1 + 2 * md + 2 * q3 + mx, 2) / 64);
      }
      if (dist === "lnorm" && transf) s4 = rpow(w * (mx - mn) / xi + (1 - w) * (q3 - q1) / eta, 4) / (1 + 3.93 / n);
      return finish(out, mean, sd, dist === "lnorm" && transf, n, s4, [0.405, 0.315, 1.62, 5.04, 1.26]);
    }
    out.notes.push("no estimate: conv.fivenum needs min/median/max, q1/median/q3, or all five values");
    return out;
  }
  function skipped(out) {
    out.notes.push("not estimated: significant skewness (Shi et al. 2023 test; conv.fivenum test = TRUE)");
    return out;
  }
  // Shi et al. (2020b) back-transform. c = [phi mean sd^2, phi mean s4, phi sd sd^2, phi sd1 s4, phi sd2 s4].
  // sd^2 = e^(2mu+2s2)/D2 - e^(2mu+s2)/D1, written as e^(2mu+s2) (expm1(s2) D1 + (c4 - c3) s4/n) / (D1 D2).
  function finish(out, mean, sd, bt, n, s4, c) {
    if (bt) {
      var s2 = sd * sd;
      var btmean = Math.exp(mean + s2 / 2) * (1 / (1 + c[0] * s2 / n + c[1] * s4 / n));
      var D1 = 1 + c[2] * s2 / n + c[4] * s4 / n, D2 = 1 + c[2] * s2 / n + c[3] * s4 / n;
      var btsd = Math.sqrt(Math.exp(2 * mean + s2) * ((Math.expm1(s2) * D1 + (c[4] - c[3]) * s4 / n) / (D1 * D2)));
      mean = btmean; sd = btsd;
    }
    out.mean = mean; out.sd = sd;
    return out;
  }

  function settings(opts) {
    opts = opts || {};
    var method = resolveMethod(opts.method);
    var warnings = [];
    return { method: method, transf: opts.transf !== false, test: opts.test !== false, warnings: warnings };
  }

  // Many studies, errors reported per study. studies: array of {min, q1, median, q3, max, n, dist}.
  function fivenumRows(studies, opts) {
    var st = settings(opts);
    var anyLnorm = studies.some(function (s) { return s.dist === "lnorm"; });
    if (anyLnorm && !(st.method[0] === "luo/wan/shi" && st.method[1] === "luo/wan/shi")) {
      st.method = ["luo/wan/shi", "luo/wan/shi"];
      st.warnings.push("Switching to method='luo/wan/shi' (since dist='lnorm' for one or more studies).");
    }
    var m0 = st.method[0], est = !!ESTMEANSD[m0], testNow = est ? false : st.test;
    var rows = studies.map(function (s) {
      // conv.fivenum sets test = FALSE for qe/bc/mln, but turns it on for a qe row with a negative value (when the
      // caller's test = TRUE); it is switched off again only at the end of a row that is not skipped for skewness.
      if (m0 === "qe" && st.test && !(num(s.n) < 5) && [s.min, s.q1, s.median, s.q3, s.max].some(function (x) { return num(x) < 0; })) testNow = true;
      var o = oneStudy(s, st.method, st.transf, est ? testNow : st.test);
      if (m0 === "qe" && !(o.sig && testNow && !o.error)) testNow = false;
      return o;
    });
    return { rows: rows, method: st.method, transf: st.transf, test: est ? false : st.test, testArg: st.test, warnings: st.warnings };
  }

  // Same, but stops on the first study error, as conv.fivenum does (message names the row).
  function convFivenum(studies, opts) {
    var r = fivenumRows(studies, opts);
    r.rows.forEach(function (row, i) {
      if (row.error) throw new Error(row.error + row.errorWhere + (i + 1) + (row.errorWhere.charAt(1) === "(" ? ")." : "."));
    });
    return r;
  }

  var api = { pnorm: pnorm, qnorm: qnorm, integrateInf: integrateInf, expectedRange: expectedRange,
    oneStudy: function (s, opts) { var st = settings(opts); return oneStudy(s, st.method, st.transf, st.test); },
    fivenumRows: fivenumRows, convFivenum: convFivenum, resolveMethod: resolveMethod,
    MEAN_METHODS: MEAN_METHODS, SD_METHODS: SD_METHODS, ESTMEANSD_METHODS: Object.keys(ESTMEANSD) };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.M2MFivenum = api;
})(typeof window !== "undefined" ? window : this);
