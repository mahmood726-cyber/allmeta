/**
 * Prediction interval evaluation (legacy export name retained for callers).
 *
 * Only the standard HTS interval is supported: DerSimonian-Laird tau-squared,
 * inverse-variance random-effects mean and variance, and a t(k - 2) critical value.
 * The former Partlett-Riley, Nagashima, Jackson-Kenward and Makowski-Tian
 * entries were unverified approximations, not implementations of those methods.
 */

/**
 * @param {Array<number>} effects - At least three finite study effect sizes
 * @param {Array<number>} variances - Matching positive within-study variances
 * @param {Object} options - Configuration; legacy bootstrapReplicates is ignored
 * @param {number} options.alpha - Significance level (default: 0.05)
 * @returns {Object} HTS interval and quantiles of its approximate predictive t distribution
 */
export function ComprehensivePIEvaluation(effects, variances, options = {}) {
  const { alpha = 0.05 } = options;
  if (!Array.isArray(effects) || !Array.isArray(variances) ||
      effects.length !== variances.length || effects.length < 3 ||
      !effects.every(Number.isFinite) ||
      !variances.every(v => Number.isFinite(v) && v > 0)) {
    throw new RangeError('Prediction intervals require at least three finite effects and matching positive variances');
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    throw new RangeError('alpha must be between 0 and 1');
  }

  const fixedMean = computePooledEffect(effects, variances);
  const tau2 = computeTau2(effects, variances, fixedMean);
  const mu = computePooledEffect(effects, variances.map(v => v + tau2));
  const se = computeStandardError(effects, variances, tau2);
  const df = effects.length - 2;
  const scale = Math.sqrt(se * se + tau2);
  const halfWidth = tQuantile(1 - alpha / 2, df) * scale;
  const percentiles = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.975, 0.99];

  return {
    hts: {
      name: 'Higgins-Thompson-Spiegelhalter (HTS)',
      lower: mu - halfWidth,
      upper: mu + halfWidth,
      width: 2 * halfWidth,
      assumptions: 'Normal random effects; plug-in estimate of tau-squared',
      notes: 'Approximate prediction interval using t(k - 2)'
    },
    predictionDistribution: {
      name: 'Approximate predictive t distribution',
      location: mu,
      scale,
      df,
      percentiles: percentiles.map(p => ({ p, value: mu + tQuantile(p, df) * scale })),
      distribution: 'Scaled t-distribution',
      notes: 'The scale parameter is not the standard deviation'
    },
    summary: { widest: 'hts', narrowest: 'hts', mostConservative: 'hts' },
    coverage: { nominal: 1 - alpha, notes: 'Empirical coverage has not been assessed' },
    method: 'Standard prediction interval evaluation (HTS only)'
  };
}

// Helper functions
function computePooledEffect(effects, variances) {
  const w = variances.map(v => 1 / v);
  return w.reduce((s, wi, i) => s + wi * effects[i], 0) / w.reduce((a, b) => a + b, 0);
}

function computeTau2(effects, variances, mu) {
  const Q = computeQ(effects, variances, mu);
  const df = effects.length - 1;
  const w = variances.map(v => 1 / v);
  const sumW = w.reduce((a, b) => a + b, 0);
  return Math.max(0, (function (dlScale) { return (w).length < 2 || !(dlScale > 0) ? 0 : (Q - df) / dlScale; })(/* dl-scale:3911d343a5 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(w, sumW)));
}

function computeStandardError(effects, variances, tau2) {
  const w = variances.map(v => 1 / (v + tau2));
  return 1 / Math.sqrt(w.reduce((a, b) => a + b, 0));
}

function computeQ(effects, variances, mu) {
  return effects.reduce((q, y, i) => q + Math.pow(y - mu, 2) / variances[i], 0);
}

// Bracketed inversion avoids divergent Newton steps at small degrees of freedom
// and retains the t distribution for large study counts.
function tQuantile(p, df) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;
  if (p < 0.5) return -tQuantile(1 - p, df);
  let lower = 0, upper = 1;
  while (tCDF(upper, df) < p) upper *= 2;
  for (let i = 0; i < 100; i++) {
    const mid = (lower + upper) / 2;
    if (tCDF(mid, df) < p) lower = mid;
    else upper = mid;
  }
  return (lower + upper) / 2;
}

function logGamma(z) {
  if (z <= 0) return Infinity;
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091,
             -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let x = z, y = z, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log(2.5066282746310005 * ser / x);
}

function tCDF(t, df) {
  if (df <= 0) return 0.5;
  if (!Number.isFinite(t)) return t > 0 ? 1 : 0;
  const x = df / (df + t * t);
  return t >= 0 ? 1 - 0.5 * betaInc(df / 2, 0.5, x) : 0.5 * betaInc(df / 2, 0.5, x);
}

function betaInc(a, b, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (a <= 0 || b <= 0) return NaN;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) +
                      a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) {
    return bt * betaCF(a, b, x) / a;
  }
  return 1 - bt * betaCF(b, a, 1 - x) / b;
}

function betaCF(a, b, x) {
  const maxIter = 100;
  const eps = 1e-14;
  let c = 1, d = 1 - (a + b) * x / (a + 1);
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    h *= d * c;
    aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

export default ComprehensivePIEvaluation;
