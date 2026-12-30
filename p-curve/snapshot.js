/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: puniform 0.2.8 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* p-curve page, "Snapshot hybrid" engine (AlmSnapshot): one original study that was published because it was
 * significant, and one replication of it. Port of puniform 0.2.8 (van Aert & van Assen):
 *
 *   snapshot()        posterior probabilities of no / small / medium / large true effect, the original study's
 *                     likelihood truncated at its significance cut-off (van Aert & van Assen 2017, Behav Res Methods);
 *   snapshot_naive()  the same without the truncation;
 *   req_ni_r()        the replication sample size needed to reach a posterior probability (default 0.75) for the
 *                     true hypothesis with a given power (default 0.8), with and without the original study.
 *
 * Effects are Fisher z (correlations) or Hedges' g (two independent groups), computed as puniform's escompute() does.
 * The four true effects are fixed by the method: r = 0, 0.1, 0.3, 0.5, or d = 0, 0.2, 0.5, 0.8.
 *
 * Where R is numerically weak the page also gives the exact answer and says so:
 *   - req_ni_r() estimates the power on 1,000 quantile points, evaluates each hypothesis on its own grid when the
 *     variances differ (two-group designs), and stops its bisection anywhere on a plateau. exactPower() integrates the
 *     same model exactly (the region where the posterior exceeds the target is found and its normal probability
 *     summed), and exactN() returns the smallest sample size whose exact power reaches the target.
 *   - snapshot() uses the truncated likelihood even when the original study is not above its cut-off; the page still
 *     shows R's numbers but flags them.
 * Depends on puni-star.js for the normal distribution (AlmPuniStar._pnorm, _qnorm, _logUpper). */
(function (g) {
  'use strict';
  const P = (typeof module !== 'undefined' && module.exports) ? require('./puni-star.js') : g.AlmPuniStar;
  const pnorm = P._pnorm, qnorm = P._qnorm, logUpper = P._logUpper;
  const LOG_SQRT_2PI = 0.918938533204672741780329736406, INV_SQRT_2PI = 0.398942280401432677939946059934;
  const LABELS = ['0', 'S', 'M', 'L'], NAMES = ['No effect', 'Small', 'Medium', 'Large'];
  function fail(msg) { const e = new Error(msg); e.refusal = true; throw e; }
  const fisher = (r) => 0.5 * Math.log((1 + r) / (1 - r));

  // ---- Student t (upper tail and its inverse), accurate to about 1e-14 ----
  const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
    x -= 1; let a = LG[0]; const t = x + 7.5;
    for (let i = 1; i < 9; i++) a += LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function betacf(a, b, x) {
    const FPMIN = 1e-300, qab = a + b, qap = a + 1, qam = a - 1;
    let c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; let h = d;
    for (let m = 1; m <= 5000; m++) {
      const m2 = 2 * m;
      let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d;
      const del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  // Regularised incomplete beta I_x(a, b).
  function ibeta(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log1p(-x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  // P(T > t) for Student's t with df degrees of freedom.
  function ptUpper(t, df) {
    if (Number.isNaN(t) || !(df > 0)) return NaN;
    if (t === Infinity) return 0; if (t === -Infinity) return 1;
    const half = 0.5 * ibeta(df / (df + t * t), df / 2, 0.5);
    return t >= 0 ? half : 1 - half;
  }
  // t with P(T > t) = p, for 0 < p < 1.
  function qtUpper(p, df) {
    if (!(p > 0 && p < 1) || !(df > 0)) return NaN;
    if (p === 0.5) return 0;
    if (p > 0.5) return -qtUpper(1 - p, df);
    const logc = lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * Math.log(df * Math.PI);
    let lo = 0, hi = Math.max(1, qnorm(p, false));
    while (ptUpper(hi, df) > p) { lo = hi; hi *= 2; if (hi > 1e300) return Infinity; }
    let t = Math.min(hi, Math.max(lo, qnorm(p, false)));
    for (let it = 0; it < 200; it++) {
      const f = ptUpper(t, df) - p;
      if (f > 0) lo = t; else hi = t;
      if (f === 0 || hi - lo <= 1e-16 * Math.abs(t)) break;
      const dens = Math.exp(logc - 0.5 * (df + 1) * Math.log1p(t * t / df));
      let next = t + f / dens;
      if (!(next > lo && next < hi)) next = 0.5 * (lo + hi);
      if (next === t) break;
      t = next;
    }
    return t;
  }

  const isInt = (x) => typeof x === 'number' && Number.isFinite(x) && Math.floor(x) === x;
  const num = (x, what) => { if (typeof x !== 'number' || !Number.isFinite(x)) fail(what + ' must be a number.'); return x; };

  // puniform's escompute(side = "right") for one study. alphaHalf is the one-sided level (alpha / 2).
  function effectOf(measure, s, alphaHalf, who) {
    who = who || 'The study';
    let yi, vi, pval, zcv, df = null, tval = null;
    if (measure === 'COR') {
      const r = num(s.r, who + ': the correlation'), n = num(s.n, who + ': the sample size');
      if (!(r > -1 && r < 1)) fail(who + ': the correlation must lie between -1 and 1 (not equal to either).');
      if (!isInt(n) || n < 4) fail(who + ': the sample size must be a whole number of at least 4 (the variance of Fisher\'s z is 1/(n - 3)).');
      yi = fisher(r); vi = 1 / (n - 3); pval = pnorm(yi / Math.sqrt(vi), false); zcv = qnorm(alphaHalf, false);
    } else if (measure === 'MD' || measure === 'MDT') {
      const n1 = num(s.n1, who + ': the size of group 1'), n2 = num(s.n2, who + ': the size of group 2');
      if (!isInt(n1) || !isInt(n2) || n1 < 2 || n2 < 2) fail(who + ': each group needs a whole number of at least 2 participants.');
      let d;
      if (measure === 'MD') {
        const m1 = num(s.m1, who + ': the mean of group 1'), m2 = num(s.m2, who + ': the mean of group 2');
        const sd1 = num(s.sd1, who + ': the standard deviation of group 1'), sd2 = num(s.sd2, who + ': the standard deviation of group 2');
        if (!(sd1 > 0 && sd2 > 0)) fail(who + ': the standard deviations must be above 0.');
        const sp = Math.sqrt(((n1 - 1) * sd1 * sd1 + (n2 - 1) * sd2 * sd2) / (n1 + n2 - 2));
        d = (m1 - m2) / sp; tval = (m1 - m2) / Math.sqrt(sp * sp * (1 / n1 + 1 / n2));
      } else {
        tval = num(s.t, who + ': the t value');
        d = tval * Math.sqrt((n1 + n2) / (n1 * n2));
      }
      df = n1 + n2 - 2;
      const J = 1 - 3 / (4 * df - 1);
      yi = J * d; vi = 1 / n1 + 1 / n2 + (1 - (df - 2) / (df * J * J)) * yi * yi;
      pval = ptUpper(tval, df);
      zcv = J * qtUpper(alphaHalf, df) * Math.sqrt((n1 + n2) / (n1 * n2)) / Math.sqrt(vi);
    } else fail('The measure must be "COR" (correlation), "MD" (two groups: means and standard deviations) or "MDT" (two groups: t value).');
    return { yi, vi, zval: yi / Math.sqrt(vi), pval, zcv, df, tval };
  }
  const trueEffects = (measure) => measure === 'COR' ? [0, fisher(0.1), fisher(0.3), fisher(0.5)] : [0, 0.2, 0.5, 0.8];
  function checkAlpha(alpha) { if (!(typeof alpha === 'number' && alpha > 0 && alpha < 1)) fail('The significance level must be between 0 and 1 (two-sided, for example 0.05).'); }
  const logDnorm = (x, mu, sd) => { const z = (x - mu) / sd; return -(LOG_SQRT_2PI + 0.5 * z * z + Math.log(sd)); };
  function softmax(fs) {
    const c = Math.max.apply(null, fs); let s = 0; for (const f of fs) s += Math.exp(f - c);
    return fs.map((f) => Math.exp(f - (c + Math.log(s))));
  }

  /* snapshot() and snapshot_naive(). o = { measure, original: {...}, replication: {...}, alpha }.
   * snapshot_naive() has no alpha argument; it does not need one (its answer does not depend on it). */
  function snapshot(o) {
    o = o || {};
    const alpha = o.alpha === undefined ? 0.05 : o.alpha; checkAlpha(alpha);
    const a2 = alpha / 2, measure = o.measure;
    const eo = effectOf(measure, o.original || {}, a2, 'Original study'), er = effectOf(measure, o.replication || {}, a2, 'Replication');
    const te = trueEffects(measure), mirrored = eo.yi < 0;
    const yo = mirrored ? -eo.yi : eo.yi, yr = mirrored ? -er.yi : er.yi, so = Math.sqrt(eo.vi), sr = Math.sqrt(er.vi);
    const zc = qnorm(a2, false), ycv = zc * so;
    const logLik = [], logLikNaive = [];
    for (let j = 0; j < 4; j++) {
      const rep = logDnorm(yr, te[j], sr), orig = logDnorm(yo, te[j], so);
      logLik.push(orig - logUpper((ycv - te[j]) / so) + rep);
      logLikNaive.push(orig + rep);
    }
    const zo = mirrored ? -eo.zval : eo.zval;
    const notes = [];
    const aboveCut = yo >= ycv, sigOwn = zo >= eo.zcv;
    if (!aboveCut) notes.push('The original study is not above the cut-off the correction assumes (effect ' + yo.toPrecision(4) + ', cut-off ' + ycv.toPrecision(4) + '). The corrected probabilities then have no meaning: the correction is for an original study that was published because it was significant. R prints them without a warning.');
    else if (!sigOwn) notes.push('The original study is above the normal cut-off used by the correction but not significant by its own t test at this level.');
    if (mirrored) notes.push('The original effect is negative, so both effects were mirrored (as R does): the hypotheses are about the size of the effect in the direction of the original study.');
    return { measure, alpha, labels: LABELS.slice(), names: NAMES.slice(), trueEffects: te, p: softmax(logLik), naive: softmax(logLikNaive), logLik, logLikNaive,
      yi: [yo, yr], vi: [eo.vi, er.vi], zval: [zo, mirrored ? -er.zval : er.zval], ycv, zcv: eo.zcv, mirrored, aboveCut, significant: sigOwn, notes,
      raw: { original: eo, replication: er } };
  }

  // Replication variances under the four hypotheses for a total sample size n (two groups: n/2 each).
  function repVariances(measure, n, te) {
    if (measure === 'COR') { const v = 1 / (n - 3); return [v, v, v, v]; }
    const df = n - 2, J = 1 - 3 / (4 * df - 1), c = 1 - (df - 2) / (df * J * J);
    return te.map((d) => 2 / (n / 2) + c * d * d);
  }
  // log of the original study's truncated density under each hypothesis (the weights the original gives).
  function originalWeights(orig, te) {
    if (!orig) return [0, 0, 0, 0];
    const so = Math.sqrt(orig.vi);
    return te.map((mu) => logDnorm(orig.yi, mu, so) - logUpper((orig.cv - mu) / so));
  }

  const ZGRID = (() => { const a = new Array(1000); for (let k = 0; k < 1000; k++) a[k] = qnorm((k + 1) / 1001); return a; })();
  /* puniform's optim_ni_r(): share of 1,000 quantile points of the replication effect at which the posterior
   * probability of hypothesis `idx` exceeds desPprob, minus desPow. Each hypothesis is evaluated on the grid built
   * with its own variance (so when the variances differ the four densities are not taken at the same effect). */
  function optimNiR(n, measure, idx, orig, desPprob, desPow) {
    const te = trueEffects(measure), v = repVariances(measure, n, te), sd = v.map(Math.sqrt);
    const w = [1, 1, 1, 1];
    if (orig) { const so = Math.sqrt(orig.vi); for (let j = 0; j < 4; j++) w[j] = Math.exp(logDnorm(orig.yi, te[j], so)) / pnorm((orig.cv - te[j]) / so, false); }
    let count = 0;
    for (let k = 0; k < 1000; k++) {
      let tot = 0, fi = 0;
      for (let j = 0; j < 4; j++) {
        const y = te[idx] + sd[j] * ZGRID[k], z = (y - te[j]) / sd[j];
        const f = w[j] * (INV_SQRT_2PI * Math.exp(-0.5 * z * z) / sd[j]);
        tot += f; if (j === idx) fi = f;
      }
      if (fi / tot > desPprob) count++;
    }
    return count / 1000 - desPow;
  }
  // puniform's bisect(), tolerance 1e-4. Returns { root } or { error } (R: stop()), or { stuck } where R never ends.
  function bisectR(f, lo, hi) {
    const tol = 1e-4, flo = f(lo), fhi = f(hi);
    if (flo * fhi > 0) return { error: true, flo, fhi };
    let chg = hi - lo, root, n = 0;
    while (Math.abs(chg) > tol) {
      root = (lo + hi) / 2; const fr = f(root);
      if (Math.abs(fr) <= tol) break;
      if (flo * fr < 0) hi = root;
      if (fhi * fr < 0) lo = root;
      chg = hi - lo;
      if (++n > 200) return { stuck: true, flo, fhi };
    }
    return { root, flo, fhi };
  }

  // The original study as req_ni_r() sees it (mirrored when negative; cut-off qnorm(1 - alpha/2) * se).
  function originalFor(measure, s, alpha) {
    const a2 = alpha / 2, e = effectOf(measure, s || {}, a2, 'Original study'), mirrored = e.yi < 0;
    const yi = mirrored ? -e.yi : e.yi, zval = mirrored ? -e.zval : e.zval;
    return { yi, vi: e.vi, zval, zcv: e.zcv, cv: qnorm(a2, false) * Math.sqrt(e.vi), significant: !(zval < e.zcv), mirrored, raw: e };
  }
  function checkTargets(desPprob, desPow) {
    if (!(typeof desPprob === 'number' && desPprob > 0 && desPprob < 1)) fail('The posterior probability to reach must be between 0 and 1 (for example 0.75).');
    if (!(typeof desPow === 'number' && desPow > 0 && desPow < 1)) fail('The power must be between 0 and 1 (for example 0.8).');
  }

  /* req_ni_r() exactly as R computes it: two columns of four entries (numbers, "< 4", "> 100,000" or null for NA). */
  function reqNiR(o) {
    o = o || {};
    const alpha = o.alpha === undefined ? 0.05 : o.alpha, desPprob = o.desPprob === undefined ? 0.75 : o.desPprob, desPow = o.desPow === undefined ? 0.8 : o.desPow;
    checkAlpha(alpha); checkTargets(desPprob, desPow);
    const measure = o.measure, orig = originalFor(measure, o.original, alpha);
    const lo = 4, hi = 100000, withOrig = [], without = [], flags = [];
    for (let i = 0; i < 4; i++) {
      if (!orig.significant) withOrig.push(null);
      else if (optimNiR(4, measure, i, orig, desPprob, desPow) > 0) withOrig.push('< 4');
      else {
        const b = bisectR((n) => optimNiR(n, measure, i, orig, desPprob, desPow), lo, hi);
        if (b.stuck) { withOrig.push('no answer'); flags.push({ column: 'withOriginal', i, stuck: true }); } else withOrig.push(b.error ? '> 100,000' : Math.ceil(b.root));
      }
      const b = bisectR((n) => optimNiR(n, measure, i, null, desPprob, desPow), lo, hi);
      if (b.stuck) { without.push('no answer'); flags.push({ column: 'without', i, stuck: true }); }
      else { without.push(b.error ? '> 100,000' : Math.ceil(b.root)); if (b.error && b.flo > 0) flags.push({ column: 'without', i, below4: true }); }
    }
    return { measure, alpha, desPprob, desPow, labels: LABELS.slice(), withOriginal: withOrig, without, original: orig, flags };
  }

  /* Exact power: P(posterior probability of hypothesis idx > desPprob) when hypothesis idx is true and the
   * replication has total sample size n. All four hypotheses are evaluated at the same replication effect y (each
   * with its own variance), y ~ N(te[idx], v[idx]). The set { y : posterior > desPprob } is located on a fine grid
   * (0.005 standard deviations over +-12) with every boundary refined by bisection and every local extremum between
   * grid points checked, and its normal probability is summed. */
  function exactPower(n, measure, idx, orig, desPprob) {
    const te = trueEffects(measure), v = repVariances(measure, n, te), sd = v.map(Math.sqrt), w = originalWeights(orig, te);
    const logDes = Math.log(desPprob), mu = te[idx], s = sd[idx];
    const h = (z) => {                      // log posterior - log target, at y = mu + s z
      const y = mu + s * z; let mx = -Infinity; const l = [0, 0, 0, 0];
      for (let j = 0; j < 4; j++) { const u = (y - te[j]) / sd[j]; l[j] = w[j] - Math.log(sd[j]) - 0.5 * u * u; if (l[j] > mx) mx = l[j]; }
      let sum = 0; for (let j = 0; j < 4; j++) sum += Math.exp(l[j] - mx);
      return l[idx] - mx - Math.log(sum) - logDes;
    };
    const root = (a, b, fa) => { for (let it = 0; it < 80; it++) { const m = 0.5 * (a + b); if (m === a || m === b) break; const fm = h(m); if ((fm > 0) === (fa > 0)) { a = m; fa = fm; } else b = m; } return 0.5 * (a + b); };
    const golden = (a, b, sign) => {         // maximise sign * h on [a, b]
      const R = 0.6180339887498949; let c = b - R * (b - a), d = a + R * (b - a), fc = sign * h(c), fd = sign * h(d);
      for (let it = 0; it < 70; it++) { if (fc > fd) { b = d; d = c; fd = fc; c = b - R * (b - a); fc = sign * h(c); } else { a = c; c = d; fc = fd; d = a + R * (b - a); fd = sign * h(d); } }
      return 0.5 * (a + b);
    };
    const STEP = 0.005, N = 4800, Z0 = -12;
    const cuts = [];                         // z values where the sign of h changes, ascending
    let zPrev2 = NaN, hPrev2 = NaN, zPrev = Z0, hPrev = h(Z0);
    const first = hPrev > 0;
    for (let k = 1; k <= N; k++) {
      const z = Z0 + k * STEP, hz = h(z);
      if (k >= 2 && (hPrev > 0) === (hPrev2 > 0) && (hPrev > 0) === (hz > 0)) {
        // same sign on three points: a hidden excursion needs a local extremum towards zero at the middle point
        const sign = hPrev > 0 ? -1 : 1;
        if (sign * hPrev > sign * hPrev2 && sign * hPrev > sign * hz) {
          const zm = golden(zPrev2, z, sign), hm = h(zm);
          if ((hm > 0) !== (hPrev > 0)) {
            // excursion strictly inside (zPrev2, z): its two boundaries; they are inserted in order
            const a = root(zPrev2, zm, hPrev2), b = root(zm, z, hm);
            if (cuts.length && cuts[cuts.length - 1] > a) { /* already crossed in the previous window */ } else cuts.push(a, b);
          }
        }
      }
      if ((hz > 0) !== (hPrev > 0)) cuts.push(root(zPrev, z, hPrev));
      zPrev2 = zPrev; hPrev2 = hPrev; zPrev = z; hPrev = hz;
    }
    cuts.sort((a, b) => a - b);
    // sum the normal probability of the pieces where h > 0
    const prob = (a, b) => (a >= 0 ? pnorm(a, false) - pnorm(b, false) : pnorm(b, true) - pnorm(a, true));
    let inside = first, left = -Infinity, power = 0;
    for (const c of cuts) { if (inside) power += prob(left, c); inside = !inside; left = c; }
    if (inside) power += prob(left, Infinity);
    return { power: Math.min(1, Math.max(0, power)), cuts: cuts.map((z) => mu + s * z), cutsZ: cuts, startsInside: first };
  }

  /* Smallest total sample size (4 to 100,000; even for two groups) whose exact power reaches desPow. */
  function exactN(measure, idx, orig, desPprob, desPow) {
    const step = measure === 'COR' ? 1 : 2, pw = (n) => exactPower(n, measure, idx, orig, desPprob).power;
    const out = { n: null, text: null, power: null, powerBelow: null, monotone: true, stayN: undefined };
    const p4 = pw(4);
    if (p4 >= desPow) { out.n = 4; out.text = '4 or fewer'; out.power = p4; }
    else {
      const pHi = pw(100000);
      if (pHi < desPow) { out.text = '> 100,000'; out.power = pHi; }
      else {
        let lo = 4, hi = 100000;               // power(lo) < target <= power(hi)
        while (hi - lo > step) { let mid = Math.floor((lo + hi) / 2); if (step === 2 && mid % 2) mid -= 1; if (mid <= lo) mid = lo + step; if (pw(mid) >= desPow) hi = mid; else lo = mid; }
        out.n = hi; out.text = String(hi); out.power = pw(hi); out.powerBelow = pw(lo);
      }
    }
    // the search assumes the power does not fall back below the target at larger samples: check on a grid, and when
    // it does fall back, find the size from which it stays at or above the target
    const grid = [], pg = [];
    for (let e = 0; e <= 44; e++) { let n = Math.round(4 * Math.pow(25000, e / 44)); if (step === 2 && n % 2) n += 1; grid.push(n); pg.push(pw(n)); }
    let firstAbove = -1, lastBelow = -1;
    for (let e = 0; e <= 44; e++) { if (pg[e] >= desPow) { if (firstAbove < 0) firstAbove = e; } else lastBelow = e; }
    if (firstAbove >= 0 && lastBelow > firstAbove) {
      out.monotone = false;
      if (lastBelow < 44) {
        let lo = grid[lastBelow], hi = grid[lastBelow + 1];
        while (hi - lo > step) { let mid = Math.floor((lo + hi) / 2); if (step === 2 && mid % 2) mid -= 1; if (mid <= lo) mid = lo + step; if (pw(mid) >= desPow) hi = mid; else lo = mid; }
        out.stayN = hi; out.stayPower = pw(hi); out.stayPowerBelow = pw(lo);
      } else out.stayN = null;
    }
    return out;
  }

  /* Sample size for a planned replication: R's answer and the exact one, both columns. */
  function requiredN(o) {
    const r = reqNiR(o), orig = r.original, measure = r.measure;
    const exactWith = [], exactWithout = [], rPower = { withOriginal: [], without: [] };
    for (let i = 0; i < 4; i++) {
      exactWith.push(orig.significant ? exactN(measure, i, orig, r.desPprob, r.desPow) : null);
      exactWithout.push(exactN(measure, i, null, r.desPprob, r.desPow));
      rPower.withOriginal.push(typeof r.withOriginal[i] === 'number' ? exactPower(r.withOriginal[i], measure, i, orig, r.desPprob).power : null);
      rPower.without.push(typeof r.without[i] === 'number' ? exactPower(r.without[i], measure, i, null, r.desPprob).power : null);
    }
    const notes = [];
    if (!orig.significant) notes.push('The original study is not statistically significant at this level, so no sample size that uses it is given (R prints NA and the message "Original study is not statistically significant").');
    if (orig.mirrored) notes.push('The original effect is negative and was mirrored (as R does).');
    for (const f of r.flags) {
      if (f.below4) notes.push('Without the original study, hypothesis ' + LABELS[f.i] + ': R prints "> 100,000" although the target is already reached at the smallest sample size (R does not check that case in this column).');
      if (f.stuck) notes.push('Hypothesis ' + LABELS[f.i] + ': R\'s search would not finish for these inputs (its starting value is exactly on the target).');
    }
    [[exactWith, 'using the original study'], [exactWithout, 'replication alone']].forEach(([list, col]) => list.forEach((e, i) => {
      if (!e || e.monotone) return;
      notes.push('Hypothesis ' + LABELS[i] + ', ' + col + ': the power reaches the target at ' + e.text + ' but falls below it again for larger samples'
        + (e.stayN ? '; it stays at or above the target from a sample size of ' + e.stayN + '.' : ' and is still below it at 100,000.')
        + ' (With so small a replication the answer rests on the original study alone.)');
    }));
    return { measure, alpha: r.alpha, desPprob: r.desPprob, desPow: r.desPow, labels: LABELS.slice(), names: NAMES.slice(), trueEffects: trueEffects(measure),
      r: { withOriginal: r.withOriginal, without: r.without }, rPower, exact: { withOriginal: exactWith, without: exactWithout }, original: orig, notes };
  }

  const r17 = (v) => { const s = v.toPrecision(17); return String(Number(s)) === String(v) ? String(v) : String(v); };
  function rArgs(measure, a, b, suffix) {
    const c = (k) => (b ? 'c(' + r17(a[k]) + ', ' + r17(b[k]) + ')' : r17(a[k]));
    const nm = (k) => k + suffix;
    if (measure === 'COR') return nm('ri') + ' = ' + c('r') + ', ' + nm('ni') + ' = ' + c('n');
    if (measure === 'MD') return nm('m1i') + ' = ' + c('m1') + ', ' + nm('m2i') + ' = ' + c('m2') + ', ' + nm('n1i') + ' = ' + c('n1') + ', ' + nm('n2i') + ' = ' + c('n2') + ', ' + nm('sd1i') + ' = ' + c('sd1') + ', ' + nm('sd2i') + ' = ' + c('sd2');
    return nm('n1i') + ' = ' + c('n1') + ', ' + nm('n2i') + ' = ' + c('n2') + ', ' + nm('tobs') + ' = ' + c('t');
  }
  function rScript(o) {
    const alpha = o.alpha === undefined ? 0.05 : o.alpha, lines = ['library(puniform)'];
    if (o.replication) {
      lines.push('# first value: original study, second value: replication');
      lines.push('snapshot(' + rArgs(o.measure, o.original, o.replication, '') + ', alpha = ' + alpha + ')');
      lines.push('snapshot_naive(' + rArgs(o.measure, o.original, o.replication, '') + ')');
    }
    if (o.desPprob !== undefined) lines.push('req_ni_r(' + rArgs(o.measure, o.original, null, '.o') + ', alpha = ' + alpha + ', des.pprob = ' + o.desPprob + ', des.pow = ' + o.desPow + ')');
    return lines.join('\n');
  }
  function toCSV(snap, req) {
    const n = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(x) : x === null || x === undefined ? '' : '"' + String(x).replace(/"/g, '""') + '"');
    const rows = [];
    if (snap) {
      rows.push('hypothesis,true_effect,posterior_snapshot,posterior_naive');
      for (let i = 0; i < 4; i++) rows.push([LABELS[i], n(snap.trueEffects[i]), n(snap.p[i]), n(snap.naive[i])].join(','));
      rows.push(['original_effect', n(snap.yi[0]), 'variance', n(snap.vi[0])].join(','), ['replication_effect', n(snap.yi[1]), 'variance', n(snap.vi[1])].join(','), ['cut_off', n(snap.ycv), 'alpha', n(snap.alpha)].join(','));
    }
    if (req) {
      if (rows.length) rows.push('');
      rows.push('hypothesis,n_with_original_R,n_with_original_exact,exact_power_at_R_n,n_without_original_R,n_without_original_exact,exact_power_at_R_n_without,stays_above_from_with_original,stays_above_from_without');
      for (let i = 0; i < 4; i++) rows.push([LABELS[i], n(req.r.withOriginal[i] === null ? 'NA' : req.r.withOriginal[i]), n(req.exact.withOriginal[i] ? req.exact.withOriginal[i].text : 'NA'), n(req.rPower.withOriginal[i]),
        n(req.r.without[i]), n(req.exact.without[i].text), n(req.rPower.without[i]), n(req.exact.withOriginal[i] && req.exact.withOriginal[i].stayN), n(req.exact.without[i].stayN)].join(','));
      rows.push(['target_posterior', n(req.desPprob), 'power', n(req.desPow), 'alpha', n(req.alpha)].join(','));
    }
    return rows.join('\r\n') + '\r\n';
  }

  g.AlmSnapshot = { snapshot, reqNiR, requiredN, exactPower, exactN, effectOf, trueEffects, rScript, toCSV, _ptUpper: ptUpper, _qtUpper: qtUpper, _optimNiR: optimNiR, _originalFor: originalFor, _repVariances: repVariances };
  if (typeof module !== 'undefined' && module.exports) module.exports = g.AlmSnapshot;
})(typeof window !== 'undefined' ? window : globalThis);
