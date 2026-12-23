/* p-curve page, "Combining p-values" panel: the methods of the R packages metap 1.14 and poolr 1.2-0.
 *
 * Independent p-values (metap): sumlog (Fisher), sumz (Stouffer, optional weights), logitp, meanp, meanz, sump
 * (Edgington), minimump / maximump / wilkinsonp (Tippett, Wilkinson), invchisq (Lancaster), invt, votep, truncated
 * (truncated product, as TFisher::p.tpm) and two2one. Each follows the R function: the same rule for which p-values are
 * usable, the same minimum number, the same statistic and reference distribution.
 *
 * Correlated p-values (poolr): fisher, stouffer, invchisq, binomtest, bonferroni and tippett with adjust = "none", the
 * effective number of tests (meff: "nyholt", "liji", "gao", "galwey") and, for the first three, "generalized" (Brown's
 * method for Fisher, Strube's for Stouffer, the same construction for the inverse chi-square).
 *
 * Where this is deliberately better than R (each checked in hub/shared/tests/unit/b3-combine-p-r.test.mjs):
 *   - sump: R sums an alternating series in floating point, which cancels (R itself warns above a sum of 20), and it
 *     forms each term from (sum - i + 1), which loses the digits of a small sum (0.3% off at a sum of 1e-15, 0 below
 *     1e-16). Here the series is summed exactly in integer arithmetic.
 *   - truncated: R returns 1 - cdf, which loses every digit below 1e-16; here the upper tail is summed directly.
 *   - minimump / wilkinsonp and the tails of every method are computed as upper tails, not 1 - lower tail.
 *   - generalized: poolr::mvnconv reads the covariance of the transformed statistics from a table with 4 decimals at
 *     correlations rounded to 3 decimals, and the table itself is off by up to 4e-3 (its chisq1 two-sided column is
 *     2 r^2 exactly, and misses that by 6e-4). Here the covariance is computed at the correlation given (a Hermite
 *     series, or a two-dimensional quadrature above |r| = 0.98), to about 1e-13.
 * Not ported: adjust = "empirical" (simulation), "chen", metap's rank-truncated product (mutoss) and the plots.
 * Depends on shared/upper-tail.js (AlmTail). */
(function (g) {
  'use strict';
  const dep = (name, file) => g[name] || (typeof require === 'function' ? require(file) : null);
  const tail = () => dep('AlmTail', '../shared/upper-tail.js');
  const EPS = 2.220446049250313e-16;

  function sum(a) {   // Neumaier
    let s = 0, c = 0;
    for (const x of a) { const t = s + x; c += Math.abs(s) >= Math.abs(x) ? (s - t) + x : (x - t) + s; s = t; }
    return Number.isFinite(s + c) ? s + c : a.reduce((x, y) => x + y, 0);   // with an infinite term the compensation is NaN
  }
  function brent(f, a, b, fa, fb, tol) {
    if (fa === undefined) fa = f(a);
    if (fb === undefined) fb = f(b);
    if (fa === 0) return a;
    if (fb === 0) return b;
    let c = a, fc = fa, d = b - a, e = d;
    for (let it = 0; it < 300; it++) {
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      const tol1 = 2 * EPS * Math.abs(b) + 0.5 * tol, xm = 0.5 * (c - b);
      if (Math.abs(xm) <= tol1 || fb === 0) return b;
      if (Math.abs(e) >= tol1 && Math.abs(fa) > Math.abs(fb)) {
        let p, q, r; const s = fb / fa;
        if (a === c) { p = 2 * xm * s; q = 1 - s; }
        else { q = fa / fc; r = fb / fc; p = s * (2 * xm * q * (q - r) - (b - a) * (r - 1)); q = (q - 1) * (r - 1) * (s - 1); }
        if (p > 0) q = -q; else p = -p;
        if (2 * p < Math.min(3 * xm * q - Math.abs(tol1 * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = xm; e = d; }
      } else { d = xm; e = d; }
      a = b; fa = fb;
      b += Math.abs(d) > tol1 ? d : (xm > 0 ? tol1 : -tol1);
      fb = f(b);
      if ((fb > 0) === (fc > 0)) { c = a; fc = fa; d = b - a; e = d; }
    }
    return b;
  }

  // ---- distributions ----------------------------------------------------------------------------------------------
  const LC = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(z) {
    if (z < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - lgamma(1 - z);
    z -= 1; let x = LC[0]; for (let i = 1; i < 9; i++) x += LC[i] / (z + i);
    const t = z + 7.5; return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }
  const lfact = (n) => { if (n < 30) { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; } return lgamma(n + 1); };
  const lchoose = (n, k) => lfact(n) - lfact(k) - lfact(n - k);
  const dbinom = (x, n, p) => (p === 0 ? (x === 0 ? 1 : 0) : p === 1 ? (x === n ? 1 : 0) : Math.exp(lchoose(n, x) + x * Math.log(p) + (n - x) * Math.log1p(-p)));
  // Fast standard-normal upper quantile: Acklam's rational approximation polished by two Halley steps on the exact tail.
  function qnormUpper(p) {
    if (!(p >= 0 && p <= 1)) return NaN;
    if (p === 0) return Infinity;
    if (p === 1) return -Infinity;
    if (p > 0.5) return -qnormUpper(1 - p);
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    let x;
    if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else { const q = p - 0.5, r = q * q; x = -(((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    const T = tail();
    for (let i = 0; i < 2; i++) {
      const e = T.pnormUpper(x) - p, dens = Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
      if (!(dens > 0)) break;
      const u = -e / dens; x -= u / (1 + 0.5 * x * u);   // f(x) = upper tail, f' = -dens, f'' = x dens
    }
    return x;
  }
  function qchisqUpper(p, df) {   // qchisq(p, df, lower.tail = FALSE)
    if (!(p >= 0 && p <= 1) || !(df > 0)) return NaN;
    if (p === 0) return Infinity;
    if (p === 1) return 0;
    if (df === 1) { const z = qnormUpper(p / 2); return z * z; }
    if (df === 2) return -2 * Math.log(p);
    const T = tail(); let lo = 0, hi = Math.max(df, 1);
    while (T.pchisqUpper(hi, df) > p) { lo = hi; hi *= 2; }
    return brent((x) => T.pchisqUpper(x, df) - p, lo, hi, undefined, undefined, 0);
  }
  function qtUpper(p, df) {   // qt(p, df, lower.tail = FALSE)
    if (!(p >= 0 && p <= 1) || !(df > 0)) return NaN;
    if (p === 0) return Infinity;
    if (p === 1) return -Infinity;
    if (p > 0.5) return -qtUpper(1 - p, df);
    if (p === 0.5) return 0;
    const T = tail(); let hi = 1;
    while (T.ptUpper(hi, df) > p) { hi *= 2; if (!(hi < 1e300)) return Infinity; }
    return brent((t) => T.ptUpper(t, df) - p, 0, hi, 0.5 - p, undefined, 0);
  }
  // pbeta(x, a, b) and its complement through the F tail: I_x(a, b) = P(F(2b, 2a) > a (1 - x) / (b x)).
  function pbeta(x, a, b) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return tail().pfUpper(a * (1 - x) / (b * x), 2 * b, 2 * a);
  }
  const pbetaUpper = (x, a, b) => pbeta(1 - x, b, a);
  function qbeta(p, a, b) {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    return brent((x) => pbeta(x, a, b) - p, 0, 1, -p, 1 - p, 0);
  }
  // P(X >= x) for X ~ Binomial(n, prob): direct sum of the smaller side
  function pbinomUpper(x, n, prob) {
    if (x <= 0) return 1;
    if (x > n) return 0;
    const t = []; for (let i = x; i <= n; i++) t.push(dbinom(i, n, prob));
    return Math.min(1, sum(t));
  }

  // ---- exact Edgington sum ----------------------------------------------------------------------------------------
  // A double as an exact fraction m / 2^e (m BigInt, e >= 0).
  function exactDouble(x) {
    const buf = new DataView(new ArrayBuffer(8)); buf.setFloat64(0, x);
    const hi = buf.getUint32(0), lo = buf.getUint32(4), exp = (hi >>> 20) & 0x7ff;
    let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo), e;
    if (exp === 0) e = 1074; else { m |= 1n << 52n; e = 1075 - exp; }   // value = m * 2^-e
    if (e < 0) { m <<= BigInt(-e); e = 0; }
    while (e > 0 && (m & 1n) === 0n && m !== 0n) { m >>= 1n; e--; }
    return { m, e };
  }
  function bigRatioToNumber(num, den) {   // num / den for non-negative BigInts, correctly scaled
    if (num === 0n) return 0;
    const nb = num.toString(2).length, db = den.toString(2).length, shift = BigInt(Math.max(0, 80 - (nb - db)));
    const q = (num << shift) / den, qb = q.toString(2).length, drop = Math.max(0, qb - 64);
    return Number(q >> BigInt(drop)) * Math.pow(2, drop - Number(shift));
  }
  /* P(U1 + ... + Uk <= s) for independent uniforms, s the exact sum of the p-values:
   * (1/k!) sum_{i=0}^{floor(s)} (-1)^i C(k, i) (s - i)^k, evaluated in integers. */
  function sumpExact(ps) {
    const k = ps.length, fr = ps.map(exactDouble), E = Math.max(...fr.map((f) => f.e));
    let S = 0n; for (const f of fr) S += f.m << BigInt(E - f.e);       // s = S / 2^E
    const one = 1n << BigInt(E), n = Number(S >> BigInt(E)), K = BigInt(k);
    let acc = 0n, choose = 1n;
    for (let i = 0; i <= Math.min(n, k); i++) {
      const term = choose * ((S - BigInt(i) * one) ** K);
      acc += i % 2 === 0 ? term : -term;
      choose = choose * BigInt(k - i) / BigInt(i + 1);
    }
    let fact = 1n; for (let i = 2n; i <= K; i++) fact *= i;
    const den = fact << BigInt(E * k);
    if (acc < 0n) acc = 0n;
    if (acc > den) return 1;
    return bigRatioToNumber(acc, den);
  }

  // ---- metap ------------------------------------------------------------------------------------------------------
  const NEED = (n) => 'Must have at least ' + (n === 4 ? 'four' : 'two') + ' valid p values';
  function frame(id, rfun, label, p, keep, min, extra) {
    const valid = p.filter((_, i) => keep[i]), r = Object.assign({ id, rfun, label, k: valid.length, omitted: p.length - valid.length, warnings: [] }, extra || {});
    if (valid.length < min) { r.invalid = true; r.p = NaN; r.warnings.push(NEED(min)); }
    else if (r.omitted) r.warnings.push('Some studies omitted');
    return { r, valid, idx: p.map((_, i) => i).filter((i) => keep[i]) };
  }
  function sumlog(p) {
    const { r, valid } = frame('sumlog', 'sumlog', 'Fisher: sum of logs', p, p.map((x) => x > 0 && x <= 1), 2);
    if (r.invalid) return r;
    r.statistic = -2 * sum(valid.map(Math.log)); r.df = 2 * valid.length; r.statName = 'chi-square'; r.p = tail().pchisqUpper(r.statistic, r.df); return r;
  }
  function sumz(p, weights) {
    const { r, valid, idx } = frame('sumz', 'sumz', weights ? 'Stouffer: sum of z, weighted' : 'Stouffer: sum of z', p, p.map((x) => x > 0 && x < 1), 2);
    if (weights && weights.length !== p.length) throw Error('There must be one weight per p-value.');
    if (r.invalid) return r;
    const w = weights ? idx.map((i) => weights[i]) : valid.map(() => 1);
    if (weights && r.omitted && p.some((x, i) => !(x > 0 && x < 1) && weights[i] > 0)) r.warnings.push('Weights omitted too');
    r.statistic = sum(valid.map((x, i) => qnormUpper(x) * w[i])) / Math.sqrt(sum(w.map((x) => x * x)));
    r.statName = 'z'; r.p = tail().pnormUpper(r.statistic); r.weighted = !!weights; return r;
  }
  function logitp(p) {
    const { r, valid } = frame('logitp', 'logitp', 'Logit method', p, p.map((x) => x > 0 && x < 1), 2);
    if (r.invalid) return r;
    const k = valid.length, psum = sum(valid.map((x) => Math.log(x / (1 - x))));
    r.statistic = -psum / Math.sqrt(k * Math.PI * Math.PI * (5 * k + 2) / (3 * (5 * k + 4))); r.df = 5 * k + 4; r.statName = 't'; r.p = tail().ptUpper(r.statistic, r.df); return r;
  }
  function meanp(p) {
    const { r, valid } = frame('meanp', 'meanp', 'Mean of p', p, p.map((x) => x >= 0 && x <= 1), 4);
    if (r.invalid) return r;
    const k = valid.length; r.statistic = (0.5 - sum(valid) / k) * Math.sqrt(12 * k); r.statName = 'z'; r.p = tail().pnormUpper(r.statistic); return r;
  }
  function meanz(p) {
    const { r, valid } = frame('meanz', 'meanz', 'Mean of z', p, p.map((x) => x > 0 && x < 1), 2);
    if (r.invalid) return r;
    const z = valid.map((x) => qnormUpper(x)), k = z.length, m = sum(z) / k, sd = z.every((x) => x === z[0]) ? 0 : Math.sqrt(sum(z.map((x) => (x - m) * (x - m))) / (k - 1));
    r.statistic = m / (sd / Math.sqrt(k)); r.statName = 'z'; r.p = tail().pnormUpper(r.statistic);
    if (!(sd > 0)) { r.p = NaN; r.statistic = NaN; r.warnings.push('All the p-values are equal, so the mean-of-z statistic divides by zero. R prints z = Inf and p = 0 here; no answer is given.'); }
    return r;
  }
  function sump(p) {
    const { r, valid } = frame('sump', 'sump', 'Edgington: sum of p', p, p.map((x) => x >= 0 && x <= 1), 2);
    if (r.invalid) return r;
    const k = valid.length, s = sum(valid);
    r.statistic = s; r.statName = 'sum of p'; r.p = sumpExact(valid);
    r.conservativeP = Math.exp(k * Math.log(s) - lfact(k));
    if (s > 20) r.warnings.push('R warns here ("Likely to be unreliable"): its floating-point series cancels. This value is exact.');
    return r;
  }
  function wilkinsonp(p, rank, alpha, id) {
    alpha = alpha === undefined ? 0.05 : alpha;
    if (alpha > 1) alpha /= 100;
    if (!(alpha > 0 && alpha < 1)) throw Error('alpha must lie between 0 and 1.');
    if (alpha > 0.5) alpha = 1 - alpha;
    const label = id === 'minimump' ? 'Tippett: minimum p' : id === 'maximump' ? 'Maximum p' : 'Wilkinson: r-th smallest p';
    const { r, valid } = frame(id || 'wilkinsonp', id || 'wilkinsonp', label, p, p.map((x) => x >= 0 && x <= 1), 2, { alpha });
    if (r.invalid) return r;
    const k = valid.length, sorted = valid.slice().sort((x, y) => x - y);
    let rr = id === 'maximump' ? k : id === 'minimump' ? 1 : rank === undefined ? 1 : rank;
    if (!Number.isInteger(rr) || rr < 1 || rr > k) { rr = 1; r.warnings.push('Illegal r set to 1'); }
    r.rank = rr; r.statistic = sorted[rr - 1]; r.statName = 'p[' + rr + ']';
    r.p = pbeta(r.statistic, rr, k + 1 - rr); r.critp = qbeta(alpha, rr, k + 1 - rr); return r;
  }
  const minimump = (p, alpha) => wilkinsonp(p, 1, alpha, 'minimump');
  const maximump = (p, alpha) => wilkinsonp(p, undefined, alpha, 'maximump');
  function expandDf(p, df) {
    if (df === undefined || df === null) throw Error('This method needs the degrees of freedom of each study.');
    if (typeof df === 'number') return p.map(() => df);
    if (df.length !== p.length) throw Error('There must be one value of degrees of freedom per p-value.');
    return df;
  }
  function invchisq(p, df) {
    const kk = expandDf(p, df), { r, valid, idx } = frame('invchisq', 'invchisq', 'Lancaster: inverse chi-square', p, p.map((x, i) => x > 0 && x <= 1 && kk[i] > 0), 2);
    if (r.invalid) return r;
    r.statistic = sum(valid.map((x, i) => qchisqUpper(x, kk[idx[i]]))); r.df = sum(idx.map((i) => kk[i])); r.statName = 'chi-square'; r.p = tail().pchisqUpper(r.statistic, r.df); return r;
  }
  function invt(p, df) {
    const kk = expandDf(p, df), { r, valid, idx } = frame('invt', 'invt', 'Inverse t', p, p.map((x, i) => x > 0 && x <= 1 && kk[i] > 2), 2);
    if (r.invalid) return r;
    r.statistic = sum(valid.map((x, i) => qtUpper(x, kk[idx[i]]))) / Math.sqrt(sum(idx.map((i) => kk[i] / (kk[i] - 2)))); r.statName = 'z'; r.p = tail().pnormUpper(r.statistic); return r;
  }
  function votep(p, alpha) {
    alpha = alpha === undefined ? 0.5 : alpha;
    if (alpha > 1) alpha /= 100;
    if (!(alpha > 0 && alpha < 1)) throw Error('alpha must lie between 0 and 1.');
    const lo = Math.min(alpha, 1 - alpha), hi = 1 - lo;
    const { r, valid } = frame('votep', 'votep', 'Vote counting', p, p.map((x) => x >= 0 && x <= 1), 2, { alpha });
    if (r.invalid) return r;
    r.pos = valid.filter((x) => x < lo).length; r.neg = valid.filter((x) => x > hi).length; r.statistic = r.pos; r.statName = 'positive of ' + (r.pos + r.neg);
    if (r.pos + r.neg <= 0) { r.p = 1; r.warnings.push('All p values are within specified limits of alpha'); }
    else r.p = pbinomUpper(r.pos, r.pos + r.neg, 0.5);
    return r;
  }
  /* truncated(p, ptrunc): truncated product method. Statistic -2 sum(log p) over p <= ptrunc; with W the statistic under
   * the null, P(W >= q) = sum_j dbinom(j, n, tau) P(chisq_2j > q + 2 j log tau) (and the j = 0 term when q <= 0). */
  function truncated(p, ptrunc) {
    const { r, valid } = frame('truncated', 'truncated', 'Truncated product', p, p.map((x) => x > 0 && x <= 1), 2);
    if (r.invalid) return r;
    let tau = ptrunc === undefined ? 0.5 : ptrunc;
    if (tau <= 0 || tau > 1) { r.warnings.push('The value of ptrunc must be between 0 and 1; set to 0.5'); tau = 0.5; }
    const n = valid.length, inc = valid.filter((x) => x <= tau), q = -2 * sum(inc.map(Math.log)), T = tail();
    r.ptrunc = tau; r.atCut = valid.filter((x) => x === tau).length; r.included = valid.filter((x) => x < tau).length; r.excluded = n - r.included; r.statistic = q; r.statName = '-2 sum log p (p <= ' + tau + ')';
    if (r.included < 1) r.warnings.push('No p values left after truncation');
    const terms = [q > 0 ? 0 : dbinom(0, n, tau)];
    for (let j = 1; j <= n; j++) { const x = q + 2 * j * Math.log(tau); terms.push(dbinom(j, n, tau) * (x <= 0 ? 1 : T.pchisqUpper(x, 2 * j))); }
    r.p = Math.min(1, sum(terms)); return r;
  }
  // two2one(p, two, invert): one-sided p-values from two-sided ones; invert marks results in the other direction.
  function two2one(p, two, invert) {
    return p.map((x, i) => { const t = two ? two[i] : true, inv = invert ? invert[i] : false; return t ? (inv ? (1 - x) + x / 2 : x / 2) : (inv ? 1 - x : x); });
  }

  // ---- poolr ------------------------------------------------------------------------------------------------------
  function jacobiValues(A) {
    const n = A.length, a = A.map((r) => r.slice());
    for (let sweep = 0; sweep < 100; sweep++) {
      let off = 0, diag = 0;
      for (let i = 0; i < n; i++) { diag += a[i][i] * a[i][i]; for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j]; }
      if (off <= 1e-32 * diag || off === 0) break;
      for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
        if (a[p][q] === 0) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
        for (let k = 0; k < n; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      }
    }
    return a.map((r, i) => r[i]).sort((x, y) => y - x);
  }
  function checkR(R, k) {
    if (!Array.isArray(R) || R.length !== k || R.some((row) => !Array.isArray(row) || row.length !== k)) throw Error('The correlation matrix must have one row and one column per p-value (' + k + ' by ' + k + ').');
    for (let i = 0; i < k; i++) {
      if (Math.abs(R[i][i] - 1) > 1e-8) throw Error('The diagonal of the correlation matrix must be 1 (row ' + (i + 1) + ').');
      for (let j = 0; j < k; j++) {
        if (!Number.isFinite(R[i][j])) throw Error('The correlation matrix holds a value that is not a number (row ' + (i + 1) + ', column ' + (j + 1) + ').');
        if (Math.abs(R[i][j] - R[j][i]) > 1e-8) throw Error('The correlation matrix must be symmetric (rows ' + (i + 1) + ' and ' + (j + 1) + ').');
        if (Math.abs(R[i][j]) > 1) throw Error('Correlations must lie between -1 and 1 (row ' + (i + 1) + ', column ' + (j + 1) + ').');
      }
    }
  }
  // poolr::meff(): effective number of tests from the eigenvalues of the correlation matrix.
  function meff(R, method, C) {
    const evs = Array.isArray(R[0]) ? jacobiValues(R) : R.slice().sort((x, y) => y - x), k = evs.length, warnings = [];
    if (evs.some((e) => e < 0)) warnings.push('One or more eigenvalues derived from the correlation matrix are negative.');
    let m;
    if (method === 'nyholt') { const mean = sum(evs) / k, v = sum(evs.map((e) => (e - mean) * (e - mean))) / (k - 1); m = 1 + (k - 1) * (1 - v / k); }
    else if (method === 'liji') m = sum(evs.map((e) => { const a = Math.abs(e) + Math.sqrt(EPS); return (a >= 1 ? 1 : 0) + (a - Math.floor(a)); }));
    else if (method === 'gao') { const c = C === undefined ? 0.995 : C, tot = sum(evs); let cum = 0; m = NaN; for (let i = 0; i < k; i++) { cum += evs[i]; if (cum / tot > c) { m = i + 1; break; } } }
    else if (method === 'galwey') { const e = evs.map((x) => (x < 0 ? 0 : x)); const s = sum(e.map(Math.sqrt)); m = s * s / sum(e); }
    else throw Error('Unknown method for the effective number of tests: ' + method);
    return { m: Math.floor(m), raw: m, eigenvalues: evs, warnings };
  }

  // Covariance of the transformed statistics of two tests whose statistics are bivariate normal with correlation rho
  // (poolr::mvnconv). target "m2lp" (-2 log p), "z" (qnorm(p, lower.tail = FALSE)), "chisq1" (qchisq(p, 1, lower.tail = FALSE)).
  const TRANSFORM = {
    m2lp: { 1: (x) => -2 * logPnormUpper(x), 2: (x) => -2 * (Math.LN2 + logPnormUpper(Math.abs(x))) },
    z: { 1: (x) => x, 2: (x) => {
      const t = Math.abs(x);
      if (t < 0.1) {   // 1 - p = erf(t / sqrt 2) by its series: p itself rounds to 1 for tiny t
        const u = t / Math.SQRT2, u2 = u * u, erf = 2 / Math.sqrt(Math.PI) * u * (1 - u2 / 3 + u2 * u2 / 10 - u2 * u2 * u2 / 42 + u2 * u2 * u2 * u2 / 216 - u2 * u2 * u2 * u2 * u2 / 1320);
        return -qnormUpper(erf);
      }
      return qnormUpper(2 * tail().pnormUpper(t));
    } },
    chisq1: { 1: (x) => { const z = qnormUpper(tail().pnormUpper(x) / 2); return z * z; }, 2: (x) => x * x },
  };
  const MEAN = { m2lp: 2, z: 0, chisq1: 1 }, VAR = { m2lp: 4, z: 1, chisq1: 2 };
  function logPnormUpper(x) {   // log P(Z > x), accurate in the far tail
    if (x < 30) { const p = tail().pnormUpper(x); if (p > 0) return Math.log(p); }
    const x2 = x * x; return -0.5 * x2 - Math.log(x) - 0.5 * Math.log(2 * Math.PI) + Math.log1p(-1 / x2 + 3 / (x2 * x2) - 15 / (x2 * x2 * x2));
  }
  const GL = (() => {   // 12-point Gauss-Legendre on [-1, 1]
    const x = [0.1252334085114689, 0.3678314989981802, 0.5873179542866175, 0.7699026741943047, 0.9041172563704749, 0.9815606342467192];
    const w = [0.2491470458134028, 0.2334925365383548, 0.2031674267230659, 0.1600783285433462, 0.1069393259953184, 0.0471753363865118];
    return { x: x.flatMap((v) => [-v, v]), w: w.flatMap((v) => [v, v]) };
  })();
  // Nodes and weights on [lo, hi] with the mesh refined geometrically towards the points in `singular`.
  function mesh(lo, hi, singular, width, levels) {
    const cuts = new Set([lo, hi]);
    for (let v = lo; v < hi; v += width) cuts.add(v);
    for (const s of singular) if (s > lo && s < hi) { cuts.add(s); for (let l = 0; l < levels; l++) { const d = width * Math.pow(0.5, l); if (s - d > lo) cuts.add(s - d); if (s + d < hi) cuts.add(s + d); } }
    const c = [...cuts].sort((a, b) => a - b), xs = [], ws = [];
    for (let i = 0; i + 1 < c.length; i++) { const h = 0.5 * (c[i + 1] - c[i]), m = 0.5 * (c[i + 1] + c[i]); if (!(h > 0)) continue; for (let j = 0; j < 12; j++) { xs.push(m + h * GL.x[j]); ws.push(h * GL.w[j]); } }
    return { xs, ws };
  }
  const SQ2PI = Math.sqrt(2 * Math.PI), dnorm = (x) => Math.exp(-0.5 * x * x) / SQ2PI;
  const hermiteCache = {};
  // a_n = E[g(X) h_n(X)], h_n the orthonormal Hermite polynomials; cov(g(X), g(Y)) = sum_{n>=1} rho^n a_n^2.
  function hermiteCoef(target, side) {
    const key = target + side; if (hermiteCache[key]) return hermiteCache[key];
    const gfun = TRANSFORM[target][side], N = 2000, M = mesh(-13, 13, [0], 0.05, 44), a = new Float64Array(N + 1);
    for (let i = 0; i < M.xs.length; i++) {
      const x = M.xs[i], gw = (gfun(x) - MEAN[target]) * dnorm(x) * M.ws[i];
      if (gw === 0 || !Number.isFinite(gw)) continue;
      let h0 = 1, h1 = x; a[0] += gw; a[1] += gw * h1;
      for (let n = 1; n < N; n++) { const h2 = (x * h1 - Math.sqrt(n) * h0) / Math.sqrt(n + 1); a[n + 1] += gw * h2; h0 = h1; h1 = h2; }
    }
    return (hermiteCache[key] = a);
  }
  function covQuadrature(target, side, rho) {   // direct two-dimensional integral, for |rho| near 1
    const gfun = TRANSFORM[target][side], mu = MEAN[target], s = Math.sqrt(1 - rho * rho), outer = mesh(-10, 10, [0], 0.25, 40);
    let acc = 0;
    for (let i = 0; i < outer.xs.length; i++) {
      const x = outer.xs[i], gx = (gfun(x) - mu) * dnorm(x) * outer.ws[i];
      if (gx === 0) continue;
      const inner = mesh(-10, 10, [-rho * x / s], 0.25, 40); let e = 0;
      for (let j = 0; j < inner.xs.length; j++) e += (gfun(rho * x + s * inner.xs[j]) - mu) * dnorm(inner.xs[j]) * inner.ws[j];
      acc += gx * e;
    }
    return acc;
  }
  const covCache = new Map();
  function mvnCov(rho, target, side) {
    if (!TRANSFORM[target]) throw Error('Unknown target: ' + target);
    if (side !== 1 && side !== 2) throw Error('side must be 1 or 2.');
    if (Math.abs(rho) >= 1) return rho > 0 || side === 2 ? VAR[target] : (target === 'z' ? -1 : covLimit(target));
    if (target === 'z' && side === 1) return rho;
    if (target === 'chisq1' && side === 2) return 2 * rho * rho;
    const key = target + side + ':' + rho; if (covCache.has(key)) return covCache.get(key);
    let v;
    if (Math.abs(rho) <= 0.98) { const a = hermiteCoef(target, side); let pw = 1; v = 0; for (let n = 1; n < a.length; n++) { pw *= rho; v += pw * a[n] * a[n]; if (Math.abs(pw) < 1e-18) break; } }
    else v = covQuadrature(target, side, rho);
    covCache.set(key, v); return v;
  }
  // rho = -1, one-sided: Y = -X, so p2 = 1 - p1; a one-dimensional integral
  function covLimit(target) {
    const gfun = TRANSFORM[target][1], mu = MEAN[target], M = mesh(-10, 10, [0], 0.25, 40);
    let acc = 0; for (let i = 0; i < M.xs.length; i++) acc += (gfun(M.xs[i]) - mu) * (gfun(-M.xs[i]) - mu) * dnorm(M.xs[i]) * M.ws[i];
    return acc;
  }
  function mvnconv(R, target, side) { return R.map((row, i) => row.map((r, j) => (i === j ? VAR[target] : mvnCov(r, target, side)))); }

  const ADJUST = ['none', 'nyholt', 'liji', 'gao', 'galwey', 'generalized'];
  /* poolr's six functions. o: { adjust, R (correlations of the test statistics), side (1 or 2: how the p-values were
   * obtained from them; used by "generalized"), alpha (binomtest), C (gao) }. */
  function poolr(fun, p, o) {
    o = o || {};
    const adjust = o.adjust || 'none', k = p.length, T = tail(), side = o.side === undefined ? 2 : o.side;
    if (!ADJUST.includes(adjust)) throw Error('Unknown adjustment: ' + adjust);
    if (k < 1) throw Error('No p-values.');
    p.forEach((x, i) => { if (!(x >= 0 && x <= 1)) throw Error('p-value ' + (i + 1) + ' must lie between 0 and 1.'); });
    if (adjust !== 'none') { if (!o.R) throw Error("A correlation matrix is needed for this adjustment."); checkR(o.R, k); }
    const r = { id: 'poolr-' + fun, rfun: fun, label: { fisher: 'Fisher', stouffer: 'Stouffer', invchisq: 'Inverse chi-square', binomtest: 'Binomial test', bonferroni: 'Bonferroni', tippett: 'Tippett' }[fun], k, adjust, warnings: [] };
    let m = null;
    if (['nyholt', 'liji', 'gao', 'galwey'].includes(adjust)) { const e = meff(o.R, adjust, o.C); m = e.m; r.m = m; r.warnings.push(...e.warnings); }
    const general = (target) => {
      if (o.sumCov !== undefined) return { varx: o.sumCov };   // sum of a covariance matrix supplied by the caller (as poolr's R = mvnconv(...))
      const covs = mvnconv(o.R, target, side), evs = jacobiValues(covs);
      if (!(evs[evs.length - 1] > 0)) throw Error('The covariance matrix of the transformed statistics is not positive definite (poolr would replace it by the nearest positive definite matrix).');
      return { varx: sum(covs.map((row) => sum(row))), covs };
    };
    if (fun === 'fisher') {
      const stat = -2 * sum(p.map(Math.log));
      if (adjust === 'none') { r.statistic = stat; r.df = 2 * k; }
      else if (m !== null) { r.statistic = stat * (m / k); r.df = 2 * m; }
      else if (adjust === 'generalized') { const G = general('m2lp'), e = 2 * k; r.df = 2 * e * e / G.varx; r.statistic = stat / (G.varx / (2 * e)); }
      r.statName = 'chi-square'; r.p = T.pchisqUpper(r.statistic, r.df);
    } else if (fun === 'stouffer') {
      const stat = sum(p.map((x) => qnormUpper(x))) / Math.sqrt(k);
      if (adjust === 'none') r.statistic = stat;
      else if (m !== null) r.statistic = stat * Math.sqrt(m / k);
      else if (adjust === 'generalized') { const G = general('z'); r.statistic = stat * Math.sqrt(k) / Math.sqrt(G.varx); }
      r.statName = 'z'; r.p = T.pnormUpper(r.statistic);
    } else if (fun === 'invchisq') {
      const stat = sum(p.map((x) => qchisqUpper(x, 1)));
      if (adjust === 'none') { r.statistic = stat; r.df = k; }
      else if (m !== null) { r.statistic = stat * (m / k); r.df = m; }
      else if (adjust === 'generalized') { const G = general('chisq1'); r.df = 2 * k * k / G.varx; r.statistic = stat / (G.varx / (2 * k)); }
      r.statName = 'chi-square'; r.p = T.pchisqUpper(r.statistic, r.df);
    } else if (fun === 'binomtest') {
      const alpha = o.alpha === undefined ? 0.05 : o.alpha;
      if (!(alpha > 0 && alpha < 1)) throw Error('alpha must lie between 0 and 1.');
      if (adjust === 'generalized') throw Error('The generalized method is defined for Fisher, Stouffer and the inverse chi-square method only.');
      const stat = p.filter((x) => x <= alpha).length; r.statistic = stat; r.statName = 'p <= ' + alpha; r.alpha = alpha;
      // R: round(statistic * m / k), half to even
      const rnd = (v) => { const f = Math.floor(v), d = v - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1); };
      r.p = m === null ? pbinomUpper(stat, k, alpha) : pbinomUpper(rnd(stat * m / k), m, alpha);
    } else if (fun === 'bonferroni' || fun === 'tippett') {
      if (adjust === 'generalized') throw Error('The generalized method is defined for Fisher, Stouffer and the inverse chi-square method only.');
      const stat = Math.min(...p), n = m === null ? k : m; r.statistic = stat; r.statName = 'minimum p';
      r.p = fun === 'bonferroni' ? Math.min(1, stat * n) : -Math.expm1(n * Math.log1p(-stat));
    } else throw Error('Unknown function: ' + fun);
    return r;
  }

  const api = { sumlog, sumz, logitp, meanp, meanz, sump, sumpExact, wilkinsonp, minimump, maximump, invchisq, invt, votep, truncated, two2one,
    poolr, meff, mvnCov, mvnconv, covQuadrature, qnormUpper, qchisqUpper, qtUpper, pbeta, pbetaUpper, qbeta, pbinomUpper, jacobiValues, ADJUST,
    VERSION: 'metap 1.14, poolr 1.2-0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.AlmCombineP = api;
})(typeof window !== 'undefined' ? window : globalThis);
