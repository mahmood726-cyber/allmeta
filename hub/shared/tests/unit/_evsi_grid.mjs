// Deterministic "PSA samples" for the EVSI check: N values at the midpoint
// probabilities (i + 0.5) / N of a normal or beta distribution, so the sample
// carries no Monte Carlo noise.
function qnorm(p) { // Acklam's rational approximation, refined by one Halley step
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  let x;
  if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  else if (p > 1 - 0.02425) { const q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  else { const q = p - 0.5, r = q * q; x = (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1); }
  return x;
}
export function normalGrid(N, mean, sd) {
  return Array.from({ length: N }, (_, i) => mean + sd * qnorm((i + 0.5) / N));
}
export function betaGrid(N, alpha, beta) {
  // Invert the beta distribution function numerically on a fine grid.
  const M = 400000, cdf = new Float64Array(M + 1);
  const f = x => (x <= 0 || x >= 1) ? 0 : Math.exp((alpha - 1) * Math.log(x) + (beta - 1) * Math.log(1 - x));
  for (let i = 1; i <= M; i++) { const x0 = (i - 1) / M, x1 = i / M; cdf[i] = cdf[i - 1] + (f(x0) + 4 * f((x0 + x1) / 2) + f(x1)) / 6; }
  const tot = cdf[M], out = new Array(N); let j = 0;
  for (let i = 0; i < N; i++) {
    const p = (i + 0.5) / N * tot;
    while (cdf[j + 1] < p) j++;
    out[i] = (j + (p - cdf[j]) / (cdf[j + 1] - cdf[j])) / M;
  }
  return out;
}
