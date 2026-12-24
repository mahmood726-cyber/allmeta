/* Empirical priors for the heterogeneity variance, and the posterior under them.
 *
 *   Turner RM, Jackson D, Wei Y, Thompson SG, Higgins JPT (2015) Stat Med 34:984-998, Table IV: log-normal priors for tau^2 of log odds
 *   ratios, by outcome type and intervention comparison (80 settings, and one general setting).
 *   Rhodes KM, Turner RM, Higgins JPT (2015) J Clin Epidemiol 68:52-60, Table 3 and appendix: log-t(5) priors for tau^2 of standardised
 *   mean differences (24 settings for each of three groups of medical areas, and one general setting).
 *   R: bayesmeta::TurnerEtAlPrior, bayesmeta::RhodesEtAlPrior, and bayesmeta(y, sigma, tau.prior = <prior>$dprior).
 *
 * The tables below were generated from the output of bayesmeta 3.5 (bma-tau-priors/validate/empirical-priors-reference.R) and
 * compared cell by cell with the two published tables; they were not typed by hand.
 *
 * posterior(): y_i ~ N(mu, v_i + tau^2), flat prior on mu, the chosen prior on tau. mu is integrated out exactly; tau by composite
 * 20-point Gauss-Legendre on u = log tau from tau_c (tau_c^2 = 1e-20 min v) upwards. Below tau_c the likelihood is constant in double
 * precision, so that part is L(0) times the prior CDF, exactly (the log-t prior has a density that is unbounded at tau = 0).
 *
 * Pure numerics are exported for Node (module.exports) and the browser (window.AlmEmpiricalPriors); the panel is in empirical-priors-ui.js.
 */
(function (g) {
  'use strict';
  function fail(msg) { const e = new Error(msg); e.refusal = true; throw e; }
  const LOG2PI = Math.log(2 * Math.PI);
  // 20-point Gauss-Legendre nodes and weights on [-1, 1], by Newton on the Legendre polynomial
  const GLN = 20, GLX = new Float64Array(GLN), GLW = new Float64Array(GLN);
  (function () { for (let i = 0; i < GLN; i++) { let x = Math.cos(Math.PI * (i + 0.75) / (GLN + 0.5)), dp = 1;
    for (let it = 0; it < 100; it++) { let p0 = 1, p1 = x; for (let j = 2; j <= GLN; j++) { const p2 = ((2 * j - 1) * x * p1 - (j - 1) * p0) / j; p0 = p1; p1 = p2; }
      dp = GLN * (x * p1 - p0) / (x * x - 1); const dx = p1 / dp; x -= dx; if (Math.abs(dx) < 1e-16) break; }
    let p0 = 1, p1 = x; for (let j = 2; j <= GLN; j++) { const p2 = ((2 * j - 1) * x * p1 - (j - 1) * p0) / j; p0 = p1; p1 = p2; }
    dp = GLN * (x * p1 - p0) / (x * x - 1); GLX[i] = x; GLW[i] = 2 / ((1 - x * x) * dp * dp); } })();
  // ---------- normal distribution (port of R's nmath pnorm_both) ----------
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
  function qnorm(p) {                                       // Wichura AS241, as R's qnorm
    let q = p - 0.5, r, v;
    if (Math.abs(q) <= 0.425) { r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608) /
        (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1); }
    r = q < 0 ? p : 1 - p; r = Math.sqrt(-Math.log(r));
    if (r <= 5) { r -= 1.6;
      v = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r + 1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r + 1.42343711074968357734) /
        (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r + 0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
    } else { r -= 5;
      v = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r + 0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r + 6.6579046435011037772) /
        (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r + 7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983464989369608) * r + 1); }
    return q < 0 ? -v : v;
  }
  // ---------- Student t with 5 degrees of freedom (closed forms) ----------
  const T5C = 8 / (3 * Math.PI * Math.sqrt(5));
  function logDt5(x) { return Math.log(T5C) - 3 * Math.log1p(x * x / 5); }
  // P(T5 > a) for a >= 0: (8 / (3 pi)) * integral of sin^4 from 0 to atan(sqrt(5) / a); by quadrature when the angle is small (no cancellation)
  function t5Upper(a) {
    if (a === Infinity) return 0;
    const phi = a === 0 ? Math.PI / 2 : Math.atan(Math.sqrt(5) / a);
    if (phi > 0.5) return (phi - (2 / 3) * Math.sin(2 * phi) + Math.sin(4 * phi) / 12) / Math.PI;
    let s = 0; for (let i = 0; i < GLN; i++) { const x = 0.5 * phi * (1 + GLX[i]), sn = Math.sin(x); s += GLW[i] * sn * sn * sn * sn; }
    return (8 / (3 * Math.PI)) * 0.5 * phi * s;
  }
  function pt5(x) { return x >= 0 ? 1 - t5Upper(x) : t5Upper(-x); }
  function qt5(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    if (p > 0.5) return -qt5Lower(1 - p);
    return qt5Lower(p);
  }
  function qt5Lower(p) {                                     // p <= 0.5: solve t5Upper(a) = p for a >= 0, return -a
    if (p === 0.5) return 0;
    let lo = 0, hi = 1; while (t5Upper(hi) > p) { lo = hi; hi *= 2; }
    let a = 0.5 * (lo + hi);
    for (let it = 0; it < 200; it++) {
      const f = t5Upper(a) - p; if (f > 0) lo = a; else hi = a;
      let nx = a + f / Math.exp(logDt5(a));                   // Newton (the upper tail falls with slope -density)
      if (!(nx > lo && nx < hi)) nx = 0.5 * (lo + hi);
      if (Math.abs(nx - a) <= 4e-16 * Math.max(1, Math.abs(a))) { a = nx; break; }
      a = nx;
    }
    return -a;
  }

  // ---------- the two sets of published priors ----------
  const COMPARATORS = ['pharmacological', 'non-pharmacological', 'placebo / control'];
  const TURNER_COLUMN = [[1, 3, 0], [3, 4, 2], [0, 2, -1]];     // comparator pair -> column of Table IV (as bayesmeta)
  const RHODES_COLUMN = [[1, 2, 0], [2, 2, 2], [0, 2, -1]];     // comparator pair -> column of Table 3
  const RHODES_PRINTED_CELL = { outcome: 5, column: 2, area: 'other', printed: -3.85, implied: -2.85 };
  const TURNER = { outcomes: ["all-cause mortality", "obstetric outcomes", "cause-specific mortality / major morbidity event / composite (mortality or morbidity)", "resource use / hospital stay / process", "surgical / device related success / failure", "withdrawals / drop-outs", "internal / structure-related outcomes", "general physical health indicators", "adverse events", "infection / onset of new disease", "signs / symptoms reflecting continuation / end of condition", "pain", "quality of life / functioning (dichotomized)", "mental health indicators", "biological markers (dichotomized)", "subjective outcomes (various)"],
    comparisons: ["pharmacological vs. placebo / control", "pharmacological vs. pharmacological", "non-pharmacological vs. placebo / control", "non-pharmacological vs. pharmacological", "non-pharmacological vs. non-pharmacological"],
    mu: [[-3.95, -4.18, -4.17, -2.92, -3.5], [-3.52, -3.75, -3.74, -2.49, -3.08], [-3.71, -3.95, -3.93, -2.68, -3.27], [-2.34, -2.58, -2.56, -1.31, -1.9], [-2.14, -2.37, -2.36, -1.11, -1.69], [-2.99, -3.23, -3.21, -1.96, -2.55], [-2.71, -2.94, -2.93, -1.67, -2.26], [-2.29, -2.53, -2.51, -1.26, -1.85], [-1.87, -2.1, -2.1, -0.84, -1.43], [-2.49, -2.73, -2.71, -1.46, -2.05], [-2.06, -2.29, -2.28, -1.03, -1.61], [-1.83, -2.06, -2.05, -0.8, -1.38], [-2.54, -2.78, -2.77, -1.51, -2.1], [-2.12, -2.35, -2.34, -1.09, -1.67], [-1.77, -2, -1.99, -0.74, -1.33], [-2.7, -2.93, -2.92, -1.67, -2.26]],
    sigma: [[1.34, 1.41, 1.55, 1.02, 1.26], [1.74, 1.79, 1.91, 1.5, 1.68], [1.74, 1.79, 1.91, 1.51, 1.68], [1.74, 1.79, 1.91, 1.5, 1.68], [1.74, 1.79, 1.91, 1.5, 1.68], [1.74, 1.79, 1.91, 1.51, 1.68], [1.74, 1.79, 1.92, 1.51, 1.68], [1.53, 1.58, 1.72, 1.25, 1.46], [1.52, 1.58, 1.71, 1.24, 1.45], [1.52, 1.58, 1.71, 1.24, 1.45], [1.51, 1.58, 1.71, 1.24, 1.45], [1.52, 1.58, 1.71, 1.25, 1.45], [1.54, 1.6, 1.73, 1.27, 1.47], [1.53, 1.6, 1.72, 1.27, 1.47], [1.52, 1.58, 1.71, 1.24, 1.45], [1.52, 1.58, 1.71, 1.25, 1.45]],
    marginal: [-2.56, 1.74] };
  const RHODES = { outcomes: ["obstetric outcome", "resource use and hospital stay / process", "internal and external structure-related outcome", "general physical health and adverse event and pain and quality of life / functioning", "signs / symptoms reflecting continuation / end of condition and infection / onset of new acute / chronic disease", "mental health outcome", "biological marker", "various subjectively measured outcomes"],
    comparisons: ["pharmacological vs. placebo / control", "pharmacological vs. pharmacological", "non-pharmacological (any)"],
    areas: {
      other: { location: [[-4.13, -4.4, -3.99], [-2.55, -2.83, -2.41], [-2.43, -2.7, -2.29], [-3.16, -3.44, -3.02], [-3, -3.27, -2.86], [-2.99, -3.27, -3.85], [-3.41, -3.68, -3.27], [-2.76, -3.03, -2.62]],
        scale: [[2.34, 2.31, 2.11], [2.73, 2.7, 2.57], [2.5, 2.46, 2.32], [2.5, 2.44, 2.27], [2.5, 2.47, 2.33], [2.16, 2.14, 1.93], [2.83, 2.78, 2.66], [2.58, 2.59, 2.41]] },
      respiratory: { location: [[-6.03, -6.31, -5.89], [-4.46, -4.73, -4.32], [-4.33, -4.61, -4.19], [-5.07, -5.34, -4.93], [-4.9, -5.18, -4.76], [-4.9, -5.17, -4.76], [-5.31, -5.59, -5.17], [-4.66, -4.94, -4.52]],
        scale: [[2.36, 2.31, 2.21], [2.74, 2.7, 2.57], [2.51, 2.46, 2.33], [2.51, 2.45, 2.28], [2.5, 2.47, 2.33], [2.17, 2.14, 1.94], [2.83, 2.78, 2.66], [2.59, 2.59, 2.41]] },
      cancer: { location: [[-1.57, -1.85, -1.43], [0.01, -0.27, 0.15], [-0.13, -0.14, 0.27], [-0.6, -0.88, -0.46], [-0.44, -0.71, -0.3], [-0.43, -0.71, -0.29], [-0.85, -1.13, -0.71], [-0.2, -0.48, -0.06]],
        scale: [[2.45, 2.41, 2.24], [2.83, 2.79, 2.68], [2.61, 2.56, 2.45], [2.61, 2.55, 2.4], [2.6, 2.57, 2.46], [2.28, 2.25, 2.08], [2.93, 2.87, 2.78], [2.68, 2.68, 2.53]] },
    },
    marginal: [-3.44, 2.59] };
  function pick(list, value, what) { const i = list.indexOf(value); if (i < 0) fail('Unknown ' + what + ': ' + value + '.'); return i; }
  function column(map, c1, c2) {
    const a = pick(COMPARATORS, c1, 'comparator'), b = pick(COMPARATORS, c2, 'comparator'), col = map[a][b];
    if (col < 0) fail('Placebo or control against placebo or control is not a comparison in these tables; choose the two interventions that were compared.');
    return col;
  }
  const f3 = (x) => x.toFixed(3);
  function make(family, source, loc2, scale2, extra) {
    const p = Object.assign({ family, source, tau2: [loc2, scale2], tau: [loc2 / 2, scale2 / 2] }, extra);
    p.label = family === 'log-normal' ? 'log-normal(mu=' + f3(p.tau[0]) + ', sigma=' + f3(p.tau[1]) + ')' : 'log-Student-t(location=' + f3(p.tau[0]) + ', scale=' + f3(p.tau[1]) + ', d.f.=5)';
    return p;
  }
  /* Turner et al. 2015, Table IV: log-normal prior for tau^2 of log odds ratios. No argument: the general setting LN(-2.56, 1.74^2). */
  function turner(o) {
    if (!o || o.outcome === undefined || o.outcome === null || o.outcome === '') return make('log-normal', 'turner', TURNER.marginal[0], TURNER.marginal[1], { outcome: 'any', comparison: 'any', notes: [] });
    const i = pick(TURNER.outcomes, o.outcome, 'outcome type'), j = column(TURNER_COLUMN, o.comparator1, o.comparator2);
    return make('log-normal', 'turner', TURNER.mu[i][j], TURNER.sigma[i][j], { outcome: TURNER.outcomes[i], comparison: TURNER.comparisons[j], comparator1: o.comparator1, comparator2: o.comparator2, notes: [] });
  }
  /* Rhodes et al. 2015, Table 3 and appendix tables A.3.1 (respiratory) and A.3.2 (cancer): log-t(5) prior for tau^2 of standardised mean
     differences. No argument: the general setting t(-3.44, 2.59^2, 5). o.implied = true uses -2.85 in the one cell printed as -3.85. */
  function rhodes(o) {
    if (!o || o.outcome === undefined || o.outcome === null || o.outcome === '') return make('log-t5', 'rhodes', RHODES.marginal[0], RHODES.marginal[1], { outcome: 'any', comparison: 'any', area: 'any', notes: [] });
    const area = o.area === undefined ? 'other' : o.area; if (!RHODES.areas[area]) fail('Unknown medical area: ' + area + '.');
    const i = pick(RHODES.outcomes, o.outcome, 'outcome type'), j = column(RHODES_COLUMN, o.comparator1, o.comparator2), notes = [];
    let loc = RHODES.areas[area].location[i][j]; const scale = RHODES.areas[area].scale[i][j];
    const c = RHODES_PRINTED_CELL, isCell = i === c.outcome && j === c.column && area === c.area;
    if (isCell && o.implied) { loc = c.implied; notes.push('Location -2.85 is used here in place of the printed -3.85. bayesmeta::RhodesEtAlPrior returns -3.85.'); }
    else if (isCell) notes.push('This cell is printed as t(-3.85, 1.93^2, 5) in Table 3 of the paper, the worked example in the same paper (section 3.4 and Table 4) uses -3.85 too, and bayesmeta returns it. The median of tau^2 printed beside it in Table 3 (0.058) fits -2.85 (exp(-3.85) is 0.021), and in the other seven rows this column is 0.14 above the first, which also gives -2.85. The paper does not settle which value was intended, so the printed one is the default. With -3.85 the prior expects less heterogeneity than with -2.85. Tick "use the implied value" to see the difference.');
    if (area === 'cancer' && i === 2 && j === 0) notes.push('bayesmeta gives location -0.13 for this cell; every other cancer cell is 2.55 or 2.56 above the corresponding cell of Table 3, which would give +0.13. The appendix table could not be checked here, so the value of bayesmeta is used.');
    if (area === 'respiratory' && i === 0 && j === 2) notes.push('bayesmeta gives scale 2.21 for this cell where Table 3 has 2.11 and the other respiratory scales are within 0.01 of Table 3. The appendix table could not be checked here, so the value of bayesmeta is used.');
    if (area !== 'other') notes.push('The authors advise caution with the priors for ' + (area === 'cancer' ? 'cancer (24 meta-analyses)' : 'respiratory diseases') + '.');
    return make('log-t5', 'rhodes', loc, scale, { outcome: RHODES.outcomes[i], comparison: RHODES.comparisons[j], comparator1: o.comparator1, comparator2: o.comparator2, area, implied: !!(isCell && o.implied), notes });
  }
  // prior of tau: density, CDF, quantile; and of u = log tau
  function logDensityU(p, u) { const x = (u - p.tau[0]) / p.tau[1]; return p.family === 'log-normal' ? -0.5 * x * x - 0.9189385332046727 - Math.log(p.tau[1]) : logDt5(x) - Math.log(p.tau[1]); }
  function density(p, tau, log) {
    // The log-t density diverges at zero; BMA uses this limit to identify
    // the boundary mode on the tau^2 scale, even with an interior local peak.
    if (tau === 0 && p.family === 'log-t5') return Infinity;
    if (!(tau > 0) || tau === Infinity) return log ? -Infinity : 0;
    const l = logDensityU(p, Math.log(tau)) - Math.log(tau); return log ? l : Math.exp(l);
  }
  function cdfU(p, u) { const x = (u - p.tau[0]) / p.tau[1]; return p.family === 'log-normal' ? pnormBoth(x)[0] : pt5(x); }
  function cdf(p, tau) { return tau > 0 ? cdfU(p, Math.log(tau)) : 0; }
  function quantile(p, prob) {
    if (!(prob > 0 && prob < 1)) return prob === 0 ? 0 : prob === 1 ? Infinity : NaN;
    return Math.exp(p.tau[0] + p.tau[1] * (p.family === 'log-normal' ? qnorm(prob) : qt5(prob)));
  }
  function priorSummary(p) {
    const q = [0.025, 0.5, 0.975].map((x) => quantile(p, x));
    return { tau: { median: q[1], lower: q[0], upper: q[2] }, tau2: { median: q[1] * q[1], lower: q[0] * q[0], upper: q[2] * q[2] } };
  }

  // ---------- posterior under one of these priors, flat prior on mu ----------
  const U_MAX = 340, PANEL = 0.25, LOG1E100 = Math.log(1e100);
  // log L(tau) with mu integrated out, and the conditional mean and variance of mu, at u = log tau
  function cond(y, v, u) {
    const k = y.length;
    if (u > LOG1E100) { let mb = 0; for (let i = 0; i < k; i++) mb += y[i]; mb /= k; let ss = 0; for (let i = 0; i < k; i++) ss += (y[i] - mb) * (y[i] - mb);
      return { ll: -0.5 * k * LOG2PI - k * u - 0.5 * ss * Math.exp(-2 * u) + 0.5 * (LOG2PI + 2 * u - Math.log(k)), m: mb, s2: Math.exp(2 * u) / k, t2: Math.exp(2 * u) }; }
    const t2 = Math.exp(2 * u); let sw = 0, swy = 0, sl = 0;
    for (let i = 0; i < k; i++) { const w = 1 / (v[i] + t2); sw += w; swy += w * y[i]; sl += Math.log(v[i] + t2); }
    const m = swy / sw; let q = 0; for (let i = 0; i < k; i++) q += (y[i] - m) * (y[i] - m) / (v[i] + t2);
    return { ll: -0.5 * k * LOG2PI - 0.5 * sl - 0.5 * q + 0.5 * (LOG2PI - Math.log(sw)), m, s2: 1 / sw, t2 };
  }
  function check(y, v) {
    if (!Array.isArray(y) || !Array.isArray(v) || y.length !== v.length) fail('Estimates and variances must be two lists of the same length.');
    if (y.length < 2) fail('At least two studies are needed.');
    for (let i = 0; i < y.length; i++) { if (!Number.isFinite(y[i])) fail('Study ' + (i + 1) + ': the estimate is not a number.'); if (!(v[i] > 0) || !Number.isFinite(v[i])) fail('Study ' + (i + 1) + ': the variance must be positive.'); }
  }
  // root of an increasing function f on [lo, hi]: regula falsi with the Illinois correction, never leaving the bracket
  function rootInc(f, lo, hi) {
    let flo = f(lo), fhi = f(hi), side = 0;
    if (!(flo < 0)) return lo; if (!(fhi > 0)) return hi;
    for (let it = 0; it < 300; it++) {
      let x = (lo * fhi - hi * flo) / (fhi - flo); if (!(x > lo && x < hi)) x = 0.5 * (lo + hi);
      if (!(x > lo && x < hi)) break;
      const fx = f(x); if (fx === 0) return x;
      if (fx < 0) { lo = x; flo = fx; if (side === -1) fhi *= 0.5; side = -1; } else { hi = x; fhi = fx; if (side === 1) flo *= 0.5; side = 1; }
      if (hi - lo <= 4.5e-16 * Math.max(Math.abs(lo), Math.abs(hi))) break;
    }
    return 0.5 * (lo + hi);
  }
  function posterior(y, v, prior, opts) {
    check(y, v); opts = opts || {};
    const level = opts.level === undefined ? 0.95 : opts.level; if (!(level > 0 && level < 1)) fail('The level must be between 0 and 1.');
    const k = y.length, vmin = Math.min.apply(null, v), uc = 0.5 * Math.log(1e-20 * vmin), c0 = cond(y, v, uc);
    // below tau_c the likelihood is constant in double precision: that part of every integral is L(0) times the prior CDF
    const nP = Math.ceil((U_MAX - uc) / PANEL), h = (U_MAX - uc) / nP;
    const U = new Float64Array(nP * GLN), LW = new Float64Array(nP * GLN), M = new Float64Array(nP * GLN), S2 = new Float64Array(nP * GLN), T2 = new Float64Array(nP * GLN);
    const lA0 = c0.ll + Math.log(cdfU(prior, uc)); let off = lA0;
    for (let p = 0; p < nP; p++) for (let gI = 0; gI < GLN; gI++) {
      const idx = p * GLN + gI, u = uc + (p + 0.5 * (1 + GLX[gI])) * h, c = cond(y, v, u);
      U[idx] = u; M[idx] = c.m; S2[idx] = c.s2; T2[idx] = c.t2; LW[idx] = Math.log(0.5 * h * GLW[gI]) + c.ll + logDensityU(prior, u);
      if (LW[idx] > off) off = LW[idx];
    }
    const A0 = Math.exp(lA0 - off); let Z = A0; const W = new Float64Array(nP * GLN), panelMass = new Float64Array(nP);
    for (let p = 0; p < nP; p++) { let s = 0; for (let gI = 0; gI < GLN; gI++) { const idx = p * GLN + gI; W[idx] = Math.exp(LW[idx] - off); s += W[idx]; } panelMass[p] = s; Z += s; }
    if (!(Z > 0) || !Number.isFinite(Z)) fail('The posterior could not be normalised for these data.');
    // nodes that matter (their weight times the largest quantity they are multiplied by)
    const keep = []; for (let i = 0; i < W.length; i++) if (W[i] * Math.max(1, S2[i] + T2[i] + M[i] * M[i]) > 1e-19 * Z) keep.push(i);
    // Check resolution before using the fixed grid: compare each retained panel
    // with two half-panels. Check centered moments as well as mass,
    // since cancellation in E(tau^2) - E(tau)^2 can hide an inaccurate SD.
    // This is a refusal gate, not an adaptive integrator or a bound on study count.
    for (const p of new Set(keep.map((i) => Math.floor(i / GLN)))) {
      const a = uc + p * h, tc = Math.exp(a + h / 2);
      const coarse = Array(6).fill(0), fine = Array(6).fill(0), scale = Array(6).fill(0);
      const add = (s, w, t, m, s2) => {
        const dt = t - tc, dm = m - c0.m;
        const terms = [1, dt, dt * dt, dm, s2 + dm * dm, s2 + dm * dm + t * t];
        for (let j = 0; j < terms.length; j++) { const x = w * terms[j]; s[j] += x; scale[j] += Math.abs(x); }
      };
      for (let gI = 0; gI < GLN; gI++) {
        const i = p * GLN + gI; add(coarse, W[i], Math.sqrt(T2[i]), M[i], S2[i]);
        for (let half = 0; half < 2; half++) {
          const u = a + (half + 0.5 * (1 + GLX[gI])) * h / 2, c = cond(y, v, u);
          const w = h / 4 * GLW[gI] * Math.exp(c.ll + logDensityU(prior, u) - off);
          add(fine, w, Math.sqrt(c.t2), c.m, c.s2);
        }
      }
      // A constant conditional mean can differ by roundoff at different nodes;
      // judge its first moment on the conditional uncertainty scale, not zero.
      scale[3] = Math.max(scale[3], Math.sqrt(scale[0]) * Math.sqrt(scale[4]));
      if (fine.some((x, j) => !Number.isFinite(x) || !Number.isFinite(coarse[j]) ||
          Math.abs(x - coarse[j]) > 1e-8 * Math.max(scale[j], 1e-300)))
        fail('Quadrature resolution is insufficient for these data; no posterior summaries were returned. Use an independently checked adaptive integrator.');
    }
    const kw = keep.map((i) => W[i] / Z), km = keep.map((i) => M[i]), ks = keep.map((i) => Math.sqrt(S2[i])), kp = keep.map((i) => Math.sqrt(S2[i] + T2[i])), kt = keep.map((i) => Math.sqrt(T2[i]));
    const a0 = A0 / Z, m0 = c0.m, s0 = Math.sqrt(c0.s2), n = keep.length;
    const finite = prior.family === 'log-normal' || k >= 3;       // log-t(5): the second moment of tau exists only from three studies
    let muOffset = 0, tauMean = 0, tau2Mean = 0;
    for (let i = 0; i < n; i++) { muOffset += kw[i] * (km[i] - m0); tauMean += kw[i] * kt[i]; tau2Mean += kw[i] * kt[i] * kt[i]; }
    const muMean = m0 + muOffset;
    // Total variance: E[Var(mu|tau)] + Var(E[mu|tau]), centered to avoid
    // subtracting nearly equal raw moments for precise, nonzero effects.
    let muVar = a0 * (s0 * s0 + muOffset * muOffset);
    for (let i = 0; i < n; i++) { const dm = (km[i] - m0) - muOffset; muVar += kw[i] * (ks[i] * ks[i] + dm * dm); }
    const muSd = finite ? Math.sqrt(muVar) : Infinity, thSd = finite ? Math.sqrt(muVar + tau2Mean) : Infinity,
      tauSd = finite ? Math.sqrt(Math.max(0, tau2Mean - tauMean * tauMean)) : Infinity;
    const mix = (sd) => ({
      cdf: (x) => { let s = a0 * pnormBoth((x - m0) / s0)[0]; for (let i = 0; i < n; i++) s += kw[i] * pnormBoth((x - km[i]) / sd[i])[0]; return s; },
      den: (x) => { let s = a0 * Math.exp(-0.5 * ((x - m0) / s0) * ((x - m0) / s0)) / s0; for (let i = 0; i < n; i++) { const z = (x - km[i]) / sd[i]; s += kw[i] * Math.exp(-0.5 * z * z) / sd[i]; } return s * 0.3989422804014327; } });
    const qReal = (d) => (p) => { let w = 10 * s0, a = muMean - w, b = muMean + w; for (let g2 = 0; g2 < 2000 && d.cdf(a) > p; g2++) { w *= 2; a = muMean - w; } w = 10 * s0; for (let g2 = 0; g2 < 2000 && d.cdf(b) < p; g2++) { w *= 2; b = muMean + w; } return rootInc((x) => d.cdf(x) - p, a, b); };
    // tau: CDF by panels, the last one integrated up to the point
    const cum = new Float64Array(nP + 1); cum[0] = A0; for (let p = 0; p < nP; p++) cum[p + 1] = cum[p] + panelMass[p];
    const wAt = (u) => Math.exp(cond(y, v, u).ll + logDensityU(prior, u) - off);
    const tauCdfU = (u) => {
      if (u <= uc) return Math.exp(c0.ll - off) * cdfU(prior, u) / Z;
      if (u >= U_MAX) return 1;
      const p = Math.min(nP - 1, Math.floor((u - uc) / h)), a = uc + p * h, half = 0.5 * (u - a); let s = 0;
      for (let gI = 0; gI < GLN; gI++) s += GLW[gI] * wAt(a + half * (1 + GLX[gI]));
      return (cum[p] + half * s) / Z;
    };
    const tauQ = (p) => {
      if (p <= a0) { let lo = uc - 1; while (tauCdfU(lo) > p && lo > -1e6) lo = uc + 2 * (lo - uc); return Math.exp(rootInc((u) => tauCdfU(u) - p, lo, uc)); }
      let pi = 0; while (pi < nP - 1 && cum[pi + 1] / Z < p) pi++;
      return Math.exp(rootInc((u) => tauCdfU(u) - p, uc + pi * h, uc + (pi + 1) * h));
    };
    const tauDen = (t) => wAt(Math.log(t)) / t / Z;
    // connected interval of the given probability with the smallest width (as R: bayesmeta's default interval)
    const shortest = (q, den, lower0) => {
      const tail = 1 - level, N = 15, ps = [], ws = []; let best = 0;
      for (let i = 0; i < N; i++) { const p = tail * (0.01 + 0.98 * i / (N - 1)); ps.push(p); ws.push(q(p + level) - q(p)); if (ws[i] < ws[best]) best = i; }
      const gfun = (p) => den(q(p)) - den(q(p + level));
      let lo = best === 0 ? tail * 2e-6 : ps[best - 1], hi = best === N - 1 ? tail * (1 - 2e-6) : ps[best + 1];
      // The log-t density diverges at zero but can have an interior mode as well.
      // Local density at the boundary cannot decide which interval is narrower.
      const boundary = lower0 === undefined ? null : [lower0, q(level)];
      const choose = (p) => { const interior = [q(p), q(p + level)]; return boundary && boundary[1] - boundary[0] <= interior[1] - interior[0] ? boundary : interior; };
      let gl = gfun(lo), gh = gfun(hi);
      if (gl < 0 && gh > 0) { for (let it = 0; it < 60; it++) { const mid = 0.5 * (lo + hi), gm = gfun(mid); if ((gm < 0) === (gl < 0)) { lo = mid; gl = gm; } else { hi = mid; gh = gm; } } const p = 0.5 * (lo + hi); return choose(p); }
      const gr = (Math.sqrt(5) - 1) / 2, wd = (p) => q(p + level) - q(p); let a = lo, b = hi, c = b - gr * (b - a), d = a + gr * (b - a), fc = wd(c), fd = wd(d);
      for (let it = 0; it < 60; it++) { if (fc < fd) { b = d; d = c; fd = fc; c = b - gr * (b - a); fc = wd(c); } else { a = c; c = d; fc = fd; d = a + gr * (b - a); fd = wd(d); } }
      const p = 0.5 * (a + b); return choose(p);
    };
    const lo = (1 - level) / 2, dMu = mix(ks), dTh = mix(kp), qMu = qReal(dMu), qTh = qReal(dTh);
    const pack = (mean, sd, q, den, lower0) => ({ mean, sd, median: q(0.5), central: [q(lo), q(1 - lo)], shortest: shortest(q, den, lower0) });
    const out = { k, level, prior, logMarginal: off + Math.log(Z), massBelowTauC: a0, nodes: n,
      mu: pack(muMean, muSd, qMu, dMu.den), tau: pack(tauMean, tauSd, tauQ, tauDen, 0), theta: pack(muMean, thSd, qTh, dTh.den), notes: [] };
    out.mu.pBelow0 = dMu.cdf(0);
    out.tau2 = { median: out.tau.median * out.tau.median, central: out.tau.central.map((x) => x * x) };
    out.cdf = { mu: dMu.cdf, theta: dTh.cdf, tau: (t) => (t > 0 ? tauCdfU(Math.log(t)) : 0) };
    if (!finite) out.notes.push('With two studies and the log-t prior the posterior of tau has no finite variance, so no standard deviation exists for mu, tau or a new study (shown as —). Medians and intervals exist.');
    return out;
  }
  // The same prior in the form shared/bma-tau.js takes (a function of tau^2 with the density of tau attached)
  function asBmaPrior(p) { const f = (tau2) => (tau2 > 0 ? density(p, Math.sqrt(tau2)) / (2 * Math.sqrt(tau2)) : tau2 === 0 ? density(p, 0) : 0); f.tauDensity = (tau) => density(p, tau); f.tail = p.family === 'log-normal' ? Infinity : 1; f.logTail = p.family === 'log-normal' ? 0 : 6; f.upper = Infinity; return f; }

  const r17 = (x) => String(Number(x.toPrecision(17)));
  function rCode(rows, p, level) {
    level = level === undefined ? 0.95 : level; const pc = Math.round(level * 100 * 1e6) / 1e6, r12 = (x) => String(Number(x.toPrecision(12))), lo = r12((1 - level) / 2), hi = r12(1 - (1 - level) / 2), lv = r12(level);
    const q = (s) => '"' + s + '"', L = ['library(bayesmeta)', 'y <- c(' + rows.map((r) => r17(r.yi)).join(', ') + ')', 'sigma <- sqrt(c(' + rows.map((r) => r17(r.vi)).join(', ') + '))'];
    if (p.implied) L.push('# location -2.85 in place of the printed -3.85 (not available in RhodesEtAlPrior): log-t(5) for tau^2, written for tau', 'dprior <- function(tau, log = FALSE) { l <- dt((log(tau) - (' + r17(p.tau[0]) + ')) / ' + r17(p.tau[1]) + ', df = 5, log = TRUE) - log(' + r17(p.tau[1]) + ') - log(tau); if (log) l else exp(l) }');
    else if (p.source === 'turner') L.push('prior <- TurnerEtAlPrior(' + (p.outcome === 'any' ? '' : [p.outcome, p.comparator1, p.comparator2].map(q).join(', ')) + ')', 'dprior <- prior$dprior   # ' + p.label);
    else L.push('prior <- RhodesEtAlPrior(' + (p.outcome === 'any' ? '' : [p.outcome, p.comparator1, p.comparator2].map(q).join(', ') + ', area = ' + q(p.area)) + ')', 'dprior <- prior$dprior   # ' + p.label);
    var logT = p.family === 'log-t5';
    if (logT) L.push('# With its default integration tolerance (rel.tol.integrate = 1.5e-11) bayesmeta 3.5 stops inside integrate() for', '# this log-t prior ("the integral is probably divergent"), and 1e-6 still stops on ordinary data. 1e-5 lets most data sets through.');
    L.push('fit <- bayesmeta(y = y, sigma = sigma, tau.prior = dprior' + (logT ? ', rel.tol.integrate = 1e-5' : '') + ')', 'fit$summary                                   # mode, median, mean, sd, shortest 95% interval (bayesmeta always reports 95% here)', 'fit$qposterior(mu.p = c(' + lo + ', ' + hi + '))        # central ' + pc + '% interval of mu',
      'fit$qposterior(tau.p = c(' + lo + ', 0.5, ' + hi + '))', 'fit$post.interval(mu.level = ' + lv + ', method = "shortest")   # shortest ' + pc + '% interval of mu (bayesmeta takes mu.level or tau.level, not both)', 'fit$post.interval(tau.level = ' + lv + ', method = "shortest")  # shortest ' + pc + '% interval of tau', '# bayesmeta approximates the posterior of mu on a grid (to about 4 digits)' + (logT ? '; with two studies and this prior the true posterior SDs are infinite' : ''));
    return L.join('\n');
  }
  function csv(res) {
    const p = res.prior, L = ['quantity,mean,sd,median,central_lower,central_upper,shortest_lower,shortest_upper'], nv = (x) => (Number.isFinite(x) ? String(x) : x === Infinity ? 'Inf' : 'NA');
    for (const nm of ['mu', 'tau', 'theta']) { const d = res[nm]; L.push([nm === 'theta' ? 'effect_in_a_new_study' : nm, nv(d.mean), nv(d.sd), nv(d.median), nv(d.central[0]), nv(d.central[1]), nv(d.shortest[0]), nv(d.shortest[1])].join(',')); }
    L.push(['tau2', '', '', nv(res.tau2.median), nv(res.tau2.central[0]), nv(res.tau2.central[1]), '', ''].join(','));
    L.push('probability_mu_below_0,' + nv(res.mu.pBelow0) + ',,,,,,'); L.push('level,' + res.level + ',,,,,,'); L.push('studies,' + res.k + ',,,,,,');
    L.push('prior,"' + p.label + ' for tau; ' + (p.source === 'turner' ? 'Turner et al. 2015' : 'Rhodes et al. 2015') + '; outcome: ' + p.outcome + '; comparison: ' + p.comparison + (p.area ? '; area: ' + p.area : '') + '",,,,,,');
    L.push('prior_tau2_location,' + p.tau2[0] + ',,,,,,'); L.push('prior_tau2_scale,' + p.tau2[1] + ',,,,,,');
    p.notes.concat(res.notes).forEach((t) => L.push('note,"' + t.replace(/"/g, '""') + '",,,,,,'));
    return L.join('\n') + '\n';
  }
  const api = { TURNER, RHODES, COMPARATORS, turner, rhodes, density, cdf, quantile, priorSummary, posterior, asBmaPrior, rCode, csv, _pt5: pt5, _qt5: qt5, _qnorm: qnorm, _pnormBoth: pnormBoth, _cond: cond };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.AlmEmpiricalPriors = api;
})(typeof window !== 'undefined' ? window : globalThis);
