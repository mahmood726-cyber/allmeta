/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 4.8-0 (GPL (>= 2)); R itself (GPL-2-or-later).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* Henmi-Copas confidence interval (Henmi M, Copas JB. Stat Med 2010;29:2969-2983), as metafor 4.8-0 hc().
 *
 * hc.rma.uni() keeps the fixed-effect (inverse-variance) estimate, gives it a standard error that allows for a
 * DerSimonian-Laird tau^2, and builds the interval from the exact distribution of the standardised estimate given
 * Q (a gamma approximation to Q's conditional distribution). The half-width factor t0 solves
 *   integral_{t0}^{Inf} pgamma(finv(r / t0); shape(SDR r), scale(SDR r)) dnorm(r) dr = alpha / 2
 * with R's integrate() (QUADPACK dqagi, rel.tol = abs.tol = eps^0.25, 100 subdivisions) inside R's uniroot()
 * (Brent zeroin on [0, 2], tol = eps^0.25, maxiter = 1000): hc()'s control defaults. This module ports those
 * three pieces step for step (dqagie/dqk15i/dqpsrt/dqelg from R's src/appl/integrate.c, R_zeroin2 from
 * src/library/stats/src/zeroin.c), so the page gives the numbers hc() prints, including its tolerance
 * artefacts, and it stops where hc() stops (integrate() errors and a root outside [0, 2]).
 * hc() returns no p-value or test statistic, so none is given here.
 * Validated against metafor 4.8-0 (hub/shared/tests/unit/b1-forest-henmi-copas.test.mjs). */
(function (g) {
  'use strict';
  const EPS = 2.220446049250313e-16, DMIN = 2.2250738585072014e-308, DMAX = 1.7976931348623157e308;
  const TOL0 = Math.pow(EPS, 0.25); // .Machine$double.eps^0.25, hc()'s and integrate()'s default tolerance

  // ---- distributions ----
  const LN_SQRT_2PI = 0.918938533204672741780329736406, M_1_SQRT_2PI = 0.398942280401432677939946059934;
  // R's dnorm(x, 0, 1) (nmath/dnorm.c), including its split of x for |x| >= 5.
  function dnorm(x) {
    if (Number.isNaN(x)) return NaN;
    x = Math.abs(x);
    if (x >= 2 * Math.sqrt(DMAX)) return 0;
    if (x < 5) return M_1_SQRT_2PI * Math.exp(-0.5 * x * x);
    if (x > Math.sqrt(-2 * Math.LN2 * (-1021 + 1 - 53))) return 0;
    const x1 = Math.round(x * 65536) / 65536, x2 = x - x1;
    return M_1_SQRT_2PI * (Math.exp(-0.5 * x1 * x1) * Math.exp((-0.5 * x2 - x1) * x2));
  }
  // log Gamma for x > 0 (Lanczos, g = 607/128; relative error about 1e-15).
  const LG = [0.99999999999999709182, 57.156235665862923517, -59.597960355475491248, 14.136097974741747174,
    -0.49191381609762019978, 0.33994649984811888699e-4, 0.46523628927048575665e-4, -0.98374475304879564677e-4,
    0.15808870322491248884e-3, -0.21026444172410488319e-3, 0.21743961811521264320e-3, -0.16431810653676389022e-3,
    0.84418223983852743293e-4, -0.26190838401581408670e-4, 0.36899182659531622704e-5];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    let a = LG[0];
    const t = x + 607 / 128 + 0.5;
    for (let i = 1; i < 15; i++) a += LG[i] / (x + i);
    return LN_SQRT_2PI + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // Stirling's error lgamma(n + 1) - (n + 0.5) log(n) + n - log(sqrt(2 pi)), for n >= 10 (series).
  function stirlerr(n) {
    const S = [1 / 12, 1 / 360, 1 / 1260, 1 / 1680, 1 / 1188, 691 / 360360, 1 / 156, 3617 / 122400];
    const nn = n * n;
    let s = S[7];
    for (let i = 6; i >= 0; i--) s = S[i] - s / nn;
    return s / n;
  }
  // x log(x / np) + np - x, without cancellation (Loader 2000; R's bd0).
  function bd0(x, np) {
    if (Math.abs(x - np) < 0.1 * (x + np)) {
      let v = (x - np) / (x + np), s = (x - np) * v, ej = 2 * x * v;
      v *= v;
      for (let j = 1; j < 1000; j++) { ej *= v; const s1 = s + ej / (2 * j + 1); if (s1 === s) return s1; s = s1; }
      return s;
    }
    return x * Math.log(x / np) + np - x;
  }
  // x^a e^-x / Gamma(a + 1)
  const dpoisRaw = (a, x) => (a < 10 ? Math.exp(a * Math.log(x) - x - lgamma(a + 1)) : Math.exp(-stirlerr(a) - bd0(a, x)) / Math.sqrt(2 * Math.PI * a));
  // R's pgamma(q, shape, scale) (lower tail): NaN for an invalid shape or scale, as R (which warns).
  function pgamma(q, shape, scale) {
    if (Number.isNaN(q) || Number.isNaN(shape) || Number.isNaN(scale) || shape < 0 || scale <= 0) return NaN;
    const x = q / scale;
    if (Number.isNaN(x)) return NaN;
    if (shape === 0) return x <= 0 ? 0 : 1;
    if (x <= 0) return 0;
    if (x === Infinity) return 1;
    const d = dpoisRaw(shape, x);
    if (x < shape + 1) { // series: P = d (1 + x/(a+1) + x^2/((a+1)(a+2)) + ...)
      let sum = 1, term = 1;
      for (let n = 1; n < 100000; n++) { term *= x / (shape + n); sum += term; if (term < sum * 1e-17) break; }
      return Math.min(1, d * sum);
    }
    // continued fraction for Q (modified Lentz)
    const TINY = 1e-300;
    let b = x + 1 - shape, c = 1 / TINY, dd = 1 / b, h = dd;
    for (let i = 1; i < 100000; i++) {
      const an = -i * (i - shape);
      b += 2; dd = an * dd + b; if (Math.abs(dd) < TINY) dd = TINY;
      c = b + an / c; if (Math.abs(c) < TINY) c = TINY;
      dd = 1 / dd; const del = dd * c; h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return 1 - shape * d * h;
  }

  // ---- R integrate(f, lower = bound, upper = Inf): QUADPACK dqagie (inf = 1) ----
  const XGK = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926,
    0.741531185599394439863864773280788, 0.586087235467691130294144845693013, 0.405845151377397166906606412076961,
    0.207784955007898467600689403773245, 0];
  const WGK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518,
    0.140653259715525918745189590510238, 0.169004726639267902826583426598550, 0.190350578064785409913256402421014,
    0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
  const WG = [0, 0.129484966168869693270611432679082, 0, 0.279705391489276667901467771423780, 0, 0.381830050505118944950369775488975,
    0, 0.417959183673469387755102040816327];
  // f maps an array of abscissae to an array of values (R evaluates the 15 points in one vectorised call).
  function qk15i(f, boun, a, b) {
    const centr = 0.5 * (a + b), hlgth = 0.5 * (b - a), xs = [boun + (1 - centr) / centr];
    for (let j = 1; j <= 7; j++) {
      const absc = hlgth * XGK[j - 1], absc1 = centr - absc, absc2 = centr + absc;
      xs.push(boun + (1 - absc1) / absc1, boun + (1 - absc2) / absc2);
    }
    const v = f(xs);
    for (const y of v) if (!Number.isFinite(y)) throw Error('non-finite function value');
    const fc = v[0] / centr / centr, fv1 = [], fv2 = [];
    let resg = WG[7] * fc, resk = WGK[7] * fc, resabs = Math.abs(resk);
    for (let j = 1; j <= 7; j++) {
      const absc = hlgth * XGK[j - 1], absc1 = centr - absc, absc2 = centr + absc;
      const f1 = v[2 * j - 1] / absc1 / absc1, f2 = v[2 * j] / absc2 / absc2;
      fv1[j - 1] = f1; fv2[j - 1] = f2;
      const fsum = f1 + f2;
      resg += WG[j - 1] * fsum; resk += WGK[j - 1] * fsum; resabs += WGK[j - 1] * (Math.abs(f1) + Math.abs(f2));
    }
    const reskh = resk * 0.5;
    let resasc = WGK[7] * Math.abs(fc - reskh);
    for (let j = 1; j <= 7; j++) resasc += WGK[j - 1] * (Math.abs(fv1[j - 1] - reskh) + Math.abs(fv2[j - 1] - reskh));
    const result = resk * hlgth;
    resasc *= hlgth; resabs *= hlgth;
    let abserr = Math.abs((resk - resg) * hlgth);
    if (resasc !== 0 && abserr !== 0) abserr = resasc * Math.min(1, Math.pow(abserr * 200 / resasc, 1.5));
    if (resabs > DMIN / (EPS * 50)) abserr = Math.max(EPS * 50 * resabs, abserr);
    return { result, abserr, resabs, resasc };
  }
  function qpsrt(limit, last, st, elist, iord) {
    let i, k, isucc;
    if (last <= 2) { iord[1] = 1; iord[2] = 2; }
    else {
      const errmax = elist[st.maxerr];
      if (st.nrmax > 1) {
        const ido = st.nrmax - 1;
        for (i = 1; i <= ido; i++) { isucc = iord[st.nrmax - 1]; if (errmax <= elist[isucc]) break; iord[st.nrmax] = isucc; st.nrmax--; }
      }
      const jupbn = last > Math.trunc(limit / 2) + 2 ? limit + 3 - last : last, errmin = elist[last], jbnd = jupbn - 1, ibeg = st.nrmax + 1;
      let placed = false;
      for (i = ibeg; i <= jbnd; i++) {
        isucc = iord[i];
        if (errmax >= elist[isucc]) { placed = true; break; }
        iord[i - 1] = isucc;
      }
      if (!placed) { iord[jbnd] = st.maxerr; iord[jupbn] = last; }
      else {
        iord[i - 1] = st.maxerr;
        k = jbnd;
        let done = false;
        for (let j = i; j <= jbnd; j++) {
          isucc = iord[k];
          if (errmin < elist[isucc]) { iord[k + 1] = last; done = true; break; }
          iord[k + 1] = isucc; k--;
        }
        if (!done) iord[i] = last;
      }
    }
    st.maxerr = iord[st.nrmax]; st.errmax = elist[st.maxerr];
  }
  // Wynn's epsilon algorithm (dqelg). e = { n, epstab[1..52], res3la[1..3], nres }; returns { result, abserr }.
  function qelg(e) {
    const ep = e.epstab, res3la = e.res3la;
    e.nres++;
    let abserr = DMAX, result = ep[e.n];
    if (e.n < 3) return { result, abserr: Math.max(abserr, 5 * EPS * Math.abs(result)) };
    const limexp = 50;
    ep[e.n + 2] = ep[e.n];
    const newelm = Math.trunc((e.n - 1) / 2);
    ep[e.n] = DMAX;
    const num = e.n;
    let k1 = e.n;
    for (let i = 1; i <= newelm; i++) {
      const k2 = k1 - 1, k3 = k1 - 2;
      let res = ep[k1 + 2];
      const e0 = ep[k3], e1 = ep[k2], e2 = res;
      const e1abs = Math.abs(e1), delta2 = e2 - e1, err2 = Math.abs(delta2), tol2 = Math.max(Math.abs(e2), e1abs) * EPS;
      const delta3 = e1 - e0, err3 = Math.abs(delta3), tol3 = Math.max(e1abs, Math.abs(e0)) * EPS;
      if (err2 <= tol2 && err3 <= tol3) { result = res; abserr = err2 + err3; return { result, abserr: Math.max(abserr, 5 * EPS * Math.abs(result)) }; }
      const e3 = ep[k1];
      ep[k1] = e1;
      const delta1 = e1 - e3, err1 = Math.abs(delta1), tol1 = Math.max(e1abs, Math.abs(e3)) * EPS;
      let ss = 0, stop = err1 <= tol1 || err2 <= tol2 || err3 <= tol3;
      if (!stop) { ss = 1 / delta1 + 1 / delta2 - 1 / delta3; stop = !(Math.abs(ss * e1) > 1e-4); }
      if (stop) { e.n = i + i - 1; break; }
      res = e1 + 1 / ss;
      ep[k1] = res;
      k1 -= 2;
      const error = err2 + Math.abs(res - e2) + err3;
      if (error <= abserr) { abserr = error; result = res; }
    }
    if (e.n === limexp) e.n = 2 * Math.trunc(limexp / 2) - 1;
    let ib = num % 2 === 0 ? 2 : 1;
    const ie = newelm + 1;
    for (let i = 1; i <= ie; i++) { const ib2 = ib + 2; ep[ib] = ep[ib2]; ib = ib2; }
    if (num !== e.n) { let indx = num - e.n + 1; for (let i = 1; i <= e.n; i++) { ep[i] = ep[indx]; indx++; } }
    if (e.nres >= 4) {
      abserr = Math.abs(result - res3la[3]) + Math.abs(result - res3la[2]) + Math.abs(result - res3la[1]);
      res3la[1] = res3la[2]; res3la[2] = res3la[3]; res3la[3] = result;
    } else { res3la[e.nres] = result; abserr = DMAX; }
    return { result, abserr: Math.max(abserr, 5 * EPS * Math.abs(result)) };
  }
  const IER_MSG = ['OK', 'maximum number of subdivisions reached', 'roundoff error was detected', 'extremely bad integrand behaviour',
    'roundoff error is detected in the extrapolation table', 'the integral is probably divergent', 'the input is invalid'];
  // integrate(f, lower = bound, upper = Inf, rel.tol, abs.tol = rel.tol, subdivisions = limit); throws R's messages.
  function integrateInf(f, bound, relTol, absTol, limit) {
    const epsabs = absTol, epsrel = relTol;
    if (!(limit >= 1) || (epsabs <= 0 && epsrel < Math.max(50 * EPS, 0.5e-28))) throw Error('invalid parameter values');
    if (Number.isNaN(bound)) throw Error('a limit is NA or NaN');
    const alist = new Float64Array(limit + 2), blist = new Float64Array(limit + 2), rlist = new Float64Array(limit + 2),
      elist = new Float64Array(limit + 2), iord = new Int32Array(limit + 2);
    const ex = { n: 0, epstab: new Float64Array(56), res3la: new Float64Array(4), nres: 0 };
    let ier = 0, last = 0, result, abserr, area, errsum;
    alist[1] = 0; blist[1] = 1;
    const boun = bound;
    let q = qk15i(f, boun, 0, 1);
    result = q.result; abserr = q.abserr;
    const defabs = q.resabs, resabs0 = q.resasc;
    last = 1; rlist[1] = result; elist[1] = abserr; iord[1] = 1;
    const dres = Math.abs(result);
    let errbnd = Math.max(epsabs, epsrel * dres);
    if (abserr <= 100 * EPS * defabs && abserr > errbnd) ier = 2;
    if (limit === 1) ier = 1;
    let goto = 0; // 0: continue, 100, 115, 130
    if (ier !== 0 || (abserr <= errbnd && abserr !== resabs0) || abserr === 0) goto = 130;
    let errmax, maxerr, nrmax, ktmin = 0, extrap = false, noext = false, ierro = 0, iroff1 = 0, iroff2 = 0, iroff3 = 0;
    let small = 0, erlarg = 0, ertest = 0, correc = 0, ksgn = -1;
    const st = { maxerr: 1, errmax: 0, nrmax: 1 };
    if (goto === 0) {
      ex.epstab[1] = result;
      st.errmax = abserr; st.maxerr = 1; area = result; errsum = abserr; abserr = DMAX; st.nrmax = 1;
      ex.n = 2;
      if (dres >= (1 - 50 * EPS) * defabs) ksgn = 1;
      for (last = 2; last <= limit; last++) {
        maxerr = st.maxerr; errmax = st.errmax;
        const a1 = alist[maxerr], b1 = 0.5 * (alist[maxerr] + blist[maxerr]), a2 = b1, b2 = blist[maxerr];
        const erlast = errmax;
        const q1 = qk15i(f, boun, a1, b1), q2 = qk15i(f, boun, a2, b2);
        const area1 = q1.result, error1 = q1.abserr, defab1 = q1.resasc, area2 = q2.result, error2 = q2.abserr, defab2 = q2.resasc;
        const area12 = area1 + area2, erro12 = error1 + error2;
        errsum = errsum + erro12 - errmax;
        area = area + area12 - rlist[maxerr];
        if (defab1 !== error1 && defab2 !== error2) {
          if (Math.abs(rlist[maxerr] - area12) <= Math.abs(area12) * 1e-5 && erro12 >= errmax * 0.99) { if (extrap) iroff2++; else iroff1++; }
          if (last > 10 && erro12 > errmax) iroff3++;
        }
        rlist[maxerr] = area1; rlist[last] = area2;
        errbnd = Math.max(epsabs, epsrel * Math.abs(area));
        if (iroff1 + iroff2 >= 10 || iroff3 >= 20) ier = 2;
        if (iroff2 >= 5) ierro = 3;
        if (last === limit) ier = 1;
        if (Math.max(Math.abs(a1), Math.abs(b2)) <= (1 + 100 * EPS) * (Math.abs(a2) + 1000 * DMIN)) ier = 4;
        if (error2 > error1) {
          alist[maxerr] = a2; alist[last] = a1; blist[last] = b1;
          rlist[maxerr] = area2; rlist[last] = area1; elist[maxerr] = error2; elist[last] = error1;
        } else {
          alist[last] = a2; blist[maxerr] = b1; blist[last] = b2; elist[maxerr] = error1; elist[last] = error2;
        }
        st.maxerr = maxerr; st.errmax = errmax;
        qpsrt(limit, last, st, elist, iord);
        if (errsum <= errbnd) { goto = 115; break; }
        if (ier !== 0) { goto = 100; break; }
        if (last === 2) { small = 0.375; erlarg = errsum; ertest = errbnd; ex.epstab[2] = area; continue; }
        if (noext) continue;
        erlarg -= erlast;
        if (Math.abs(b1 - a1) > small) erlarg += erro12;
        if (!extrap) {
          if (Math.abs(blist[st.maxerr] - alist[st.maxerr]) > small) continue;
          extrap = true; st.nrmax = 2;
        }
        let jumped = false;
        if (ierro !== 3 && erlarg > ertest) {
          const id = st.nrmax, jupbnd = last > 2 + Math.trunc(limit / 2) ? limit + 3 - last : last;
          for (let k = id; k <= jupbnd; k++) {
            st.maxerr = iord[st.nrmax]; st.errmax = elist[st.maxerr];
            if (Math.abs(blist[st.maxerr] - alist[st.maxerr]) > small) { jumped = true; break; }
            st.nrmax++;
          }
        }
        if (jumped) continue;
        ex.n++; ex.epstab[ex.n] = area;
        const el = qelg(ex);
        ktmin++;
        if (ktmin > 5 && abserr < errsum * 0.001) ier = 5;
        if (el.abserr < abserr) {
          ktmin = 0; abserr = el.abserr; result = el.result; correc = erlarg;
          ertest = Math.max(epsabs, epsrel * Math.abs(el.result));
          if (abserr <= ertest) { goto = 100; break; }
        }
        if (ex.n === 1) noext = true;
        if (ier === 5) { goto = 100; break; }
        st.maxerr = iord[1]; st.errmax = elist[st.maxerr]; st.nrmax = 1; extrap = false; small *= 0.5; erlarg = errsum;
      }
      if (last > limit) last = limit;
      if (goto === 0) goto = 100;
      if (goto === 100) {
        goto = 110;
        if (abserr === DMAX) goto = 115;
        else if (ier + ierro !== 0) {
          if (ierro === 3) abserr += correc;
          if (ier === 0) ier = 3;
          if (result !== 0 && area !== 0) { if (abserr / Math.abs(result) > errsum / Math.abs(area)) goto = 115; }
          else if (abserr > errsum) goto = 115;
          else if (area === 0) goto = 130;
        }
        if (goto === 110) {
          if (!(ksgn === -1 && Math.max(Math.abs(result), Math.abs(area)) <= defabs * 0.01)) {
            if (0.01 > result / area || result / area > 100 || errsum > Math.abs(area)) ier = 6;
          }
          goto = 130;
        }
      }
      if (goto === 115) {
        result = 0;
        for (let k = 1; k <= last; k++) result += rlist[k];
        abserr = errsum;
      }
    }
    if (ier > 2) ier--;
    if (ier !== 0) throw Error(IER_MSG[ier]);
    return { value: result, abserr, subdivisions: last };
  }

  // ---- R uniroot(f, lower = ax, upper = bx, tol, maxiter): R_zeroin2 ----
  function uniroot(f, ax, bx, tol, maxiter) {
    const fa0 = f(ax), fb0 = f(bx);
    if (Number.isNaN(fa0)) throw Error('f.lower = f(lower) is NA');
    if (Number.isNaN(fb0)) throw Error('f.upper = f(upper) is NA');
    if (fa0 * fb0 > 0) throw Error('f() values at end points not of opposite sign');
    let a = ax, b = bx, fa = fa0, fb = fb0, c = a, fc = fa;
    if (fa === 0) return { root: a, iter: 0, estimPrec: 0 };
    if (fb === 0) return { root: b, iter: 0, estimPrec: 0 };
    let left = maxiter + 1;
    while (left--) {
      const prevStep = b - a;
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      const tolAct = 2 * EPS * Math.abs(b) + tol / 2;
      let newStep = (c - b) / 2;
      if (Math.abs(newStep) <= tolAct || fb === 0) return { root: b, iter: maxiter + 1 - left - 1, estimPrec: Math.abs(c - b) };
      if (Math.abs(prevStep) >= tolAct && Math.abs(fa) > Math.abs(fb)) {
        let p, q;
        const cb = c - b;
        if (a === c) { const t1 = fb / fa; p = cb * t1; q = 1 - t1; }
        else {
          const qq = fa / fc, t1 = fb / fc, t2 = fb / fa;
          p = t2 * (cb * qq * (qq - t1) - (b - a) * (t1 - 1));
          q = (qq - 1) * (t1 - 1) * (t2 - 1);
        }
        if (p > 0) q = -q; else p = -p;
        if (p < (0.75 * cb * q - Math.abs(tolAct * q) / 2) && p < Math.abs(prevStep * q / 2)) newStep = p / q;
      }
      if (Math.abs(newStep) < tolAct) newStep = newStep > 0 ? tolAct : -tolAct;
      a = b; fa = fb;
      b += newStep; fb = f(b);
      if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) { c = a; fc = fa; }
    }
    return { root: b, iter: -1, estimPrec: NaN, warning: '_NOT_ converged in ' + maxiter + ' iterations' };
  }

  const sum = (a) => { let s = 0; for (const v of a) s += v; return s; };
  const Z975 = 1.959963984540054;
  // hc(rma(yi, vi, method = "DL")). rows: [{ te, se }]. opts (for validation only): relTol, absTol, tol, maxiter,
  // subdivisions of the integration and root finding; the defaults are hc()'s.
  function fit(rows, opts) {
    opts = opts || {};
    if (!Array.isArray(rows) || rows.length < 2) throw Error('Henmi-Copas needs at least two studies (hc() stops at k = 1).');
    const yi = rows.map((r) => r.te), vi = rows.map((r) => r.se * r.se), k = yi.length;
    if (!yi.every(Number.isFinite) || !vi.every((v) => Number.isFinite(v) && v > 0)) throw Error('Finite effects and positive finite standard errors are required.');
    const level = 0.05;
    const wi = vi.map((v) => 1 / v), W1 = sum(wi), W2 = sum(wi.map((w) => w * w)) / W1, W3 = sum(wi.map((w) => w ** 3)) / W1, W4 = sum(wi.map((w) => w ** 4)) / W1;
    const beta = sum(wi.map((w, i) => w * yi[i])) / W1, Q = sum(wi.map((w, i) => w * (yi[i] - beta) ** 2));
    // R: max(0, (Q - (k - 1)) / (W1 - W2)); W1 - W2 > 0 for k >= 2, but the sums can overflow.
    const tau2raw = (Q - (k - 1)) / (W1 - W2);
    const tau2 = Number.isNaN(tau2raw) ? NaN : Math.max(0, tau2raw);
    if (!Number.isFinite(tau2) || !Number.isFinite(W4)) throw Error('The inverse-variance weights or the DerSimonian-Laird tau² are not finite for these studies (sampling variances out of numerical range).');
    const vb = (tau2 * W2 + 1) / W1, se = Math.sqrt(vb), VR = 1 + tau2 * W2, SDR = Math.sqrt(VR);
    const EQ = (r) => (k - 1) + tau2 * (W1 - W2) + (tau2 ** 2) * ((1 / VR ** 2) * (r ** 2) - 1 / VR) * (W3 - W2 ** 2);
    const VQ = (r) => {
      const rsq = r ** 2, recipvr2 = 1 / VR ** 2;
      return 2 * (k - 1) + 4 * tau2 * (W1 - W2) + 2 * tau2 ** 2 * (W1 * W2 - 2 * W3 + W2 ** 2) + 4 * tau2 ** 2 * (recipvr2 * rsq - 1 / VR) * (W3 - W2 ** 2) +
        4 * tau2 ** 3 * (recipvr2 * rsq - 1 / VR) * (W4 - 2 * W2 * W3 + W2 ** 3) + 2 * tau2 ** 4 * (recipvr2 - 2 * (1 / VR ** 3) * rsq) * (W3 - W2 ** 2) ** 2;
    };
    const finv = (f) => (W1 / W2 - 1) * ((f ** 2) - 1) + (k - 1);
    const relTol = opts.relTol || TOL0, absTol = opts.absTol || relTol, limit = opts.subdivisions || 100;
    const eqn = (x) => integrateInf((rs) => rs.map((r) => {
      const s = SDR * r, eq = EQ(s), vq = VQ(s);
      return pgamma(finv(r / x), eq ** 2 / vq, vq / eq) * dnorm(r);
    }), x, relTol, absTol, limit).value - level / 2;
    const tol = opts.tol || TOL0, maxiter = opts.maxiter || 1000;
    let root;
    try { root = uniroot(eqn, 0, 2, tol, maxiter); }
    catch (e) { const err = Error('hc() stops here: Error in uniroot() (' + e.message + ').'); err.rMessage = e.message; throw err; }
    const t0 = root.root, u0 = SDR * t0;
    let lower = beta - u0 * se, upperCI = beta + u0 * se;
    if (lower > upperCI) { const t = lower; lower = upperCI; upperCI = t; }
    // hc() also prints the rma() fit it was given: DL random effects, normal (z) interval.
    const ws = wi.map((w, i) => 1 / (vi[i] + tau2)), sw = sum(ws), rmaBeta = sum(ws.map((w, i) => w * yi[i])) / sw, rmaSe = Math.sqrt(1 / sw);
    return {
      k, tau2, beta, se, lower, upper: upperCI, t0, u0, Q, iter: root.iter, warning: root.warning || null,
      rma: { beta: rmaBeta, se: rmaSe, lower: rmaBeta - Z975 * rmaSe, upper: rmaBeta + Z975 * rmaSe, tau2 },
    };
  }

  function rCode(rows) {
    const v = (a) => 'c(' + a.map((x) => String(x)).join(', ') + ')';
    return ['library(metafor)  # metafor 4.8-0',
      'yi  <- ' + v(rows.map((r) => r.te)),
      'sei <- ' + v(rows.map((r) => r.se)),
      'res <- rma(yi, sei = sei, method = "DL")',
      'hc(res)  # Henmi-Copas: estimate, se, ci.lb, ci.ub, tau2 (DL); control defaults'].join('\n');
  }

  // ---- panel ----
  const el = (id) => document.getElementById(id);
  const fmt = (x) => (Number.isFinite(x) ? Number(x).toFixed(4) : '—');
  let last = null, lastText = null;
  function clear(msg) {
    last = null; lastText = null;
    if (!el('hc-body')) return;
    el('hc-body').innerHTML = ''; el('hc-table').hidden = true; el('hc-r').hidden = true; el('hc-r-label').hidden = true;
    el('hc-csv').disabled = true; el('hc-status').textContent = msg;
  }
  function run() {
    const parse = g.__almForestParse, text = el('f-data').value;
    clear('Calculating…');
    try {
      if (typeof parse !== 'function') throw Error('The page parser is not available.');
      const parsed = parse(text);
      if (parsed.warnings.length) throw Error(parsed.warnings[0]);
      const rows = parsed.studies.map((s) => ({ label: s.label, te: s.est, se: s.se }));
      const r = fit(rows);
      const row = (name, x, tau2) => '<tr><th scope="row">' + name + '</th><td>' + fmt(tau2) + '</td><td>' + fmt(x.beta) + '</td><td>' + fmt(x.se) +
        '</td><td>' + fmt(x.lower) + '</td><td>' + fmt(x.upper) + '</td></tr>';
      el('hc-body').innerHTML = row('rma (DL)', r.rma, r.tau2) + row('hc', r, r.tau2);
      el('hc-table').hidden = false;
      el('hc-r').textContent = rCode(rows); el('hc-r').hidden = false; el('hc-r-label').hidden = false;
      el('hc-status').textContent = 'k = ' + r.k + '. Henmi-Copas 95% CI ' + fmt(r.lower) + ' to ' + fmt(r.upper) + ' around the fixed-effect estimate ' + fmt(r.beta) +
        ' (input scale).' + (r.warning ? ' R would warn: uniroot() ' + r.warning + '.' : '');
      last = Object.assign({ rows }, r); lastText = text; el('hc-csv').disabled = false;
    } catch (e) { clear('Not calculated: ' + e.message); }
  }
  function csv() {
    if (!last) return;
    const lines = ['model,tau2,estimate,se,ci.lb,ci.ub', ['rma.DL', last.tau2, last.rma.beta, last.rma.se, last.rma.lower, last.rma.upper].join(','),
      ['hc', last.tau2, last.beta, last.se, last.lower, last.upper].join(',')];
    const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'henmi-copas.csv'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }
  function attach() {
    if (!el('hc-run')) return;
    el('hc-run').addEventListener('click', run);
    el('hc-csv').addEventListener('click', csv);
    const stale = () => { if (lastText !== null && el('f-data').value !== lastText) clear('Not calculated for the current studies.'); };
    el('f-data').addEventListener('input', stale);
    // The example, hero datasets and imports set the studies without an input event, then redraw the stats.
    if (typeof MutationObserver === 'function' && el('stats-wrap')) new MutationObserver(stale).observe(el('stats-wrap'), { childList: true, subtree: true, characterData: true });
  }
  g.AlmHenmiCopas = { fit, rCode, run, last: () => last, _integrateInf: integrateInf, _uniroot: uniroot, _pgamma: pgamma, _dnorm: dnorm };
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach); else attach(); }
  if (typeof module !== 'undefined') module.exports = g.AlmHenmiCopas;
})(typeof window !== 'undefined' ? window : globalThis);
