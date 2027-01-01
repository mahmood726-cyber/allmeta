const Stats = {



 normalPDF: (x, mean = 0, sd = 1) => {

 const z = (x - mean) / sd;

 return Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI));

 },



 normalCDF: (x, mean = 0, sd = 1) => {
 // P60 fix: Phi(z) = 1 - Q(1/2, z^2/2)/2 for z >= 0 (Q = regularised upper incomplete gamma),
 // evaluated by series / continued fraction to double precision.
 const z = (x - mean) / sd;
 if (Number.isNaN(z)) return NaN;
 if (!Number.isFinite(z)) return z > 0 ? 1 : 0;
 const h = 0.5 * z * z;
 if (h === Infinity) return z > 0 ? 1 : 0; // z * z overflows for finite |z| > ~1.3e154 (R: pnorm(1e155) = 1)
 const a = 0.5, LG = 0.5723649429247001; // log Gamma(1/2) = log(sqrt(pi))
 let q;
 if (h === 0) {
 q = 1;
 } else if (h < 1.5) {
 let ap = a, del = 1 / a, sum = del;
 for (let i = 0; i < 500; i++) { ap += 1; del *= h / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-17) break; }
 q = 1 - sum * Math.exp(-h + a * Math.log(h) - LG);
 } else {
 const FPMIN = 1e-300;
 let bb = h + 1 - a, c = 1 / FPMIN, d = 1 / bb, f = d;
 for (let i = 1; i < 500; i++) {
 const an = -i * (i - a); bb += 2;
 d = an * d + bb; if (Math.abs(d) < FPMIN) d = FPMIN;
 c = bb + an / c; if (Math.abs(c) < FPMIN) c = FPMIN;
 d = 1 / d; const del = d * c; f *= del;
 if (Math.abs(del - 1) < 1e-16) break;
 }
 q = Math.exp(-h + a * Math.log(h) - LG) * f;
 }
 return z >= 0 ? 1 - 0.5 * q : 0.5 * q;
 },



 normalQuantile: (p, mean = 0, sd = 1) => {
 // P60 fix: Acklam's rational approximation (relative error ~1e-9) refined by Halley steps.
 if (!(p > 0)) return p === 0 ? -Infinity : NaN;
 if (!(p < 1)) return p === 1 ? Infinity : NaN;
 let x = Stats._normalQuantileAcklam(p);
 for (let it = 0; it < 2; it++) {
 const e = Stats.normalCDF(x) - p;
 const u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
 x = x - u / (1 + x * u / 2);
 }
 return mean + sd * x;
 },
 _normalQuantileAcklam: (p, mean = 0, sd = 1) => {



 if (p <= 0) return -Infinity;

 if (p >= 1) return Infinity;

 if (p === 0.5) return mean;



 const a = [

 -3.969683028665376e+01, 2.209460984245205e+02,

 -2.759285104469687e+02, 1.383577518672690e+02,

 -3.066479806614716e+01, 2.506628277459239e+00

 ];

 const b = [

 -5.447609879822406e+01, 1.615858368580409e+02,

 -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01

 ];

 const c = [

 -7.784894002430293e-03, -3.223964580411365e-01,

 -2.400758277161838e+00, -2.549732539343734e+00,

 4.374664141464968e+00, 2.938163982698783e+00

 ];

 const d = [

 7.784695709041462e-03, 3.224671290700398e-01,

 2.445134137142996e+00, 3.754408661907416e+00

 ];



 const pLow = 0.02425;

 const pHigh = 1 - pLow;

 let q, r;



 if (p < pLow) {

 q = Math.sqrt(-2 * Math.log(p));

 return mean + sd * (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) /

 ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1);

 } else if (p <= pHigh) {

 q = p - 0.5;

 r = q * q;

 return mean + sd * (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q /

 (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);

 } else {

 q = Math.sqrt(-2 * Math.log(1 - p));

 return mean + sd * -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) /

 ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1);

 }

 },



 chiSquareCDF: (x, df) => {

 if (x <= 0) return 0;

 return Stats.gammaCDF(x / 2, df / 2);

 },



 chiSquareQuantile: (p, df) => {



 if (p <= 0) return 0;

 if (p >= 1) return Infinity;



 let x = df;

 for (let i = 0; i < 100; i++) {

 const fx = Stats.chiSquareCDF(x, df) - p;

 const fpx = Stats.chiSquarePDF(x, df);

 if (Math.abs(fx) < 1e-10 || fpx === 0) break;

 x = Math.max(0.001, x - fx / fpx);

 }

 return x;

 },



 chiSquarePDF: (x, df) => {

 if (x <= 0) return 0;

 const k = df / 2;

 return Math.pow(x, k - 1) * Math.exp(-x / 2) / (Math.pow(2, k) * Stats.gamma(k));

 },



 gamma: (z) => {

 const g = 7;

 const c = [

 0.99999999999980993, 676.5203681218851, -1259.1392167224028,

 771.32342877765313, -176.61502916214059, 12.507343278686905,

 -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7

 ];



 if (z < 0.5) {

 return Math.PI / (Math.sin(Math.PI * z) * Stats.gamma(1 - z));

 }



 z -= 1;

 let x = c[0];

 for (let i = 1; i < g + 2; i++) {

 x += c[i] / (z + i);

 }

 const t = z + g + 0.5;

 return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;

 },



 gammaCDF: (x, a) => {



 if (x <= 0) return 0;

 if (x > 1000) return 1;



 const EPSILON = 1e-12;

 let sum = 0;

 let term = 1 / a;

 sum = term;



 for (let n = 1; n < 1000; n++) {

 term *= x / (a + n);

 sum += term;

 if (Math.abs(term) < EPSILON) break;

 }



 return Math.exp(-x + a * Math.log(x) - Math.log(Stats.gamma(a))) * sum;

 },



 tCDF: (t, df) => {
 // IPD-Follow fix: was 1 - I_{df/(df+t^2)}(df/2, 1/2) / 2 for every t, i.e. P(T <= |t|) (tCDF(-2, 5) = 0.949,
 // R pt 0.0510). Now MathUtils.tCDF (P(T <= t) from the AlmTail upper tail, both signs).
 return MathUtils.tCDF(t, df);
 },



 tQuantile: (p, df) => {
 // IPD-Quant fix: was a separate Hill (1970) start + 50 unbracketed Newton steps, which returned the wrong
 // sign next to the median at df = 1000 (Stats.tQuantile(0.5 + 1e-8, 1000) = -5.4e-8, R qt +2.5e-8), NaN for
 // df = 0.5 and df = Infinity, and up to ~1e-9 relative off at df = 1e6. Now the single corrected
 // implementation (MathUtils.tQuantile: bracketed Newton on AlmTail's upper tail), as EnhancedPredictionInterval.
 return MathUtils.tQuantile(p, df);
 },



 betaCDF: (x, a, b) => {

 if (x <= 0) return 0;

 if (x >= 1) return 1;



 const bt = Math.exp(

 Stats.logGamma(a + b) - Stats.logGamma(a) - Stats.logGamma(b) +

 a * Math.log(x) + b * Math.log(1 - x)

 );



 if (x < (a + 1) / (a + b + 2)) {

 return bt * Stats.betaCF(x, a, b) / a;

 } else {

 return 1 - bt * Stats.betaCF(1 - x, b, a) / b;

 }

 },



 betaCF: (x, a, b) => {

 const EPSILON = 1e-15; // P60 fix (was 1e-10)

 const MAX_ITER = 1000;



 let qab = a + b;

 let qap = a + 1;

 let qam = a - 1;

 let c = 1;

 let d = 1 - qab * x / qap;

 if (Math.abs(d) < EPSILON) d = EPSILON;

 d = 1 / d;

 let h = d;



 for (let m = 1; m <= MAX_ITER; m++) {

 let m2 = 2 * m;

 let aa = m * (b - m) * x / ((qam + m2) * (a + m2));

 d = 1 + aa * d;

 if (Math.abs(d) < EPSILON) d = EPSILON;

 c = 1 + aa / c;

 if (Math.abs(c) < EPSILON) c = EPSILON;

 d = 1 / d;

 h *= d * c;



 aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));

 d = 1 + aa * d;

 if (Math.abs(d) < EPSILON) d = EPSILON;

 c = 1 + aa / c;

 if (Math.abs(c) < EPSILON) c = EPSILON;

 d = 1 / d;

 const del = d * c;

 h *= del;



 if (Math.abs(del - 1) < EPSILON) break;

 }



 return h;

 },



 logGamma: (x) => {
 // P60 fix: Lanczos (g = 7, n = 9), relative error ~1e-15 (was gammln, ~2e-10), with reflection for x < 0.5.
 if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - Stats.logGamma(1 - x);
 const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
 -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
 const z = x - 1;
 let a = c[0];
 for (let i = 1; i < 9; i++) a += c[i] / (z + i);
 const tt = z + 7.5;
 return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(tt) - tt + Math.log(a);
 },



 mean: (arr) => arr.reduce((a, b) => a + b, 0) / arr.length,



variance: (arr, ddof = 0) => {

if (!Array.isArray(arr) || arr.length === 0) return NaN;

const divisor = arr.length - ddof;

if (divisor <= 0) return NaN;

const m = Stats.mean(arr);

return arr.reduce((acc, val) => acc + Math.pow(val - m, 2), 0) / divisor;

},



sd: (arr, ddof = 0) => Math.sqrt(Stats.variance(arr, ddof)),



 median: (arr) => {

 const sorted = [...arr].sort((a, b) => a - b);

 const mid = Math.floor(sorted.length / 2);

 return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

 },



 quantile: (arr, p) => {

 const sorted = [...arr].sort((a, b) => a - b);

 const pos = (sorted.length - 1) * p;

 const base = Math.floor(pos);

 const rest = pos - base;

 if (sorted[base + 1] !== undefined) {

 return sorted[base] + rest * (sorted[base + 1] - sorted[base]);

 }

 return sorted[base];

 },



 weightedMean: (values, weights) => {

 let sum = 0, weightSum = 0;

 for (let i = 0; i < values.length; i++) {

 sum += values[i] * weights[i];

 weightSum += weights[i];

 }

 return sum / weightSum;

 },



 linearRegression: (x, y, weights = null) => {
 const n = x.length;
 const w = weights || new Array(n).fill(1);
 const refuse = () => ({ error: 'Not computed: regression needs at least three finite observations and a varying predictor.',
 slope: NaN, intercept: NaN, seSlope: NaN, seIntercept: NaN, rSquared: NaN, mse: NaN });
 if (n < 3 || y.length !== n || w.length !== n ||
 !x.every(Number.isFinite) || !y.every(Number.isFinite) || !w.every(v => Number.isFinite(v) && v > 0)) return refuse();
 const sumW = w.reduce((a, b) => a + b, 0);
 const xMean = Stats.weightedMean(x, w), yMean = Stats.weightedMean(y, w);
 let sxx = 0, sxy = 0;
 for (let i = 0; i < n; i++) {
 const dx = x[i] - xMean;
 sxx += w[i] * dx * dx;
 sxy += w[i] * dx * (y[i] - yMean);
 }
 if (!(sxx > 0) || !Number.isFinite(sxx)) return refuse();
 const slope = sxy / sxx;
 const intercept = yMean - slope * xMean;
 let ssRes = 0, ssTot = 0;
 for (let i = 0; i < n; i++) {
 const dy = y[i] - yMean;
 ssRes += w[i] * Math.pow(dy - slope * (x[i] - xMean), 2);
 ssTot += w[i] * dy * dy;
 }
 const rSquared = 1 - ssRes / ssTot;
 const mse = ssRes / (n - 2);
 const seSlope = Math.sqrt(mse / sxx);
 const seIntercept = Math.sqrt(mse * (1 / sumW + xMean * xMean / sxx));
 return { slope, intercept, rSquared, seSlope, seIntercept, mse };

 }

 };



 // Confidence level z-value: uses APP.config.confLevel (default 0.95 → z=1.96)

 // Call getConfZ() instead of hardcoding 1.96 so CIs respect user's chosen level

 