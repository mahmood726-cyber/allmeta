/* powerma/metapower.js: power of a planned meta-analysis, as the R package metapower 0.2.2
 *   mpower()          test of the pooled effect, common-effect and random-effects (Jackson and Turner 2017)
 *   homogen_power()   test of homogeneity (Q), against between-study SDs of 1 to 5 standard errors and against I2
 *   subgroup_power()  test between subgroups reported inside every study
 *   mod_power()       test between the levels of a categorical moderator (k / groups studies per level)
 * for standardised mean differences ("d"), correlations ("r", on Fisher's z) and odds ratios ("or", from a 2x2 table).
 *
 * Every result has two members:
 *   r      what metapower returns, including its rounding of intermediate values (the variance of d to 5 decimals,
 *          Fisher's z to 2 decimals in mpower, the log odds ratio and its variance to 3 decimals) and its formula for
 *          the random-effects power of the homogeneity test;
 *   exact  the same model without that rounding; for the homogeneity test under random effects the exact
 *          distribution: with equal within-study variance v, Q = (1 + tau2 / v) * chi-square(k - 1), so the power is
 *          P(chi-square(k - 1) > c (1 - I2)). metapower's formula uses a gamma approximation whose scale and shape are
 *          interchanged (and a weight rounded to 2 decimals, which is infinite for variances below 0.005).
 *          The common-effect lines of the homogeneity test are metapower's in both members (noncentrality SD^2 whatever
 *          k); the calibrated values, noncentrality (k - 1) SD^2, are in the member "calibrated" and in a note.
 * No dependencies. Exports AlmMetaPower (browser) and module.exports (node). */
(function (root) {
  'use strict';
  var finite = Number.isFinite;
  function fail(msg) { var e = new Error(msg); e.refusal = true; throw e; }

  // ---- distributions ----
  function erfc(x) {
    if (x < 0) return 2 - erfc(-x);
    if (x < 1) { var term = x, sum = x, n = 0; while (Math.abs(term) > 1e-17 * sum && n < 500) { n++; term *= 2 * x * x / (2 * n + 1); sum += term; } return 1 - 2 / Math.sqrt(Math.PI) * Math.exp(-x * x) * sum; }
    var tiny = 1e-300, f = x, C = x, D = 0;
    for (var i = 1; i < 5000; i++) { var a = i / 2; D = x + a * D; if (Math.abs(D) < tiny) D = tiny; D = 1 / D; C = x + a / C; if (Math.abs(C) < tiny) C = tiny; var d = C * D; f *= d; if (Math.abs(d - 1) < 1e-16) break; }
    return Math.exp(-x * x) / Math.sqrt(Math.PI) / f;
  }
  function pnorm(z) { return z === Infinity ? 1 : z === -Infinity ? 0 : 0.5 * erfc(-z / Math.SQRT2); }
  function qnormUpper(p) {                       // z with P(Z > z) = p
    if (!(p > 0 && p < 1)) return p === 0 ? Infinity : p === 1 ? -Infinity : NaN;
    if (p > 0.5) return -qnormUpper(1 - p);
    var t = Math.sqrt(-2 * Math.log(p)), z = t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t * t * t);
    for (var i = 0; i < 50; i++) { var q = 0.5 * erfc(z / Math.SQRT2), dens = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI), step = (q - p) / dens; z += step; if (Math.abs(step) < 1e-15 * Math.max(1, Math.abs(z))) break; }
    return z;
  }
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; var g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    var a = c[0], t = x + g + 0.5; for (var i = 1; i < g + 2; i++) a += c[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // regularised incomplete gamma: [P(a, z), Q(a, z)]
  function gammaPQ(a, z) {
    if (!(z > 0)) return [0, 1];
    var lg = a * Math.log(z) - z - lgamma(a), i;
    if (z < a + 1) { var term = 1 / a, sum = term; for (i = 1; i < 100000; i++) { term *= z / (a + i); sum += term; if (term < sum * 1e-17) break; } var P = Math.exp(lg) * sum; return [Math.min(1, P), Math.max(0, 1 - P)]; }
    var tiny = 1e-300, b = z + 1 - a, C = 1 / tiny, D = 1 / b, h = D;
    for (i = 1; i < 100000; i++) { var an = -i * (i - a); b += 2; D = an * D + b; if (Math.abs(D) < tiny) D = tiny; C = b + an / C; if (Math.abs(C) < tiny) C = tiny; D = 1 / D; var del = D * C; h *= del; if (Math.abs(del - 1) < 1e-16) break; }
    var Q = Math.exp(lg) * h; return [Math.max(0, 1 - Q), Math.min(1, Q)];
  }
  function pchisq(x, df) { return gammaPQ(df / 2, x / 2)[0]; }
  function pchisqUpper(x, df) { return gammaPQ(df / 2, x / 2)[1]; }
  function dchisq(x, df) { return x <= 0 ? 0 : Math.exp((df / 2 - 1) * Math.log(x) - x / 2 - (df / 2) * Math.LN2 - lgamma(df / 2)); }
  function qchisqUpper(p, df) {                  // x with P(chi-square(df) > x) = p
    if (!(p > 0 && p < 1)) return NaN;
    var z = qnormUpper(p), x = df * Math.pow(1 - 2 / (9 * df) + z * Math.sqrt(2 / (9 * df)), 3);          // Wilson-Hilferty start
    if (!(x > 0)) x = 0.5 * df;
    var lo = 0, hi = Infinity;
    for (var i = 0; i < 200; i++) {
      var q = pchisqUpper(x, df), f = q - p;
      if (f > 0) lo = x; else hi = x;
      var d = dchisq(x, df), nx = d > 0 ? x + f / d : NaN;
      if (!(nx > lo && nx < hi)) nx = hi === Infinity ? 2 * x + 1 : 0.5 * (lo + hi);
      if (Math.abs(nx - x) <= 1e-15 * Math.max(1, x)) { x = nx; break; }
      x = nx;
    }
    return x;
  }
  // upper tail of the non-central chi-square: Poisson(lambda / 2) mixture of central tails, summed outwards from the mode
  function pchisqNcUpper(x, df, ncp) {
    if (ncp === Infinity || ncp !== ncp) return NaN;   // R's pchisq gives NaN (with a warning) for an infinite noncentrality; summing from the mode would never end
    if (!(ncp > 0)) return pchisqUpper(x, df);
    if (Math.sqrt(ncp) - Math.sqrt(x) > 40) return 1;   // P(X <= x) <= Phi(sqrt(x) - sqrt(ncp)) < 1e-300; for a huge finite ncp the sum below would not end either
    var h = ncp / 2, j0 = Math.floor(h), lw0 = -h + j0 * Math.log(h) - lgamma(j0 + 1), sum = 0, w, j, t;
    w = Math.exp(lw0);
    for (j = j0; j < j0 + 100000; j++) { t = w * pchisqUpper(x, df + 2 * j); sum += t; if (w < 1e-18 && j > j0 + 10) break; w *= h / (j + 1); }
    w = Math.exp(lw0);
    for (j = j0 - 1; j >= 0; j--) { w *= (j + 1) / h; t = w * pchisqUpper(x, df + 2 * j); sum += t; if (w < 1e-18) break; }
    return Math.min(1, sum);
  }
  // Gauss-Legendre nodes on [-1, 1]
  var GL = (function (n) {
    var xs = [], ws = [];
    for (var i = 0; i < n; i++) {
      var x = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), dp = 1;
      for (var it = 0; it < 100; it++) { var p0 = 1, p1 = x; for (var k = 2; k <= n; k++) { var p2 = ((2 * k - 1) * x * p1 - (k - 1) * p0) / k; p0 = p1; p1 = p2; } dp = n * (x * p1 - p0) / (x * x - 1); var dx = p1 / dp; x -= dx; if (Math.abs(dx) < 1e-16) break; }
      xs.push(x); ws.push(2 / ((1 - x * x) * dp * dp));
    }
    return { x: xs, w: ws };
  })(20);
  function integrate(f, a, b, panels) {
    var s = 0, hstep = (b - a) / panels;
    for (var p = 0; p < panels; p++) { var c = a + (p + 0.5) * hstep, hw = 0.5 * hstep; for (var i = 0; i < GL.x.length; i++) s += GL.w[i] * hw * f(c + hw * GL.x[i]); }
    return s;
  }
  /* Jackson and Turner (2017): distribution function of the random-effects test statistic with the DerSimonian-Laird
   * variance, equal within-study variances. metapower's CDF(): pgamma(df (1 - I2) / 2, df / 2) pnorm((t - ncp) c)
   * + 2 df * integral over x from c of x pnorm(t x - ncp c) dchisq(df x^2, df), c = sqrt(1 - I2). With u = df x^2 the
   * integral is that of pnorm(t sqrt(u / df) - ncp c) against the chi-square(df) density from df (1 - I2) upwards. */
  function cdfJT(t, k, ncp, i2) {
    var df = k - 1, c = Math.sqrt(1 - i2), a = df * (1 - i2);
    var part1 = pchisq(a, df) * pnorm((t - ncp) * c);
    var sd = Math.sqrt(2 * df), top = Math.max(a, df) + 45 * sd + 120;
    // panels: fine around the bulk of the chi-square density
    var edges = [a], m = Math.max(a, df - 12 * sd), i;
    if (m > a) edges.push(m);
    var lo = edges[edges.length - 1], n = 64; for (i = 1; i <= n; i++) edges.push(lo + (top - lo) * Math.pow(i / n, 2));
    var s = 0, g = function (u) { return pnorm(t * Math.sqrt(u / df) - ncp * c) * dchisq(u, df); };
    for (i = 0; i + 1 < edges.length; i++) s += integrate(g, edges[i], edges[i + 1], 2);
    return part1 + s;
  }

  // ---- effect-size set-up ----
  // R's round(x, d) (R >= 4.0.0): of the two neighbours floor and ceiling at d decimals, the one nearer to x in double
  // arithmetic; an exact tie goes to the even one.
  var round = function (x, d) {
    if (!finite(x)) return x;
    var sgn = x < 0 ? -1 : 1, ax = Math.abs(x), p10 = Math.pow(10, d), x10 = p10 * ax, i10 = Math.floor(x10), xd = i10 / p10, xu = Math.ceil(x10) / p10;
    var du = xu - ax, dd = ax - xd;
    return sgn * ((dd < du || (dd === du && i10 % 2 === 0)) ? xd : xu);
  };
  // R's mean(): long-double accumulation. A compensated (Neumaier) sum gives the same double in the cases that matter here.
  function mean(a) {
    var sum = function (v) { var s = 0, c = 0; v.forEach(function (x) { var t = s + x; c += Math.abs(s) >= Math.abs(x) ? (s - t) + x : (x - t) + s; s = t; }); return s + c; };
    var m = sum(a) / a.length;
    return m + sum(a.map(function (x) { return x - m; })) / a.length;       // R's second pass
  }
  function varD(n, d, rounded) { var v = (n / 2 + n / 2) / ((n / 2) * (n / 2)) + d * d / (2 * (n / 2 + n / 2)); return rounded ? round(v, 5) : v; }
  function checkCommon(o, minK) {
    if (!(finite(o.studySize) && o.studySize >= 1)) fail('The sample size per study must be a number of at least 1.');
    if (!(finite(o.k) && o.k >= 2 && Number.isInteger(o.k))) fail('The number of studies must be a whole number of at least 2.');
    if (!(finite(o.i2) && o.i2 >= 0 && o.i2 <= 0.9999)) fail('I² must be between 0 and 0.9999 (for example 0.5).');
    if (!(finite(o.p) && o.p > 0 && o.p < 1)) fail('The significance level must be between 0 and 1.');
    if (['d', 'r', 'or'].indexOf(o.esType) < 0) fail('The effect size type must be "d", "r" or "or".');
  }
  function table(t, need, label) {
    if (!Array.isArray(t) || t.length !== 4 || !t.every(function (x) { return finite(x) && x > 0; })) fail((label || 'The 2×2 table') + ' needs four positive counts a, b, c, d.');
    var sum = t[0] + t[1] + t[2] + t[3];
    if (Math.abs(sum - need) > 1e-9) fail((label || 'The 2×2 table') + ' must add up to ' + need + ' (it adds up to ' + sum + ').');
    return { or: t[0] * t[3] / (t[1] * t[2]), v: 1 / t[0] + 1 / t[1] + 1 / t[2] + 1 / t[3] };
  }
  // one effect: returns { r: {es, v}, exact: {es, v} } on the analysis scale
  function single(o, zDigits) {
    if (o.esType === 'or') {
      var t = table(o.conTable, o.studySize);
      return { r: { es: round(Math.log(round(t.or, 3)), 3), v: round(t.v, 3) }, exact: { es: Math.log(t.or), v: t.v } };
    }
    if (!finite(o.effectSize)) fail('Enter the expected effect size.');
    if (o.effectSize < 0) fail(o.esType === 'r' ? 'The correlation must be 0 or above (metapower takes the size of the effect).' : 'The effect size must be 0 or above (metapower takes the size of the effect).');
    if (o.esType === 'r') {
      if (!(o.effectSize < 1)) fail('The correlation must be below 1.');
      if (!(o.studySize > 3)) fail('For correlations the sample size per study must be above 3.');
      var z = Math.atanh(o.effectSize), v = 1 / (o.studySize - 3);
      return { r: { es: zDigits === undefined ? z : round(z, zDigits), v: v }, exact: { es: z, v: v } };
    }
    var vd = varD(o.studySize, o.effectSize, false);
    // d * d overflows above about 1.3e154: the variance becomes Infinity, the non-centrality 0, and the power came out as the significance level (5%) for an enormous effect.
    if (!finite(vd)) fail('The effect size is too large to compute a variance (its square overflows).');
    return { r: { es: o.effectSize, v: varD(o.studySize, o.effectSize, true) }, exact: { es: o.effectSize, v: vd } };
  }

  // ---- mpower ----
  function powerMain(k, es, v, i2, crit, two) {
    var ncp = es / Math.sqrt(v / k);
    // a probability: quadrature error of the random-effects value (about 1e-15) must not show as "-0.0%"; NaN stays NaN
    var p01 = function (x) { return x !== x ? x : Math.min(1, Math.max(0, x)) + 0; };
    if (two) return { fixed: p01((1 - pnorm(crit - ncp)) + pnorm(-crit - ncp)), random: p01(1 - (cdfJT(crit, k, ncp, i2) - cdfJT(-crit, k, ncp, i2))), ncp: ncp };
    return { fixed: p01(1 - pnorm(crit - ncp)), random: p01(1 - cdfJT(crit, k, ncp, i2)), ncp: ncp };
  }
  function mpower(o) {
    o = Object.assign({ i2: 0.5, p: 0.05, testType: 'two-tailed' }, o); checkCommon(o);
    if (o.testType !== 'two-tailed' && o.testType !== 'one-tailed') fail('The test must be "two-tailed" or "one-tailed".');
    var two = o.testType === 'two-tailed', crit = qnormUpper(two ? o.p / 2 : o.p), s = single(o, 2);
    var out = { call: 'mpower', esType: o.esType, k: o.k, studySize: o.studySize, i2: o.i2, p: o.p, testType: o.testType, critical: crit, notes: [] };
    // Register row 116: for large studies metapower's rounded variance is 0; the noncentrality is then infinite and R returns 1.
    if (s.r.v === 0) out.notes.push('metapower rounds the variance (' + s.exact.v.toPrecision(3) + ') to ' + (o.esType === 'or' ? 3 : 5) + ' decimals; here that rounds to 0, so R returns a power of ' + (!two && s.r.es < 0 ? 'exactly 0 (the one-sided test looks for an effect above 0, and the effect entered is below 0)' : 'exactly 1 whatever the size of the effect') + ' (no value if the rounded effect is 0). Use the column without rounding.');
    ['r', 'exact'].forEach(function (w) { var a = powerMain(o.k, s[w].es, s[w].v, o.i2, crit, two); out[w] = { effect: s[w].es, variance: s[w].v, ncp: a.ncp, fixed: a.fixed, random: a.random }; });
    if (o.esType === 'r' && s.r.es !== s.exact.es) out.notes.push('metapower rounds Fisher’s z to 2 decimals (' + s.r.es + ' for ' + s.exact.es.toPrecision(6) + ') before computing the power.');
    if (o.esType === 'or') out.notes.push('metapower rounds the odds ratio, its logarithm and the variance to 3 decimals.');
    // Register row 119: metapower's one-sided test looks for an effect above 0 on the analysis scale. A table with an odds
    // ratio below 1 then gets a power near 0. Kept as R returns it; the power in the direction of the effect is added.
    if (!two && o.esType === 'or' && s.exact.es < 0) {
      var opp = powerMain(o.k, -s.exact.es, s.exact.v, o.i2, crit, two);
      out.direction = { effect: s.exact.es, fixed: opp.fixed, random: opp.random };
      var orv = Math.exp(s.exact.es), orDigits = 3; while (orDigits < 15 && !(Number(orv.toPrecision(orDigits)) < 1)) orDigits++;   // never print an odds ratio below 1 as "1"
      out.notes.push('One-sided test: metapower tests for an odds ratio above 1. In this table the odds ratio is ' + Number(orv.toPrecision(orDigits)) + ' (below 1), so the power shown is the chance of a significant result in the opposite direction: at most about the significance level, and nearer 0 the further the odds ratio is from 1. The table “Power by number of studies” uses the same direction, so its values fall as studies are added. The power of a one-sided test for an odds ratio below 1 is ' + (100 * opp.fixed).toFixed(1) + '% (common-effect) and ' + (100 * opp.random).toFixed(1) + '% (random-effects); swapping the two rows of the table (c d a b) gives these values.');
    }
    out.curve = function (ks) { return ks.map(function (kk) { var a = powerMain(kk, s.exact.es, s.exact.v, o.i2, crit, two); return { k: kk, fixed: a.fixed, random: a.random }; }); };
    return out;
  }

  // ---- homogen_power ----
  function homogen(o) {
    o = Object.assign({ i2: 0.5, p: 0.05 }, o); checkCommon(o);
    var s = single(o, undefined), df = o.k - 1, crit = qchisqUpper(o.p, df), sds = [1, 2, 3, 4, 5];
    var fixed = sds.map(function (sd) { return pchisqNcUpper(crit, df, sd * sd); });
    var out = { call: 'homogen_power', esType: o.esType, k: o.k, studySize: o.studySize, i2: o.i2, p: o.p, critical: crit, df: df, sds: sds, notes: [] };
    // metapower: weight = 1 / round(variance, 2); u = (k - 1) weight tau2 + df; 1 - pchisq(c / (df / u), u^2 / df)
    var w = 1 / round(s.r.v, 2), tau2R = o.i2 * s.r.v / (1 - o.i2), u = df * w * tau2R + df, rR = (2 * df) / (2 * u), sR = 2 * u * u / (2 * df);
    var randomR = finite(w) ? pchisqUpper(crit / rR, sR) : NaN;
    out.r = { effect: s.r.es, variance: s.r.v, fixed: fixed, random: randomR };
    out.exact = { effect: s.exact.es, variance: s.exact.v, fixed: fixed, random: pchisqUpper(crit * (1 - o.i2), df) };
    // Register row 113: metapower's noncentrality for the common-effect lines is SD^2 whatever k (kept above, as R).
    // Calibrated: true effects fixed with variance SD^2 v between them (divisor k - 1): Q ~ chi-square(df, df SD^2),
    // Hedges and Pigott (2001); true effects drawn from a normal distribution: Q ~ (1 + SD^2) chi-square(df).
    out.calibrated = { fixedEffects: sds.map(function (sd) { return pchisqNcUpper(crit, df, df * sd * sd); }), randomDraws: sds.map(function (sd) { return pchisqUpper(crit / (1 + sd * sd), df); }) };
    var pc = function (x) { return (100 * x).toFixed(1) + '%'; };
    if (df === 1) out.notes.push('Common-effect lines with two studies: these are right when the two true effects are fixed (noncentrality SD²). If the true effects are drawn from a normal distribution the power is lower: ' +
      sds.map(function (sd, i) { return 'SD = ' + sd + ': ' + pc(out.calibrated.randomDraws[i]); }).join(', ') + '.');
    if (df > 1) {
      out.notes.push('Common-effect lines: metapower uses a noncentrality of SD² (1, 4, 9, 16, 25) whatever the number of studies, so these lines fall as studies are added; they are shown as R returns them, in both columns, and are not calibrated. When the true effects differ with a variance of SD² sampling variances, the noncentrality is (k − 1) × SD² (Hedges and Pigott 2001). With k = ' + o.k + ' the power is then (in brackets: if the true effects are drawn from a normal distribution) ' +
        sds.map(function (sd, i) { return 'SD = ' + sd + ': ' + pc(out.calibrated.fixedEffects[i]) + ' (' + pc(out.calibrated.randomDraws[i]) + ')'; }).join(', ') + '.');
    }
    if (!finite(w)) out.notes.push('metapower rounds the variance (' + s.r.v.toPrecision(4) + ') to 2 decimals before taking its reciprocal; that is 0 here, so R returns NaN for the random-effects power.');
    out.notes.push('Random-effects power of the homogeneity test: with equal within-study variances Q is (1 + τ²/v) times a chi-square with k − 1 degrees of freedom, so the exact power is P(chi-square > c (1 − I²)). metapower uses a gamma approximation with scale and shape interchanged; its value is shown beside the exact one.');
    return out;
  }

  // ---- subgroup_power and mod_power ----
  function groups(o, which) {
    o = Object.assign({ i2: 0.5, p: 0.05 }, o); checkCommon(o);
    var g = o.nGroups;
    if (!(Number.isInteger(g) && g >= 2)) fail('The number of groups must be a whole number of at least 2.');
    if (!(o.k > g)) fail('The number of studies must be larger than the number of groups.');
    if (which === 'subgroup' && (o.studySize / g) % 1 !== 0) fail('The sample size per study must be a multiple of the number of groups.');
    if (which === 'mod' && (o.k / g) % 1 !== 0) fail('The number of studies must be a multiple of the number of groups.');
    var dfb = g - 1, crit = qchisqUpper(o.p, dfb), nPer = which === 'subgroup' ? o.studySize / g : o.studySize, mult = which === 'subgroup' ? o.k : o.k / g;
    var S = { r: {}, exact: {} }, notes = [];
    if (o.esType === 'or') {
      if (!Array.isArray(o.conTables) || o.conTables.length !== g) fail('Enter one 2×2 table for each of the ' + g + ' groups.');
      var ts = o.conTables.map(function (t, i) { return table(t, o.studySize / g, 'The 2×2 table of group ' + (i + 1)); });
      var lr = ts.map(function (t) { return round(Math.log(round(t.or, 3)), 3); }), vr = ts.map(function (t) { return round(t.v, 3); });
      S.r = { es: lr, v: mean(vr) }; S.exact = { es: ts.map(function (t) { return Math.log(t.or); }), v: mean(ts.map(function (t) { return t.v; })) };
      notes.push('metapower rounds each odds ratio, its logarithm and its variance to 3 decimals, and uses the mean of the group variances for every group.');
    } else {
      var es = o.effectSizes;
      if (!Array.isArray(es) || es.length !== g || !es.every(finite)) fail('Enter one expected effect size for each of the ' + g + ' groups.');
      if (o.esType === 'r') {
        if (es.some(function (x) { return x < 0 || x >= 1; })) fail('Correlations must be at least 0 and below 1.');
        if (!(nPer > 3)) fail('For correlations the sample size behind each estimate must be above 3.');
        var zs = es.map(Math.atanh); S.r = { es: zs, v: 1 / (nPer - 3) }; S.exact = { es: zs, v: 1 / (nPer - 3) };
      } else {
        var mAll = mean(es);
        if (!finite(varD(nPer, mAll, false)) || !finite(es.reduce(function (a, x) { return a + (x - mAll) * (x - mAll); }, 0))) fail('The effect sizes are too large to compute a variance (their squares overflow).');
        S.r = { es: es.slice(), v: varD(nPer, mAll, true) }; S.exact = { es: es.slice(), v: varD(nPer, mAll, false) };
      }
    }
    // Register row 116 again: with large studies every rounded variance is 0, the noncentrality is infinite (or 0 / 0) and R's pchisq gives NaN
    if (S.r.v === 0) notes.push('metapower rounds ' + (o.esType === 'or' ? 'each variance to 3 decimals (mean without rounding ' : 'the variance to 5 decimals (without rounding ') + S.exact.v.toPrecision(3) + '); here that rounds to 0, so the noncentrality is not finite and R returns no value (NaN). Use the column without rounding.');
    var out = { call: which === 'subgroup' ? 'subgroup_power' : 'mod_power', esType: o.esType, k: o.k, studySize: o.studySize, nGroups: g, i2: o.i2, p: o.p, critical: crit, df: dfb, notes: notes };
    var lam = function (s, m) { var mu = mean(s.es), ss = s.es.reduce(function (a, x) { return a + (x - mu) * (x - mu); }, 0), tau2 = o.i2 * s.v / (1 - o.i2); return { fixed: m / s.v * ss, random: m / (s.v + tau2) * ss }; };
    ['r', 'exact'].forEach(function (w) { var l = lam(S[w], mult); out[w] = { effects: S[w].es, variance: S[w].v, lambdaFixed: l.fixed, lambdaRandom: l.random, fixed: pchisqNcUpper(crit, dfb, l.fixed), random: pchisqNcUpper(crit, dfb, l.random) }; });
    // Register row 121: for a moderator between studies metapower takes d and r from whole studies but asks for 2x2 tables of
    // study size / groups. Kept as R returns it; the power with whole studies (same proportions, g times the counts, so the
    // variance of a log odds ratio is divided by g) is added.
    if (which === 'mod' && o.esType === 'or') {
      var lw = lam({ es: S.exact.es, v: S.exact.v / g }, mult);
      out.wholeStudy = { variance: S.exact.v / g, fixed: pchisqNcUpper(crit, dfb, lw.fixed), random: pchisqNcUpper(crit, dfb, lw.random) };
      notes.push('Odds ratios: metapower asks for a table of ' + (o.studySize / g) + ' participants (participants per study ÷ groups) for each level, as if every study were split between the levels; for d and r it counts each study whole. The values shown follow metapower. If each study of ' + o.studySize + ' participants belongs to one level, with the same proportions in its table, the power is ' + (100 * out.wholeStudy.fixed).toFixed(1) + '% (common-effect) and ' + (100 * out.wholeStudy.random).toFixed(1) + '% (random-effects, at the same I², so τ² is smaller in proportion). The table “Power by number of studies” also follows metapower (studies split between the levels).');
    }
    out.curve = function (ks) { return ks.map(function (kk) { var l = lam(S.exact, which === 'subgroup' ? kk : kk / g); return { k: kk, fixed: pchisqNcUpper(crit, dfb, l.fixed), random: pchisqNcUpper(crit, dfb, l.random) }; }); };
    return out;
  }

  function rCall(o, which) {
    var a = [], es = o.esType;
    if (which === 'mpower' || which === 'homogen_power') { if (es !== 'or') a.push('effect_size = ' + o.effectSize); }
    else { a.push('n_groups = ' + o.nGroups); if (es !== 'or') a.push('effect_sizes = c(' + o.effectSizes.join(', ') + ')'); }
    a.push('study_size = ' + o.studySize, 'k = ' + o.k, 'i2 = ' + o.i2, 'es_type = "' + es + '"');
    if (which === 'mpower' && o.testType === 'one-tailed') a.push('test_type = "one-tailed"');
    if (o.p !== 0.05) a.push('p = ' + o.p);
    if (es === 'or') a.push(which === 'mpower' || which === 'homogen_power' ? 'con_table = c(' + o.conTable.join(', ') + ')' : 'con_table = list(' + o.conTables.map(function (t, i) { return 'g' + (i + 1) + ' = c(' + t.join(', ') + ')'; }).join(', ') + ')');
    return 'library(metapower)\n' + which + '(' + a.join(', ') + ')';
  }

  var api = { mpower: mpower, homogenPower: homogen, subgroupPower: function (o) { return groups(o, 'subgroup'); }, modPower: function (o) { return groups(o, 'mod'); }, rCall: rCall,
    _pnorm: pnorm, _qnormUpper: qnormUpper, _pchisqUpper: pchisqUpper, _qchisqUpper: qchisqUpper, _pchisqNcUpper: pchisqNcUpper, _cdfJT: cdfJT, _round: round };
  root.AlmMetaPower = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
