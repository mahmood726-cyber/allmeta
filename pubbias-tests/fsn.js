/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 4.8-0 (GPL (>= 2)); R itself (GPL-2-or-later).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* pubbias-tests fail-safe N: a port of metafor 4.8-0 fsn() for vectors of effects yi and sampling variances vi.
 *   type "Rosenthal" (pool "stouffer" or "fisher"), "Binomial", "Orwin", "Rosenberg" and "General" (exact = FALSE, test = "z").
 * Every branch follows metafor's code line by line (print(metafor::fsn), metafor:::.fsn.gen, .fsn.fisher, .fsn.scale,
 * .rnd.fsn): the same one-sided Rosenthal test, the same defaults (Orwin target = average / 2, weighted when vi is given),
 * the same root search (stats::uniroot with extendInt, R's zeroin C code ported below, tol = .Machine$double.eps^0.25,
 * maxiter = 1000, interval c(0, 50 k), maxint 1e7) and the same rounding (.rnd.fsn: ceiling unless within 1.5e-8 of a
 * whole number). The General method's τ² comes from the audited shared/ma-core.js (AlmMaCore); tails from shared/upper-tail.js.
 * One deliberate difference: Fisher pooling takes log p-values from the tail directly, so a study with |z| > 38.5 (whose
 * p-value underflows to 0 in R, where fsn() then fails) still gives N; elsewhere the logs equal R's log(pnorm(...)).
 * Not ported: General with exact = TRUE (refits on random draws, so it depends on R's random-number stream), test = "t",
 * a fixed tau2, mumiss and unweighted General models. Checked against metafor on the 169-dataset corpus:
 * hub/shared/tests/unit/b3-pubbias-fsn.test.mjs. */
(function (g) {
  'use strict';
  const TYPES = ['Rosenthal', 'Binomial', 'Orwin', 'Rosenberg', 'General'];
  const METHODS = ['EE', 'DL', 'HE', 'HS', 'SJ', 'ML', 'REML', 'PM'];
  const TOL = Math.pow(2, -52 / 4), MAXITER = 1000, MAXINT = 1e7, EPS = 2.220446049250313e-16;
  const dep = (name, file) => g[name] || (typeof require === 'function' ? require(file) : null);
  const core = () => dep('AlmMaCore', '../shared/ma-core.js');
  const tail = () => dep('AlmTail', '../shared/upper-tail.js');

  // Compensated (Neumaier) sum: R's sum() accumulates in extended precision.
  function sum(a) {
    let s = 0, c = 0;
    for (const x of a) { const t = s + x; c += Math.abs(s) >= Math.abs(x) ? (s - t) + x : (x - t) + s; s = t; }
    return s + c;
  }
  // Standard-normal quantile, Wichura's AS 241 (PPND16), as R's qnorm. upper = true is qnorm(p, lower.tail = FALSE),
  // with R's own arithmetic for that case (q = (1 - p) - 0.5; tail argument p itself).
  function qnorm(p, upper) {
    if (!(p > 0 && p < 1)) return NaN;   // callers pass 0 < p < 0.5
    const q = (upper ? 0.5 - p + 0.5 : p) - 0.5;
    if (Math.abs(q) <= 0.425) {
      const r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608)
        / (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    let r = Math.sqrt(-Math.log(upper ? (q > 0 ? p : 0.5 - p + 0.5) : (q > 0 ? 0.5 - p + 0.5 : p))), v;
    if (r <= 5) {
      r -= 1.6;
      v = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r + 1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r + 1.42343711074968357734)
        / (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r + 0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
    } else {
      r -= 5;
      v = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r + 0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r + 6.6579046435011037772)
        / (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r + 7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983220655588793769) * r + 1);
    }
    return q < 0 ? -v : v;
  }
  const qnormUpper = (p) => qnorm(p, true);
  const pnormUpper = (z) => tail().pnormUpper(z);

  // log P(Z > z) for z >= 0. Below 30 the log of the upper tail; from 30 on (where R's pnorm() is below 5e-198 and
  // underflows to 0 past z = 38.5) the Mills ratio by its continued fraction, as R's pnorm(z, lower.tail = FALSE, log.p = TRUE).
  function logPnormUpper(z) {
    if (z < 30) return Math.log(pnormUpper(z));
    let f = z, c = z, d = 0;   // modified Lentz for 1/(z + 1/(z + 2/(z + 3/(z + ...))))
    for (let n = 1; n < 500; n++) {
      d = z + n * d; d = 1 / d; c = z + n / c; const del = c * d; f *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return -0.5 * z * z - 0.91893853320467274178 - Math.log(f);
  }

  // metafor:::.rnd.fsn
  function rnd(x) { return Number.isFinite(x) && Math.abs(x - Math.round(x)) >= Math.sqrt(EPS) ? Math.ceil(x) : Math.round(x); }

  // R's zeroin (src/library/stats/src/zeroin.c, R_zeroin2): Brent's method from a bracket with known end values.
  function zeroin(f, ax, bx, fa, fb, tol, maxit) {
    let a = ax, b = bx, c = a, fc = fa;
    if (fa === 0) return { root: a, iter: 0 };
    if (fb === 0) return { root: b, iter: 0 };
    let left = maxit + 1;
    while (left--) {
      const prev = b - a;
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      const tolAct = 2 * EPS * Math.abs(b) + tol / 2;
      let step = (c - b) / 2;
      if (Math.abs(step) <= tolAct || fb === 0) return { root: b, iter: maxit - left };
      if (Math.abs(prev) >= tolAct && Math.abs(fa) > Math.abs(fb)) {
        let p, q; const cb = c - b;
        if (a === c) { const t1 = fb / fa; p = cb * t1; q = 1 - t1; }
        else { q = fa / fc; const t1 = fb / fc, t2 = fb / fa; p = t2 * (cb * q * (q - t1) - (b - a) * (t1 - 1)); q = (q - 1) * (t1 - 1) * (t2 - 1); }
        if (p > 0) q = -q; else p = -p;
        if (p < 0.75 * cb * q - Math.abs(tolAct * q) / 2 && p < Math.abs(prev * q / 2)) step = p / q;
      }
      if (Math.abs(step) < tolAct) step = step > 0 ? tolAct : -tolAct;
      a = b; fa = fb; b += step; fb = f(b);
      if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) { c = a; fc = fa; }
    }
    return { root: b, iter: -1 };   // R warns "_NOT_ converged" and still returns b
  }
  // stats::uniroot(f, c(lower, upper), extendInt = "upX" (sig 1) or "downX" (sig -1), tol, maxiter).
  function uniroot(f, lower, upper, sig) {
    let fl = f(lower), fu = f(upper), it = 0;
    if (Number.isNaN(fl) || Number.isNaN(fu)) throw Error('the search function is undefined at an end of the interval');
    const delta0 = (u) => 0.01 * Math.max(1e-4, Math.abs(u));
    if (sig * fl > 0 || sig * fu < 0) {
      let d = delta0(lower);
      while (sig * fl > 0) { if (++it > MAXITER) throw Error('no sign change found in ' + (it - 1) + ' iterations'); fl = f(lower -= d); d *= 2; }
      d = delta0(upper);
      while (sig * fu < 0) { if (++it > MAXITER) throw Error('no sign change found in ' + (it - 1) + ' iterations'); fu = f(upper += d); d *= 2; }
    }
    if (!(Math.sign(fl) * Math.sign(fu) <= 0)) throw Error('did not succeed extending the interval endpoints');
    const clip = (v) => Math.max(Math.min(v, Number.MAX_VALUE), -Number.MAX_VALUE);
    return zeroin(f, lower, upper, clip(fl), clip(fu), TOL, MAXITER).root;
  }

  // Two-sided exact binomial p-value at p = 0.5, as binom.test(x, n)$p.value: min(1, 2 P(X <= min(x, n - x))).
  function binomP(x, n) {
    if (2 * x === n) return 1;
    const j = Math.min(x, n - x), T = tail();
    // P(X <= j) = I_{1/2}(n - j, j + 1)
    return Math.min(1, 2 * T._ibetaXY(n - j, j + 1, 0.5, 0.5, -Math.LN2, -Math.LN2));
  }

  function clean(yi, vi) {
    if (!Array.isArray(yi) || !Array.isArray(vi) || yi.length !== vi.length) throw Error('effects and variances must be arrays of the same length');
    if (!yi.every(Number.isFinite) || !vi.every(Number.isFinite)) throw Error('every effect and variance must be a finite number');
    if (vi.some((v) => v <= 0)) throw Error('Cannot use function when there are non-positive sampling variances in the data.');
    if (yi.length < 2) throw Error('Stopped because k = 1.');
  }

  // Random-effects (or equal-effects) fit as rma(yi, vi, method), z test: estimate, tau^2, p.
  function rmaFit(yi, vi, method) {
    const fit = core().pool(yi, vi, { method: method === 'EE' ? 'FE' : method });
    return { est: fit.mu, tau2: method === 'EE' ? 0 : fit.tau2, pval: Math.min(1, 2 * pnormUpper(Math.abs(fit.mu / fit.se))) };
  }

  // metafor:::.fsn.gen with exact = FALSE, mumiss = 0, weighted = TRUE: the model after adding n studies with mean 0,
  // variance vt (the harmonic mean of vi) and the scaled draws' exact mean of zero.
  function genState(n, s) {
    const { k, est, tau2, method, vi, yi } = s;
    let t2 = 0;
    if (method !== 'EE') {
      const e0 = (k * est) / (k + n);
      t2 = ((k - 1) * tau2 + Math.max(0, n - 1) * tau2 + k * (est - e0) * (est - e0) + n * e0 * e0) / (k + n - 1);
      if (s.target === null) t2 = Math.max(0, t2);
    }
    const w = vi.map((v) => 1 / (v + t2)), sw = sum(w) + n / (s.vt + t2);
    const e = sum(yi.map((y, i) => y * w[i])) / sw;
    return { estFsn: e, tau2Fsn: t2, pvalFsn: 2 * pnormUpper(Math.abs(e / Math.sqrt(1 / sw))) };
  }
  function genDiff(x, s) {
    let n = Math.floor(x); if (n > MAXINT) n = MAXINT;
    const r = genState(n, s);
    if (n === MAXINT) return 0;
    return s.target === null ? r.pvalFsn - s.alpha : r.estFsn - s.target;
  }

  // fsn(yi, vi, type, alpha, target, method, pool, weighted): returns metafor's fsn object fields.
  function fsn(yi, vi, opts) {
    opts = opts || {};
    clean(yi, vi);
    const type = opts.type || 'Rosenthal';
    if (!TYPES.includes(type)) throw Error('Unknown type ' + type + '.');
    const alpha = opts.alpha === undefined ? 0.05 : opts.alpha;
    if (!(alpha > 0 && alpha < 0.5)) throw Error('alpha must be between 0 and 0.5.');
    let target = opts.target === undefined || opts.target === null ? null : opts.target;
    if (target !== null && !Number.isFinite(target)) throw Error('The target must be a finite number.');
    const k = yi.length;
    const out = { type, k, fsnum: NaN, est: NaN, tau2: NaN, pval: NaN, alpha, target: NaN, method: null, pool: null, weighted: null,
      estFsn: NaN, tau2Fsn: NaN, pvalFsn: NaN, ubSign: '' };
    const upper = 50 * k;
    if (type === 'Rosenthal') {
      const pool = opts.pool || 'stouffer'; out.pool = pool;
      const zi = yi.map((y, i) => y / Math.sqrt(vi[i]));
      if (pool === 'stouffer') {
        const z = Math.abs(sum(zi) / Math.sqrt(k)), q = qnormUpper(alpha);
        out.pval = pnormUpper(z);
        out.fsnum = rnd(Math.max(0, k * (z / q) * (z / q) - k));
      } else if (pool === 'fisher') {
        // metafor sums log(pnorm(|z|, lower.tail = FALSE)); a p-value that underflows to 0 (|z| > 38.5) makes R's search
        // fail, so the logs are taken from the tail directly (out.logTail marks a result R cannot give this way).
        const lp = zi.map((z) => logPnormUpper(Math.abs(z)));
        out.logTail = zi.some((z) => pnormUpper(Math.abs(z)) === 0);
        const sl = sum(lp);
        const ff = (n, a) => { const m = Math.trunc(n); return tail().pchisqUpper(-2 * (sl + m * Math.log(0.5)), 2 * (k + n)) - a; };
        out.pval = ff(0, 0);
        // metafor's convention (kept, so the number equals R's): the p-values pooled are one-sided p-values of |z|.
        out.caution = 'Fisher pooling here combines each study\u2019s one-sided p-value of |z|, as metafor\u2019s fsn(pool = "fisher") does. Such a p-value is never above 0.5, '
          + 'so the pooled significance level is not a calibrated p-value: with 10 studies and no true effect it is below 0.05 about 6 times in 10. '
          + 'Read this fail-safe N as a description, not as a test. With Stouffer pooling the same figure is about 1 in 10, the designed level of a one-sided test in the observed direction.';
        out.fsnum = out.pval >= alpha ? 0 : rnd(uniroot((n) => ff(n, alpha), 0, upper, 1));
      } else throw Error('Unknown pool ' + pool + '.');
    } else if (type === 'Binomial') {
      const kpos = yi.filter((y) => y > 0).length;
      out.pval = binomP(kpos, k);
      let n = 0;
      if (out.pval < alpha) { let p = out.pval; while (p < alpha) { n += 2; p = binomP(kpos + n / 2, k + n); } }
      out.fsnum = rnd(n);
    } else if (type === 'Orwin') {
      const weighted = opts.weighted !== false; out.weighted = weighted;
      const wi = weighted ? vi.map((v) => 1 / v) : vi.map(() => 1);
      const est = sum(yi.map((y, i) => y * wi[i])) / sum(wi);
      out.est = est;
      if (target === null) target = est / 2;
      if (target === 0) out.fsnum = Infinity;
      else { if (Math.sign(target) !== Math.sign(est)) target = -target; out.fsnum = rnd(Math.max(0, k * (est - target) / target)); }
      out.target = target;
    } else if (type === 'Rosenberg') {
      const wi = vi.map((v) => 1 / v), sw = sum(wi), swy = sum(yi.map((y, i) => y * wi[i]));
      out.est = swy / sw;
      out.pval = Math.min(1, 2 * pnormUpper(Math.abs(out.est / Math.sqrt(1 / sw))));
      const vt = 1 / (sw / k), q = qnormUpper(alpha / 2);
      out.fsnum = rnd(Math.max(0, ((swy / q) * (swy / q) - sw) * vt));
    } else {
      const method = opts.method || 'REML';
      if (!METHODS.includes(method)) throw Error('Unknown method ' + method + '.');
      out.method = method;
      const fit = rmaFit(yi, vi, method);
      if (![fit.est, fit.tau2, fit.pval].every(Number.isFinite)) throw Error('Could not fit random-effects model.');
      Object.assign(out, fit);
      const s = { k, est: fit.est, tau2: fit.tau2, method, yi, vi, vt: 1 / (sum(vi.map((v) => 1 / v)) / k), alpha, target: null };
      let n;
      if (target === null) {
        n = fit.pval >= alpha ? 0 : uniroot((x) => genDiff(x, s), 0, upper, 1);
      } else {
        if (Math.sign(target) !== Math.sign(fit.est)) target = -target;
        out.target = s.target = target;
        n = target === 0 ? Infinity : Math.abs(target) >= Math.abs(fit.est) ? 0 : uniroot((x) => genDiff(x, s), 0, upper, fit.est > 0 ? -1 : 1);
      }
      if (Number.isFinite(n) && n > MAXINT) n = MAXINT;
      n = rnd(n);
      out.fsnum = n;
      if (n === 0) { out.estFsn = fit.est; out.tau2Fsn = fit.tau2; out.pvalFsn = fit.pval; }
      else if (Number.isFinite(n)) { const r = genState(n, s); out.estFsn = r.estFsn; out.tau2Fsn = r.tau2Fsn; out.pvalFsn = r.pvalFsn; }
      if (n >= MAXINT) out.ubSign = '>';
    }
    return out;
  }

  // The R call that reproduces a result (yi, vi or sei in the user's workspace).
  function rCall(opts) {
    opts = opts || {};
    const type = opts.type || 'Rosenthal', a = [];
    if (type !== 'Rosenthal') a.push('type = "' + type + '"');
    if (opts.alpha !== undefined && opts.alpha !== 0.05 && type !== 'Orwin') a.push('alpha = ' + opts.alpha);
    if (type === 'Rosenthal' && opts.pool === 'fisher') a.push('pool = "fisher"');
    if (type === 'Orwin' && opts.weighted === false) a.push('weighted = FALSE');
    if (type === 'General') a.push('method = "' + (opts.method || 'REML') + '"');
    if ((type === 'Orwin' || type === 'General') && opts.target !== undefined && opts.target !== null) a.push('target = ' + opts.target);
    return 'library(metafor)\nfsn(yi, vi' + (a.length ? ', ' + a.join(', ') : '') + ')';
  }

  const api = { fsn, rCall, TYPES, METHODS, _qnorm: qnorm, _logPnormUpper: logPnormUpper, _zeroin: zeroin, _uniroot: uniroot, _rnd: rnd, _binomP: binomP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.AlmPubbiasFsn = api;
})(typeof window !== 'undefined' ? window : globalThis);
