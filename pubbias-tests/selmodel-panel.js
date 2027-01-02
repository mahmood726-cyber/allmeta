/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 4.8-0 (GPL (>= 2)); R itself (GPL-2-or-later).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* pubbias-tests/selmodel-panel.js — selection models as metafor::selmodel(rma(yi, vi, method = "ML"), type = ...).
 *
 * A port of metafor 4.8-0 selmodel.rma.uni for an intercept-only random-effects model with
 * alternative = "greater" (metafor's default) and no precision measure (prec not given):
 *   type = "stepfun" (any cut-points `steps`; 1 is appended), "beta", "halfnorm", "negexp", "logistic", "power".
 * Likelihood (Vevea & Hedges 1995; Citkowicz & Vevea 2017; Preston et al. 2004), for study i with
 * p_i = 1 - Phi(y_i / sqrt(v_i)) and eta_i^2 = v_i + tau^2:
 *   l_i = log w(p_i; delta) + log phi(y_i; mu, eta_i^2) - log A_i,   A_i = E[w(p(Y); delta)], Y ~ N(mu, eta_i^2).
 * stepfun: A_i is closed form (normal tail areas between the y-boundaries sqrt(v_i) * qnorm(1 - step)).
 * Other types: A_i is integrated numerically (adaptive Gauss-Kronrod 21, relative error ~1e-12).
 * Points where some A_i < 1e-250 (its mass at the edge of the integration window, in subnormal arithmetic) are not
 * evaluable (logLik -Inf to the optimiser): they produced spurious maxima, e.g. dat.hannum2020 beta logLik 14.65 where
 * metafor's own likelihood at that point is -11.18 (Codex review of #860). A fit below the logLik of the model without
 * selection is refused.
 * Parameterisation and bounds as metafor: tau^2 = exp(theta), set to 0 below 10 * .Machine$double.eps;
 * delta = lb + (ub - lb) / (1 + exp(-x)) with delta.min/delta.max (stepfun and halfnorm/negexp/logistic/power:
 * 0 and 100; beta: 1e-5 and 100); p-values clamped to [pval.min, 1 - pval.min] (1e-5 for beta and power).
 * Starting values as metafor (mu and tau^2 of the ML fit, log(tau^2 + 0.001), metafor's delta.init), plus further
 * starts that scale with the data (tau^2 in units of the median v_i, including tau^2 = 0; optimised with mu in units
 * of sqrt(median v_i)), so that rescaled data (yi / c, vi / c^2) reach the same maximum; the best optimum is kept (BFGS with
 * an analytic gradient). Standard errors: inverse of the Hessian of
 * -logLik in the untransformed parameters (mu, tau^2, delta), as metafor (which uses numDeriv::hessian); here it is
 * Richardson-extrapolated central differences of the analytic gradient (steps relative to each parameter, never
 * across tau^2 = 0), with metafor's rules: tau^2 is held fixed
 * when below min(v/10, 1e-4) (no SE), and a stepfun delta below 1e-4 is held fixed (no SE). LRT for selection: 2 (logLik - logLik of the ML model),
 * df = number of estimated delta.
 * Self-contained full-precision normal CDF (Cody, as R 4.5's pnorm) and quantile (Wichura AS241, as R's qnorm).
 * Where several starting points reach different local maxima, the highest is reported, with a note (R's selmodel()
 * starts from one point and may report a lower one).
 * Does not change shared/selmodel.js (the main table's 3PSM row) in any way.
 */
(function (g) {
  'use strict';

  // ---------- normal distribution (ports of R's nmath pnorm_both and qnorm) ----------
  const PA = [2.2352520354606839287, 161.02823106855587881, 1067.6894854603709582, 18154.981253343561249, 0.065682337918207449113];
  const PB = [47.20258190468824187, 976.09855173777669322, 10260.932208618978205, 45507.789335026729956];
  const PC = [0.39894151208813466764, 8.8831497943883759412, 93.506656132177855979, 597.27027639480026226, 2494.5375852903726711,
    6848.1904505362823326, 11602.651437647350124, 9842.7148383839780218, 1.0765576773720192317e-8];
  const PD = [22.266688044328115691, 235.38790178262499861, 1519.377599407554805, 6485.558298266760755, 18615.571640885098091,
    34900.952721145977266, 38912.003286093271411, 19685.429676859990727];
  const PP = [0.21589853405795699, 0.1274011611602473639, 0.022235277870649807, 0.001421619193227893466, 2.9112874951168792e-5, 0.02307344176494017303];
  const PQ = [1.28426009614491121, 0.468238212480865118, 0.0659881378689285515, 0.00378239633202758244, 7.29751555083966205e-5];
  const M_SQRT_32 = 5.656854249492380195206754896838, M_1_SQRT_2PI = 0.398942280401432677939946059934, M_LN_SQRT_2PI = 0.918938533204672741780329736406;
  // Returns [lower, upper] tail probabilities of the standard normal at x.
  function pnormBoth(x) {
    if (Number.isNaN(x)) return [NaN, NaN];
    const y = Math.abs(x);
    let cum, ccum, xnum, xden, temp, xsq, del;
    if (y <= 0.67448975) {
      if (y > 1.1102230246251565e-16) { xsq = x * x; xnum = PA[4] * xsq; xden = xsq; for (let i = 0; i < 3; i++) { xnum = (xnum + PA[i]) * xsq; xden = (xden + PB[i]) * xsq; } } else { xnum = xden = 0; }
      temp = x * (xnum + PA[3]) / (xden + PB[3]);
      return [0.5 + temp, 0.5 - temp];
    }
    if (y <= M_SQRT_32) {
      xnum = PC[8] * y; xden = y;
      for (let i = 0; i < 7; i++) { xnum = (xnum + PC[i]) * y; xden = (xden + PD[i]) * y; }
      temp = (xnum + PC[7]) / (xden + PD[7]);
      xsq = Math.trunc(y * 16) / 16; del = (y - xsq) * (y + xsq);
      cum = Math.exp(-xsq * xsq * 0.5) * Math.exp(-del * 0.5) * temp; ccum = 1 - cum;
    } else if (y < 38.4674) {
      xsq = 1 / (x * x); xnum = PP[5] * xsq; xden = xsq;
      for (let i = 0; i < 4; i++) { xnum = (xnum + PP[i]) * xsq; xden = (xden + PQ[i]) * xsq; }
      temp = xsq * (xnum + PP[4]) / (xden + PQ[4]); temp = (M_1_SQRT_2PI - temp) / y;
      xsq = Math.trunc(x * 16) / 16; del = (x - xsq) * (x + xsq);
      cum = Math.exp(-xsq * xsq * 0.5) * Math.exp(-del * 0.5) * temp; ccum = 1 - cum;
    } else { cum = 0; ccum = 1; }
    return x > 0 ? [ccum, cum] : [cum, ccum];
  }
  const pnorm = (x, lower = true) => pnormBoth(x)[lower ? 0 : 1];
  function qnorm(p, lower = true) {
    if (!(p >= 0 && p <= 1)) return NaN;
    if (p === 0) return lower ? -Infinity : Infinity;
    if (p === 1) return lower ? Infinity : -Infinity;
    const pl = lower ? p : 0.5 - p + 0.5, pu = lower ? 0.5 - p + 0.5 : p, q = pl - 0.5;
    let r, val;
    if (Math.abs(q) <= 0.425) {
      r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608) /
        (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    r = Math.sqrt(-Math.log(q > 0 ? pu : pl));
    if (r <= 5) {
      r -= 1.6;
      val = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r + 1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r + 1.42343711074968357734) /
        (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r + 0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
    } else if (r >= 816) {
      val = r * Math.SQRT2;
    } else {
      r -= 5;
      val = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r + 0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r + 6.6579046435011037772) /
        (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r + 7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983220655588793769) * r + 1);
    }
    return q < 0 ? -val : val;
  }
  const dnormLog = (y, mu, s) => { const x = (y - mu) / s; return -(M_LN_SQRT_2PI + 0.5 * x * x + Math.log(s)); };

  // ---------- adaptive Gauss-Kronrod (21 points) for a vector integrand ----------
  const XGK = [0.995657163025808080735527280689003, 0.973906528517171720077964012084452, 0.930157491355708226001207180059508,
    0.865063366688984510732096688423493, 0.780817726586416897063717578345042, 0.679409568299024406234327365114874,
    0.562757134668604683339000099272694, 0.433395394129247190799265943165784, 0.294392862701460198131126603103866,
    0.148874338981631210884826001129720, 0];
  const WGK = [0.011694638867371874278064396062192, 0.032558162307964727478818972459390, 0.054755896574351996031381300244580,
    0.075039674810919952767043140916190, 0.093125454583697605535065465083366, 0.109387158802297641899210590325805,
    0.123491976262065851077208043614789, 0.134709217311473325928054001771707, 0.142775938577060080797094273138717,
    0.147739104901338491374841515972068, 0.149445554002916905664936468389821];
  const WG = [0.066671344308688137593568809893332, 0.149451349150580593145776339657697, 0.219086362515982043995534934228163,
    0.269266719309996355091226921569469, 0.295524224714752870173892994651338];
  // f(x, out) adds nothing; it writes m values into out. Returns { val: [m], err } with err measured on component 0.
  function gk21(f, a, b, m, buf) {
    const c = 0.5 * (a + b), h = 0.5 * (b - a), rk = new Array(m).fill(0), rg = new Array(m).fill(0);
    for (let j = 0; j < 21; j++) {
      const node = j < 10 ? XGK[j] : (j < 20 ? -XGK[j - 10] : 0), idx = j < 10 ? j : (j < 20 ? j - 10 : 10);
      f(c + h * node, buf);
      const wk = WGK[idx], wg = (idx % 2 === 1) ? WG[(idx - 1) / 2] : 0;
      for (let q = 0; q < m; q++) { rk[q] += wk * buf[q]; if (wg) rg[q] += wg * buf[q]; }
    }
    for (let q = 0; q < m; q++) { rk[q] *= h; rg[q] *= h; }
    return { a, b, val: rk, err: Math.abs(rk[0] - rg[0]) };
  }
  function integrate(f, breaks, m, relTol) {
    const buf = new Array(m).fill(0);
    let panels = [];
    for (let i = 0; i + 1 < breaks.length; i++) if (breaks[i + 1] > breaks[i]) panels.push(gk21(f, breaks[i], breaks[i + 1], m, buf));
    for (let iter = 0; iter < 400; iter++) {
      let tot = 0, err = 0, worst = -1, we = -1;
      for (let i = 0; i < panels.length; i++) { tot += panels[i].val[0]; err += panels[i].err; if (panels[i].err > we) { we = panels[i].err; worst = i; } }
      if (err <= relTol * Math.abs(tot) || err < 1e-300) break;
      const p = panels[worst], mid = 0.5 * (p.a + p.b);
      if (!(mid > p.a && mid < p.b)) break;
      panels.splice(worst, 1, gk21(f, p.a, mid, m, buf), gk21(f, mid, p.b, m, buf));
    }
    const out = new Array(m).fill(0);
    for (const p of panels) for (let q = 0; q < m; q++) out[q] += p.val[q];
    out.panels = panels.map((p) => [p.a, p.b]);
    return out;
  }
  // The same rule on a fixed set of panels (no adaptivity), so the result is a smooth function of the parameters.
  function integrateFixed(f, panels, m) {
    const buf = new Array(m).fill(0), out = new Array(m).fill(0);
    for (const [a, b] of panels) { if (!(b > a)) continue; const r = gk21(f, a, b, m, buf); for (let q = 0; q < m; q++) out[q] += r.val[q]; }
    return out;
  }

  // ---------- model types (metafor 4.8-0 defaults, alternative = "greater", no prec) ----------
  const TYPES = ['stepfun', 'beta', 'halfnorm', 'negexp', 'logistic', 'power'];
  // w(p) and dw/d delta_j for the continuous types (steps = 0, so every normalising denominator is 1).
  const CONT = {
    beta: { n: 2, lb: [0, 0], min: [1e-5, 1e-5], max: [100, 100], init: [1, 1], H0: [1, 1], pmin: 1e-5,
      w: (p, d) => Math.pow(p, d[0] - 1) * Math.pow(1 - p, d[1] - 1),
      dw: (p, d, w) => [Math.log(p) * w, Math.log1p(-p) * w] },
    halfnorm: { n: 1, lb: [0], min: [0], max: [100], init: [1], H0: [0], pmin: 0,
      w: (p, d) => (p <= 0 ? 1 : Math.exp(-d[0] * p * p)), dw: (p, d, w) => [p <= 0 ? 0 : -p * p * w] },
    negexp: { n: 1, lb: [0], min: [0], max: [100], init: [1], H0: [0], pmin: 0,
      w: (p, d) => (p <= 0 ? 1 : Math.exp(-d[0] * p)), dw: (p, d, w) => [p <= 0 ? 0 : -p * w] },
    logistic: { n: 1, lb: [0], min: [0], max: [100], init: [1], H0: [0], pmin: 0,
      w: (p, d) => (p <= 0 ? 1 : 2 / (1 + Math.exp(d[0] * p))), dw: (p, d, w) => [p <= 0 ? 0 : -p * w * (1 - w / 2)] },
    power: { n: 1, lb: [0], min: [0], max: [100], init: [1], H0: [0], pmin: 1e-5,
      w: (p, d) => (p <= 0 ? 1 : Math.pow(1 - p, d[0])), dw: (p, d, w) => [p <= 0 ? 0 : Math.log1p(-p) * w] },
  };
  const EPS = 2.220446049250313e-16, TAU2_ZERO = 10 * EPS;
  const A_MIN = 1e-250;

  function spec(type, stepsIn) {
    if (!TYPES.includes(type)) throw Error('Unknown selection model type "' + type + '". Choose one of ' + TYPES.join(', ') + '.');
    if (type !== 'stepfun') {
      const c = CONT[type];
      return { type, deltas: c.n, free: c.n, lb: c.lb, ub: c.lb.map(() => Infinity), min: c.min, max: c.max, init: c.init, H0: c.H0, pmin: c.pmin, cont: c,
        maxCheck: true };
    }
    if (!Array.isArray(stepsIn) || !stepsIn.length) throw Error('The step function needs at least one cut-point (for example 0.025).');
    for (const s of stepsIn) if (!(typeof s === 'number' && Number.isFinite(s))) throw Error('Cut-points must be numbers.');
    if (stepsIn.some((s) => s < 0 || s > 1)) throw Error('Value(s) specified for steps must be between 0 and 1.');
    let steps = [...new Set(stepsIn)].sort((a, b) => a - b);
    if (steps[0] === 0) throw Error('Lowest steps value must be > 0.');
    if (steps[steps.length - 1] !== 1) steps.push(1);
    if (steps.length < 2) throw Error('The step function needs at least one cut-point below 1.');
    const n = steps.length, init = [];
    for (let j = 0; j < n; j++) init.push(n === 1 ? 1 : 1 + (0.8 - 1) * j / (n - 1));
    return { type, steps, deltas: n, free: n - 1, lb: Array(n).fill(0), ub: Array(n).fill(Infinity), min: Array(n).fill(0), max: Array(n).fill(100),
      init, H0: Array(n).fill(1), pmin: 0, maxCheck: true };
  }

  const logistic = (x, lo, hi) => lo + (hi - lo) / (1 + Math.exp(-x));
  const logit = (d, lo, hi) => Math.log((d - lo) / (hi - d));

  // ---------- the likelihood ----------
  // Model object: yi, vi, sp (spec), p-values, interval of each p-value (stepfun).
  function prepare(yi, vi, sp) {
    const k = yi.length, sd = vi.map(Math.sqrt);
    const pv = yi.map((y, i) => { let p = pnorm(y / sd[i], false); if (p < sp.pmin) p = sp.pmin; if (p > 1 - sp.pmin) p = 1 - sp.pmin; return p; });
    const M = { yi, vi, sd, k, sp, pv };
    if (sp.type === 'stepfun') {
      const st = sp.steps;
      M.grp = pv.map((p) => { for (let j = 0; j < st.length; j++) if (p <= st[j]) return j; return st.length - 1; });
      M.counts = st.map((_, j) => M.grp.filter((x) => x === j).length);
      // y-boundary of cut-point j for study i: qnorm(steps[j], 0, sqrt(vi), lower.tail = FALSE)
      const zq = st.map((s) => qnorm(s, false));
      M.bnd = sd.map((s) => zq.map((z) => s * z));
    } else {
      const zlo = sp.pmin > 0 ? qnorm(1 - sp.pmin, false) : null, zhi = sp.pmin > 0 ? qnorm(sp.pmin, false) : null;
      M.cut = sd.map((s) => { const c = [-8 * s, -2 * s, 0, 2 * s, 8 * s]; if (zlo !== null) c.push(s * zlo, s * zhi); return c; });
    }
    return M;
  }

  // Negative log-likelihood and its gradient in (mu, tau2, delta_1..delta_n) (natural parameters).
  // grad = null skips the gradient. Free/fixed handling is done by the caller.
  // M.freeze: 'record' stores each study's quadrature panels (on the y scale); an array of them reuses those panels.
  function nll(M, mu, tau2, delta, wantGrad) {
    const { yi, vi, k, sp } = M;
    if (tau2 < TAU2_ZERO) tau2 = 0;
    const n = sp.deltas;
    let f = 0;
    const gr = wantGrad ? new Array(2 + n).fill(0) : null;
    if (sp.type === 'stepfun') {
      const N = sp.steps.length;
      for (let i = 0; i < k; i++) {
        const v = vi[i] + tau2, s = Math.sqrt(v), b = M.bnd[i];
        // upper-tail areas U_j = P(Y > b_j) and their densities
        let A = 0; const dA = wantGrad ? new Array(2 + n).fill(0) : null;
        const U = new Array(N), dU = new Array(N);
        for (let j = 0; j < N - 1; j++) {
          const u = (b[j] - mu) / s; U[j] = pnorm(u, false);
          if (wantGrad) { const ph = Math.exp(-0.5 * u * u) * M_1_SQRT_2PI; dU[j] = [ph / s, ph * u / (2 * v)]; }
        }
        // interval 1: Y > b_1 (weight 1, delta[1] fixed); interval j: b_j < Y <= b_{j-1}; interval N: Y < b_{N-1}
        A += U[0]; if (wantGrad) { dA[0] += dU[0][0]; dA[1] += dU[0][1]; }
        for (let j = 1; j < N; j++) {
          let P, dPm = 0, dPt = 0;
          if (j < N - 1) { P = U[j] - U[j - 1]; if (wantGrad) { dPm = dU[j][0] - dU[j - 1][0]; dPt = dU[j][1] - dU[j - 1][1]; } }
          else { const u = (b[j - 1] - mu) / s; P = pnorm(u, true); if (wantGrad) { dPm = -dU[j - 1][0]; dPt = -dU[j - 1][1]; } }
          A += delta[j] * P;
          if (wantGrad) { dA[0] += delta[j] * dPm; dA[1] += delta[j] * dPt; dA[2 + j] += P; }
        }
        const r = yi[i] - mu, gj = M.grp[i];
        f -= Math.log(gj === 0 ? 1 : delta[gj]) + dnormLog(yi[i], mu, s) - Math.log(A);
        if (wantGrad) {
          gr[0] -= r / v - dA[0] / A;
          gr[1] -= 0.5 * (r * r / v - 1) / v - dA[1] / A;
          if (gj > 0) gr[2 + gj] -= 1 / delta[gj];
          for (let j = 1; j < N; j++) gr[2 + j] += dA[2 + j] / A;
        }
      }
      return { f, g: gr };
    }
    const c = sp.cont, pmin = sp.pmin, m = wantGrad ? 3 + n : 1;
    for (let i = 0; i < k; i++) {
      const v = vi[i] + tau2, s = Math.sqrt(v), sdi = M.sd[i];
      const fz = (z, out) => {
        const y = mu + s * z;
        let p = pnorm(y / sdi, false); if (p < pmin) p = pmin; if (p > 1 - pmin) p = 1 - pmin;
        const ph = Math.exp(-0.5 * z * z) * M_1_SQRT_2PI, w = c.w(p, delta);
        out[0] = w * ph;
        if (m > 1) { out[1] = out[0] * z; out[2] = out[0] * (z * z - 1); const dw = c.dw(p, delta, w); for (let j = 0; j < n; j++) out[3 + j] = dw[j] * ph; }
      };
      let I;
      if (Array.isArray(M.freeze)) I = integrateFixed(fz, M.freeze[i].map(([a, b]) => [(a - mu) / s, (b - mu) / s]), m);
      else {
        const br = [-38.5];
        for (const y of M.cut[i]) { const z = (y - mu) / s; if (z > -38.5 && z < 38.5) br.push(z); }
        br.push(38.5); br.sort((a, b) => a - b);
        I = integrate(fz, br, m, M.relTol || 1e-12);
        if (M.freeze === 'record') M.panels[i] = I.panels.map(([a, b]) => [mu + s * a, mu + s * b]);
      }
      const A = I[0];
      // Selection probability A_i so small that its mass sits at the edge of (or beyond) the |z| <= 38.5 window, in
      // subnormal arithmetic: log A is not computed reliably there, and such points gave spurious maxima (Codex #860).
      // A > 1e-250 keeps the mass well inside the window (w <= 1e10 for these types), so these points are not evaluable.
      if (!(A > A_MIN)) return { f: Infinity, g: wantGrad ? gr.map(() => NaN) : null };
      const p = M.pv[i], w = c.w(p, delta), r = yi[i] - mu;
      f -= Math.log(w) + dnormLog(yi[i], mu, s) - Math.log(A);
      if (wantGrad) {
        gr[0] -= r / v - (I[1] / s) / A;
        gr[1] -= 0.5 * (r * r / v - 1) / v - (I[2] / (2 * v)) / A;
        const dw = c.dw(p, delta, w);
        for (let j = 0; j < n; j++) gr[2 + j] -= dw[j] / w - I[3 + j] / A;
      }
    }
    return { f, g: gr };
  }

  // ---------- transformed parameterisation (as metafor's optimiser sees it) ----------
  // theta = [mu, log tau2, x_1..x_free]; free deltas are those not fixed (stepfun: delta[1] = 1).
  function freeIdx(sp) { const out = []; for (let j = sp.type === 'stepfun' ? 1 : 0; j < sp.deltas; j++) out.push(j); return out; }
  function unpack(sp, th) {
    const delta = sp.type === 'stepfun' ? [1].concat(Array(sp.deltas - 1).fill(0)) : Array(sp.deltas).fill(0);
    const fi = freeIdx(sp);
    fi.forEach((j, q) => { delta[j] = logistic(th[2 + q], sp.min[j], sp.max[j]); });
    let tau2 = Math.exp(th[1]); if (tau2 < TAU2_ZERO) tau2 = 0;
    return { mu: th[0], tau2, delta };
  }
  function objective(M, th, wantGrad) {
    const sp = M.sp, u = unpack(sp, th), r = nll(M, u.mu, u.tau2, u.delta, wantGrad);
    if (!wantGrad) return { f: r.f };
    const fi = freeIdx(sp), g = [r.g[0], r.g[1] * (u.tau2 > 0 ? u.tau2 : 0)];
    fi.forEach((j, q) => { const e = Math.exp(-th[2 + q]), s = 1 / (1 + e); g.push(r.g[2 + j] * (sp.max[j] - sp.min[j]) * s * (1 - s)); });
    return { f: r.f, g };
  }

  // BFGS with a backtracking/expanding Armijo line search, on the bounded box |x| <= 40 (log tau2 >= -40).
  function bfgs(fun, x0, opts) {
    const n = x0.length, maxit = opts.maxit || 500, lo = opts.lo, hi = opts.hi;
    const clip = (x) => x.map((v, i) => Math.min(hi[i], Math.max(lo[i], v)));
    let x = clip(x0.slice()), r = fun(x, true);
    if (!Number.isFinite(r.f)) return { x, f: Infinity, conv: false };
    let H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
    let stall = 0, it;
    for (it = 0; it < maxit; it++) {
      const g = r.g, gn = Math.max(...g.map(Math.abs));
      if (gn < (opts.gtol || 1e-11) * Math.max(1, Math.abs(r.f))) break;
      let d = H.map((row) => -row.reduce((a, h, j) => a + h * g[j], 0));
      let slope = d.reduce((a, v, i) => a + v * g[i], 0);
      if (!(slope < 0)) { H = H.map((row, i) => row.map((_, j) => (i === j ? 1 : 0))); d = g.map((v) => -v); slope = -g.reduce((a, v) => a + v * v, 0); }
      let t = 1, nx, nr, ok = false;
      for (let ls = 0; ls < 40; ls++) {
        nx = clip(x.map((v, i) => v + t * d[i]));
        nr = fun(nx, true);
        if (Number.isFinite(nr.f) && nr.f <= r.f + 1e-4 * t * slope) { ok = true; break; }
        t *= 0.5;
      }
      if (!ok) { if (++stall > 2) break; H = H.map((row, i) => row.map((_, j) => (i === j ? 1 : 0))); continue; }
      const s = nx.map((v, i) => v - x[i]), y = nr.g.map((v, i) => v - r.g[i]);
      const sy = s.reduce((a, v, i) => a + v * y[i], 0);
      const df = r.f - nr.f;
      x = nx; r = nr;
      if (sy > 1e-300) {
        const Hy = H.map((row) => row.reduce((a, h, j) => a + h * y[j], 0)), yHy = y.reduce((a, v, i) => a + v * Hy[i], 0);
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) H[i][j] += ((sy + yHy) * s[i] * s[j]) / (sy * sy) - (Hy[i] * s[j] + s[i] * Hy[j]) / sy;
      }
      if (Math.abs(df) <= 1e-16 * Math.max(1, Math.abs(r.f))) { if (++stall > 3) break; } else stall = 0;
    }
    return { x, f: r.f, g: r.g, it };
  }

  // Hessian as Richardson-extrapolated central differences of the analytic gradient, then halved once. Step:
  // relative, 1e-4 |x_i|; where |x_i| < sqrt(.Machine$double.eps / 7e-7) (numDeriv's zero.tol), 1e-4 * scale[i] (scale:
  // the parameter's natural unit, e.g. sqrt(v) for mu) and never more than half the distance to a lower bound lb[i]
  // (tau^2 >= 0). The former absolute step 1e-4 crossed tau^2 = 0 when tau^2 < 1.8e-5 (small sampling variances or
  // rescaled data): the gradient on the far side is that of tau^2 = 0, and SE(tau^2) came out ~55% too small (Codex #860).
  const ZERO_TOL = Math.sqrt(EPS / 7e-7);
  function hessianFromGrad(gf, x, scale, lb) {
    const n = x.length, H = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) {
      let h = Math.abs(x[i]) < ZERO_TOL ? 1e-4 * (scale && scale[i] > 0 ? scale[i] : 1) + 1e-4 * Math.abs(x[i]) : 1e-4 * Math.abs(x[i]);
      if (lb && Number.isFinite(lb[i]) && x[i] > lb[i]) h = Math.min(h, 0.5 * (x[i] - lb[i]));
      const D = (hh) => { const xp = x.slice(), xm = x.slice(); xp[i] += hh; xm[i] -= hh; const a = gf(xp), b = gf(xm); return a.map((v, q) => (v - b[q]) / (2 * hh)); };
      const d1 = D(h), d2 = D(h / 2);
      for (let q = 0; q < n; q++) H[q][i] = (4 * d2[q] - d1[q]) / 3;
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) H[i][j] = H[j][i] = 0.5 * (H[i][j] + H[j][i]);
    return H;
  }
  // chol2inv(chol(H)); null when H is not positive definite (metafor: "Error when trying to invert the Hessian").
  function cholInv(A) {
    const n = A.length, L = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (!(s > 0)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    const Li = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) { Li[i][i] = 1 / L[i][i]; for (let j = 0; j < i; j++) { let s = 0; for (let k = j; k < i; k++) s -= L[i][k] * Li[k][j]; Li[i][j] = s / L[i][i]; } }
    const out = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { let s = 0; for (let k = Math.max(i, j); k < n; k++) s += Li[k][i] * Li[k][j]; out[i][j] = s; }
    return out.some((r) => r.some((v) => !Number.isFinite(v))) ? null : out;
  }

  // Random-effects ML fit (rma(yi, vi, method = "ML")): tau^2 from the audited shared/ma-core.js.
  function mlFit(yi, vi) {
    const core = g.AlmMaCore;
    if (!core || typeof core.tau2ML !== 'function') throw Error('shared/ma-core.js (AlmMaCore) is not loaded.');
    const tau2 = core.tau2ML(yi, vi);
    let sw = 0, swy = 0; for (let i = 0; i < yi.length; i++) { const w = 1 / (vi[i] + tau2); sw += w; swy += w * yi[i]; }
    const mu = swy / sw;
    let ll = 0; for (let i = 0; i < yi.length; i++) ll += dnormLog(yi[i], mu, Math.sqrt(vi[i] + tau2));
    return { mu, tau2, se: Math.sqrt(1 / sw), ll };
  }

  const Z975 = qnorm(0.975);
  function fit(yi, vi, opts) {
    opts = opts || {};
    const type = opts.type || 'stepfun', sp = spec(type, type === 'stepfun' ? (opts.steps || [0.025]) : null);
    if (!Array.isArray(yi) || !Array.isArray(vi) || yi.length !== vi.length) throw Error('Effects and variances must be arrays of equal length.');
    for (let i = 0; i < yi.length; i++) {
      if (!Number.isFinite(yi[i]) || !Number.isFinite(vi[i])) throw Error('Every effect and variance must be a finite number.');
      if (!(vi[i] > 0)) throw Error('Cannot fit selection model when one or more sampling variances are non-positive.');
    }
    const k = yi.length;
    if (k < 1 + 1 + sp.free) throw Error('Number of studies (k=' + k + ') is too small to fit the selection model (needs at least ' + (2 + sp.free) + ' for ' + type + ').');
    const ml = mlFit(yi, vi), M = prepare(yi, vi, sp), warnings = [];
    if (sp.type === 'stepfun' && M.counts.some((c) => c === 0)) warnings.push('One or more intervals do not contain any observed p-values.');
    const fi = freeIdx(sp), nfree = fi.length;
    // Optimiser geometries: mu as is (metafor's), or mu / sqrt(u) (u: the median sampling variance), with which BFGS
    // (identity initial Hessian) takes the same path on rescaled data.
    const u = vi.slice().sort((a, b) => a - b)[(k - 1) >> 1], su = Math.sqrt(u);
    const geo = (c) => ({ c, nat: (th) => [th[0] * c].concat(th.slice(1)), fun: (th, wg) => { const r = objective(M, [th[0] * c].concat(th.slice(1)), wg); if (wg && r.g) r.g[0] *= c; return r; } });
    const lo = [-Infinity, -40].concat(Array(nfree).fill(-40)), hi = [Infinity, 40].concat(Array(nfree).fill(40));
    const dInit = fi.map((j) => logit(sp.init[j], sp.min[j], sp.max[j]));
    const at = (d) => fi.map((j) => logit(Math.min(Math.max(d, sp.min[j] + 1e-6), sp.max[j] - 1e-6), sp.min[j], sp.max[j]));
    // Two sets of starts. (1) As before: metafor's own (log(tau^2 + 0.001)), alternative deltas, tau^2 = max(tau^2, 0.01)
    // * 4 and 1e-4, with mu as is (metafor's optimiser). (2) Starts that scale with the data, optimised with mu / sqrt(u):
    // tau^2 = tau^2_ML + 0.05 u (with metafor's and the alternative deltas), 4 max(tau^2_ML, u), and tau^2 = 0
    // (log tau^2 = -40); rescaled data (yi / c, vi / c^2) give these the same path. Set (1) alone, in absolute units,
    // found the higher beta maximum on one scale but not another (Codex #860: dat.anker2025::004, logLik 4.8796 against
    // 4.9563 after halving the units; dat.roever2022::001 -54.9406 against -54.3569).
    const t0 = Math.log(ml.tau2 + 0.001), tU = Math.log(ml.tau2 + 0.05 * u), tBig = Math.log(Math.max(ml.tau2, u) * 4);
    const G1 = geo(1), Gu = geo(su), starts = [];
    const alt = sp.type === 'stepfun' ? [0.25, 4] : (sp.type === 'beta' ? [0.5, 2] : [0.1, 8]);
    starts.push([[ml.mu, t0].concat(dInit), G1]);
    for (const d of alt) starts.push([[ml.mu, t0].concat(at(d)), G1]);
    starts.push([[ml.mu, Math.log(Math.max(ml.tau2, 0.01) * 4)].concat(dInit), G1]);
    starts.push([[ml.mu, Math.log(1e-4)].concat(dInit), G1]);
    starts.push([[ml.mu, tU].concat(dInit), Gu]);
    for (const d of alt) starts.push([[ml.mu, tU].concat(at(d)), Gu]);
    starts.push([[ml.mu, tBig].concat(dInit), Gu]);
    starts.push([[ml.mu, -40].concat(dInit), Gu]);
    // Every start is optimised with a looser quadrature tolerance (continuous types); the best is then polished
    // with the full tolerance (relative 1e-12 per study).
    let best = null; const optima = [];
    M.relTol = 1e-8;
    for (const [s0, G] of starts) {
      const r = bfgs(G.fun, [s0[0] / G.c].concat(s0.slice(1)), { lo, hi, maxit: 1000, gtol: sp.cont ? 1e-7 : 1e-11 });
      optima.push(-r.f);
      if (Number.isFinite(r.f) && (!best || r.f < best.f)) { best = r; best.G = G; }
    }
    if (!best) throw Error('The selection model likelihood could not be evaluated for these studies.');
    // At tau^2 = 0 the gradient in log tau^2 is zero, so a search that reaches (or starts at) tau^2 = 0 cannot leave it
    // even where raising tau^2 increases the likelihood (Codex #860: beta, logLik 28.897 at tau^2 = 0 against 29.052
    // at tau^2 8.7e-6). Where the one-sided slope in tau^2 says so, restart from small positive tau^2.
    const risesFromZero = (b) => {
      const e = unpack(sp, b.G.nat(b.x)); if (e.tau2 > 0) return false;
      const r = nll(M, e.mu, 0, e.delta, true); return Number.isFinite(r.g[1]) && r.g[1] * u < -1e-6;
    };
    if (risesFromZero(best)) {
      const e = unpack(sp, best.G.nat(best.x));
      for (const t of [1e-6, 1e-4, 1e-2, 0.05]) {
        const r = bfgs(Gu.fun, [e.mu / Gu.c, Math.log(t * u)].concat(best.x.slice(2)), { lo, hi, maxit: 1000, gtol: sp.cont ? 1e-7 : 1e-11 });
        optima.push(-r.f);
        if (Number.isFinite(r.f) && r.f < best.f) { best = r; best.G = Gu; }
      }
    }
    // A second pass from the best point's delta with tau^2 moved away from where it ended (both directions, in units
    // of the median v_i). Where a delta sits at its bound (an interval without observed p-values), the face
    // delta = bound can hold two maxima, one at tau^2 = 0 and one at tau^2 > 0, and every first-pass start (all with
    // delta near 1) slid to the same one: dat.chiarito2020 (k = 8, steps 0.025) stopped at tau^2 = 0, logLik -0.66496,
    // where tau^2 = 0.0292 gives -0.66371 (metafor with 36 starts).
    {
      const e0 = unpack(sp, best.G.nat(best.x)), dBest = best.x.slice(2), seen = best.f;
      for (const t of [0.25, 1, 4, 16]) for (const m of [e0.mu, ml.mu]) {
        if (e0.tau2 > 0 && Math.abs(Math.log(t * u / e0.tau2)) < 0.5 && m === e0.mu) continue;
        const r = bfgs(Gu.fun, [m / Gu.c, Math.log(t * u)].concat(dBest), { lo, hi, maxit: 1000, gtol: sp.cont ? 1e-7 : 1e-11 });
        optima.push(-r.f);
        if (Number.isFinite(r.f) && r.f < best.f) { best = r; best.G = Gu; }
      }
      if (e0.tau2 > 0) {
        const r = bfgs(Gu.fun, [e0.mu / Gu.c, -40].concat(dBest), { lo, hi, maxit: 1000, gtol: sp.cont ? 1e-7 : 1e-11 });
        optima.push(-r.f);
        if (Number.isFinite(r.f) && r.f < best.f) { best = r; best.G = Gu; }
      }
      void seen;
    }
    M.relTol = 1e-12;
    if (sp.cont) { const G = best.G, r = bfgs(G.fun, best.x, { lo, hi, maxit: 1000 }); if (Number.isFinite(r.f)) { best = r; best.G = G; } }
    if (risesFromZero(best)) throw Error('The fit stopped at tau\u00b2 = 0, but a larger tau\u00b2 gives a higher likelihood there, so it is not a maximum; no estimates are reported.');
    const est = unpack(sp, best.G.nat(best.x)), ll = -best.f;
    // Every model nests the ML random-effects model (delta = H0), so a maximum below its logLik is a failed search,
    // not an estimate: refuse rather than report it.
    if (!(ll >= ml.ll - 1e-6)) throw Error('The optimiser did not reach the likelihood of the model without selection (logLik ' + ll.toFixed(4) + ' < ' + ml.ll.toFixed(4) + '); no estimates are reported.');
    // Hessian of -logLik in (mu, tau2, delta) with metafor's fixing rules.
    const vmin = Math.min(...vi), tau2tol = Math.min(vmin / 10, 1e-4);
    const tau2Free = !(est.tau2 < tau2tol);
    const dFree = fi.filter((j) => !(sp.type === 'stepfun' && est.delta[j] < 1e-4));
    // Inverse Hessian with tau^2 estimated (free = true) or held fixed (free = false).
    const invHessian = (free) => {
      const hx = [est.mu].concat(free ? [est.tau2] : [], dFree.map((j) => est.delta[j]));
      const gidx = [0].concat(free ? [1] : [], dFree.map((j) => 2 + j));
      if (!sp.cont) M.freeze = null; else { M.freeze = 'record'; M.panels = []; nll(M, est.mu, est.tau2, est.delta, true); M.freeze = M.panels; }
      const hg = (x) => { const d = est.delta.slice(); dFree.forEach((j, q) => { d[j] = x[(free ? 2 : 1) + q]; }); const r = nll(M, x[0], free ? x[1] : est.tau2, d, true); return gidx.map((q) => r.g[q]); };
      // step scales: mu in units of the smallest sampling SD; tau^2 relative and never across 0 (the likelihood sets
      // tau^2 < 0 to 0, so it is not smooth there); delta as before (the weight functions are smooth through delta.min).
      const hScale = [Math.sqrt(vmin)].concat(free ? [est.tau2] : [], dFree.map(() => 1));
      const hLb = [-Infinity].concat(free ? [0] : [], dFree.map(() => -Infinity));
      let out = null;
      try { out = cholInv(hessianFromGrad(hg, hx, hScale, hLb)); } catch (e) { out = null; }
      M.freeze = null;
      return out;
    };
    const iH = invHessian(tau2Free);
    if (!iH) warnings.push('Error when trying to invert the Hessian (standard errors not available).');
    const se = iH ? Math.sqrt(iH[0][0]) : NaN;
    const seTau2 = iH && tau2Free ? Math.sqrt(iH[1][1]) : NaN;
    const seDelta = est.delta.map(() => NaN);
    if (iH) dFree.forEach((j, q) => { const i = (tau2Free ? 2 : 1) + q; seDelta[j] = Math.sqrt(iH[i][i]); });
    // bound check as metafor
    if (fi.some((j) => est.delta[j] <= sp.min[j] + Math.pow(EPS, 0.25)) || (sp.maxCheck && fi.some((j) => est.delta[j] >= sp.max[j] - 100 * Math.pow(EPS, 0.25))))
      warnings.push('One or more delta estimates are (almost) equal to their lower or upper bound. Treat results with caution.');
    const z = est.mu / se;
    const deltaRows = est.delta.map((d, j) => {
      const fixed = !fi.includes(j), s = seDelta[j];
      let l = d - Z975 * s, u = d + Z975 * s;
      if (Number.isFinite(l)) { l = Math.max(l, sp.lb[j], sp.min[j]); u = Math.min(u, sp.ub[j], sp.max[j]); }
      const zz = (d - sp.H0[j]) / s;
      return { estimate: d, se: s, lower: l, upper: u, z: zz, p: 2 * pnorm(-Math.abs(zz)), fixed, interval: sp.type === 'stepfun' ? M.counts[j] : null };
    });
    const LRT = Math.max(0, -2 * (ml.ll - ll)), LRTdf = nfree, notes = [];
    // metafor's rule above compares tau^2 with min(min(vi) / 10, 1e-4). The second number is absolute, so for
    // 0 < tau^2 < min(vi) / 10 the branch taken depends on the unit of the effects: in a large enough unit tau^2 is
    // estimated in the Hessian, in a small enough one it is held fixed, and the standard errors differ. The printed
    // values stay metafor's for the unit entered; the standard error of the mean under the other branch is given too.
    let unitRule = null;
    if (est.tau2 > 0 && est.tau2 < vmin / 10 && iH) {
      const other = invHessian(!tau2Free), seOther = other ? Math.sqrt(other[0][0]) : NaN;
      if (Number.isFinite(seOther) && Math.abs(seOther - se) > 1e-3 * se) {
        unitRule = { tau2Fixed: !tau2Free, se, seOther, tol: tau2tol };
        notes.push('The standard errors depend on the unit of measurement here. metafor holds tau\u00b2 fixed when it computes them if tau\u00b2 is below min(smallest sampling variance / 10, 0.0001), and tau\u00b2 (' + est.tau2.toPrecision(3) +
          ') is below a tenth of the smallest sampling variance (' + (vmin / 10).toPrecision(3) + '). In the unit entered tau\u00b2 is ' + (tau2Free ? 'estimated' : 'held fixed') + ', so the SE of \u03bc is ' + se.toPrecision(6) +
          '; with the same studies in a ' + (tau2Free ? 'smaller' : 'larger') + ' unit tau\u00b2 would be ' + (tau2Free ? 'held fixed' : 'estimated') + ' and the SE would be ' + seOther.toPrecision(6) +
          ' (in the unit entered). The estimates and the likelihood-ratio test do not change with the unit.');
      }
    }
    // Starts that ended below the model without selection did not converge; they are not local maxima.
    // numDeriv's step for |x| < zero.tol is 0.1 |x| + 1e-4, which crosses tau^2 = 0 (where metafor's likelihood sets
    // tau^2 to 0): selmodel()'s SEs are then unreliable (dat.begg1989 rescaled by 1/100, tau^2 7.3e-7: R SE(tau^2)
    // 9.19e-7 against 4.78e-7 with hessianCtrl = list(r = 6, zero.tol = 0), and 4.76e-7 = R's unscaled SE / 100^2).
    if (tau2Free && est.tau2 < ZERO_TOL && iH) notes.push('tau\u00b2 (' + est.tau2.toExponential(2) + ') is below 1.8e-5: metafor\'s numerical Hessian (numDeriv) steps across tau\u00b2 = 0 there, so selmodel()\'s standard errors can differ from these; the panel uses steps relative to each parameter (in R, control = list(hessianCtrl = list(r = 6, zero.tol = 0)) gives these).');
    const lows = optima.filter((v) => Number.isFinite(v) && v < ll - 1e-3 && v >= ml.ll - 1e-6);
    if (lows.length) notes.push('The likelihood has more than one local maximum: ' + lows.length + ' of ' + optima.length + ' starting points ended lower (logLik down to ' +
      Math.min(...lows).toFixed(4) + '). The highest one found is shown; selmodel() in R starts from one point and can report a lower one (compare its logLik).');
    const res = {
      type, steps: sp.steps || null, k, alternative: 'greater',
      mu: est.mu, se, lower: est.mu - Z975 * se, upper: est.mu + Z975 * se, z, p: 2 * pnorm(-Math.abs(z)),
      tau2: est.tau2, seTau2, tau2Lower: Math.max(0, est.tau2 - Z975 * seTau2), tau2Upper: est.tau2 + Z975 * seTau2,
      delta: deltaRows, ll, ll0: ml.ll, LRT, LRTdf, LRTp: pchisq(LRT, LRTdf),
      ml, warnings, notes, optima, unitRule, rcall: rCall(type, sp.steps), intervals: M.counts || null,
    };
    return res;
  }
  // Unit check. The search above starts from several points, some of them in absolute units (metafor's own), so where
  // the likelihood has more than one maximum the one reported can depend on the unit of the effects. The reported
  // fit is kept. This refits the same studies on standardised effects (every effect and SE divided by the median SE,
  // a fit that is the same in every unit) and says whether it ends somewhere else: logLik gain over the model without
  // selection different by more than 1e-3, or adjusted mean different by more than 1% of its SE.
  const UNIT_TOL = { gain: 1e-3, meanInSE: 0.01 };
  function unitCheck(yi, vi, opts, r) {
    const k = yi.length, s = Math.sqrt(vi.slice().sort((a, b) => a - b)[(k - 1) >> 1]);
    let o;
    try { o = fit(yi.map((y) => y / s), vi.map((v) => v / (s * s)), opts); } catch (e) { return { differs: false, failed: e.message, medianSE: s }; }
    const out = { medianSE: s, mu: o.mu * s, se: o.se * s, tau2: o.tau2 * s * s, delta: o.delta.map((d) => d.estimate), gain: o.ll - o.ll0, shownGain: r.ll - r.ll0, tol: UNIT_TOL };
    const seRef = Math.min(...[r.se, out.se].filter(Number.isFinite), Infinity);
    const meanTol = UNIT_TOL.meanInSE * (Number.isFinite(seRef) ? seRef : s);
    out.differs = Math.abs(out.gain - out.shownGain) > UNIT_TOL.gain || Math.abs(out.mu - r.mu) > meanTol;
    out.higher = !out.differs ? null : (out.gain > out.shownGain + UNIT_TOL.gain ? 'standardised' : (out.shownGain > out.gain + UNIT_TOL.gain ? 'shown' : 'neither'));
    return out;
  }
  function unitWarning(u) {
    if (!u || !u.differs) return '';
    return 'Unit of the effects: this result depends on the unit the effects are entered in. The likelihood has more than one maximum here, and the same studies fitted on standardised effects (every effect and SE divided by the median SE, ' +
      fmt(u.medianSE) + ', then scaled back) end at adjusted mean ' + fmt(u.mu) + ' (SE ' + fmt(u.se) + '), \u03c4\u00b2 ' + fmt(u.tau2) + ', \u03b4 ' + u.delta.map(fmt).join(', ') +
      ', log-likelihood gain over the model without selection ' + fmt(u.gain) + ' against ' + fmt(u.shownGain) + ' for the result shown. ' +
      (u.higher === 'standardised' ? 'The standardised fit has the higher likelihood, so the result shown is not the maximum.' :
        u.higher === 'shown' ? 'The result shown has the higher likelihood, but the search does not find it in every unit.' : 'The two likelihoods are equal to 0.001.') +
      ' Read the adjusted mean with caution.';
  }
  // Upper tail of chi-square with df degrees of freedom (df = 1..4 here; closed forms via the normal / exponential).
  function pchisq(x, df) {
    if (!(x > 0)) return 1;
    if (df === 1) return 2 * pnorm(-Math.sqrt(x));
    if (df === 2) return Math.exp(-x / 2);
    if (df % 2 === 0) { let s = 0, t = 1; for (let i = 0; i < df / 2; i++) { s += t; t *= x / 2 / (i + 1); } return Math.exp(-x / 2) * s; }
    // odd df > 1: P(chi2_df > x) = P(chi2_1 > x) + sum terms
    let s = 2 * pnorm(-Math.sqrt(x)), t = Math.sqrt(x / 2) * Math.exp(-x / 2) / Math.sqrt(Math.PI) * 2;
    for (let i = 1; i < (df + 1) / 2; i++) { s += t; t *= x / (2 * i + 1); }
    return s;
  }
  const fmtSteps = (steps) => 'c(' + steps.filter((s) => s < 1).map((s) => String(s)).join(', ') + ')';
  function rCall(type, steps) {
    return 'library(metafor)\nres <- rma(yi, vi, method = "ML")\nsel <- selmodel(res, type = "' + type + '"' + (type === 'stepfun' ? ', steps = ' + fmtSteps(steps) : '') + ')\nsel';
  }
  function parseSteps(text) {
    const parts = String(text).split(/[\s,;]+/).filter(Boolean);
    if (!parts.length) throw Error('Enter at least one cut-point, for example 0.025.');
    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
    return parts.map((p) => { if (!num.test(p)) throw Error('Cut-point "' + p + '" is not a number.'); return Number(p); });
  }

  // ---------- panel ----------
  const el = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  const fmt = (v) => (Number.isFinite(v) ? Number(v).toPrecision(6) : '—');
  const fmtP = (p) => (!Number.isFinite(p) ? '—' : p < 1e-4 ? '< 0.0001' : p.toFixed(4));
  let last = null;
  function clear(msg) {
    last = null;
    if (!el('selp-body')) return;
    el('selp-body').innerHTML = ''; el('selp-delta-body').innerHTML = ''; el('selp-rcall').textContent = ''; el('selp-warn').textContent = '';
    if (el('selp-unit')) { el('selp-unit').textContent = ''; el('selp-unit').hidden = true; }
    if (el('selp-wplot')) { el('selp-wplot').innerHTML = ''; el('selp-wplot').hidden = true; }
    el('selp-csv').disabled = true; el('selp-status').textContent = msg || 'Not calculated for the current input.';
  }
  function currentRows() {
    const E = g.__almPubBiasEngine, binary = el('format').value === 'binary';
    const set = E.analysisSet(binary, el('src').value);
    return { rows: set.rows, note: set.excluded.length ? ' ' + set.excluded.length + ' of ' + set.kInput + ' input studies excluded (no information on the odds ratio), as in the main table.' : '' };
  }
  function run() {
    clear(el('selp-type').value === 'stepfun' ? 'Calculating…' : 'Calculating… (weight functions other than the step function are integrated numerically; with hundreds of studies this takes up to a minute)');
    el('selp-run').disabled = true;
    // Let the status paint before the (possibly long) fit; the button is disabled meanwhile.
    setTimeout(() => { try { compute(); } finally { el('selp-run').disabled = false; } }, 20);
  }
  // Selection weight function w(p) of a fitted model, as the plot draws it: the step heights (stepfun) or the continuous
  // weight at the fitted delta, with p kept inside [pmin, 1 - pmin] as the fit and metafor's plot() keep it.
  function weightCurve(type, r, n) {
    n = n || 401; const d = r.delta.map((x) => x.estimate);
    if (type === 'stepfun') {
      const steps = r.steps.slice(); const pts = []; let lo = 0;
      steps.forEach((hi, j) => { pts.push({ p: lo, w: d[j] }, { p: hi, w: d[j] }); lo = hi; });
      return pts;
    }
    const c = CONT[type], out = [];
    for (let i = 0; i < n; i++) { const p = i / (n - 1), q = Math.min(Math.max(p, c.pmin), 1 - c.pmin); out.push({ p, w: c.w(q, d) }); }
    return out;
  }
  // opts.type, opts.pvals (one-sided p-values of the studies, drawn as marks on the axis).
  // A beta weight can run into the thousands at p = 0 or 1, which would flatten the rest of the curve; its axis then stops at
  // the largest weight between p = 0.01 and 0.99, and the note under the plot gives the largest weight.
  function weightSvg(pts, opts) {
    opts = opts || {}; const beta = opts.type === 'beta', top = Math.max(...pts.map((q) => q.w));
    const inner = beta ? Math.max(...pts.filter((q) => q.p >= 0.0099 && q.p <= 0.9901).map((q) => q.w)) : top, cut = top > 1.5 * inner;
    const W = 420, H = 220, L = 46, B = 34, T = 12, R = 12, ymax = Math.max(beta ? 0 : 1, cut ? inner : top) * 1.08;
    const sx = (p) => L + p * (W - L - R), sy = (w) => T + (1 - w / ymax) * (H - T - B);
    const path = pts.map((q, i) => (i ? 'L' : 'M') + sx(q.p).toFixed(1) + ',' + sy(Math.min(q.w, ymax)).toFixed(1)).join(' ');
    let ticks = '';
    for (const v of [0, 0.25, 0.5, 0.75, 1]) ticks += '<text x="' + sx(v) + '" y="' + (H - B + 14) + '" text-anchor="middle">' + v + '</text>';
    for (const v of [0, ymax / 2, ymax]) ticks += '<text x="' + (L - 4) + '" y="' + (sy(v) + 3) + '" text-anchor="end">' + (v >= 0.1 || v === 0 ? v.toFixed(2) : v.toExponential(1)) + '</text>';
    let marks = ''; for (const p of opts.pvals || []) marks += '<line class="selp-pmark" x1="' + sx(p).toFixed(1) + '" x2="' + sx(p).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B - 6) + '" stroke="#333"/>';
    const at = (p) => { const j = Math.max(1, pts.findIndex((q) => q.p >= p)), a = pts[j - 1], b = pts[j]; return a.w + (b.w - a.w) * (p - a.p) / ((b.p - a.p) || 1); }, say = (w) => (w !== 0 && w < 0.001 ? w.toExponential(1) : w >= 1000 ? w.toFixed(0) : w.toFixed(3));
    const label = 'Selection weight function: weight ' + say(at(0.01)) + ' at p = 0.01, ' + say(at(0.5)) + ' at p = 0.5 and ' + say(at(0.99)) + ' at p = 0.99';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" role="img" aria-label="' + label + '" font-family="sans-serif" font-size="10" style="background:#fff;width:420px;max-width:100%;height:auto">' +
      '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(0) + '" y2="' + sy(0) + '" stroke="#333"/>' +
      (beta ? '' : '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(1) + '" y2="' + sy(1) + '" stroke="#999" stroke-dasharray="3 3"/>') + marks +
      '<path d="' + path + '" fill="none" stroke="#c0392b" stroke-width="2"/>' + ticks +
      '<text x="' + ((L + W - R) / 2) + '" y="' + (H - 4) + '" text-anchor="middle">One-sided p-value</text>' +
      '<text transform="rotate(-90 12 ' + ((T + H - B) / 2) + ')" x="12" y="' + ((T + H - B) / 2) + '" text-anchor="middle">Relative selection weight</text></svg>' +
      '<p style="margin:0.2rem 0;font-size:0.8rem">Estimated chance of a result being included, by its one-sided p-value' + (beta ? '. Only the shape matters for a beta weight; its height has no unit.' : ', relative to ' + (opts.type === 'stepfun' ? 'the first interval' : 'p = 0') + ' (dashed line).') + (opts.pvals ? ' Small marks: your studies.' : '') +
      (cut ? ' The curve goes above the plot near the ends, up to ' + top.toPrecision(3) * 1 + '.' : '') + ' The curve has the uncertainty of the \u03b4 estimates above, which is not drawn.</p>';
  }
  function compute() {
    try {
      const { rows, note } = currentRows(), type = el('selp-type').value;
      const steps = type === 'stepfun' ? parseSteps(el('selp-steps').value) : null;
      const r = fit(rows.map((x) => x.te), rows.map((x) => x.se * x.se), { type, steps });
      const tr = (h, cells) => '<tr><th scope="row">' + h + '</th>' + cells.map((c) => '<td>' + c + '</td>').join('') + '</tr>';
      el('selp-body').innerHTML = tr('&mu; (adjusted mean)', [fmt(r.mu), fmt(r.se), fmt(r.lower), fmt(r.upper), fmt(r.z), fmtP(r.p)]) +
        tr('&tau;&sup2;', [fmt(r.tau2), fmt(r.seTau2), Number.isFinite(r.seTau2) ? fmt(r.tau2Lower) : '—', Number.isFinite(r.seTau2) ? fmt(r.tau2Upper) : '—', '—', '—']);
      const lab = (j) => (type === 'stepfun' ? 'δ' + (j + 1) + ' (p ' + (j === 0 ? '≤ ' + r.steps[0] : r.steps[j - 1] + ' – ' + r.steps[j]) + '; k = ' + r.intervals[j] + ')' : (type === 'beta' ? 'δ' + (j + 1) : 'δ'));
      el('selp-delta-body').innerHTML = r.delta.map((d, j) => tr(lab(j), d.fixed ? [fmt(d.estimate), '(fixed)', '—', '—', '—', '—'] :
        [fmt(d.estimate), fmt(d.se), fmt(d.lower), fmt(d.upper), fmt(d.z), fmtP(d.p)])).join('');
      el('selp-status').textContent = 'k = ' + r.k + '.' + note + ' Test for selection (LRT against the ML random-effects model): χ²(' + r.LRTdf + ') = ' + fmt(r.LRT) + ', p = ' + fmtP(r.LRTp) +
        '. Log-likelihood ' + fmt(r.ll) + ' (unadjusted ML model ' + fmt(r.ll0) + ').';
      el('selp-warn').textContent = (r.warnings.length ? 'Warning (as metafor): ' + r.warnings.join(' ') : '') + (r.notes.length ? (r.warnings.length ? ' ' : '') + 'Note: ' + r.notes.join(' ') : '');
      el('selp-rcall').textContent = r.rcall;
      if (el('selp-wplot')) { el('selp-wplot').innerHTML = weightSvg(weightCurve(type, r), { type, pvals: rows.map((x) => pnorm(x.te / x.se, false)) }); el('selp-wplot').hidden = false; }
      last = r; el('selp-csv').disabled = false;
      // The unit check is a second fit, so it runs after the result is on screen and only if that result is still the current one.
      const check = () => {
        if (last !== r) return;
        r.unitCheck = unitCheck(rows.map((x) => x.te), rows.map((x) => x.se * x.se), { type, steps }, r);
        const w = unitWarning(r.unitCheck);
        if (w && el('selp-unit')) { el('selp-unit').textContent = w; el('selp-unit').hidden = false; }
      };
      if (el('selp-unit')) { el('selp-unit').textContent = ''; el('selp-unit').hidden = true; }
      setTimeout(check, 30);
    } catch (e) { clear('Not calculated: ' + e.message); }
  }
  function csv() {
    if (!last) return;
    const r = last, L = ['type,steps,parameter,estimate,se,lower,upper,z,p'], st = r.steps ? r.steps.join(' ') : '';
    L.push([r.type, st, 'mu', r.mu, r.se, r.lower, r.upper, r.z, r.p].join(','));
    L.push([r.type, st, 'tau2', r.tau2, r.seTau2, '', '', '', ''].join(','));
    r.delta.forEach((d, j) => L.push([r.type, st, 'delta' + (j + 1), d.estimate, d.fixed ? '' : d.se, d.fixed ? '' : d.lower, d.fixed ? '' : d.upper, d.fixed ? '' : d.z, d.fixed ? '' : d.p].join(',')));
    L.push([r.type, st, 'LRT', r.LRT, '', '', '', 'df=' + r.LRTdf, r.LRTp].join(','));
    L.push([r.type, st, 'logLik', r.ll, '', '', '', '', ''].join(','));
    const blob = new Blob([L.join('\r\n') + '\r\n'], { type: 'text/csv' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'selection-model.csv'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }
  function attach() {
    if (!el('selp-run')) return;
    el('selp-run').addEventListener('click', run);
    el('selp-csv').addEventListener('click', csv);
    const syncSteps = () => { const w = el('selp-steps-wrap'), off = el('selp-type').value !== 'stepfun'; w.hidden = off; w.style.display = off ? 'none' : ''; };
    syncSteps();
    el('selp-type').addEventListener('change', () => { syncSteps(); clear(); });
    el('selp-steps').addEventListener('input', () => clear());
    for (const id of ['src', 'format']) if (el(id)) el(id).addEventListener(id === 'src' ? 'input' : 'change', () => clear());
    if (el('btn-run')) el('btn-run').addEventListener('click', () => clear());
  }
  g.AlmSelPanel = { weightCurve, weightSvg, fit, unitCheck, unitWarning, TYPES, pnorm, qnorm, rCall, parseSteps, run, clear, last: () => last, _nll: nll, _prepare: prepare, _spec: spec, _integrate: integrate };
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach); else attach(); }
  if (typeof module !== 'undefined' && module.exports) module.exports = g.AlmSelPanel;
})(typeof window !== 'undefined' ? window : globalThis);
