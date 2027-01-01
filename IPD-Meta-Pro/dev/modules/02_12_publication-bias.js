const PublicationBias = {

 // Egger\'s regression test

 eggerTest: (effects, se) => {

 const n = effects.length;

 const precision = se.map(s => 1 / s);

 const standardized = effects.map((e, i) => e / se[i]);



 const reg = Stats.linearRegression(precision, standardized);
 if (reg.error) return { error: reg.error, intercept: NaN, se: NaN, t: NaN, p: NaN };

 const t = reg.intercept / reg.seIntercept;

 const p = 2 * AlmTail.ptUpper(Math.abs(t), n - 2);



 return { intercept: reg.intercept, se: reg.seIntercept, t, p };

 },



 // Begg\'s rank correlation

 beggTest: (effects, variances) => {
 const n = effects.length;
 const refuse = () => ({ error: 'Not computed: Begg rank correlation is undefined for these effects or variances.', tau: NaN, z: NaN, p: NaN });
 if (n < 2 || variances.length !== n || !effects.every(Number.isFinite) ||
 !variances.every(v => Number.isFinite(v) && v > 0)) return refuse();
 const weights = variances.map(v => 1 / v);
 const meanVariance = 1 / weights.reduce((a, b) => a + b, 0);
 const pooled = Stats.weightedMean(effects, weights);
 const standardized = effects.map((e, i) => (e - pooled) / Math.sqrt(variances[i] - meanVariance));
 if (!standardized.every(Number.isFinite)) return refuse();
 let score = 0;
 for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
 score += Math.sign(standardized[i] - standardized[j]) * Math.sign(variances[i] - variances[j]);
 }
 // Kendall tau-b and tie-corrected asymptotic variance, as R cor.test(exact=FALSE).
 const ties = values => {
 const counts = new Map();
 values.forEach(v => counts.set(v, (counts.get(v) || 0) + 1));
 return [...counts.values()].reduce((a, t) => [a[0] + t*(t-1), a[1] + t*(t-1)*(2*t+5), a[2] + t*(t-1)*(t-2)], [0,0,0]);
 };
 const tx = ties(standardized), ty = ties(variances), pairs2 = n*(n-1);
 const denom = Math.sqrt((pairs2-tx[0])*(pairs2-ty[0])) / 2;
 if (!(denom > 0)) return refuse();
 const variance = (pairs2*(2*n+5)-tx[1]-ty[1])/18 + tx[0]*ty[0]/(2*pairs2)
 + (n > 2 ? tx[2]*ty[2]/(9*pairs2*(n-2)) : 0);
 if (!(variance > 0)) return refuse();
 const tau = score / denom, z = score / Math.sqrt(variance);
 const p = 2 * AlmTail.pnormUpper(Math.abs(z));
 return { tau, z, p };
 },



 trimAndFill: (effects, variances, side = 'auto') => {

 // Duval & Tweedie, L0 estimator, as metafor trimfill(rma(..., method = "DL")). side = where studies are missing;
 // 'auto' takes it from the sign of the regression of effect on its standard error.
 const n = effects.length;

 const fe = MetaAnalysis.fixedEffect(effects, variances);
 // metafor trimfill stops at k = 1 ("Stopped because k = 1") whatever the side
 if (n < 2) return { error: 'Not computed: trim-and-fill needs at least 2 trials (metafor trimfill stops at k = 1).', reason: 'too-few', needs: 2, side: null };

 if (side === 'auto') {
 // the side comes from the sign of the slope on sei. When there is no slope (every trial has the same standard
 // error, or the regression is not computed) metafor's trimfill stops (beta[2] is NA: "missing value where TRUE/FALSE
 // needed"); an error is not a slope, and reading .slope from it (undefined < 0 is false) chose 'left' silently.
 const mr = MetaAnalysis.metaRegression(effects, variances, variances.map(Math.sqrt), 'DL');
 if (!mr || mr.error || !Number.isFinite(mr.slope)) {
  // reason: 'too-few' (the regression needs 3 trials), 'equal-se' (no slope), or 'no-regression' (not computed)
  // the side regression is metafor's rma(yi, vi, mods = ~ sei, method = "DL"): it needs k >= 3 (one more than its 2
  // coefficients); at k = 2 metafor stops too, while an explicit side still runs (below)
  const reason = n < 3 ? 'too-few' : (mr && /same value/.test(String(mr.error)) ? 'equal-se' : 'no-regression');
  const why = { 'too-few': 'there are too few trials (' + n + ') for the regression on the standard error, which needs 3',
   'equal-se': 'every trial has the same standard error', 'no-regression': 'the regression on the standard error was not computed' }[reason];
  return { error: 'Not computed: trim-and-fill cannot choose the side of the missing studies, because ' + why +
   ' (metafor trimfill stops here too). Choose the side explicitly.', reason, needs: reason === 'too-few' ? 3 : undefined, side: null };
 }
 side = mr.slope < 0 ? 'right' : 'left';
 }

 const sign = side === 'right' ? -1 : 1;
 const sorted = effects.map((e, i) => ({ e: sign * e, v: variances[i] })).sort((a, b) => a.e - b.e);
 // the L0 iteration runs from k = 2 when the side is given (metafor: trimfill(rma(c(0,1), c(.1,.2), method="DL"),
 // side="left") gives k0 1, 0, se 0.5176206); it was skipped below k = 3
 let k0 = 0, centre = 0, settled = false;
 for (let iter = 0, last = -1; !settled && iter < 100; iter++) {
 last = k0;
 const kept = sorted.slice(0, n - k0);
 centre = MetaAnalysis.randomEffectsDL(kept.map(s => s.e), kept.map(s => s.v)).pooled;
 const byDistance = sorted.map(s => s.e - centre).sort((a, b) => Math.abs(a) - Math.abs(b));
 const Sr = byDistance.reduce((sum, d, i) => sum + (d > 0 ? i + 1 : 0), 0);
 k0 = Math.min(n - 1, Math.max(0, Math.round((4 * Sr - n * (n + 1)) / (2 * n - 1))));
 settled = k0 === last;
 }
 // k0 can alternate (1, 2, 1, 2, ...); metafor's trimfill then stops ("did not converge" after maxiter 100). The last
 // iterate is not an estimate, so none is returned.
 if (!settled) return { error: 'Trim-and-fill did not converge (the number of missing studies alternates between iterations); no adjusted estimate.', reason: 'no-convergence', side };

 const imputed = sorted.slice(n - k0).map(s => ({ effect: sign * (2 * centre - s.e), variance: s.v }));



 const allEffects = [...effects, ...imputed.map(i => i.effect)];

 const allVariances = [...variances, ...imputed.map(i => i.variance)];

 const adjusted = MetaAnalysis.randomEffectsDL(allEffects, allVariances);



 return {

 k0,

 imputedStudies: imputed,

 original: fe,

 adjusted,

 side

 };

 }

 };



 function parseCSV(text) {
 // IPD-CSV fix: this second copy split rows with the same /("([^"]|"")*"|[^,]*)/g regex as parseDelimited (an empty
 // match after every field); it now uses the one reader.
 return parseDelimited(text, ',');
 }



function detectVariableTypes(data, headers) {

 return headers.map(h => {

 const values = data.map(row => row[h]).filter(v => v !== '' && v !== null && v !== undefined);

 const numericCount = values.filter(v => typeof v === 'number' || !isNaN(parseFloat(v))).length;

 const uniqueValues = new Set(values);



 if (numericCount / values.length > 0.9 && uniqueValues.size > 10) {

 return { name: h, type: 'numeric', unique: uniqueValues.size };

 } else {

 return { name: h, type: 'categorical', unique: uniqueValues.size, categories: [...uniqueValues] };

 }

 });

 }



 // Shared plot margin presets — avoids 39 duplicated margin definitions

 