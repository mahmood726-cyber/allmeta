const SurvivalAnalysis = {



 kaplanMeier: (times, events) => {



 const data = times.map((t, i) => ({ time: t, event: events[i] }))

 .sort((a, b) => a.time - b.time);



 const n = data.length;

 const results = [];

 let atRisk = n;

 let survProb = 1;



 let i = 0;

 while (i < n) {

 const currentTime = data[i].time;

 let deaths = 0;

 let censored = 0;



 while (i < n && data[i].time === currentTime) {

 if (data[i].event === 1) deaths++;

 else censored++;

 i++;

 }



 if (deaths > 0) {

 survProb *= (atRisk - deaths) / atRisk;



 let varSum = 0;

 for (const r of results) {

 if (r.deaths > 0 && r.atRisk > r.deaths) {

 varSum += r.deaths / (r.atRisk * (r.atRisk - r.deaths));

 }

 }

 if (atRisk > deaths) {

 varSum += deaths / (atRisk * (atRisk - deaths));

 }

 const se = survProb <= 0 ? 0 : survProb * Math.sqrt(Math.max(0, varSum));



 results.push({

 time: currentTime,

 atRisk,

 deaths,

 censored,

 survival: survProb,

 se,

 ciLower: Math.max(0, survProb - getConfZ() *se),

 ciUpper: Math.min(1, survProb + getConfZ() *se)

 });

 }



 atRisk -= (deaths + censored);

 }



 results.unshift({

 time: 0, atRisk: n, deaths: 0, censored: 0,

 survival: 1, se: 0, ciLower: 1, ciUpper: 1

 });



 return results;

 },



 logRankTest: (times1, events1, times2, events2) => {



 const allTimes = [...new Set([...times1, ...times2])].sort((a, b) => a - b);



 let O1 = 0, E1 = 0, V = 0;

 let n1 = times1.length, n2 = times2.length;



 for (const t of allTimes) {



 const d1 = times1.filter((ti, i) => ti === t && events1[i] === 1).length;

 const d2 = times2.filter((ti, i) => ti === t && events2[i] === 1).length;

 const d = d1 + d2;



 if (d > 0 && (n1 + n2) > 1) {

 const n = n1 + n2;

 const e1 = d * n1 / n;



 O1 += d1;

 E1 += e1;

 V += d * n1 * n2 * (n - d) / (n * n * (n - 1));

 }



 n1 -= times1.filter((ti, i) => ti === t).length;

 n2 -= times2.filter((ti, i) => ti === t).length;

 }



 if (!Number.isFinite(V) || V <= 0) {

 return { chiSq: 0, p: 1, O1, E1, V: 0 };

 }



 const chiSq = Math.pow(O1 - E1, 2) / V;

 const p = AlmTail.pchisqUpper(chiSq, 1);



 return { chiSq, p, O1, E1, V };

 },



 coxPH: (times, events, covariates) => {
 // P60 fix: Efron handling of tied event times (R coxph default); Newton-Raphson with step halving.
 const n = times.length;
 const p = covariates[0].length;
 const order = times.map((t, i) => i).sort((a, b) => times[a] - times[b]);
 const zeros = () => new Array(p).fill(0);
 const zeros2 = () => Array.from({ length: p }, () => new Array(p).fill(0));
 // Covariates are centred at their means (as R's coxph does): the partial likelihood and beta are unchanged,
 // but uncentred x (e.g. 1e6 + x) made exp(eta) overflow and S2/s0 - (s1/s0)^2 cancel, so the fit returned NaN.
 const xbar = zeros();
 for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) xbar[a] += covariates[i][a] / n;
 covariates = covariates.map(x => x.map((v, a) => v - xbar[a]));
 const evalAt = (beta) => {
 const eta = covariates.map(x => x.reduce((sum, xi, j) => sum + xi * beta[j], 0));
 const r = eta.map(e => Math.exp(e));
 let loglik = 0;
 const U = zeros(), I = zeros2();
 let S0 = 0; const S1 = zeros(), S2 = zeros2();
 let idx = n - 1;
 while (idx >= 0) {
 const tcur = times[order[idx]];
 let A0 = 0, dcount = 0, etaSum = 0;
 const A1 = zeros(), A2 = zeros2(), xSum = zeros();
 let j = idx;
 while (j >= 0 && times[order[j]] === tcur) {
 const i = order[j], ri = r[i], xi = covariates[i];
 S0 += ri;
 for (let a = 0; a < p; a++) { S1[a] += xi[a] * ri; for (let b = 0; b < p; b++) S2[a][b] += xi[a] * xi[b] * ri; }
 if (events[i] === 1) {
 dcount++; A0 += ri; etaSum += eta[i];
 for (let a = 0; a < p; a++) { A1[a] += xi[a] * ri; xSum[a] += xi[a]; for (let b = 0; b < p; b++) A2[a][b] += xi[a] * xi[b] * ri; }
 }
 j--;
 }
 if (dcount > 0) {
 loglik += etaSum;
 for (let a = 0; a < p; a++) U[a] += xSum[a];
 for (let l = 0; l < dcount; l++) {
 const f = l / dcount;
 const s0 = S0 - f * A0;
 const s1 = S1.map((v, a) => v - f * A1[a]);
 loglik -= Math.log(s0);
 for (let a = 0; a < p; a++) {
 U[a] -= s1[a] / s0;
 for (let b = 0; b < p; b++) I[a][b] += (S2[a][b] - f * A2[a][b]) / s0 - s1[a] * s1[b] / (s0 * s0);
 }
 }
 }
 idx = j;
 }
 return { loglik, U, I };
 };
 const solve = (I, U) => (p === 1 ? [U[0] / I[0][0]] : MatrixUtils.multiply(MatrixUtils.inverse(I), U));
 let beta = zeros();
 let cur = evalAt(beta);
 for (let iter = 0; iter < 100; iter++) {
 let delta = solve(cur.I, cur.U);
 // singular information (e.g. a constant covariate): no estimate exists (R coxph: NA); never report the start value
 if (!delta.every(Number.isFinite)) { beta = beta.map(() => NaN); break; }
 let next = evalAt(beta.map((b, j) => b + delta[j]));
 let halvings = 0;
 // A decrease within rounding of the log likelihood (summed over n terms) is not a decrease: an absolute 1e-12
 // made the final Newton step of a converged fit halve to nothing and stop ~1e-7 short of the optimum.
 const slack = 1e-10 * Math.max(1, Math.abs(cur.loglik));
 while (!(next.loglik >= cur.loglik - slack) && halvings < 30) {
 delta = delta.map(v => v / 2); halvings++;
 next = evalAt(beta.map((b, j) => b + delta[j]));
 }
 if (!Number.isFinite(next.loglik)) break; // never accept a non-finite iterate (a finite non-increase is rounding near the optimum)
 beta = beta.map((b, j) => b + delta[j]);
 cur = next;
 if (Math.max(...delta.map(Math.abs)) < 1e-12) break;
 }
 const vcov = !beta.every(Number.isFinite) ? zeros2().map(r => r.map(() => NaN))
 : (p === 1 ? [[1 / cur.I[0][0]]] : MatrixUtils.inverse(cur.I));
 const se = vcov.map((row, i) => Math.sqrt(row[i]));
 const hr = beta.map(b => Math.exp(b));
 const z = beta.map((b, i) => b / se[i]);
 const pvals = z.map(zv => 2 * AlmTail.pnormUpper(Math.abs(zv)));
 return { beta, se, hr, z, pvals, vcov };
 }

 };



// Compatibility shim for advanced modules that call Statistics.coxRegression().
// Delegates to SurvivalAnalysis.coxPH and returns a stable summary object.
const Statistics = {

 coxRegression: (data, timeVar, eventVar, treatmentVar) => {

 const rows = (data || []).filter(d =>
 d &&
 Number.isFinite(Number(d[timeVar])) &&
 Number.isFinite(Number(d[eventVar]))
 );

 const refuse = reason => ({ error: 'Not computed: Cox regression ' + reason });
 if (rows.length < 2) return refuse('needs at least two observations.');

 const times = rows.map(d => Number(d[timeVar]));
 const events = rows.map(d => Number(d[eventVar]) > 0 ? 1 : 0);
 const covariates = rows.map(d => {
 const raw = d[treatmentVar];
 const asNum = Number(raw);
 if (Number.isFinite(asNum)) return [asNum > 0 ? 1 : 0];
 if (typeof raw === 'string') {
 const s = raw.toLowerCase();
 return [(s === 'treatment' || s === 'treated' || s === '1' || s === 'yes' || s === 'true') ? 1 : 0];
 }
 return [0];
 });

 try {
 const fit = SurvivalAnalysis.coxPH(times, events, covariates);
 const beta = fit.beta && fit.beta[0];
 const se = fit.se && fit.se[0];
 if (!Number.isFinite(beta) || !Number.isFinite(se) || se <= 0) return refuse('has no identifiable finite estimate.');
 const hr = Math.exp(beta);
 const lower = Math.exp(beta - getConfZ() * se);
 const upper = Math.exp(beta + getConfZ() * se);
 const p = 2 * AlmTail.pnormUpper(Math.abs(beta / se));
 return {
 effect: beta,
 beta: beta,
 hr: hr,
 se: se,
 lower: lower,
 upper: upper,
 ci: [lower, upper],
 p: p,
 aic: 0
 };
 } catch (e) {
 return refuse('failed: ' + e.message);
 }
 }

};


 const MatrixUtils = {

 inverse: (matrix) => {

 const n = matrix.length;

 const augmented = matrix.map((row, i) => [...row, ...Array(n).fill(0).map((_, j) => i === j ? 1 : 0)]);



 for (let i = 0; i < n; i++) {

 let maxRow = i;

 for (let k = i + 1; k < n; k++) {

 if (Math.abs(augmented[k][i]) > Math.abs(augmented[maxRow][i])) {

 maxRow = k;

 }

 }

 [augmented[i], augmented[maxRow]] = [augmented[maxRow], augmented[i]];



 const pivot = augmented[i][i];

 for (let j = 0; j < 2 * n; j++) {

 augmented[i][j] /= pivot;

 }



 for (let k = 0; k < n; k++) {

 if (k !== i) {

 const factor = augmented[k][i];

 for (let j = 0; j < 2 * n; j++) {

 augmented[k][j] -= factor * augmented[i][j];

 }

 }

 }

 }



 return augmented.map(row => row.slice(n));

 },



 multiply: (matrix, vector) => {

 return matrix.map(row => row.reduce((sum, val, i) => sum + val * vector[i], 0));

 }

 };



 // =============================================================================

 // BAYESIAN MCMC ENGINE

 // =============================================================================

 // Current: Pure JavaScript Metropolis-Hastings implementation

 //

 // FUTURE ENHANCEMENT: WebAssembly (WASM) Acceleration

 // - Compile core MCMC loops to WASM for 10-50x speedup

 // - Enable larger datasets (>100,000 iterations) in browser

 // - Potential libraries: emscripten-compiled Stan, wasm-stats

 // - Target: Sub-second MCMC for standard meta-analysis

 //

 // References:

 // - WebAssembly: https://webassembly.org/

 // - Gelman A et al. Bayesian Data Analysis, 3rd ed. 2013

 // =============================================================================



 // Seeded PRNG (xoshiro128** algorithm) for reproducible MCMC

 
