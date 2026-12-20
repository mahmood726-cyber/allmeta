/* p-curve/puni-star.js — p-uniform* (van Aert & van Assen 2023), maximum likelihood.
 *
 * puniform::puni_star(yi, vi, side, alpha, method = "ML"). Every study is kept, significant or not. With one-sided
 * critical value y_cv,i = qnorm(1 - alpha/2) * sqrt(v_i) (effects mirrored first when side = "left") and
 * s_i^2 = v_i + tau^2, a significant study contributes the normal density truncated to y > y_cv,i and a
 * non-significant study the density truncated to y <= y_cv,i:
 *   l(d, tau^2) = sum_i [ log phi(y_i; d, s_i^2) - log P(Y > y_cv,i) ]   (significant)
 *               + sum_i [ log phi(y_i; d, s_i^2) - log P(Y <= y_cv,i) ]  (not significant)
 * Estimates: the maximum of l over d and tau^2 >= 0. Intervals: profile likelihood. Tests: likelihood ratio for
 * d = 0 (chi-square, 1 df) and for tau^2 = 0 (half that p-value, because 0 is on the boundary), as puni_star.
 *
 * The maximum is found on the exact gradient and Hessian (a profile over a grid of tau^2, then Newton steps), and the
 * profile limits by root finding on the exact profile, with brackets that grow with the data. puniform uses
 * L-BFGS-B from one start, then optimize() of tau on the fixed interval (0, 2) and of the effect on (-2, 2), and
 * uniroot() on estimate -3 / +3, all with R's default tolerances (about 1e-4), so its results depend on the unit of
 * the effects. The unit test (hub/shared/tests/unit/p-curve-puni-star-r.test.mjs) shows where that matters.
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
  const M_SQRT_32 = 5.656854249492380195206754896838, M_1_SQRT_2PI = 0.398942280401432677939946059934;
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
  const LOG_SQRT_2PI = 0.9189385332046727, INV_SQRT_2PI = 0.3989422804014327;

  function fail(msg) { const e = new Error(msg); e.refusal = true; throw e; }

  // Inverse Mills ratio phi(u) / Q(u) for the upper tail, stable for every u (continued fraction far out).
  function hazardUpper(u) {
    if (u < 25) { const q = pnorm(u, false); return Math.exp(-0.5 * u * u) * INV_SQRT_2PI / q; }
    let f = 0; for (let n = 60; n >= 1; n--) f = n / (u + f);            // Q(u) = phi(u) / (u + 1/(u + 2/(u + ...)))
    return u + f;
  }
  // log Q(u) and log Phi(u) = log Q(-u)
  function logUpper(u) { if (u < 25) return Math.log(pnorm(u, false)); return -0.5 * u * u - LOG_SQRT_2PI - Math.log(hazardUpper(u)); }

  function prepare(yiIn, viIn, opts) {
    const side = opts.side || 'right', alpha = opts.alpha === undefined ? 0.05 : opts.alpha;
    if (side !== 'right' && side !== 'left') fail('The side must be "right" (studies look for positive effects) or "left".');
    if (!(typeof alpha === 'number' && alpha > 0 && alpha < 1)) fail('The significance level must be between 0 and 1 (two-sided, for example 0.05).');
    if (!Array.isArray(yiIn) || !Array.isArray(viIn) || yiIn.length !== viIn.length) fail('Effects and variances must have the same length.');
    const k = yiIn.length;
    for (let i = 0; i < k; i++) if (!(Number.isFinite(yiIn[i]) && Number.isFinite(viIn[i]) && viIn[i] > 0)) fail('Study ' + (i + 1) + ' needs a finite effect and a positive standard error.');
    if (k < 2) fail('At least 2 studies are needed.');
    const flip = side === 'left' ? -1 : 1, zcv = qnorm(alpha / 2, false);
    const yi = yiIn.map((y) => flip * y), sd = viIn.map(Math.sqrt), ycv = sd.map((s) => zcv * s);
    // puniform: significant when the one-sided p-value is below alpha / 2; the likelihood splits at y > y_cv
    const sig = yi.map((y, i) => y > ycv[i]);
    const ksig = sig.filter(Boolean).length;
    // When every study is significant (or none is), the log-likelihood has a ridge: as the effect goes to minus
    // (plus) infinity with tau2 growing in proportion, each study's distance from its critical value becomes
    // exponential with one common rate, and the log-likelihood tends to sup = k log(k / gap) - k, gap = sum |y - y_cv|.
    let ridge = null;
    if (ksig === k || ksig === 0) {
      const gap = yi.reduce((a, y, i) => a + Math.abs(y - ycv[i]), 0);
      ridge = { dir: ksig === k ? -1 : 1, gap, rate: k / gap, sup: gap > 0 ? k * Math.log(k / gap) - k : Infinity };
    }
    return { yi, vi: viIn.slice(), sd, ycv, sig, k, ksig, flip, zcv, alpha, side, ridge };
  }

  // log-likelihood, gradient and Hessian in (d, tau2)
  function loglik(M, d, tau2, order) {
    let f = 0, g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
    for (let i = 0; i < M.k; i++) {
      const v = M.vi[i] + tau2, s = Math.sqrt(v), r = M.yi[i] - d, u = (M.ycv[i] - d) / s;
      // G(u) = log Q(u) (significant) or log Phi(u) (not significant); G1, G2 its derivatives
      let G, G1, G2;
      if (M.sig[i]) { const lam = hazardUpper(u); G = logUpper(u); G1 = -lam; G2 = -lam * (lam - u); }
      else { const mu = hazardUpper(-u); G = logUpper(-u); G1 = mu; G2 = -mu * (u + mu); }
      f += -LOG_SQRT_2PI - 0.5 * Math.log(v) - 0.5 * r * r / v - G;
      if (order > 0) {
        const ud = -1 / s, uv = -u / (2 * v);
        g0 += r / v - G1 * ud; g1 += 0.5 * (r * r / v - 1) / v - G1 * uv;
        if (order > 1) {
          h00 += -1 / v - G2 * ud * ud;
          h01 += -r / (v * v) - (G2 * ud * uv + G1 / (2 * v * s));
          h11 += 0.5 / (v * v) - r * r / (v * v * v) - (G2 * uv * uv + G1 * 3 * u / (4 * v * v));
        }
      }
    }
    return { f, g: [g0, g1], H: [[h00, h01], [h01, h11]] };
  }

  // Safeguarded Newton in one coordinate (ix = 0: d, ix = 1: tau2 >= 0), the other held at `other`.
  function max1(M, ix, x0, other, span) {
    const at = (x) => (ix === 0 ? loglik(M, x, other, 2) : loglik(M, other, x, 2));
    let x = x0, cur = at(x);
    if (!Number.isFinite(cur.f)) return null;
    for (let it = 0; it < 200; it++) {
      const gr = cur.g[ix], h = cur.H[ix][ix];
      if (ix === 1 && x === 0 && gr <= 0) break;
      let step = h < 0 ? -gr / h : Math.sign(gr) * span / 20;
      if (Math.abs(step) > Math.max(span, Math.abs(x))) step = Math.sign(step) * Math.max(span, Math.abs(x));
      let t = 1; if (ix === 1 && x + step < 0) t = x / -step;
      let next = null, nx = x;
      for (let q = 0; q < 60; q++, t /= 2) { nx = x + t * step; if (ix === 1 && nx < 0) nx = 0; const c = at(nx); if (c.f >= cur.f) { next = c; break; } }
      if (!next) break;
      const moved = Math.abs(nx - x), gain = next.f - cur.f; x = nx; cur = next;
      if (moved <= 1e-15 * (1e-300 + Math.abs(x)) || (gain <= 0 && it > 1)) break;
    }
    return { x, f: cur.f, g: cur.g, H: cur.H };
  }

  function scales(M) {
    const k = M.k, mean = M.yi.reduce((a, b) => a + b, 0) / k, vy = M.yi.reduce((a, y) => a + (y - mean) * (y - mean), 0) / Math.max(1, k - 1);
    const vs = M.vi.slice().sort((a, b) => a - b), mv = k % 2 ? vs[(k - 1) / 2] : 0.5 * (vs[k / 2 - 1] + vs[k / 2]);
    return { mean, cmean: M.ycv.reduce((a, b) => a + b, 0) / k, vy, mv, vmin: vs[0], vmax: vs[k - 1], lo: Math.min(...M.yi), hi: Math.max(...M.yi), unit: Math.sqrt(Math.max(mv, vy)) };
  }
  function tauGrid(S, d) { const far = d === undefined ? 0 : (d - S.mean) * (d - S.mean), top = 100 * Math.max(S.mv, S.vy, S.vmax, far), bot = 1e-6 * S.vmin, out = [0], n = 60; for (let q = 0; q <= n; q++) out.push(bot * Math.pow(top / bot, q / n)); return out; }

  // max over d for given tau2 (several starts)
  function maxD(M, S, tau2, starts) {
    let best = null; const span = S.hi - S.lo + 6 * Math.sqrt(S.vmax + tau2);
    if (M.ridge && Number.isFinite(M.ridge.rate)) starts = starts.concat([S.cmean + M.ridge.dir * M.ridge.rate * (S.mv + tau2)]);
    for (const s of starts) { const r = max1(M, 0, s, tau2, span); if (r && (!best || r.f > best.f)) best = r; }
    return best;
  }
  // max over tau2 >= 0 for given d (grid, then Newton from every local maximum of the grid)
  function maxTau(M, S, d) {
    const grid = tauGrid(S, d), vals = grid.map((t) => loglik(M, d, t, 0).f); let best = null;
    for (let q = 0; q < grid.length; q++) {
      const left = q === 0 ? -Infinity : vals[q - 1], right = q === grid.length - 1 ? -Infinity : vals[q + 1];
      if (!(vals[q] >= left && vals[q] >= right) || !Number.isFinite(vals[q])) continue;
      const r = max1(M, 1, grid[q], d, Math.max(grid[q], grid[Math.min(q + 1, grid.length - 1)]) + S.mv);
      if (r && (!best || r.f > best.f)) best = r;
    }
    return best;
  }

  function newton2(M, d, tau2) {
    let cur = loglik(M, d, tau2, 2);
    for (let it = 0; it < 300; it++) {
      const [g0, g1] = cur.g, H = cur.H, det = H[0][0] * H[1][1] - H[0][1] * H[0][1], onB = tau2 === 0 && g1 <= 0;
      let d0, d1;
      if (onB) { d0 = H[0][0] < 0 ? -g0 / H[0][0] : g0; d1 = 0; }
      else if (H[0][0] < 0 && det > 0) { d0 = -(H[1][1] * g0 - H[0][1] * g1) / det; d1 = -(-H[0][1] * g0 + H[0][0] * g1) / det; }
      else { const sc = Math.max(Math.abs(H[0][0]), Math.abs(H[1][1]), 1e-300); d0 = g0 / sc; d1 = g1 / sc; }
      let t = 1; if (d1 < 0 && tau2 + d1 < 0) t = Math.min(1, tau2 / -d1);
      let next = null, nd = d, nt = tau2;
      for (let q = 0; q < 60; q++, t /= 2) { nd = d + t * d0; nt = tau2 + t * d1; if (nt < 0) nt = 0; const c = loglik(M, nd, nt, 2); if (c.f >= cur.f) { next = c; break; } }
      if (!next) break;
      const moved = Math.abs(nd - d) / (1 + Math.abs(d)) + Math.abs(nt - tau2) / (1e-300 + Math.max(tau2, nt)), gain = next.f - cur.f;
      d = nd; tau2 = nt; cur = next;
      if (moved < 1e-15 || (gain <= 0 && it > 2)) break;
    }
    return { d, tau2, f: cur.f, g: cur.g, H: cur.H };
  }

  // size of the terms that make up the log-likelihood at (d, tau2): the rounding error of the sum is about 1e-16 times this
  function noiseScale(M, d, tau2) {
    let a = 0;
    for (let i = 0; i < M.k; i++) { const v = M.vi[i] + tau2, r = M.yi[i] - d, u = (M.ycv[i] - d) / Math.sqrt(v); a += 0.5 * r * r / v + 0.5 * u * u + Math.abs(Math.log(v)); }
    return a;
  }

  function maximise(M, S) {
    const starts = [S.mean, S.lo, S.hi, 0.5 * (S.lo + S.hi), 0];
    const prof = []; let prev = null;
    for (const t of tauGrid(S)) { const r = maxD(M, S, t, prev === null ? starts : [prev, S.mean, 0]); if (r) { prof.push({ t, d: r.x, f: r.f }); prev = r.x; } }
    if (!prof.length) fail('The likelihood could not be evaluated for these data.');
    let best = null; const found = [];
    for (let q = 0; q < prof.length; q++) {
      const left = q === 0 ? -Infinity : prof[q - 1].f, right = q === prof.length - 1 ? -Infinity : prof[q + 1].f;
      if (!(prof[q].f >= left && prof[q].f >= right)) continue;
      const r = newton2(M, prof[q].d, prof[q].t);
      if (!found.some((o) => Math.abs(o.f - r.f) < 1e-8 && Math.abs(o.d - r.d) < 1e-6 * (S.unit + Math.abs(r.d)))) found.push(r);
      if (!best || r.f > best.f) best = r;
    }
    best.optima = found.length;
    // A maximum that beats the ridge limit only by rounding is the ridge, not a maximum: far out, each term of the
    // log-likelihood is of the size r^2 / (2 v) (up to 1e9 with the estimate in the millions), and the sum of such
    // terms is only good to about 1e-15 times their size, so a gain below that is noise.
    if (M.ridge && !(best.f > M.ridge.sup + 1e-10 + 1e-15 * noiseScale(M, best.d, best.tau2))) {
      fail((M.ksig === M.k ? 'Every study is statistically significant' : 'No study is statistically significant') + ', and for these effects the likelihood keeps rising as the effect goes to '
        + ((M.ridge.dir * M.flip) < 0 ? 'minus' : 'plus') + ' infinity (with the between-study variance growing with it): p-uniform* has no finite maximum-likelihood estimate for these data. (R\'s puni_star in puniform 0.2.8 still prints a number here, for example an effect of 9740.04 with tau2 1338.5 and no confidence limits on a 12-study example, because its search stops far out along the ridge; that number is not a maximum.)');
    }
    return best;
  }

  // Root of fun on [a, b] with fun(a) and fun(b) of opposite sign (Brent).
  function brent(fun, a, b, fa, fb) {
    let c = a, fc = fa, d = b - a, e = d;
    for (let it = 0; it < 200; it++) {
      if ((fb > 0) === (fc > 0)) { c = a; fc = fa; d = b - a; e = d; }
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      const tol = 2 * 2.22e-16 * Math.abs(b) + 1e-14 * (1e-300 + Math.abs(b)), m = 0.5 * (c - b);
      if (Math.abs(m) <= tol || fb === 0) return b;
      if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
        let p, q; const s = fb / fa;
        if (a === c) { p = 2 * m * s; q = 1 - s; } else { const qq = fa / fc, r = fb / fc; p = s * (2 * m * qq * (qq - r) - (b - a) * (r - 1)); q = (qq - 1) * (r - 1) * (s - 1); }
        if (p > 0) q = -q; else p = -p;
        if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = m; e = m; }
      } else { d = m; e = m; }
      a = b; fa = fb; b += Math.abs(d) > tol ? d : (m > 0 ? tol : -tol); fb = fun(b);
    }
    return b;
  }

  /**
   * p-uniform* by maximum likelihood. opts: side ("right" | "left"), alpha (two-sided significance level used by the
   * studies, 0.05), level (confidence level of the intervals, 0.95).
   */
  function fit(yi, vi, opts) {
    opts = opts || {};
    const level = opts.level === undefined ? 0.95 : opts.level;
    if (!(typeof level === 'number' && level > 0 && level < 1)) fail('The confidence level must be between 0 and 1.');
    const M = prepare(yi, vi, opts), S = scales(M), o = maximise(M, S), notes = [];
    const ll = o.f, z = qnorm((1 - level) / 2, false), crit = z * z;        // qchisq(level, 1)
    const profD = (d) => { const r = maxTau(M, S, d); return r ? r.f : -Infinity; };
    const profT = (t) => { const r = maxD(M, S, t, [o.d, S.mean, 0]); return r ? r.f : -Infinity; };
    // profile limits for d: walk outwards until the deviance passes the critical value
    const limit = (prof, est, dir, step0, floor) => {
      const dev = (x) => 2 * (ll - prof(x)) - crit;
      let a = est, fa = -crit, step = step0;
      for (let it = 0; it < 80; it++, step *= 2) {
        let b = est + dir * step; if (floor !== undefined && b < floor) b = floor;
        const fb = dev(b);
        if (fb > 0) return brent(dev, a, b, fa, fb);
        if (floor !== undefined && b === floor) return floor;
        if (!Number.isFinite(fb)) return dir * Infinity;
        a = b; fa = fb;
      }
      return dir * Infinity;
    };
    const step = 0.25 * S.unit;
    // on the ridge the deviance tends to 2 (ll - sup): below the critical value means the confidence set is unbounded
    const open = M.ridge && 2 * (ll - M.ridge.sup) < crit ? M.ridge.dir : 0;
    const dLo = open < 0 ? -Infinity : limit(profD, o.d, -1, step), dHi = open > 0 ? Infinity : limit(profD, o.d, 1, step);
    const tStep = Math.max(o.tau2, S.mv) * 0.25;
    const tLo = o.tau2 === 0 ? 0 : limit(profT, o.tau2, -1, Math.min(tStep, o.tau2 / 2), 0), tHi = open ? Infinity : limit(profT, o.tau2, 1, tStep);
    {
      const miss = [];
      if (!Number.isFinite(dLo) || !Number.isFinite(dHi)) miss.push('the interval for the effect has no ' + ((!Number.isFinite(dLo)) === (M.flip > 0) ? 'lower' : 'upper') + ' limit');
      if (!Number.isFinite(tHi)) miss.push('the between-study variance has no upper limit');
      if (miss.length) {
        const text = miss.join(' and ');
        notes.push(text[0].toUpperCase() + text.slice(1)
          + (open ? ': ' + (M.ksig === M.k ? 'every study is significant' : 'no study is significant') + ', and then the likelihood does not fall far enough however extreme the effect, as long as the between-study variance grows with it. ' : '. ')
          + 'The data do not limit the estimate in that direction (puni_star searches a fixed range and reports a missing limit, or a limit that reflects that range).');
      }
    }
    // tests
    const ll0 = profD(0), llNoHet = profT(0);
    const L0 = Math.max(0, 2 * (ll - ll0)), Lhet = Math.max(0, 2 * (ll - llNoHet));
    const pchisq1 = (x) => 2 * pnorm(Math.sqrt(x), false);
    if (o.optima > 1) notes.push('The log-likelihood has ' + o.optima + ' local maxima for these data; the highest is reported.');
    if (o.tau2 === 0) notes.push('The between-study variance is estimated at its boundary 0.');
    if (M.ksig === 0) notes.push('No study is statistically significant at this level, so there is no selection on significance to correct for; the estimate rests on the truncated distribution of the non-significant studies only.');
    if (M.ksig === M.k) notes.push('Every study is statistically significant. The estimate then depends entirely on how far the effects lie above their critical values, and is often very uncertain.');
    if (M.k < 10) notes.push('With ' + M.k + ' studies the estimates are imprecise, the between-study variance in particular.');
    const f = M.flip;
    return {
      k: M.k, ksig: M.ksig, side: M.side, alpha: M.alpha, level,
      est: f * o.d, lower: f > 0 ? dLo : -dHi, upper: f > 0 ? dHi : -dLo, tau2: o.tau2, tau2Lower: tLo, tau2Upper: tHi,
      L0, p0: pchisq1(L0), Lhet, pHet: 0.5 * pchisq1(Lhet), logLik: ll, logLik0: ll0, logLikNoHet: llNoHet,
      score: [f * o.g[0], o.g[1]], optima: o.optima, significant: M.sig, notes,
    };
  }

  function rScript(opts) {
    opts = opts || {};
    const side = opts.side || 'right', alpha = opts.alpha === undefined ? 0.05 : opts.alpha;
    return ['library(puniform)', '# yi = effects, vi = squared standard errors',
      'puni_star(yi = yi, vi = vi, side = "' + side + '"' + (alpha !== 0.05 ? ', alpha = ' + alpha : '') + ', method = "ML")',
      '# puni_star always gives 95% intervals; it searches the effect within 3 of its estimate and tau within (0, 2),',
      '# so rescale effects that are not on a standardised scale before comparing.'].join('\n');
  }
  function toCSV(r) {
    const n = (x) => (Number.isFinite(x) ? String(x) : x === Infinity ? 'Inf' : x === -Infinity ? '-Inf' : '');
    return ['quantity,estimate,lower,upper,statistic,p',
      ['effect', n(r.est), n(r.lower), n(r.upper), n(r.L0), n(r.p0)].join(','),
      ['tau2', n(r.tau2), n(r.tau2Lower), n(r.tau2Upper), n(r.Lhet), n(r.pHet)].join(','),
      ['logLik', n(r.logLik), '', '', '', ''].join(','), ['k', r.k, '', '', '', ''].join(','), ['k_significant', r.ksig, '', '', '', ''].join(','),
      ['side', r.side, '', '', '', ''].join(','), ['alpha', r.alpha, '', '', '', ''].join(','), ['level', r.level, '', '', '', ''].join(',')].join('\r\n') + '\r\n';
  }

  g.AlmPuniStar = { fit, rScript, toCSV, _loglik: loglik, _prepare: prepare, _hazardUpper: hazardUpper, _logUpper: logUpper };
  if (typeof module !== 'undefined' && module.exports) module.exports = g.AlmPuniStar;
})(typeof window !== 'undefined' ? window : globalThis);
