function ipdNormalizeArmToken(value) {

 if (value == null) return '';

 if (typeof value === 'number' && Number.isFinite(value)) return String(value);

 if (typeof value === 'boolean') return value ? 'true' : 'false';

 return String(value).trim().toLowerCase();

}



function ipdResolveBinaryArmMapping(rows, treatmentVar) {

 const seen = new Map();

 rows.forEach(row => {

 const token = ipdNormalizeArmToken(row && row[treatmentVar]);

 if (!token) return;

 if (!seen.has(token)) {

 seen.set(token, row[treatmentVar]);

 }

 });

 const tokens = [...seen.keys()];

 if (tokens.length !== 2) {

 return {

 error: 'Binary analyses require exactly 2 treatment groups in `' + treatmentVar + '`, found ' + tokens.length + '.'

 };

 }

 const controlHints = new Set([

 '0', 'false', 'control', 'placebo', 'comparator', 'reference', 'standard care',

 'standard', 'usual care', 'uc', 'soc', 'sham', 'vehicle', 'none', 'no'

 ]);

 const treatmentHints = new Set([

 // '1' alone says nothing: with 2 as the other arm it is as often the control. 0 and 1 together are handled below.
 'true', 'treatment', 'intervention', 'active', 'experimental', 'exposed',

 'yes', 'drug', 'therapy'

 ]);

 const scores = tokens.map(token => ({

 token,

 raw: seen.get(token),

 control: controlHints.has(token) ? 2 : 0,

 treatment: treatmentHints.has(token) ? 2 : 0

 }));

 if (tokens.includes('0') && tokens.includes('1')) {

 scores.find(item => item.token === '0').control += 4;

 scores.find(item => item.token === '1').treatment += 4;

 }

 if (tokens.includes('false') && tokens.includes('true')) {

 scores.find(item => item.token === 'false').control += 4;

 scores.find(item => item.token === 'true').treatment += 4;

 }

 scores.forEach(item => {

 if (!Number.isNaN(Number(item.token))) {

 item.numeric = Number(item.token);

 }

 });

 const ranked = scores.slice().sort((a, b) => {

 const delta = (b.control - b.treatment) - (a.control - a.treatment);

 if (delta !== 0) return delta;

 if (Number.isFinite(a.numeric) && Number.isFinite(b.numeric)) return a.numeric - b.numeric;

 return a.token.localeCompare(b.token);

 });

 const control = ranked[0];

 const treatment = ranked[1];

 const ambiguous =

 ((control.control - control.treatment) === 0 && (treatment.treatment - treatment.control) === 0) &&

 !(tokens.includes('0') && tokens.includes('1')) &&

 !(tokens.includes('false') && tokens.includes('true'));

 if (ambiguous) {

 return {

 error: 'Treatment coding in `' + treatmentVar + '` is ambiguous (`' + tokens.join('`, `') + '`). Map arms to recognizable treatment/control labels before running analysis (for example 0 = control, 1 = treatment).'

 };

 }

 return {

 controlToken: control.token,

 controlValue: control.raw,

 controlLabel: String(control.raw),

 treatmentToken: treatment.token,

 treatmentValue: treatment.raw,

 treatmentLabel: String(treatment.raw)

 };

}



function ipdSplitBinaryArms(rows, treatmentVar, armMapping) {

 const treat1 = [];

 const treat0 = [];

 rows.forEach(row => {

 const token = ipdNormalizeArmToken(row && row[treatmentVar]);

 if (token === armMapping.treatmentToken) {

 treat1.push(row);

 } else if (token === armMapping.controlToken) {

 treat0.push(row);

 }

 });

 return { treat1, treat0 };
}
// IPD-Left: per-study arm outcomes from the MAPPED columns (config.studyVar / treatmentVar / eventVar, with the old
// hard-coded names as fallbacks) and the same arm mapping as runAnalysis. Power Monitor and Federated Analysis read
// d.study / d.outcome / d.treatment directly, so on the page's own examples (study_id, treatment, event) every row
// fell into one "undefined" study with no arms and they printed NaN.
function ipdArmOutcomes(rows, config) {
 config = config || {};
 rows = Array.isArray(rows) ? rows : [];
 const r0 = rows[0] || {};
 // IPD-Fix3 (rrev60 F4): a control that exists on the page and is explicitly empty (ipdFormAnalysisConfig records it
 // in emptyControls) is authoritative: refuse rather than fall back to a column named outcome / y / study / treatment.
 const roles = { studyVar: 'study', treatmentVar: 'treatment', eventVar: 'outcome' };
 const empty = Object.keys(roles).filter(k => Array.isArray(config.emptyControls) && config.emptyControls.includes(k) && !config[k]);
 if (empty.length) return { error: 'No ' + empty.map(k => roles[k]).join(' / ') + ' variable is selected (Data tab, variable mapping); select it to run this analysis.', studies: [] };
 const sv = config.studyVar || ('study' in r0 ? 'study' : 'study_id');
 const tv = config.treatmentVar || ('treatment' in r0 ? 'treatment' : ('trt' in r0 ? 'trt' : 'arm'));
 const ov = config.eventVar || ('outcome' in r0 ? 'outcome' : ('y' in r0 ? 'y' : 'effect'));
 const map = ipdResolveBinaryArmMapping(rows, tv);
 if (map.error) return { error: map.error, studies: [] };
 const ids = [...new Set(rows.map(d => d[sv]))];
 const num = a => a.map(d => Number(d[ov])).filter(Number.isFinite);
 const studies = ids.map(id => {
  const sd = rows.filter(d => d[sv] === id);
  const g = ipdSplitBinaryArms(sd, tv, map);
  return { study: id, n: sd.length, y1: num(g.treat1), y0: num(g.treat0) };
 });
 return { studies, studyVar: sv, treatmentVar: tv, outcomeVar: ov };
}
// IPD-Fix3 (agy #569 finding 2): the mapped study / treatment / outcome controls that are present and explicitly
// empty, as words for a refusal ('outcome / treatment'), or '' when none is.
function ipdEmptyControlRoles(cfg) {
 const roles = [['studyVar', 'study'], ['treatmentVar', 'treatment'], ['eventVar', 'outcome']];
 const e = (cfg && Array.isArray(cfg.emptyControls)) ? cfg.emptyControls : [];
 return roles.filter(r => e.includes(r[0]) && !cfg[r[0]]).map(r => r[1]).join(' / ');
}
// IPD-Modal: the analysis configuration as the form shows it (runAnalysis reads the same fields), so a surface
// opened before Run Analysis still analyses the outcome type and variables the page is configured for.
function ipdFormAnalysisConfig() {
 const cfg = Object.assign({}, (typeof APP !== 'undefined' && APP.config) || {});
 const val = (id) => { const el = typeof document !== 'undefined' && document.getElementById ? document.getElementById(id) : null; const v = el && el.value; return (typeof v === 'string' && v) ? v : null; };
 // IPD-Fed (agy #552 finding 2): a variable control that exists on the page is authoritative, also when it is
 // explicitly empty; APP.config (a previous Run Analysis, possibly on other data) is used only without the control.
 const has = (id) => !!(typeof document !== 'undefined' && document.getElementById && document.getElementById(id));
 const pick = (id, prev) => has(id) ? val(id) : prev;
 // IPD-Fix3 (rrev60 F4): which mapped controls are present and explicitly empty, so that callers do not fall back
 cfg.emptyControls = [['varStudy', 'studyVar'], ['varTreatment', 'treatmentVar'], ['varTime', 'timeVar'], ['varEvent', 'eventVar']].filter(p => has(p[0]) && !val(p[0])).map(p => p[1]);
 cfg.studyVar = pick('varStudy', cfg.studyVar);
 cfg.treatmentVar = pick('varTreatment', cfg.treatmentVar);
 cfg.timeVar = pick('varTime', cfg.timeVar);
 cfg.eventVar = pick('varEvent', cfg.eventVar);
 cfg.outcomeType = val('outcomeType') || cfg.outcomeType;
 return cfg;
}
// IPD-Modal: a number for display, or "not estimable" when it is missing or not finite.
function ipdNum(x, digits) {
 return (typeof x === 'number' && Number.isFinite(x)) ? x.toFixed(digits) : 'not estimable';
}
// IPD-Fed: a number with its unit, or "not estimable" without the unit (agy #552 finding 3: "not estimable%").
function ipdNumUnit(x, digits, prefix, suffix) {
 return (typeof x === 'number' && Number.isFinite(x)) ? (prefix || '') + x.toFixed(digits) + (suffix || '') : 'not estimable';
}
// IPD-Modal: P(X >= x) for X ~ Binomial(n, p), summed exactly on the log scale (the page's jStat shim has no binomial).
function ipdBinomUpper(x, n, p) {
 if (x <= 0) return 1;
 if (x > n) return 0;
 if (p <= 0) return 0;
 if (p >= 1) return 1;
 let lt = 0;
 for (let i = 1; i <= x; i++) lt += Math.log((n - i + 1) / i);
 lt += x * Math.log(p) + (n - x) * Math.log(1 - p);
 const step = Math.log(p / (1 - p));
 let sum = 0;
 for (let i = x; i <= n; i++) {
  sum += Math.exp(lt);
  lt += Math.log((n - i) / (i + 1)) + step;
 }
 return Math.min(1, sum);
}
// A heterogeneity number for display: the value, or "not estimable (k = 1)" when it is not finite (fewer than 2 studies).
function ipdHetText(x, digits, k, suffix) {
 return Number.isFinite(x) ? x.toFixed(digits) + (suffix || '') : 'not estimable (k = ' + k + ')';
}



// IPD-Modal: the per-study two-stage estimate (moved verbatim out of runAnalysis so that other surfaces, e.g. the
// Power Monitor, analyse the configured outcome on the same scale: Cox log HR, log OR, mean difference).
function ipdStudyEstimate(studyData, cfg, armMapping) {
 const armGroups = ipdSplitBinaryArms(studyData, cfg.treatmentVar, armMapping);

 const treat1 = armGroups.treat1;

 const treat0 = armGroups.treat0;



 let effect, variance, se, est_fallback = null;



 if (cfg.outcomeType === 'survival') {



 const times = studyData.map(d => d[cfg.timeVar]);

 const events = studyData.map(d => d[cfg.eventVar]);

 const treatment = studyData.map(d => [ipdNormalizeArmToken(d[cfg.treatmentVar]) === armMapping.treatmentToken ? 1 : 0]);



 try {

 const cox = SurvivalAnalysis.coxPH(times, events, treatment);

 effect = cox.beta[0];

 se = cox.se[0];

 variance = se * se;

 } catch (e) {



 const lr = SurvivalAnalysis.logRankTest(

 treat1.map(d => d[cfg.timeVar]),

 treat1.map(d => d[cfg.eventVar]),

 treat0.map(d => d[cfg.timeVar]),

 treat0.map(d => d[cfg.eventVar])

 );

 effect = (lr.O1 - lr.E1) / lr.V;

 variance = 1 / lr.V;

 se = Math.sqrt(variance);

 est_fallback = 'log-rank';

 }

 } else if (cfg.outcomeType === 'binary') {

 const a = treat1.filter(d => d[cfg.eventVar] === 1).length;

 const b = treat1.length - a;

 const c = treat0.filter(d => d[cfg.eventVar] === 1).length;

 const d = treat0.length - c;



 // P60 fix: 0.5 is added to the four cells only when a cell is zero (metafor escalc default)
 const cc = (a === 0 || b === 0 || c === 0 || d === 0) ? 0.5 : 0;
 effect = Math.log((a + cc) * (d + cc) / ((b + cc) * (c + cc)));

 variance = 1 / (a + cc) + 1 / (b + cc) + 1 / (c + cc) + 1 / (d + cc);

 se = Math.sqrt(variance);

 } else {



 const outcomes1 = treat1
 .map(d => (d[cfg.eventVar] ?? d.outcome))
 .filter(v => v != null && Number.isFinite(v));

 const outcomes0 = treat0
 .map(d => (d[cfg.eventVar] ?? d.outcome))
 .filter(v => v != null && Number.isFinite(v));

 if (outcomes1.length < 2 || outcomes0.length < 2) {
 // Preserve run continuity for sparse arm splits by giving near-zero weight.
 effect = 0;
 variance = 1e6;
 } else {
 const mean1 = Stats.mean(outcomes1);
 const mean0 = Stats.mean(outcomes0);
 const sd1 = Stats.sd(outcomes1, 1);
 const sd0 = Stats.sd(outcomes0, 1);
 effect = mean1 - mean0;
 variance = sd1 * sd1 / outcomes1.length + sd0 * sd0 / outcomes0.length;
 }

 se = Math.sqrt(variance);

 }



 return { effect: effect, variance: variance, se: se, n1: treat1.length, n0: treat0.length, fallback: est_fallback };
}

// E7 (owner decision on PR #794): the patient-level rows behind each per-study estimate of a runAnalysis() result,
// kept with that exact results object (a WeakMap, so nothing is added to saved sessions and a restored or replaced
// result has none), for Help > R Validation Code to recompute every study's estimate in R. Rows are recorded as
// ipdStudyEstimate() uses them: s = index of the study in results.studies (from 1); trt = 1 for the arm the page
// took as treatment; time and y (event 0/1, or the continuous outcome).
var ipdAnalysedIPD = (typeof WeakMap === 'function') ? new WeakMap() : null;
function ipdCollectStudyIPD(acc, studyIndex, studyData, cfg, armMapping) {
 studyData.forEach(d => {
  const tok = ipdNormalizeArmToken(d[cfg.treatmentVar]);
  const trt = tok === armMapping.treatmentToken ? 1 : (tok === armMapping.controlToken ? 0 : null);
  if (cfg.outcomeType === 'survival') {
   // coxPH takes every row of the study, treatment 1 for the treatment token and 0 otherwise
   acc.s.push(studyIndex); acc.trt.push(trt === 1 ? 1 : 0); acc.time.push(Number(d[cfg.timeVar])); acc.y.push(d[cfg.eventVar] === 1 ? 1 : 0);
  } else if (trt !== null) {
   if (cfg.outcomeType === 'binary') { acc.s.push(studyIndex); acc.trt.push(trt); acc.y.push(d[cfg.eventVar] === 1 ? 1 : 0); }
   else {
    const v = d[cfg.eventVar] ?? d.outcome;
    if (v != null && Number.isFinite(v)) { acc.s.push(studyIndex); acc.trt.push(trt); acc.y.push(v); }
   }
  }
 });
}

// IPD-Left2 / IPD-Fix3: numeric columns derived from the configured outcome, which must not be used as patient
// covariates. (1) A loaded example declares which of its columns are computed from one endpoint
// (APP.declaredOutcome.outcomeFamily, valid only for that exact data): with the outcome among them, the others are
// derived. (2) For any data, from EXACT relationships only, grown from the outcome: D = {outcome}; a column joins D when
//  (a) it is a monotone function of a column d in D, or d is a monotone function of it (an affine function, a 0/1
//      threshold such as responder = change >= c, or remission = endpoint <= 7 for a 0/1 outcome);
//  (b) it is a 0/1 column that a straight line in (d, b) separates perfectly, b one other column, while neither d nor b
//      alone separates it (response = change / baseline >= 0.5), and b is not an exact affine function of d and it
//      (that relation is symmetric, total = score + 10 flag, events = stroke + mi, and is decided under (c));
//  (c) together with one other column b it fixes d exactly: an exact affine relation c = a0 + a1 d + a2 b (to the
//      precision the values are recorded with), or, for a 0/1 d, a line in (c, b) separating d perfectly. Such a relation
//      is symmetric in c and b (change = baseline - endpoint), so it says that ONE of them carries the outcome: the
//      derived one is the column with the outcome's missingness pattern, otherwise the one the treatment changes
//      (within-study arm difference |z| >= 3.29 and at least twice the other's) -- a baseline measurement is balanced by
//      randomisation. When the data cannot tell, both are left out and the reason says so.
// Thresholds need at least 5 patients on each side, so a rare 0/1 characteristic is not flagged by chance.
// Returns { excluded: [{ name, reason }] }.
function ipdOutcomeDerivedColumns(rows, cfg) {
 rows = Array.isArray(rows) ? rows : [];
 const y = cfg && cfg.eventVar;
 const r0 = rows[0] || {};
 const excluded = [];
 if (!y || !(y in r0)) return { excluded };
 const skip = new Set([y, cfg.studyVar, cfg.treatmentVar, cfg.timeVar].filter(Boolean));
 const decl = (typeof APP !== 'undefined') ? APP.declaredOutcome : null;
 const declOk = !!(decl && Array.isArray(decl.outcomeFamily) && decl.fingerprint && typeof computeCurrentDataFingerprint === 'function' &&
  decl.fingerprint === computeCurrentDataFingerprint());
 if (declOk && decl.outcomeFamily.includes(y)) {
  decl.outcomeFamily.forEach(c => { if (!skip.has(c) && c in r0) excluded.push({ name: c, reason: 'computed from the same endpoint as ' + y + ' in this example' }); });
 }
 const MIN_SIDE = 5;
 const isNum = v => typeof v === 'number' && Number.isFinite(v);
 const cols = Object.keys(r0).filter(c => !skip.has(c) && rows.some(d => isNum(d[c])) && rows.every(d => d[c] == null || d[c] === '' || typeof d[c] === 'number'));
 const vals = {};
 const colVals = c => vals[c] || (vals[c] = rows.map(d => isNum(d[c]) ? d[c] : NaN));
 const binary = {};
 const isBinary = c => (c in binary) ? binary[c] : (binary[c] = (() => { const v = colVals(c).filter(Number.isFinite); let n1 = 0; for (const x of v) { if (x === 1) n1++; else if (x !== 0) return false; } return Math.min(n1, v.length - n1) >= MIN_SIDE; })());
 // half the recording step of a column (values with up to 6 decimals); 0 when finer
 const steps = {};
 const stepOf = c => {
  if (c in steps) return steps[c];
  const v = colVals(c).filter(Number.isFinite);
  steps[c] = 0;
  for (let k = 0; k <= 6; k++) { const f = Math.pow(10, k); if (v.every(x => Math.abs(x * f - Math.round(x * f)) <= 1e-7 * Math.max(1, Math.abs(x * f)))) { steps[c] = 0.5 / f; break; } }
  return steps[c];
 };
 // rows where all the given columns are finite
 const idx = (list) => { const a = list.map(colVals), out = []; for (let i = 0; i < rows.length; i++) if (a.every(v => Number.isFinite(v[i]))) out.push(i); return out; };
 // (a) is v a monotone (non-decreasing or non-increasing) function of u on the complete rows?
 const monoCache = {};
 const monotone = (u, v) => {
  const key = u + '\u0000' + v;
  if (key in monoCache) return monoCache[key];
  const I = idx([u, v]);
  const res = (() => {
   if (I.length < 10) return false;
   const U = colVals(u), V = colVals(v);
   // chance protection: at least MIN_SIDE values outside v's most frequent value, and u must vary
   const cnt = new Map(); I.forEach(i => cnt.set(V[i], (cnt.get(V[i]) || 0) + 1));
   if (cnt.size < 2 || I.length - Math.max(...cnt.values()) < MIN_SIDE) return false;
   const s = I.slice().sort((a, b) => U[a] - U[b]);
   if (U[s[0]] === U[s[s.length - 1]]) return false;
   let up = true, down = true;
   for (let j = 1; j < s.length; j++) {
    const du = U[s[j]] - U[s[j - 1]], dv = V[s[j]] - V[s[j - 1]];
    if (du === 0) { if (dv !== 0) return false; continue; }
    if (dv < 0) up = false;
    if (dv > 0) down = false;
    if (!up && !down) return false;
   }
   return up || down;
  })();
  return (monoCache[key] = res);
 };
 // exact affine relation c = a0 + a1 u + a2 w, to the recorded precision; returns { a1, a2 } or null
 const affine2 = (c, u, w) => {
  const I = idx([c, u, w]); if (I.length < 20) return null;
  const C = colVals(c), U = colVals(u), W = colVals(w);
  let mc = 0, mu = 0, mw = 0; I.forEach(i => { mc += C[i]; mu += U[i]; mw += W[i]; }); mc /= I.length; mu /= I.length; mw /= I.length;
  let suu = 0, sww = 0, suw = 0, scu = 0, scw = 0, scc = 0;
  I.forEach(i => { const a = U[i] - mu, b = W[i] - mw, e = C[i] - mc; suu += a * a; sww += b * b; suw += a * b; scu += e * a; scw += e * b; scc += e * e; });
  const det = suu * sww - suw * suw;
  if (!(scc > 0) || !(det > 1e-12 * suu * sww)) return null;
  const a1 = (scu * sww - scw * suw) / det, a2 = (scw * suu - scu * suw) / det;
  const sdc = Math.sqrt(scc / (I.length - 1));
  let mx = 0;
  for (const i of I) { const r = Math.abs((C[i] - mc) - a1 * (U[i] - mu) - a2 * (W[i] - mw)); if (r > mx) mx = r; }
  // exact to floating-point accuracy, or exact to the precision the three columns are recorded with (rounding), when
  // that precision is fine compared with the spread of c (otherwise a rounded relation would not be informative)
  let tol = 1e-9 * Math.max(1, sdc, Math.abs(mc));
  if (mx > tol) {
   const rt = stepOf(c) + Math.abs(a1) * stepOf(u) + Math.abs(a2) * stepOf(w) + tol;
   if (rt > 0.05 * sdc || mx > rt) return null;
   tol = rt;
  }
  // both columns must matter (otherwise it is a one-column relation, or none with the outcome)
  if (Math.abs(a1) * Math.sqrt(suu / (I.length - 1)) <= tol || Math.abs(a2) * Math.sqrt(sww / (I.length - 1)) <= tol) return null;
  return { a1, a2 };
 };
 // (b)/(c) can a straight line in the (u, w) plane separate the rows with lab = 1 from those with lab = 0 (strictly)?
 const hull = (pts) => {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  lo.pop(); hi.pop();
  return lo.concat(hi);
 };
 // separating-axis test on the two convex hulls (edge normals and directions of both)
 const separated = (P, Q) => {
  const hp = hull(P), hq = hull(Q);
  const axes = [[1, 0], [0, 1]];
  [hp, hq].forEach(h => { for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; const dx = b[0] - a[0], dy = b[1] - a[1]; if (dx || dy) axes.push([-dy, dx], [dx, dy]); } });
  for (const ax of axes) {
   let pmin = Infinity, pmax = -Infinity, qmin = Infinity, qmax = -Infinity;
   for (const q of hp) { const t = q[0] * ax[0] + q[1] * ax[1]; if (t < pmin) pmin = t; if (t > pmax) pmax = t; }
   for (const q of hq) { const t = q[0] * ax[0] + q[1] * ax[1]; if (t < qmin) qmin = t; if (t > qmax) qmax = t; }
   const eps = 1e-12 * Math.max(1, Math.abs(pmin), Math.abs(pmax), Math.abs(qmin), Math.abs(qmax));
   if (pmax < qmin - eps || qmax < pmin - eps) return true;
  }
  return false;
 };
 const separable2 = (lab, u, w) => {
  const I = idx([lab, u, w]); const L = colVals(lab), U = colVals(u), W = colVals(w);
  const P = [], Q = [];
  for (const i of I) { if (L[i] === 1) P.push([U[i], W[i]]); else if (L[i] === 0) Q.push([U[i], W[i]]); else return false; }
  if (Math.min(P.length, Q.length) < MIN_SIDE) return false;
  // exact quick rejection: if a subset of the points cannot be separated, neither can all of them
  const sub = (A) => A.length <= 400 ? A : A.filter((_, i) => i % Math.ceil(A.length / 400) === 0);
  if ((P.length > 400 || Q.length > 400) && !separated(sub(P), sub(Q))) return false;
  return separated(P, Q);
 };
 // within-study treatment-arm difference of a column, stratified by study with a pooled within-arm variance: |z|
 let armMap = null;
 const zs = {};
 const armZ = c => {
  if (c in zs) return zs[c];
  zs[c] = NaN;
  try {
   if (!cfg.treatmentVar || !cfg.studyVar || typeof ipdResolveBinaryArmMapping !== 'function') return NaN;
   if (!armMap) armMap = ipdResolveBinaryArmMapping(rows, cfg.treatmentVar);
   if (!armMap || armMap.error) return NaN;
   const V = colVals(c), by = new Map();
   rows.forEach((d, i) => { if (!Number.isFinite(V[i])) return; const k = d[cfg.studyVar]; if (!by.has(k)) by.set(k, []); by.get(k).push(d); });
   // one within-arm variance pooled over all studies, weights n1 n0 / (n1 + n0). Per-study variances (inverse-variance
   // weights) let a very small study whose arms happen to hold almost equal values dominate, so that a balanced baseline
   // column looked changed by the treatment and was left out.
   let sw = 0, swd = 0, ss = 0, df = 0;
   by.forEach(sd => {
    const g = ipdSplitBinaryArms(sd, cfg.treatmentVar, armMap);
    const a = g.treat1.map(d => d[c]), b = g.treat0.map(d => d[c]);
    if (!a.length || !b.length) return;
    const m = x => x.reduce((s, v) => s + v, 0) / x.length, sq = x => { const mm = m(x); return x.reduce((s, q) => s + (q - mm) * (q - mm), 0); };
    const w = a.length * b.length / (a.length + b.length);
    sw += w; swd += w * (m(a) - m(b)); ss += sq(a) + sq(b); df += a.length + b.length - 2;
   });
   if (sw > 0 && df > 0 && ss > 0) zs[c] = Math.abs(swd) / Math.sqrt(sw * ss / df);
  } catch (e) { zs[c] = NaN; }
  return zs[c];
 };
 const sameMissing = (a, b) => { const A = colVals(a), B = colVals(b); for (let i = 0; i < rows.length; i++) if (Number.isFinite(A[i]) !== Number.isFinite(B[i])) return false; return true; };
 // which of c, b (tied to d by an exact relation) carries the outcome: 'c', 'b', or null (the data cannot tell)
 const decide = (d, c, b) => {
  const mc = sameMissing(c, d), mb = sameMissing(b, d);
  if (colVals(d).some(v => !Number.isFinite(v)) && mc !== mb) return mc ? 'c' : 'b';
  const zc = armZ(c), zb = armZ(b);
  if (Number.isFinite(zc) && Number.isFinite(zb)) {
   if (zc >= 3.29 && zb <= zc / 2) return 'c';
   if (zb >= 3.29 && zc <= zb / 2) return 'b';
  }
  return null;
 };
 const D = [y].concat(excluded.map(x => x.name));
 const inD = c => D.includes(c);
 const add = (c, reason) => { D.push(c); excluded.push({ name: c, reason: reason }); };
 const cand = () => cols.filter(c => !inD(c));
 const lin = (u, v) => {
  const I = idx([u, v]); if (I.length < 3) return false;
  const U = colVals(u), V = colVals(v);
  let mu = 0, mv = 0; I.forEach(i => { mu += U[i]; mv += V[i]; }); mu /= I.length; mv /= I.length;
  let sxy = 0, sxx = 0, syy = 0; I.forEach(i => { sxy += (U[i] - mu) * (V[i] - mv); sxx += (U[i] - mu) * (U[i] - mu); syy += (V[i] - mv) * (V[i] - mv); });
  return sxx > 0 && syy > 0 && Math.abs(sxy) / Math.sqrt(sxx * syy) > 1 - 1e-9;
 };
 const via = d => d === y ? y : d + ' (itself derived from ' + y + ')';
 for (let guard = 0; guard < 50; guard++) {
  let changed = false;
  // (a) one column
  for (const c of cand()) {
   for (const d of D) {
    if (monotone(d, c)) {
     add(c, lin(d, c) ? 'an exact linear function of ' + via(d) : isBinary(c) ? 'a 0/1 column that a threshold of ' + via(d) + ' separates perfectly' : 'a monotone function of ' + via(d));
     changed = true; break;
    }
    if (monotone(c, d)) {
     add(c, isBinary(d) ? 'a column whose threshold separates the 0/1 outcome ' + via(d) + ' perfectly (the outcome is derived from it)' : 'a column of which ' + via(d) + ' is a monotone function');
     changed = true; break;
    }
   }
   if (changed) break;
  }
  if (changed) continue;
  // (b) a 0/1 column that a line in (d, b) separates, neither d nor b alone
  for (const c of cand().filter(isBinary)) {
   for (const d of D) {
    // agy #569 finding 1: not when w is an exact affine function of (d, c) -- that relation is symmetric (total =
    // score + 10 flag; events = stroke + mi), so it is left to (c), where the treatment / missingness rule decides
    const b = cand().find(w => w !== c && !monotone(w, c) && separable2(c, d, w) && !affine2(w, d, c));
    if (b) { add(c, 'a 0/1 column that a threshold of a linear combination of ' + via(d) + ' and ' + b + ' separates perfectly'); changed = true; break; }
   }
   if (changed) break;
  }
  if (changed) continue;
  // (c) two columns that together fix d exactly: decide which of them carries the outcome
  const ties = [];
  const C = cand();
  for (const d of D) {
   for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
    const c = C[i], b = C[j];
    let rel = null;
    if (affine2(c, d, b)) rel = c + ' is an exact linear combination of ' + d + ' and ' + b;
    else if (affine2(b, d, c)) rel = b + ' is an exact linear combination of ' + d + ' and ' + c;
    else if (isBinary(d) && separable2(d, c, b)) rel = 'a line in (' + c + ', ' + b + ') separates ' + d + ' perfectly';
    if (rel) ties.push({ d: d, c: c, b: b, rel: rel, who: decide(d, c, b) });
   }
  }
  const sure = ties.find(t => t.who);
  if (sure) {
   const der = sure.who === 'c' ? sure.c : sure.b, keep = sure.who === 'c' ? sure.b : sure.c;
   const byMissing = colVals(sure.d).some(v => !Number.isFinite(v)) && sameMissing(der, sure.d) && !sameMissing(keep, sure.d);
   add(der, 'together with ' + keep + ' it determines ' + via(sure.d) + ' exactly (' + sure.rel + '); ' + der + (byMissing ? ' is missing exactly where the outcome is missing' : ' is the one the treatment changes') + ', so ' + keep + ' is kept as a baseline measurement');
   continue;
  }
  if (ties.length) {
   const t = ties[0];
   [t.c, t.b].forEach(x => add(x, 'together with ' + (x === t.c ? t.b : t.c) + ' it determines ' + via(t.d) + ' exactly (' + t.rel + '); the data cannot tell which of the two is a baseline measurement (neither has the outcome\'s missingness pattern, and the treatment does not clearly change one and not the other), so both are left out'));
   continue;
  }
  break;
 }
 return { excluded };
}

// IPD-Fed: per-study estimates of the CONFIGURED outcome, on the scale runAnalysis pools (ipdStudyEstimate: Cox log
// HR, log OR, mean difference), for surfaces outside runAnalysis (Power Monitor, Federated Analysis). Only studies
// with both arms; a study whose estimate is not finite is left out. Returns { refused: true, message } when the
// outcome type is not supported or a mapped column is missing, so the caller can say so instead of showing a number.
const IPD_STUDY_MEASURES = { survival: 'log hazard ratio (Cox, per study)', binary: 'log odds ratio', continuous: 'mean difference' };
function ipdConfiguredStudyEstimates(data, config, surface) {
 const name = surface || 'This analysis';
 const type = (config && config.outcomeType) || 'survival';
 const refuse = (message) => ({ refused: true, message: message, outcomeType: type, estimates: [] });
 if (!IPD_STUDY_MEASURES[type]) return refuse(name + ' supports time-to-event, binary and continuous outcomes; outcome type "' + type + '" is not supported.');
 const arms = ipdArmOutcomes(data, config);
 if (arms.error) return refuse(arms.error);
 const r0 = (Array.isArray(data) && data[0]) || {};
 const cfg = { studyVar: arms.studyVar, treatmentVar: arms.treatmentVar, eventVar: arms.outcomeVar, timeVar: config && config.timeVar, outcomeType: type };
 if (type === 'survival' && (!cfg.timeVar || !(cfg.timeVar in r0))) return refuse(name + ': no time variable is mapped for the time-to-event outcome (Data tab, Time variable).');
 if (!(cfg.eventVar in r0)) return refuse(name + ': the outcome variable "' + cfg.eventVar + '" is not in the data.');
 const armMap = ipdResolveBinaryArmMapping(data, cfg.treatmentVar);
 const estimates = [];
 arms.studies.forEach(st => {
 if (!(st.y1.length > 0 && st.y0.length > 0)) return;
 const sd = data.filter(d => d[cfg.studyVar] === st.study);
 // IPD-Fed (agy #552 finding 1): a continuous study with fewer than 2 values in an arm has no variance; runAnalysis
 // keeps it as a placeholder (effect 0, variance 1e6), but here it would count in k, df, Q, I2 and the power.
 if (type === 'continuous') {
 const sp = ipdSplitBinaryArms(sd, cfg.treatmentVar, armMap);
 const nFin = (arm) => arm.map(d => (d[cfg.eventVar] ?? d.outcome)).filter(v => v != null && Number.isFinite(v)).length;
 if (nFin(sp.treat1) < 2 || nFin(sp.treat0) < 2) return;
 }
 let est;
 try { est = ipdStudyEstimate(sd, cfg, armMap); } catch (e) { return; }
 if (Number.isFinite(est.effect) && Number.isFinite(est.se) && est.se > 0) {
 estimates.push({ study: st.study, n: sd.length, effect: est.effect, se: est.se, n1: est.n1, n0: est.n0 });
 }
 });
 if (estimates.length === 0) return refuse(name + ': no study has an estimable ' + IPD_STUDY_MEASURES[type] + ' (both arms are needed).');
 return { refused: false, outcomeType: type, measure: IPD_STUDY_MEASURES[type], estimates: estimates };
}

// The analysis settings as the form shows them now (the controls runAnalysis reads), recorded with each
// successful run (APP.analysisFormSnapshot) so Help > Statistical Validation can say when the analysis it validates
// was not produced by the settings now on the form.
function ipdReadAnalysisFormSettings() {
 const ids = { outcomeType: 'outcomeType', analysisApproach: 'analysisApproach', effectMeasure: 'effectMeasure',
  reMethod: 'reMethod', confLevel: 'confLevel', useHKSJ: 'useHKSJ', studyVar: 'varStudy', treatmentVar: 'varTreatment',
  timeVar: 'varTime', eventVar: 'varEvent' };
 const out = {};
 Object.keys(ids).forEach(function(k) {
  const el = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById(ids[k]) : null;
  if (!el) { out[k] = null; return; }
  out[k] = (k === 'useHKSJ') ? !!el.checked : String(el.value == null ? '' : el.value);
 });
 return out;
}

// L07: refuse malformed events before fitting; report input row numbers and mapped fields.
// One-stage input contract: never turn absent numeric cells into zero or recode an unknown arm.
function ipdOneStageInputIssues(data, outcomeVar, treatmentVar, studyVar, covariates, binary) {
 const issues = [];
 const numeric = v => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v));
 const arm = v => {
  if (v === true || v === false) return true;
  if (numeric(v) && (Number(v) === 0 || Number(v) === 1)) return true;
  return typeof v === 'string' && /^(treatment|treated|tx|active|control|placebo)$/i.test(v.trim());
 };
 (data || []).forEach((row, i) => {
  const bad = (field, reason) => issues.push('row ' + (i + 1) + ', ' + field + ': ' + reason);
  if (binary ? ![0, 1, '0', '1', true, false].includes(row[outcomeVar]) : !numeric(row[outcomeVar])) bad(outcomeVar, binary ? 'expected binary 0/1' : 'expected a finite number');
  if (!arm(row[treatmentVar])) bad(treatmentVar, 'unsupported treatment code');
  const sid = row[studyVar];
  if (sid == null || (typeof sid === 'string' && !sid.trim())) bad(studyVar, 'missing study label');
  (covariates || []).forEach(field => { if (!numeric(row[field])) bad(field, 'expected a finite number'); });
 });
 if (!issues.length && data && data.length) {
  if (new Set(data.map(row => String(row[studyVar]))).size < 2) issues.push('At least 2 studies required');
  if (new Set(data.map(row => parseBinary(row[treatmentVar]))).size < 2) issues.push('Both treatment arms are required');
 }
 return issues;
}

// A blank time must not be read as 0 (Number('') and Number(null) are 0). A real 0 is kept, as in R's coxph.
function ipdTimeIsUsable(t) {
 if (t === null || t === undefined || typeof t === 'boolean' || String(t).trim() === '') return false;
 return Number.isFinite(Number(t)) && Number(t) >= 0;
}

function ipdMainInputIssues(rows, cfg) {
 const issues = [];
 rows.forEach((row, i) => {
  [cfg.studyVar, cfg.treatmentVar].forEach(field => {
   const value = row[field];
   if (value == null || (typeof value === 'string' && !value.trim())) {
    issues.push('row ' + (i + 1) + ', ' + field + ': missing study or treatment label');
   }
  });
  if (cfg.outcomeType === 'continuous' && !Number.isFinite(row[cfg.eventVar])) {
   issues.push('row ' + (i + 1) + ' (' + String(row[cfg.studyVar]) + '), ' + cfg.eventVar + ': expected a finite numeric outcome');
  }
  if ((cfg.outcomeType === 'binary' || cfg.outcomeType === 'survival') &&
      row[cfg.eventVar] !== 0 && row[cfg.eventVar] !== 1) {
   issues.push('row ' + (i + 1) + ' (' + String(row[cfg.studyVar]) + '), ' + cfg.eventVar + ': expected numeric 0 or 1');
  }
  if (cfg.outcomeType === 'survival' && cfg.timeVar && !ipdTimeIsUsable(row[cfg.timeVar])) {
   issues.push('row ' + (i + 1) + ' (' + String(row[cfg.studyVar]) + '), ' + cfg.timeVar + ': the time is blank, negative or not a number');
  }
 });
 if (cfg.outcomeType === 'survival' && !cfg.timeVar) issues.push('choose the time column');
 // This app reads 1 as the event. A column named like a censoring flag usually holds 1 for 'censored', which would reverse every event and censoring.
 if (cfg.outcomeType === 'survival' && cfg.eventVar && /cens/i.test(String(cfg.eventVar)) && !/event|status|death|dead|fail/i.test(String(cfg.eventVar))) issues.push('the event column "' + cfg.eventVar + '" is named like a censoring flag. This app reads 1 as the event and 0 as censored; if 1 means censored here, recode the column (event = 1 - ' + cfg.eventVar + ') before importing');
 return issues.length > 8 ? issues.slice(0, 8).concat('and ' + (issues.length - 8) + ' more rows') : issues;
}

function runAnalysis() {

 // Prevent concurrent analysis requests

 if (APP.analysisRunning) {

 showNotification('Analysis already in progress, please wait...', 'info');

 return;

 }

 APP.analysisRunning = true;
 // true until this run produces APP.results: a refused (one-stage, QC, SOP, arm mapping, < 2 studies) or failed Run
 // leaves the earlier results on the page, and Help > Statistical Validation says so (webrStaleAnalysisWhy).
 APP.lastRunRefused = true;



 if (!APP.data || APP.data.length === 0) {

 APP.analysisRunning = false;

 showNotification('Please load data first', 'warning');

 return;

 }



 // Enable deterministic Math.random for reproducible results (seed = 42)

 if (typeof SeededRNG !== 'undefined') SeededRNG.patchMathRandom(42);

 const analysisDataFingerprint = computeCurrentDataFingerprint();



 // Automated form validation

 if (typeof FormValidator !== 'undefined') {

 const validation = FormValidator.validateAll();

 if (!validation.valid) {

 if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();

 APP.analysisRunning = false;

 FormValidator.showValidationSummary(validation);

 return;

 }

 }



 // Get study variable for validation

 // The drop-down is what this run will analyse (APP.config.studyVar is only refreshed from it below, so it can
 // still name the PREVIOUS data's column, e.g. an example's study_id after the user uploads their own file).
 const studyVarForValidation = document.getElementById('varStudy').value || APP.config.studyVar;



 // Edge case validation

 const studiesForValidation = [...new Set(APP.data.map(d => d[studyVarForValidation]))];

 const k = studiesForValidation.length;



 // Check minimum studies (k < 3 warning)

 if (k < 2) {

 if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();

 APP.analysisRunning = false;

 ErrorHandler.analysisError('At least 2 studies required for meta-analysis', { k });

 showNotification('Error: At least 2 studies required for meta-analysis', 'error');

 return;

 }



 if (k < 3) {

 const proceed = confirm(

 '⚠️ Warning: Only ' + k + ' studies detected.\n\n' +

 'Meta-analysis with k < 3 has important limitations:\n' +

 '• Heterogeneity estimates (I², τ²) are unreliable\n' +

 '• Confidence intervals may be too narrow\n' +

 '• Publication bias tests have very low power\n\n' +

 'Results should be interpreted with extreme caution.\n\n' +

 'Do you want to proceed anyway?'

 );

 if (!proceed) {

  if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();

  APP.analysisRunning = false;

  return;

 }

 }



 // Codex review of PR #991: the form values written to APP.config below, as they were before this run. A run refused
 // (or failed) after they are written restores them in the finally block, so a refused run never leaves its settings
 // in APP.config beside the earlier results (the PR #655 rule, which covered only the checks made before the write):
 // the exports, reports and panels that read APP.config then describe the results on screen.
 const ipdFormConfigKeys = ['studyVar', 'treatmentVar', 'timeVar', 'eventVar', 'outcomeType', 'analysisApproach', 'effectMeasure', 'reMethod', 'confLevel', 'useHKSJ'];
 let ipdConfigBeforeRun = null;
 // Wrap analysis body in try/finally to ensure Math.random is restored even on exception

 try {



 // Review of PR #655: the approach and effect measure are checked BEFORE any form value is written to
 // APP.config, so a refused choice never sits in APP.config next to the earlier results (code reading
 // APP.config -- E-value, ratio labels -- described OR results as RR after a refused RR run).
 const formApproach = document.getElementById('analysisApproach').value;
 const formMeasure = document.getElementById('effectMeasure').value;
 if (formApproach === 'one-stage') {
 // P60 fix: this button runs the two-stage pipeline only; do not present its result as a one-stage model
 showNotification('The Run Analysis button fits the two-stage model. Choose "Two-Stage" here, or fit one-stage models from the One-Stage analyses.', 'warning');
 return;
 }
 if (formApproach !== 'two-stage') {
 // LIM-P60 L01: "Both approaches" used to run the two-stage fit alone, with no one-stage model and no message
 showNotification('The Run Analysis button fits the two-stage model only; it does not fit both approaches. Choose "Two-Stage" here, and fit one-stage models from the One-Stage analyses.', 'warning');
 return;
 }

 // LIM-P60 L02: the two-stage pipeline estimates a log odds ratio (binary), a mean difference (continuous)
 // and a Cox log hazard ratio (time-to-event). RR, RD and SMD used to be fitted as the log OR / MD and shown
 // under the chosen label (e.g. exp(log OR) as "Pooled RR"); they are refused instead.
 if (['RR', 'RD', 'SMD'].indexOf(formMeasure) !== -1) {
 const fitted = document.getElementById('outcomeType').value === 'continuous' ? 'Mean Difference (MD)' : 'Odds Ratio (OR)';
 showNotification('Run Analysis does not fit ' + formMeasure + ': for this outcome it estimates the ' + fitted + '. Choose ' + fitted + ' as the effect measure.', 'warning');
 return;
 }

 // Refuse input before changing settings belonging to the last successful fit.
 const inputIssues = ipdMainInputIssues(APP.data, ipdFormAnalysisConfig());
 if (inputIssues.length) {
 showNotification('Analysis refused: ' + inputIssues.join('; '), 'error');
 return;
 }

 // Save config values
 ipdConfigBeforeRun = {};
 ipdFormConfigKeys.forEach(function (k) { ipdConfigBeforeRun[k] = { had: Object.prototype.hasOwnProperty.call(APP.config, k), v: APP.config[k] }; });

 APP.config.studyVar = document.getElementById('varStudy').value;

 APP.config.treatmentVar = document.getElementById('varTreatment').value;

 APP.config.timeVar = document.getElementById('varTime').value;

 APP.config.eventVar = document.getElementById('varEvent').value;

 APP.config.outcomeType = document.getElementById('outcomeType').value;

 APP.config.analysisApproach = formApproach;

 APP.config.effectMeasure = formMeasure;

 APP.config.reMethod = document.getElementById('reMethod').value;

 APP.config.confLevel = parseFloat(document.getElementById('confLevel').value) || 0.95;

 APP.config.useHKSJ = document.getElementById('useHKSJ').checked;



 // Validate confLevel is in valid range

 if (APP.config.confLevel <= 0 || APP.config.confLevel >= 1) {

 showNotification('Confidence level must be between 0 and 1 (e.g., 0.95)', 'warning');

 APP.config.confLevel = 0.95;

 }

 if (APP.config && APP.config.strictQCGateEnabled && typeof runStrictPreAnalysisQCGate === 'function') {
 const qcReport = runStrictPreAnalysisQCGate({ silent: true, mode: 'runAnalysis' });
 APP.lastStrictQCReport = qcReport;
 if (!qcReport.pass) {
 showNotification('Strict QC gate failed. Resolve blockers before running analysis.', 'error');
 if (typeof showStrictQCGateModal === 'function') showStrictQCGateModal(qcReport);
 return;
 }
 }

 if (APP.config && APP.config.sopLockEnabled && typeof window !== 'undefined' && window.SOPGovernance && typeof window.SOPGovernance.complianceCheck === 'function') {
 const sopReport = window.SOPGovernance.complianceCheck({ silent: true, mode: 'runAnalysis' });
 APP.lastSOPComplianceReport = sopReport;
 if (!sopReport.pass) {
 showNotification('SOP governance lock blocked this run. Resolve blockers or unlock protocol.', 'error');
 if (typeof window.SOPGovernance.showPanel === 'function') window.SOPGovernance.showPanel(sopReport);
 return;
 }
 }

  const armMapping = ipdResolveBinaryArmMapping(APP.data, APP.config.treatmentVar);

  if (armMapping.error) {

  showNotification(armMapping.error, 'warning');

  return;

  }



 const studies = [...new Set(APP.data.map(d => d[APP.config.studyVar]))];

 const studyResults = [];
 const excludedStudies = [];
 // E7: the patient-level rows behind each per-study estimate (Help > R Validation Code recomputes them in R)
 const analysedIPD = { outcomeType: APP.config.outcomeType, s: [], trt: [], time: [], y: [], fallback: [],
  treatmentLabel: armMapping.treatmentLabel, controlLabel: armMapping.controlLabel };



 studies.forEach(studyId => {

 const studyData = APP.data.filter(d => d[APP.config.studyVar] === studyId);

 const armGroups = ipdSplitBinaryArms(studyData, APP.config.treatmentVar, armMapping);

 const treat1 = armGroups.treat1;

 const treat0 = armGroups.treat0;



 let effect, variance, se;
 if (APP.config.outcomeType === 'continuous' && (treat1.length < 2 || treat0.length < 2)) {
  excludedStudies.push({ study: studyId, n: studyData.length, reason: 'continuous analysis requires at least 2 observations in each arm (treatment: ' + treat1.length + ', control: ' + treat0.length + ')' });
  return;
 }
 const est = ipdStudyEstimate(studyData, APP.config, armMapping);

 effect = est.effect;

 variance = est.variance;

 se = est.se;



 ipdCollectStudyIPD(analysedIPD, studyResults.length + 1, studyData, APP.config, armMapping);
 if (est.fallback) analysedIPD.fallback.push(studyResults.length + 1);

 const ci = MetaAnalysis.confidenceInterval(effect, se, APP.config.confLevel);

 const events = studyData.filter(d => d[APP.config.eventVar] === 1).length;



 studyResults.push({

 study: studyId,

 n: studyData.length,

 events: events,

 effect: effect,

 se: se,

 variance: variance,

 lower: ci.lower,

 upper: ci.upper,

 p: 2 * AlmTail.pnormUpper(Math.abs(effect / se))

 });

 });



 if (excludedStudies.length) showNotification('Excluded from fit: ' + excludedStudies.map(s => String(s.study) + ': ' + s.reason).join('; '), 'warning');
 if (studyResults.length < 2) {
  showNotification('Analysis refused: fewer than 2 studies remain after exclusions.', 'error');
  return;
 }

 const effects = studyResults.map(s => s.effect);

 const variances = studyResults.map(s => s.variance);



 // Edge case: Check for separation (all effects in same direction)

 const validEffects = effects.filter(e => e != null && !isNaN(e) && isFinite(e));

 if (validEffects.length > 1) {

 const allPositive = validEffects.every(e => e >= 0);

 const allNegative = validEffects.every(e => e <= 0);

 if (allPositive || allNegative) {

 showNotification('⚠️ Separation detected: all effects are in the same direction. Heterogeneity estimates may be unreliable.', 'warning');

 ErrorHandler.dataError('Separation detected in effect sizes', { allPositive, allNegative, effects: validEffects });

 }

 }



 // Edge case: Check for extreme/invalid variances with explicit study reporting

 // a variance is invalid when it is not finite or <= 0; any positive size is a unit choice (was < 1e-10 absolute:
 // an outcome in units 1e-6 had every study refused)
 const invalidStudies = studyResults.filter(s => !Number.isFinite(s.effect) || !Number.isFinite(s.variance) || !(s.variance > 0));

 if (invalidStudies.length > 0) {

 const studyNames = invalidStudies.map(s => s.study).slice(0, 5).join(', ') + (invalidStudies.length > 5 ? '...' : '');

 ErrorHandler.dataError('Studies with invalid variances', {

  count: invalidStudies.length,

  studies: invalidStudies.map(s => s.study),

  details: invalidStudies.map(s => ({ study: s.study, variance: s.variance, n: s.n }))

 });

 showNotification('Analysis refused: invalid effect or variance below the supported floor (' + studyNames + '). Check data or rescale the outcome.', 'error');
 return;

 }



 let result;
 const selectedMethod = APP.config.reMethod || 'REML';

 if (selectedMethod === 'FE') {
 result = MetaAnalysis.fixedEffect(effects, variances);
 } else if (selectedMethod === 'DL') {
 result = MetaAnalysis.randomEffectsDL(effects, variances);
 } else if (selectedMethod === 'PM') {
 result = MetaAnalysis.randomEffectsPM(effects, variances);
 } else if (selectedMethod === 'SJ') {
 result = MetaAnalysis.randomEffectsSJ(effects, variances);
 } else if (selectedMethod === 'HE') {
 result = MetaAnalysis.randomEffectsHE(effects, variances);
 } else if (selectedMethod === 'ML') {
 result = MetaAnalysis.randomEffectsML(effects, variances);
 } else {
 result = MetaAnalysis.randomEffectsREML(effects, variances);
 }



 if (APP.config.useHKSJ) {

 result = MetaAnalysis.applyHKSJ(result, effects, variances);

 }



 const totalWeight = result.weights.reduce((a, b) => a + b, 0);

 if (totalWeight > 0) {

 studyResults.forEach((s, i) => {

  s.weight = result.weights[i] / totalWeight;

 });

 } else {

 // Assign equal weights if total is zero

 studyResults.forEach((s) => { s.weight = 1 / studyResults.length; });

 }



 APP.results = normalizeResultsSchema({

 studies: studyResults,
 excludedStudies: excludedStudies,

 pooled: result,

 pi: selectedMethod === 'FE' ? null : MetaAnalysis.predictionInterval(result, APP.config.confLevel)

 });
 APP.lastResults = APP.results;
 APP.analysisSettings = { ...APP.config };
 APP.lastRunRefused = false;
 if (ipdAnalysedIPD) ipdAnalysedIPD.set(APP.results, analysedIPD);
 APP.analysisFormSnapshot = ipdReadAnalysisFormSettings();

 APP.lastAnalysisDataFingerprint = analysisDataFingerprint;
 APP.lastAnalysisAt = new Date().toISOString();



 updateResults();



 try {

 const treatments = [...new Set(APP.data.map(d => d.treatment_name || d[APP.config.treatmentVar]))];

 if (treatments.length > 2) {

 buildNetworkFromData();

 runNetworkMetaAnalysis();

 }

 } catch (e) { console.log('Network analysis skipped:', e); }



 document.querySelector('[data-panel="results"]').click();



 } finally {
 if (APP.lastRunRefused && ipdConfigBeforeRun) {
  ipdFormConfigKeys.forEach(function (k) {
   if (ipdConfigBeforeRun[k].had) APP.config[k] = ipdConfigBeforeRun[k].v; else delete APP.config[k];
  });
 }

 // Restore non-deterministic Math.random for UI/animation code (even on exception)

 if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();

 // Release analysis lock

 APP.analysisRunning = false;

 if (typeof refreshBeyondR40MethodStatesIfOpen === 'function') {

 setTimeout(refreshBeyondR40MethodStatesIfOpen, 50);

 }

 }

 }



// =============================================================================

// Q-PROFILE CONFIDENCE INTERVAL VISUALIZATION

// =============================================================================

// Numeric core of the Q-profile panel (computeQProfile): metafor confint(rma(yi, vi))$random for tau^2 and I^2,
// with I^2 at the point estimate 100 tau2 / (tau2 + s^2), s^2 metafor's typical within-study variance. null when
// the Q-profile is not defined (fewer than 2 studies, a non-finite effect, a variance <= 0).
function qProfilePanelValues(effects, variances, tau2Point, alpha) {
 const r = I2ConfidenceIntervals.qProfile(NaN, effects.length - 1, tau2Point, variances, alpha, effects);
 if (!r || r.method !== 'Q-profile (Viechtbauer 2007)' || !Number.isFinite(r.vt)) return null;
 const vt = r.vt;
 return { tau2Lower: r.tau2_lower, tau2Upper: r.tau2_upper, tau2LowerAtLimit: !!r.tau2_lower_at_limit, tau2UpperAtLimit: !!r.tau2_upper_at_limit, typicalVar: vt,
   i2Point: 100 * tau2Point / (tau2Point + vt), i2Lower: r.lower, i2Upper: r.upper };
}

function computeQProfile() {

 if (!APP.results || !APP.results.studies) {

 showNotification('Run analysis first', 'warning');

 return;

 }



 const studies = APP.results.studies;

 const k = studies.length;

 const effects = studies.map(s => s.effect);

 const variances = studies.map(s => s.variance);

 const alpha = 1 - (APP.config.confLevel || 0.95);



 // Q-profile method: find tau^2 values where Q(tau^2) equals chi-squared quantiles

 function computeQ(tau2) {

 const weights = variances.map(v => 1 / (v + tau2));

 const sumW = weights.reduce((a, b) => a + b, 0);

 const muHat = effects.reduce((s, e, i) => s + weights[i] * e, 0) / sumW;

 return weights.reduce((s, w, i) => s + w * Math.pow(effects[i] - muHat, 2), 0);

 }



 // Chi-squared quantiles

 const df = k - 1;

 const chiLower = MathUtils.chi2Quantile(1 - alpha/2, df);

 const chiUpper = MathUtils.chi2Quantile(alpha/2, df);



 // Q-profile bounds and I^2 (IPD-Follow fix): the bisection here searched the lower bound on [0, 10] and the
 // upper on [0, 100] (dat.normand1999: [10, 100], metafor [292.9, 2889.5]) and converted to I^2 with
 // s^2 = (k - 1) / (sum w - (sum w)^2 / sum w^2), which is not metafor's s^2 and is negative (I^2 bounds of
 // 294.6%). Now the generalized-Q roots and metafor's s^2 of I2ConfidenceIntervals.qProfile (qProfilePanelValues).
 const tau2Point = APP.results.pooled.tau2 ?? 0;
 const qp = qProfilePanelValues(effects, variances, tau2Point, alpha);
 if (!qp) {
 showNotification('Q-profile CI needs at least 2 studies with finite effects and positive variances', 'warning');
 return;
 }
 const { tau2Lower, tau2Upper, typicalVar, i2Point, i2Lower, i2Upper } = qp;
 // ">" marks a limit that is the end of the search range, not a root (as metafor prints it)
 const gtLo = qp.tau2LowerAtLimit ? '&gt;' : '';
 const gtUp = qp.tau2UpperAtLimit ? '&gt;' : '';
 const limitNote = (qp.tau2LowerAtLimit || qp.tau2UpperAtLimit)
   ? '<p style="margin-top:0.5rem;color:var(--text-secondary);font-size:0.85rem;">&gt; marks a limit that is the end of the search range for τ² (the larger of 100 and 10 times the estimate), not a solution: the true limit is larger. This happens with very few studies or with outcomes measured in large numbers.</p>'
   : '';



 // Generate profile likelihood curve data

 const tau2Range = [];

 const qValues = [];

 const nPoints = 100;

 const maxTau2 = Math.max(tau2Upper * 2, 0.5);



 for (let i = 0; i <= nPoints; i++) {

 const t2 = (i / nPoints) * maxTau2;

 tau2Range.push(t2);

 qValues.push(computeQ(t2));

 }



 // Display results

 const contentDiv = document.getElementById('qProfileContent');

 contentDiv.innerHTML = `

 <div class="grid grid-2" style="margin-bottom:1rem;">

 <div>

 <h4 style="margin-bottom:0.75rem;">τ² Confidence Interval (Q-Profile)</h4>

 <table class="results-table" style="font-size:0.85rem;">

   <tr><th>Parameter</th><th>Point Est.</th><th>${((1-alpha)*100).toFixed(0)}% CI</th></tr>

   <tr>

     <td>τ² (Between-study variance)</td>

     <td>${tau2Point.toFixed(4)}</td>

     <td>[${gtLo}${tau2Lower.toFixed(4)}, ${gtUp}${tau2Upper.toFixed(4)}]</td>

   </tr>

   <tr>

     <td>τ (Between-study SD)</td>

     <td>${Math.sqrt(tau2Point).toFixed(4)}</td>

     <td>[${gtLo}${Math.sqrt(tau2Lower).toFixed(4)}, ${gtUp}${Math.sqrt(tau2Upper).toFixed(4)}]</td>

   </tr>

   <tr>

     <td>I² (% variability due to heterogeneity)</td>

     <td>${Math.max(0, i2Point).toFixed(1)}%</td>

     <td>[${gtLo}${Math.max(0, i2Lower).toFixed(1)}%, ${gtUp}${Math.min(100, i2Upper).toFixed(1)}%]</td>

   </tr>

 </table>
 ${limitNote}

 </div>

 <div>

 <h4 style="margin-bottom:0.75rem;">Q-Profile Plot</h4>

 <div class="plot-container" style="min-height:200px;">

   <canvas id="qProfilePlot" style="width:100%;height:180px;"></canvas>

 </div>

 </div>

 </div>

 <div class="alert alert-info" style="font-size:0.85rem;">

 <strong>Interpretation:</strong> The Q-profile method provides valid confidence intervals for τ²

 regardless of the number of studies. CI computed by inverting the Q-test at the ${((1-alpha)*100).toFixed(0)}% level.

 ${k < 5 ? '<br><strong>Note:</strong> With k=' + k + ' studies, CI may be wide and unstable.' : ''}

 </div>

 `;



 // Draw Q-profile plot

 setTimeout(() => {

 const canvas = document.getElementById('qProfilePlot');

 if (!canvas) return;

 const ctx = canvas.getContext('2d');

 const rect = canvas.getBoundingClientRect();

 canvas.width = rect.width * 2;

 canvas.height = rect.height * 2;

 ctx.scale(2, 2);



 const w = rect.width, h = rect.height;

 const margin = PlotDefaults.compact();

 const plotW = w - margin.left - margin.right;

 const plotH = h - margin.top - margin.bottom;



 // Background

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-secondary') || '#1a1a25';

 ctx.fillRect(0, 0, w, h);



 // Scales

 const xScale = x => margin.left + (x / maxTau2) * plotW;

 const maxQ = Math.max(...qValues, chiLower) * 1.1;

 const yScale = y => margin.top + plotH - (y / maxQ) * plotH;



 // Grid lines

 ctx.strokeStyle = 'rgba(150,150,150,0.2)';

 ctx.lineWidth = 0.5;

 for (let i = 0; i <= 4; i++) {

 const y = margin.top + (i/4) * plotH;

 ctx.beginPath();

 ctx.moveTo(margin.left, y);

 ctx.lineTo(w - margin.right, y);

 ctx.stroke();

 }



 // Q-profile curve

 ctx.strokeStyle = '#6366f1';

 ctx.lineWidth = 2;

 ctx.beginPath();

 tau2Range.forEach((t2, i) => {

 const x = xScale(t2);

 const y = yScale(qValues[i]);

 if (i === 0) ctx.moveTo(x, y);

 else ctx.lineTo(x, y);

 });

 ctx.stroke();



 // Chi-squared threshold lines

 ctx.setLineDash([5, 5]);

 ctx.strokeStyle = '#ef4444';

 ctx.lineWidth = 1.5;

 ctx.beginPath();

 ctx.moveTo(margin.left, yScale(chiLower));

 ctx.lineTo(w - margin.right, yScale(chiLower));

 ctx.stroke();



 ctx.strokeStyle = '#10b981';

 ctx.beginPath();

 ctx.moveTo(margin.left, yScale(chiUpper));

 ctx.lineTo(w - margin.right, yScale(chiUpper));

 ctx.stroke();

 ctx.setLineDash([]);



 // CI bounds vertical lines

 ctx.strokeStyle = '#f59e0b';

 ctx.lineWidth = 1.5;

 ctx.setLineDash([3, 3]);

 [tau2Lower, tau2Upper].forEach(t2 => {

 if (t2 > 0 && t2 < maxTau2) {

   ctx.beginPath();

   ctx.moveTo(xScale(t2), margin.top);

   ctx.lineTo(xScale(t2), margin.top + plotH);

   ctx.stroke();

 }

 });



 // Point estimate

 ctx.setLineDash([]);

 ctx.fillStyle = '#6366f1';

 ctx.beginPath();

 ctx.arc(xScale(tau2Point), yScale(computeQ(tau2Point)), 5, 0, Math.PI * 2);

 ctx.fill();



 // Axes labels

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary') || '#a0a0b0';

 ctx.font = '11px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('τ²', w/2, h - 5);



 ctx.save();

 ctx.translate(12, h/2);

 ctx.rotate(-Math.PI/2);

 ctx.fillText('Q statistic', 0, 0);

 ctx.restore();



 // Legend

 ctx.font = '9px system-ui';

 ctx.fillStyle = '#ef4444';

 ctx.fillText('Upper χ²', w - margin.right - 30, margin.top + 10);

 ctx.fillStyle = '#10b981';

 ctx.fillText('Lower χ²', w - margin.right - 30, margin.top + 22);

 }, 100);



 showNotification('Q-Profile CI computed', 'success');

}



// =============================================================================
// ANALYSIS SUMMARY CARD — compact headline after each analysis run
// =============================================================================

// Display adapters read the saved fit; they never rerun an estimator.
function getIPDFittedDisplay(r) {
 const cfg = { ...APP.config, ...(APP.analysisSettings || {}) };
 const pooled = r.pooled;
 const ratio = cfg.outcomeType === 'survival' || (cfg.outcomeType === 'binary' && cfg.effectMeasure !== 'RD');
 const transform = x => ratio ? Math.exp(x) : x;
 const hksj = !!cfg.useHKSJ;
 const lower = hksj && Number.isFinite(pooled.lowerHKSJ) ? pooled.lowerHKSJ : pooled.lower;
 const upper = hksj && Number.isFinite(pooled.upperHKSJ) ? pooled.upperHKSJ : pooled.upper;
 const ci = [lower, upper].every(Number.isFinite) ? [transform(lower), transform(upper)] : [NaN, NaN];
 return { cfg, ratio, transform, effect: transform(pooled.pooled),
  ci: ci.every(Number.isFinite) && ci[0] <= ci[1] ? ci : null,
  level: Number.isFinite(cfg.confLevel) ? cfg.confLevel : .95,
  p: hksj && Number.isFinite(pooled.pHKSJ) ? pooled.pHKSJ : pooled.p,
  measure: cfg.outcomeType === 'survival' ? 'HR' : (cfg.effectMeasure || 'Effect') };
}
function ipdDisplayNumber(x, digits = 3) {
 return Number.isFinite(x) ? x.toFixed(digits) : 'Not estimable';
}
function ipdDisplayP(x) {
 return Number.isFinite(x) && x >= 0 && x <= 1 ? (x < .001 ? '<0.001' : x.toFixed(3)) : 'Not estimable';
}
function renderIPDFittedNarratives(r, view, egger, begg) {
 const set = (id, value) => { const e = document.getElementById(id); if (e) e.textContent = value; };
 const p = r.pooled, k = r.studies.length, pct = (view.level * 100).toFixed(0);
 set('ipdHetInterpretation', `Saved ${view.cfg.reMethod || 'REML'} fit: I² = ${ipdDisplayNumber(p.I2, 1)}%; τ² = ${ipdDisplayNumber(p.tau2, 4)}; Q = ${ipdDisplayNumber(p.Q, 2)} (p ${ipdDisplayP(p.pQ)}). ${ipdPooledI2Note(view.cfg.reMethod || 'REML')} Assess these statistics alongside study differences; they do not identify the cause of heterogeneity.`);
 if (view.cfg.reMethod === 'FE') {
  set('ipdPredictionInterval', 'Not estimated for the fixed-effect model. Select a random-effects model and rerun to estimate a prediction interval.');
  set('ipdTauSummary', 'τ² is fixed at 0 in this fixed-effect model; between-study SD is not estimated.');
 } else {
  const pi = r.pi && [r.pi.lower, r.pi.upper].every(Number.isFinite)
   ? [view.transform(r.pi.lower), view.transform(r.pi.upper)] : null;
  set('ipdPredictionInterval', k >= 3 && pi && pi.every(Number.isFinite) && pi[0] <= pi[1]
   ? `${pct}% PI (${view.measure}): ${pi[0].toFixed(3)} to ${pi[1].toFixed(3)} — from the saved fit.`
   : 'Prediction interval unavailable: at least three studies and a finite saved random-effects interval are required.');
  set('ipdTauSummary', Number.isFinite(p.tau2) && p.tau2 >= 0
   ? `τ = ${Math.sqrt(p.tau2).toFixed(4)} (model scale). Use Compute Q-Profile for a separate τ² confidence-interval calculation.`
   : 'Between-study SD is not available for this fit.');
 }
 set('ipdBiasInterpretation', `Egger’s test: t = ${ipdDisplayNumber(egger.t, 2)}, p ${ipdDisplayP(egger.p)}. Begg’s test: z = ${ipdDisplayNumber(begg.z, 2)}, p ${ipdDisplayP(begg.p)}. ${k < 10 ? 'Fewer than 10 studies: interpret these tests cautiously. ' : ''}Funnel asymmetry does not by itself establish publication bias; non-significance does not rule it out.`);
 const effectLabel = document.getElementById('pooledEffect')?.parentElement.querySelector('.stat-label');
 if (effectLabel) effectLabel.textContent = 'Pooled ' + view.measure;
 const ciLabel = document.getElementById('pooledCI')?.parentElement.querySelector('.stat-label');
 if (ciLabel) ciLabel.textContent = pct + '% CI' + (view.cfg.useHKSJ ? ' (HKSJ)' : '');
 const th = document.getElementById('studyResultsBody')?.closest('table').querySelectorAll('thead th')[4];
 if (th) th.textContent = pct + '% CI';
}

function renderAnalysisSummaryCard(r) {
 if (!r || !r.pooled) return;
 const pooled = r.pooled;
 const view = getIPDFittedDisplay(r), cfg = view.cfg;
 const isLogScale = view.ratio;
 const confPct = Math.round(view.level * 100);
 const displayEffect = view.effect;
 const displayLower = view.ci ? view.ci[0] : NaN;
 const displayUpper = view.ci ? view.ci[1] : NaN;

 const kStudies = r.studies ? r.studies.length : 0;
 const totalN = r.studies ? r.studies.reduce(function(sum, s) { return sum + (s.n || 0); }, 0) : 0;
 const tau2 = pooled.tau2;
 const I2 = pooled.I2;
 const pVal = cfg.useHKSJ ? pooled.pHKSJ : pooled.p;
 const methodLabel = cfg.reMethod || 'REML';
 const hksjLabel = cfg.useHKSJ ? ' + HKSJ' : '';

 // Effect measure label
 var measureLabel = 'Effect';
 if (cfg.outcomeType === 'survival') measureLabel = 'HR';
 else if (cfg.outcomeType === 'binary') {
  if (cfg.effectMeasure === 'OR') measureLabel = 'OR';
  else if (cfg.effectMeasure === 'RR') measureLabel = 'RR';
  else if (cfg.effectMeasure === 'RD') measureLabel = 'RD';
  else measureLabel = 'OR';
 } else measureLabel = 'MD';

 // Describe the saved interval without guessing whether a larger outcome is beneficial.
 var interpColor = 'var(--text-secondary)';
 const nullEffect = isLogScale ? 1 : 0;
 var interp = view.ci ? `${confPct}% confidence interval ${displayLower > nullEffect || displayUpper < nullEffect ? 'excludes' : 'includes'} the null effect; p ${ipdDisplayP(pVal)}.`
  : 'Saved confidence limits are unavailable; rerun the analysis before interpreting its interval.';

 // Heterogeneity descriptor
 var hetLabel = 'Low';
 var hetColor = 'var(--accent-success)';
 if (I2 >= 75) { hetLabel = 'High'; hetColor = 'var(--accent-danger)'; }
 else if (I2 >= 50) { hetLabel = 'Moderate'; hetColor = 'var(--accent-warning)'; }
 else if (I2 >= 25) { hetLabel = 'Low-Moderate'; hetColor = 'var(--accent-warning)'; }

 // Build card HTML
 var container = document.getElementById('analysisSummaryCard');
 if (!container) {
  container = document.createElement('div');
  container.id = 'analysisSummaryCard';
  // Insert before the stats-grid inside resultsContent
  var target = document.getElementById('resultsContent');
  if (target) {
   var firstChild = target.querySelector('.stats-grid');
   if (firstChild) {
    target.insertBefore(container, firstChild);
   } else {
    target.prepend(container);
   }
  }
 }

 container.innerHTML =
  '<div style="background:linear-gradient(135deg,rgba(99,102,241,0.08) 0%,rgba(139,92,246,0.08) 100%);border:1px solid var(--accent-primary);border-radius:12px;padding:1.25rem;margin-bottom:1rem;">' +
   '<div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:0.75rem;margin-bottom:0.75rem;">' +
    '<span style="font-size:2rem;font-weight:700;color:var(--accent-primary);">' + displayEffect.toFixed(2) + '</span>' +
    '<span style="font-size:1rem;color:var(--text-secondary);">(' + confPct + '% CI: ' + ipdDisplayNumber(displayLower, 2) + ' to ' + ipdDisplayNumber(displayUpper, 2) + ')</span>' +
    '<span class="badge badge-info" style="font-size:0.7rem;">' + measureLabel + '</span>' +
   '</div>' +
   '<div style="font-size:0.85rem;color:' + interpColor + ';margin-bottom:0.75rem;font-weight:500;">' + interp + '</div>' +
   '<div style="display:flex;flex-wrap:wrap;gap:1rem;font-size:0.8rem;color:var(--text-secondary);">' +
    '<span title="Number of studies"><strong>k</strong> = ' + kStudies + '</span>' +
    '<span title="Total patients"><strong>N</strong> = ' + totalN.toLocaleString() + '</span>' +
    '<span title="Heterogeneity"><strong>I&sup2;</strong> = ' + I2.toFixed(1) + '% <span style="color:' + hetColor + ';">(' + hetLabel + ')</span></span>' +
    '<span title="Between-study variance"><strong>&tau;&sup2;</strong> = ' + (tau2 != null ? tau2.toFixed(4) : 'N/A') + '</span>' +
    '<span title="Estimation method"><strong>Method:</strong> ' + (typeof escapeHTML === 'function' ? escapeHTML(methodLabel) : methodLabel) + hksjLabel + '</span>' +
   '</div>' +
   '<div style="font-size:0.75rem;color:var(--text-secondary);margin-top:0.5rem;">' + ipdPooledI2Note(methodLabel) + '</div>' +
  '</div>';
}



function updateResults() {

 const r = APP.results;

 if (!r || !r.pooled) return;
 const pooled = r.pooled;
 const view = getIPDFittedDisplay(r), cfg = view.cfg;



 const isLogScale = view.ratio;
 const displayEffect = view.effect;
 const displayCI = view.ci ? view.ci.map(x => x.toFixed(2)).join('-') : 'Saved CI unavailable';

 document.getElementById('pooledEffect').textContent = displayEffect.toFixed(2);

 document.getElementById('pooledCI').textContent = displayCI;

 document.getElementById('pooledP').textContent = ipdDisplayP(view.p);

 document.getElementById('pooledI2').textContent = pooled.I2.toFixed(1) + '%';

 // Render analysis summary card
 renderAnalysisSummaryCard(r);

 const tbody = document.getElementById('studyResultsBody');

 tbody.innerHTML = r.studies.map(s => {

 const dispEffect = isLogScale ? Math.exp(s.effect) : s.effect;

 const dispLower = isLogScale ? Math.exp(s.lower) : s.lower;

 const dispUpper = isLogScale ? Math.exp(s.upper) : s.upper;

 const sigClass = s.p < 0.05 ? 'significant' : 'not-significant';



 return `<tr>

 <td>${escapeHTML(s.study)}</td>

 <td>${s.n}</td>

 <td>${s.events}</td>

 <td>${dispEffect.toFixed(2)}</td>

 <td>${dispLower.toFixed(2)} - ${dispUpper.toFixed(2)}</td>

 <td>${(s.weight * 100).toFixed(1)}%</td>

 <td class="${sigClass}">${s.p.toFixed(4)}</td>

 </tr>`;

 }).join('');
 tbody.innerHTML += (r.excludedStudies || []).map(s => `<tr><td>${escapeHTML(String(s.study))}</td><td>${s.n}</td><td colspan="5">Excluded: ${escapeHTML(s.reason)}</td></tr>`).join('');



 const forestCanvas = document.getElementById('forestPlot');

 if (forestCanvas) {
 forestCanvas.hidden = !view.ci;
 let note = document.getElementById('ipdForestStatus');
 if (!note) { note = document.createElement('p'); note.id = 'ipdForestStatus'; note.setAttribute('role', 'status'); forestCanvas.parentElement.appendChild(note); }
 note.textContent = view.ci ? '' : 'Saved confidence limits are unavailable. Rerun the analysis before plotting its interval.';
}
if (forestCanvas && view.ci) {

 const forestStudies = r.studies.map(s => ({

 name: s.study,

 effect: isLogScale ? Math.exp(s.effect) : s.effect,

 lower: isLogScale ? Math.exp(s.lower) : s.lower,

 upper: isLogScale ? Math.exp(s.upper) : s.upper,

 weight: s.weight

 }));



 const forestPooled = { effect: view.effect, lower: view.ci[0], upper: view.ci[1] };

 setTimeout(() => {

 Plots.drawForest(forestCanvas, forestStudies, forestPooled, { nullValue: isLogScale ? 1 : 0 });

 }, 100);

 }



 const funnelCanvas = document.getElementById('funnelPlot');

 if (funnelCanvas) {

 const effects = r.studies.map(s => s.effect);

 const ses = r.studies.map(s => s.se);

 setTimeout(() => {

 Plots.drawFunnel(funnelCanvas, effects, ses, pooled.pooled, { showContour: true });

 }, 100);

 }



 if (cfg.outcomeType === 'survival') {

 const survCanvas = document.getElementById('survivalPlot');

 if (survCanvas) {

 const armMapping = ipdResolveBinaryArmMapping(APP.data || [], cfg.treatmentVar);

 if (armMapping.error) {

 showNotification(armMapping.error, 'warning');

 return;

 }

 const overallArms = ipdSplitBinaryArms(APP.data, cfg.treatmentVar, armMapping);

 const treat1 = overallArms.treat1;

 const treat0 = overallArms.treat0;



 const km1 = SurvivalAnalysis.kaplanMeier(

 treat1.map(d => d[cfg.timeVar]),

 treat1.map(d => d[cfg.eventVar])

 );

 const km0 = SurvivalAnalysis.kaplanMeier(

 treat0.map(d => d[cfg.timeVar]),

 treat0.map(d => d[cfg.eventVar])

 );



 setTimeout(() => {

 Plots.drawSurvival(survCanvas, [

 { name: armMapping.treatmentLabel, data: km1 },

 { name: armMapping.controlLabel, data: km0 }

 ], { showCI: true });

 }, 100);

 }

 }



 document.getElementById('hetI2').textContent = pooled.I2.toFixed(1) + '%';

 document.getElementById('hetTau2').textContent = pooled.tau2.toFixed(4);

 document.getElementById('hetH2').textContent = pooled.H2.toFixed(2);

 document.getElementById('hetQ').textContent = `${pooled.Q.toFixed(2)} (p=${pooled.pQ.toFixed(3)})`;



 const egger = r.studies.length < 3 ? {t: NaN, p: NaN} : PublicationBias.eggerTest(r.studies.map(s => s.effect), r.studies.map(s => s.se));

 const begg = r.studies.length < 2 ? {z: NaN, p: NaN} : PublicationBias.beggTest(r.studies.map(s => s.effect), r.studies.map(s => s.variance));



 document.getElementById('eggerZ').textContent = ipdDisplayNumber(egger.t, 2);

 document.getElementById('eggerP').textContent = ipdDisplayP(egger.p);

 document.getElementById('beggZ').textContent = ipdDisplayNumber(begg.z, 2);

 document.getElementById('beggP').textContent = ipdDisplayP(begg.p);



 const tf = PublicationBias.trimAndFill(r.studies.map(s => s.effect), r.studies.map(s => s.variance));
 document.getElementById('imputedStudies').textContent = tf.error ? (tf.reason === 'no-convergence' ? 'not converged' : 'not computed') : tf.k0;
 if (tf.error) {
  // no trim-and-fill result: say which reason applies, draw nothing as if adjusted
  document.getElementById('adjustedEffect').textContent = ({
   'no-convergence': 'Not computed: did not converge',
   'equal-se': 'Not computed: equal standard errors, no side to choose',
   'too-few': 'Not computed: too few trials (' + r.studies.length + '; ' + (tf.needs === 2 ? 'trim-and-fill needs 2' : 'choosing the side needs 3') + ')'
  })[tf.reason] || ('Not computed: ' + String(tf.error).replace(/^Not computed:\s*/, ''));
  const tfCanvas = document.getElementById('trimFillPlot');
  if (tfCanvas && tfCanvas.getContext) { const c = tfCanvas.getContext('2d'); if (c) c.clearRect(0, 0, tfCanvas.width, tfCanvas.height); }
 } else {

 // Plot the same observed and imputed effects used by the displayed adjustment.
 const trimFillCanvas = document.getElementById('trimFillPlot');
 if (trimFillCanvas) {
   const observed = r.studies.map(s => ({ effect: s.effect, variance: s.variance }));
   const filled = observed.concat(tf.imputedStudies || []);
   setTimeout(() => Plots.drawFunnel(
     trimFillCanvas, filled.map(s => s.effect), filled.map(s => Math.sqrt(s.variance)),
     tf.adjusted.pooled, { showContour: true, observedCount: observed.length }
   ), 100);
 }


 const adjEffect = isLogScale ? Math.exp(tf.adjusted.pooled) : tf.adjusted.pooled;

 const adjLower = isLogScale ? Math.exp(tf.adjusted.pooled - Stats.normalQuantile(1 - (1 - view.level) / 2) *tf.adjusted.se) : tf.adjusted.pooled - Stats.normalQuantile(1 - (1 - view.level) / 2) *tf.adjusted.se;

 const adjUpper = isLogScale ? Math.exp(tf.adjusted.pooled + Stats.normalQuantile(1 - (1 - view.level) / 2) *tf.adjusted.se) : tf.adjusted.pooled + Stats.normalQuantile(1 - (1 - view.level) / 2) *tf.adjusted.se;

 document.getElementById('adjustedEffect').textContent = `${adjEffect.toFixed(2)} (${adjLower.toFixed(2)}-${adjUpper.toFixed(2)})`;
 }

 renderIPDFittedNarratives(r, view, egger, begg);

 // Announce results to screen readers
 let announcer = document.getElementById('analysisAnnouncer');
 if (!announcer) {
  announcer = document.createElement('div');
  announcer.id = 'analysisAnnouncer';
  announcer.setAttribute('role', 'status');
  announcer.setAttribute('aria-live', 'polite');
  announcer.setAttribute('aria-atomic', 'true');
  announcer.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;';
  document.body.appendChild(announcer);
 }
 announcer.textContent = `Analysis complete: pooled effect ${displayEffect.toFixed(4)}, ${r.studies.length} studies, I-squared ${pooled.I2.toFixed(1)}%`;

 }



function runBayesian() {

 if (!APP.results) {

 alert('Please run frequentist analysis first');

 return;

 }



 const effects = APP.results.studies.map(s => s.effect);

 const variances = APP.results.studies.map(s => s.variance);



 const options = {

 iterations: parseInt(document.getElementById('mcmcIter').value) || 10000,

 burnin: parseInt(document.getElementById('mcmcBurnin').value) || 2000,

 chains: parseInt(document.getElementById('mcmcChains').value) || 4,

 priorMuMean: 0,

 priorMuSD: parseFloat(document.getElementById('priorSD').value) || 10,

 priorTauType: document.getElementById('priorTau').value,

 priorTauScale: 1

 };



 const btn = document.querySelector('[onclick="runBayesian()"]');

 btn.textContent = 'Running MCMC...';

 btn.disabled = true;



 setTimeout(() => {

 APP.bayesianResults = BayesianMCMC.runMCMC(effects, variances, options);



 const isLogScale = APP.config.outcomeType === 'survival' ||

 (APP.config.outcomeType === 'binary' && APP.config.effectMeasure !== 'RD');



 const displayMean = isLogScale ? Math.exp(APP.bayesianResults.mu.mean) : APP.bayesianResults.mu.mean;

 const displayMedian = isLogScale ? Math.exp(APP.bayesianResults.mu.median) : APP.bayesianResults.mu.median;

 const displayLower = isLogScale ? Math.exp(APP.bayesianResults.mu.lower) : APP.bayesianResults.mu.lower;

 const displayUpper = isLogScale ? Math.exp(APP.bayesianResults.mu.upper) : APP.bayesianResults.mu.upper;



 document.getElementById('bayesMean').textContent = displayMean.toFixed(2);

 document.getElementById('bayesMedian').textContent = displayMedian.toFixed(2);

 document.getElementById('bayesCrI').textContent = `${displayLower.toFixed(2)}-${displayUpper.toFixed(2)}`;

 document.getElementById('bayesProb').textContent = ((isLogScale ? APP.bayesianResults.probNegative : (1 - APP.bayesianResults.probNegative)) * 100).toFixed(1) + '%';

 document.getElementById('bayesRhat').textContent = APP.bayesianResults.rHat.toFixed(3);



 // Display new convergence diagnostics (ESS, Geweke, convergence status)

 document.getElementById('bayesESS').textContent = APP.bayesianResults.ess.toLocaleString();

 document.getElementById('bayesGeweke').textContent = APP.bayesianResults.geweke.meanZ.toFixed(2);



 const convergedStatus = APP.bayesianResults.converged;

 const convergedEl = document.getElementById('bayesConverged');

 convergedEl.textContent = convergedStatus ? 'PASS' : 'WARN';

 convergedEl.style.color = convergedStatus ? 'var(--accent-success)' : 'var(--accent-warning)';



 // Update convergence note with specific diagnostics

 const noteEl = document.getElementById('bayesConvergenceNote');

 const rhatOK = APP.bayesianResults.rHat < 1.1;

 const essOK = APP.bayesianResults.ess > 400;

 const gewekeOK = APP.bayesianResults.geweke.allPass;



 let noteClass = 'alert-success';

 let noteText = 'All convergence diagnostics passed. Posterior inference is reliable.';

 if (!convergedStatus) {

 noteClass = 'alert-warning';

 const issues = [];

 if (!rhatOK) issues.push('R-hat >= 1.1');

 if (!essOK) issues.push('ESS < 400');

 if (!gewekeOK) issues.push('Geweke |z| >= 2');

 noteText = 'Warning: ' + issues.join(', ') + '. Consider increasing iterations or burn-in.';

 }

 noteEl.className = 'alert ' + noteClass;

 noteEl.innerHTML = noteText;
 { // prior-unit caution (plain text, own element so the convergence note is untouched)
 let cautionEl = document.getElementById('bayesPriorUnitCaution');
 if (!cautionEl) { cautionEl = document.createElement('div'); cautionEl.id = 'bayesPriorUnitCaution'; cautionEl.className = 'alert alert-warning'; cautionEl.setAttribute('role', 'status'); noteEl.insertAdjacentElement('afterend', cautionEl); }
 const cautionText = BayesianMCMC.priorScaleCaution(effects, variances, options);
 cautionEl.textContent = cautionText; cautionEl.style.display = cautionText ? '' : 'none';
 }



 document.getElementById('bayesianResults').style.display = 'block';

 document.getElementById('bayesianPlots').style.display = 'grid';



 const traceCanvas = document.getElementById('tracePlot');

 const posteriorCanvas = document.getElementById('posteriorPlot');



 setTimeout(() => {

 Plots.drawTrace(traceCanvas, APP.bayesianResults.chains.map(c => c.muSamples));

 Plots.drawDensity(posteriorCanvas, APP.bayesianResults.chains.map(c => c.muSamples));

 }, 100);



 btn.textContent = 'Run MCMC';

 btn.disabled = false;

 }, 100);

 }



// The mean of a column over one trial's patients; null when the trial has no number in it.
function ipdTrialMean(studyId, field) {
 const values = APP.data.filter(d => d[APP.config.studyVar || 'study_id'] === studyId).map(d => d[field])
  .filter(x => x !== null && x !== undefined && typeof x !== 'boolean' && String(x).trim() !== '').map(Number).filter(Number.isFinite);
 return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

function runMetaRegression(moderatorArg) {

 if (!APP.results) {

 alert('Please run main analysis first');

 return;

 }



 let moderator = '';
 if (typeof moderatorArg === 'string' && moderatorArg.trim()) {
 moderator = moderatorArg.trim();
 } else {
 const selected = document.querySelectorAll('#moderatorVars .var-chip.selected');
 if (selected.length === 0) {
 alert('Please select at least one moderator variable');
 return;
 }
 moderator = String(selected[0].dataset.var || '').trim();
 }
 if (!moderator) {
 alert('Meta-regression moderator is missing');
 return;
 }



 // A trial with no number for this variable is left out, never counted as 0.
 const used = APP.results.studies.map(s => ({ s, x: ipdTrialMean(s.study, moderator) })).filter(u => u.x !== null);
 const effects = used.map(u => u.s.effect);
 const variances = used.map(u => u.s.variance);
 const modValues = used.map(u => u.x);
 const fixedSlopes = (document.getElementById('metaregType') || {}).value === 'fixed';

 const reg = MetaAnalysis.metaRegression(effects, variances, modValues, fixedSlopes ? 'FE' : 'REML');
 if (reg.error) {
 document.getElementById('metaregResults').style.display = 'none';
 document.getElementById('metaregPlots').style.display = 'none';
 alert(reg.error);
 return;
 }
 const nLeftOut = APP.results.studies.length - used.length;
 if (nLeftOut) showNotification(nLeftOut + ' trial(s) left out: no number for ' + moderator, 'warning');

 const R2 = fixedSlopes ? NaN : MetaAnalysis.metaRegressionR2(effects, variances, reg.tau2);

 document.getElementById('metaregR2').textContent = Number.isFinite(R2) ? (100 * R2).toFixed(1) + '%' : 'Not estimable';

 document.getElementById('metaregTau2').textContent = fixedSlopes ? 'Not used' : reg.tau2.toFixed(4);

 const z = reg.slope / reg.seSlope;

 const p = reg.pValue;

 document.getElementById('metaregQM').textContent = `${(z * z).toFixed(2)} (p=${p.toFixed(3)})`;



 const coefBody = document.getElementById('metaregCoefBody');

 const safeModerator = escapeHTML(moderator);

 coefBody.innerHTML = `

 <tr>

 <td>Intercept</td>

 <td>${reg.intercept.toFixed(4)}</td>

 <td>${reg.seIntercept.toFixed(4)}</td>

 <td>${(reg.intercept - getConfZ() *reg.seIntercept).toFixed(4)} - ${(reg.intercept + getConfZ() *reg.seIntercept).toFixed(4)}</td>

 <td>${(reg.intercept / reg.seIntercept).toFixed(2)}</td>

 <td>${(2 * AlmTail.pnormUpper(Math.abs(reg.intercept / reg.seIntercept))).toFixed(4)}</td>

 </tr>

 <tr>

 <td>${safeModerator}</td>

 <td>${reg.slope.toFixed(4)}</td>

 <td>${reg.seSlope.toFixed(4)}</td>

 <td>${(reg.slope - getConfZ() *reg.seSlope).toFixed(4)} - ${(reg.slope + getConfZ() *reg.seSlope).toFixed(4)}</td>

 <td>${z.toFixed(2)}</td>

 <td class="${p < 0.05 ? 'significant' : ''}">${p.toFixed(4)}</td>

 </tr>

 `;



 document.getElementById('metaregResults').style.display = 'block';

 document.getElementById('metaregPlots').style.display = 'block';



 const bubbleCanvas = document.getElementById('bubblePlot');
 if (bubbleCanvas) {
 const ses = variances.map(v => Math.sqrt(Math.max(1e-12, Number(v) ?? 0)));
 const fallbackDraw = function() {
 const ctx = bubbleCanvas.getContext('2d');
 if (!ctx) return;
 const w = bubbleCanvas.width || 300;
 const h = bubbleCanvas.height || 150;
 const pad = 26;
 const xVals = modValues.map(v => Number(v)).filter(v => Number.isFinite(v));
 const yVals = effects.map(v => Number(v)).filter(v => Number.isFinite(v));
 if (!xVals.length || !yVals.length) return;
 let minX = Math.min(...xVals), maxX = Math.max(...xVals);
 let minY = Math.min(...yVals), maxY = Math.max(...yVals);
 if (Math.abs(maxX - minX) < 1e-9) { minX -= 0.5; maxX += 0.5; }
 if (Math.abs(maxY - minY) < 1e-9) { minY -= 0.5; maxY += 0.5; }
 const rx = maxX - minX;
 const ry = maxY - minY;
 ctx.clearRect(0, 0, w, h);
 ctx.fillStyle = '#ffffff';
 ctx.fillRect(0, 0, w, h);
 ctx.strokeStyle = '#cbd5e1';
 ctx.beginPath();
 ctx.moveTo(pad, h - pad);
 ctx.lineTo(w - pad, h - pad);
 ctx.moveTo(pad, pad);
 ctx.lineTo(pad, h - pad);
 ctx.stroke();
 const xMap = function(v) { return pad + ((v - minX) / rx) * (w - 2 * pad); };
 const yMap = function(v) { return h - pad - ((v - minY) / ry) * (h - 2 * pad); };
 ctx.strokeStyle = '#16a34a';
 ctx.lineWidth = 2;
 ctx.beginPath();
 const y1 = reg.intercept + reg.slope * minX;
 const y2 = reg.intercept + reg.slope * maxX;
 ctx.moveTo(xMap(minX), yMap(y1));
 ctx.lineTo(xMap(maxX), yMap(y2));
 ctx.stroke();
 for (let i = 0; i < modValues.length; i++) {
 const xi = Number(modValues[i]), yi = Number(effects[i]);
 if (!Number.isFinite(xi) || !Number.isFinite(yi)) continue;
 const sei = Math.max(1e-4, Number(ses[i]) || 1);
 const r = Math.max(3, Math.min(12, 4 / sei));
 ctx.globalAlpha = 0.7;
 ctx.fillStyle = '#2563eb';
 ctx.beginPath();
 ctx.arc(xMap(xi), yMap(yi), r, 0, Math.PI * 2);
 ctx.fill();
 ctx.globalAlpha = 1;
 }
 };
 try {
 if (typeof drawBubblePlot === 'function') drawBubblePlot(bubbleCanvas, modValues, effects, ses, reg.slope, reg.intercept, moderator);
 else fallbackDraw();
 } catch (e) {
 fallbackDraw();
 console.warn('Bubble plot rendering failed, used fallback:', e);
 }
 }

 }



 // Moderators for the meta-regression: the numeric columns of the loaded data whose trial averages differ.
 function updateModeratorChips() {
 const box = document.getElementById('moderatorVars');
 if (!box || !APP.data || !APP.data.length) return;
 const cfg = ipdFormAnalysisConfig(), studyVar = cfg.studyVar || 'study_id';
 const mapped = [cfg.studyVar, cfg.treatmentVar, cfg.timeVar, cfg.eventVar];
 const names = Object.keys(APP.data[0]).filter(name => {
 if (mapped.includes(name) || /^(patient|subject|participant|record|row)?[_ ]?id$/i.test(name)) return false;
 const sums = {};
 for (const row of APP.data) {
 const v = row[name];
 if (v === null || v === undefined || typeof v === 'boolean' || String(v).trim() === '') continue;
 if (!Number.isFinite(Number(v))) return false;
 const s = sums[row[studyVar]] || (sums[row[studyVar]] = { sum: 0, n: 0 });
 s.sum += Number(v); s.n++;
 }
 const means = Object.values(sums).map(s => s.sum / s.n);
 return means.length > 1 && Math.max(...means) > Math.min(...means);
 });
 const before = (box.querySelector('.var-chip.selected') || { dataset: {} }).dataset.var;
 const chosen = names.includes(before) ? before : names[0];
 box.innerHTML = names.length ? names.map(name => '<span class="var-chip' + (name === chosen ? ' selected' : '') + '" data-var="' + escapeHTML(name) + '">' + escapeHTML(name) + '</span>').join('')
 : '<span style="color: var(--text-muted); font-size: 0.8rem;">No numeric column whose trial averages differ</span>';
 }
 document.addEventListener('click', event => {
 const chip = event.target.closest && event.target.closest('#moderatorVars .var-chip');
 if (chip) { // one moderator at a time is fitted
 document.querySelectorAll('#moderatorVars .var-chip').forEach(c => c.classList.toggle('selected', c === chip));
 return;
 }
 const tab = event.target.closest && event.target.closest('.nav-tab[data-panel]');
 if (!tab) return;
 if (tab.dataset.panel === 'metareg') updateModeratorChips();
 if (tab.dataset.panel === 'covariates') updateCovariatePanel();
 });



 function showHelp() {

 document.getElementById('helpModal').classList.add('active');

 }

// Help > "Statistical Validation (Verify in R)": the only control that opens the WebR panel (Validate Current
// Analysis, Download R script), which lives in #helpModal's Statistical Validation tab. Before it, showHelp()
// had no caller in the UI, so a user could not reach the panel at all.
function openValidationPanel() {
 document.querySelectorAll('.dropdown').forEach(function (d) {
  d.classList.remove('open');
  var t = d.querySelector('.dropdown-toggle');
  if (t) t.setAttribute('aria-expanded', 'false');
 });
 if (!document.getElementById('helpModal') || !document.getElementById('webrBtnCurrent')) {
  // never expected (ModalManager.closeAll keeps #helpModal); say so rather than throw on a null element
  if (typeof showNotification === 'function') showNotification('The validation panel is not available; please reload the page.', 'warning');
  return;
 }
 showHelp();
 var tab = document.querySelector('#helpTabs .inner-tab[onclick*="\'validation\'"]');
 if (tab) { tab.click(); tab.setAttribute('aria-selected', 'true'); tab.focus(); }
 else switchHelpTab('validation');
}



function closeHelp() {

 document.getElementById('helpModal').classList.remove('active');

 }



function exportAnalysis() {

 if (!APP.results) {

 showNotification('Please run analysis first', 'error');

 return;

 }



 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 modal.innerHTML = `

 <div class="modal">

 <div class="modal-header">

 <div class="modal-title">Export Analysis</div>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div style="display:grid;gap:1rem;">

 <button class="btn btn-primary" onclick="exportHTML();this.closest('.modal-overlay').remove()">

 Export as HTML Report

 </button>

 <button class="btn btn-secondary" onclick="exportPDF();this.closest('.modal-overlay').remove()">

 Export as PDF

 </button>

 <button class="btn btn-secondary" onclick="exportResults('csv');this.closest('.modal-overlay').remove()">

 Export Results as CSV

 </button>

 <button class="btn btn-secondary" onclick="exportRCode();this.closest('.modal-overlay').remove()">

 Generate R Code

 </button>

 <button class="btn btn-secondary" onclick="exportStataCode();this.closest('.modal-overlay').remove()">

 Generate Stata Code

 </button>

 <button class="btn btn-secondary" onclick="exportComprehensiveReportingBundle();this.closest('.modal-overlay').remove()">

 Export Complete Reporting Bundle

 </button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);

 }



function exportHTML() {

 const report = generateReport();

 const blob = new Blob([report], { type: 'text/html' });

 const url = URL.createObjectURL(blob);

 const a = document.createElement('a');

 a.href = url;

 a.download = 'ipd_meta_analysis_report.html';

 a.click();

 showNotification('HTML report exported', 'success');

 }



function exportPDF() {

 if (typeof jspdf === 'undefined' && typeof window.jspdf === 'undefined') {

 showNotification('PDF library not loaded. Exporting as HTML instead.', 'warning');

 exportHTML();

 return;

 }



 const { jsPDF } = window.jspdf;

 const doc = new jsPDF();

 const r = APP.results || {};

 const pooled = r.pooled || {};

 const studies = Array.isArray(r.studies) ? r.studies : [];

 const cfg = APP.config || {};

 const isLogScale = cfg.outcomeType === 'survival' || (cfg.outcomeType === 'binary' && cfg.effectMeasure !== 'RD');

 const bundle = buildComprehensiveReportingBundle();

 const snapshot = bundle && bundle.reportingSnapshot ? bundle.reportingSnapshot : buildReportingCompletenessSnapshot();

 const strictQC = snapshot.strictQC || {};

 const sop = snapshot.sopCompliance || {};

 const ext = snapshot.externalRevalidation || null;

 const extAvail = ext && ext.benchmarkAvailability ? ext.benchmarkAvailability : {};

 const iv = snapshot.independentVerification || null;

 const ivSignoff = iv && iv.independentSignoff ? iv.independentSignoff : { requiredSignoffs: 0, signoffs: [] };

 const signoffs = Array.isArray(ivSignoff.signoffs) ? ivSignoff.signoffs : [];

 const requiredSignoffs = Number(ivSignoff.requiredSignoffs ?? 0);

 const forecast = snapshot.adoptionForecast12 || null;

 const prisma = snapshot.prismaChecklist || {};

 const prismaItems = Array.isArray(prisma.items) ? prisma.items : [];

 const prismaReported = Number.isFinite(Number(prisma.reportedCount))
 ? Number(prisma.reportedCount)
 : prismaItems.filter(function(item) { return !!item.reported; }).length;

 const prismaTotal = Number.isFinite(Number(prisma.totalItems))
 ? Number(prisma.totalItems)
 : prismaItems.length;

 const pageWidth = doc.internal.pageSize.getWidth();

 const pageHeight = doc.internal.pageSize.getHeight();

 const left = 14;

 const right = pageWidth - 14;

 const contentWidth = right - left;

 let y = 18;

 const ensureSpace = function(space) {
 if ((y + space) > (pageHeight - 14)) {
 doc.addPage();
 y = 18;
 }
 };

 const writeWrapped = function(text, options) {
 const opts = options || {};
 const indent = Number(opts.indent || 0);
 const fontSize = Number(opts.fontSize || 10);
 const color = opts.color || [0, 0, 0];
 const maxWidth = Number(opts.maxWidth || (contentWidth - indent));
 const lineGap = Number(opts.lineGap || 5);
 const weight = opts.bold ? 'bold' : 'normal';
 const lines = doc.splitTextToSize(String(text == null ? '' : text), maxWidth);
 doc.setFontSize(fontSize);
 doc.setTextColor(color[0], color[1], color[2]);
 doc.setFont(undefined, weight);
 ensureSpace(lines.length * lineGap + 1);
 doc.text(lines, left + indent, y);
 y += lines.length * lineGap;
 doc.setFont(undefined, 'normal');
 };

 const writeSection = function(title) {
 ensureSpace(12);
 y += 2;
 writeWrapped(title, { fontSize: 13, bold: true, color: [31, 41, 55], lineGap: 6 });
 doc.setDrawColor(229, 231, 235);
 doc.line(left, y - 1.5, right, y - 1.5);
 y += 2;
 };

 const fmtNum = function(v, d) {
 const n = Number(v);
 return Number.isFinite(n) ? n.toFixed(Number.isFinite(Number(d)) ? Number(d) : 3) : 'NA';
 };

 const statusText = function(ok) {
 return ok ? 'PASS' : 'PENDING';
 };

 doc.setFontSize(20);
 doc.setTextColor(79, 70, 229);
 doc.setFont(undefined, 'bold');
 doc.text('IPD Meta-Analysis Report', left, y);
 doc.setFont(undefined, 'normal');
 y += 8;
 writeWrapped('Generated: ' + new Date().toLocaleString(), { fontSize: 9, color: [107, 114, 128], lineGap: 4 });
 y += 1;

 writeSection('Summary');
 const displayEffect = Number.isFinite(Number(pooled.pooled))
 ? (isLogScale ? Math.exp(Number(pooled.pooled)) : Number(pooled.pooled))
 : null;
 writeWrapped('Studies: ' + studies.length, { fontSize: 10, lineGap: 5 });
 writeWrapped('Patients: ' + (Array.isArray(APP.data) ? APP.data.length : 0), { fontSize: 10, lineGap: 5 });
 writeWrapped('Pooled ' + String(cfg.effectMeasure || 'effect') + ': ' + (displayEffect === null ? 'NA' : displayEffect.toFixed(3)), { fontSize: 10, lineGap: 5 });
 writeWrapped('I-squared: ' + fmtNum(pooled.I2, 1) + '%', { fontSize: 10, lineGap: 5 });
 writeWrapped('Tau-squared: ' + fmtNum(pooled.tau2, 4), { fontSize: 10, lineGap: 5 });

 writeSection('Study Results');
 writeWrapped('Study | N | Effect [95% CI] | Weight', { fontSize: 9, bold: true, lineGap: 5 });
 studies.forEach(function(s) {
 const effect = Number(s && s.effect);
 const lower = Number(s && s.lower);
 const upper = Number(s && s.upper);
 const weight = Number(s && s.weight);
 const dispEff = Number.isFinite(effect) ? (isLogScale ? Math.exp(effect) : effect) : null;
 const dispLower = Number.isFinite(lower) ? (isLogScale ? Math.exp(lower) : lower) : null;
 const dispUpper = Number.isFinite(upper) ? (isLogScale ? Math.exp(upper) : upper) : null;
 const row = String((s && s.study) || 'NA').slice(0, 22) +
 ' | ' + (Number.isFinite(Number(s && s.n)) ? Number(s.n) : 'NA') +
 ' | ' + (dispEff === null ? 'NA' : dispEff.toFixed(2)) + ' [' + (dispLower === null ? 'NA' : dispLower.toFixed(2)) + ', ' + (dispUpper === null ? 'NA' : dispUpper.toFixed(2)) + ']' +
 ' | ' + (Number.isFinite(weight) ? ((weight * 100).toFixed(1) + '%') : 'NA');
 writeWrapped(row, { fontSize: 8, lineGap: 4.5 });
 });

 (APP.results.excludedStudies || []).forEach(s => writeWrapped(String(s.study) + ' | Excluded: ' + s.reason, { fontSize: 8, lineGap: 4.5 }));

 writeSection('Reporting Completeness and Governance');
 const completenessRows = [
 { label: 'Data loaded', ok: snapshot.hasData, detail: (snapshot.rows || 0) + ' rows' },
 { label: 'Pooled analysis result', ok: snapshot.hasResults, detail: studies.length + ' studies analyzed' },
 { label: 'Strict QC gate', ok: !!strictQC.pass, detail: 'Score ' + Number(strictQC.qualityScore || 0).toFixed(0) + '%' },
 { label: 'SOP governance compliance', ok: !!sop.pass, detail: sop ? ('Score ' + Number(sop.score || 0).toFixed(0) + '%') : 'Not evaluated' },
 { label: 'External revalidation bundle', ok: !!ext, detail: ext ? 'Ready' : 'Not built' },
 { label: 'Independent verification bundle', ok: !!iv, detail: iv ? 'Ready' : 'Not built' },
 { label: 'Independent signoffs', ok: requiredSignoffs > 0 ? (signoffs.length >= requiredSignoffs) : signoffs.length > 0, detail: signoffs.length + '/' + requiredSignoffs },
 { label: 'Publication package v1', ok: !!snapshot.publicationPackageV1, detail: snapshot.publicationPackageV1 ? 'Ready' : 'Not built' },
 { label: 'Publication package v2', ok: !!snapshot.publicationPackageV2, detail: snapshot.publicationPackageV2 ? 'Ready' : 'Not built' },
 { label: 'PRISMA-IPD checklist', ok: prismaTotal > 0 && prismaReported === prismaTotal, detail: prismaReported + '/' + prismaTotal + ' reported' },
 { label: 'Automation API', ok: !!snapshot.automationAvailable, detail: snapshot.automationAvailable ? 'Available' : 'Unavailable' },
 { label: 'Adoption forecast (12 personas)', ok: !!forecast, detail: forecast ? ((forecast.adoptCount || 0) + '/12 adopted') : 'Not built' }
 ];
 completenessRows.forEach(function(row) {
 writeWrapped('- ' + row.label + ': ' + statusText(row.ok) + ' (' + row.detail + ')', { fontSize: 9, lineGap: 4.8 });
 });

 writeSection('Benchmark Artifact Availability');
 writeWrapped('- Parity artifact: ' + statusText(!!extAvail.parity), { fontSize: 9, lineGap: 4.8 });
 writeWrapped('- Frontier artifact: ' + statusText(!!extAvail.frontier), { fontSize: 9, lineGap: 4.8 });
 writeWrapped('- Simulation artifact: ' + statusText(!!extAvail.simulation), { fontSize: 9, lineGap: 4.8 });
 writeWrapped('- Replication artifact: ' + statusText(!!extAvail.replication), { fontSize: 9, lineGap: 4.8 });

 writeSection('Independent Signoff Ledger');
 if (!signoffs.length) {
 writeWrapped('No independent signoffs recorded.', { fontSize: 9, lineGap: 4.8 });
 } else {
 signoffs.forEach(function(s, idx) {
 const hash = s && s.signoffHash ? String(s.signoffHash) : '';
 const shortHash = hash ? (hash.slice(0, 14) + '...' + hash.slice(-8)) : 'NA';
 const line = '#' + Number((s && s.sequence) || (idx + 1)) +
 ' | ' + String((s && s.reviewer) || 'NA') +
 ' | ' + String((s && s.reviewerEmail) || 'NA') +
 ' | ' + String((s && s.reviewerOrganization) || 'NA').slice(0, 22) +
 ' | ' + String((s && s.decision) || 'agree') +
 ' | ' + String((s && s.date) || 'NA') +
 ' | ' + shortHash;
 writeWrapped(line, { fontSize: 8, lineGap: 4.4 });
 });
 }

 writeSection('PRISMA-IPD Coverage');
 writeWrapped('Reported items: ' + prismaReported + '/' + prismaTotal + ' (' + (prismaTotal > 0 ? ((prismaReported / prismaTotal) * 100).toFixed(1) : '0.0') + '%)', { fontSize: 9, lineGap: 4.8 });
 const missingPrisma = prismaItems.filter(function(item) { return !item.reported; }).slice(0, 8);
 if (missingPrisma.length) {
 writeWrapped('Top missing items:', { fontSize: 9, bold: true, lineGap: 4.8 });
 missingPrisma.forEach(function(item, idx) {
 const id = item.item || item.num || String(idx + 1);
 const desc = String(item.description || item.item || 'NA');
 writeWrapped('- ' + id + ': ' + desc.slice(0, 70), { fontSize: 8.5, lineGap: 4.5, indent: 2 });
 });
 } else {
 writeWrapped('All available checklist items are marked reported.', { fontSize: 9, lineGap: 4.8 });
 }

 writeSection('Reproducibility Hashes');
 writeWrapped('Data hash: ' + String(((snapshot.hashes || {}).dataHash) || 'NA'), { fontSize: 8.5, lineGap: 4.4 });
 writeWrapped('Configuration hash: ' + String(((snapshot.hashes || {}).configHash) || 'NA'), { fontSize: 8.5, lineGap: 4.4 });
 writeWrapped('Results hash: ' + String(((snapshot.hashes || {}).resultsHash) || 'NA'), { fontSize: 8.5, lineGap: 4.4 });

 if ((snapshot.errors || []).length) {
 writeSection('Runtime Warnings');
 snapshot.errors.forEach(function(err) {
 writeWrapped('- ' + String(err), { fontSize: 8.5, lineGap: 4.5 });
 });
 }

 ensureSpace(10);
 y += 2;
 writeWrapped('Generated by IPD Meta-Analysis Pro', { fontSize: 9, color: [107, 114, 128], lineGap: 4.8 });



 doc.save('ipd_meta_analysis.pdf');

 showNotification('PDF exported', 'success');

 }



function exportRCode() {

 const r = APP.results;
 // LIM-P60 L23: refit the DISPLAYED analysis -- the settings saved with these results (not the form's
 // current, possibly never-analysed settings), the study estimates at full precision (String(x)
 // round-trips a double), study labels as valid R strings, and only the packages the script uses.
 const tied = !!(APP.analysisSettings && APP.lastResults === r);
 const cfg = tied ? APP.analysisSettings : APP.config;
 const rNum = x => Number.isFinite(x) ? String(x) : 'NA';
 const rLabel = x => JSON.stringify(String(x == null ? '' : x));
 const level = Number.isFinite(Number(cfg.confLevel)) && cfg.confLevel > 0 && cfg.confLevel < 1 ? Number(cfg.confLevel) : 0.95;
 const method = cfg.reMethod || 'REML';

 const code = `# IPD Meta-Analysis R Code

# Generated by IPD Meta-Analysis Pro
${tied ? '' : '# NOTE: the settings these results were computed under are not recorded; the settings now on the form are used.\n'}


library(metafor)

library(survival)



# Study-level data

study_data <- data.frame(

 study = c(${r.studies.map(s => rLabel(s.study)).join(', ')}),

 n = c(${r.studies.map(s => s.n).join(', ')}),

 effect = c(${r.studies.map(s => rNum(s.effect)).join(', ')}),

 se = c(${r.studies.map(s => rNum(s.se)).join(', ')})

)



# Meta-analysis with the page's saved settings (test = "adhoc" is the page's HKSJ: variance scale floored at 1)

res <- rma(yi = effect, sei = se, data = study_data, method = ${JSON.stringify(method)}, test = ${cfg.useHKSJ ? '"adhoc"' : '"z"'}, level = ${level})

summary(res)



# Forest plot

forest(res, slab = study_data$study)



# Funnel plot

funnel(res)



# Publication bias tests

regtest(res, model = "lm", predictor = "sei") # Egger\'s test (classical weighted regression, as the page computes it)



# Heterogeneity

cat("I-squared:", res$I2, "%\\n")

cat("Tau-squared:", res$tau2, "\\n")

`;

 const blob = new Blob([code], { type: 'text/plain' });

 const url = URL.createObjectURL(blob);

 const a = document.createElement('a');

 a.href = url;

 a.download = 'ipd_meta_analysis.R';

 a.click();

 showNotification('R code exported', 'success');

 }



function exportStataCode() {

 const r = APP.results;

 const code = `* IPD Meta-Analysis Stata Code

* Generated by IPD Meta-Analysis Pro



* Create dataset

clear

input str20 study n effect se

${r.studies.map(s => `"${s.study}" ${s.n} ${s.effect.toFixed(4)} ${s.se.toFixed(4)}`).join('\n')}

end



* Generate variance

gen var = se^2



* Random-effects meta-analysis

metan effect se, random label(namevar=study) effect(${APP.config.effectMeasure})



* Forest plot

metan effect se, random forestplot label(namevar=study)



* Funnel plot

metafunnel effect se



* Egger\'s test

metabias effect se, egger



* Heterogeneity

di "I-squared: " r(I2) "%"

di "Tau-squared: " r(tau2)

`;

 const blob = new Blob([code], { type: 'text/plain' });

 const url = URL.createObjectURL(blob);

 const a = document.createElement('a');

 a.href = url;

 a.download = 'ipd_meta_analysis.do';

 a.click();

 showNotification('Stata code exported', 'success');

 }



function reportingEscapeText(value) {

 if (typeof escapeHTML === 'function') return escapeHTML(String(value == null ? '' : value));

 return String(value == null ? '' : value)
 .replace(/&/g, '&amp;')
 .replace(/</g, '&lt;')
 .replace(/>/g, '&gt;')
 .replace(/"/g, '&quot;')
 .replace(/'/g, '&#39;');

}



function reportingFormatNumber(value, digits) {

 var d = Number.isFinite(Number(digits)) ? Number(digits) : 3;

 var n = Number(value);

 return Number.isFinite(n) ? n.toFixed(d) : 'NA';

}



function reportingFormatPercent(value, digits) {

 var d = Number.isFinite(Number(digits)) ? Number(digits) : 1;

 var n = Number(value);

 return Number.isFinite(n) ? (n * 100).toFixed(d) + '%' : 'NA';

}



function buildReportingCompletenessSnapshot() {

 var hasData = Array.isArray(APP.data) && APP.data.length > 0;

 var hasResults = !!(APP.results && APP.results.pooled);

 var snapshot = {

 generatedAt: new Date().toISOString(),

 hasData: hasData,

 hasResults: hasResults,

 rows: hasData ? APP.data.length : 0,

 studies: 0,

 treatments: 0,

 strictQC: null,

 sopCompliance: null,

 externalRevalidation: null,

 independentVerification: null,

 publicationPackageV1: null,

 publicationPackageV2: null,

 adoptionForecast12: null,

 automationAvailable: typeof IPDAutomationAPI !== 'undefined' && !!IPDAutomationAPI,

 prismaChecklist: null,

 hashes: {},

 errors: []

 };



 var safeRun = function(label, fn) {

 try {

 return fn();

 } catch (e) {

 snapshot.errors.push(label + ': ' + String(e && e.message ? e.message : e));

 return null;

 }

 };



 var hashFn = (typeof sopGovHashSync === 'function') ? sopGovHashSync : function(value) {

 var str;

 try {

 str = JSON.stringify(value);

 } catch (e) {

 str = String(value);

 }

 var h = 0;

 for (var i = 0; i < str.length; i++) {

 h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;

 }

 return 'hash_' + (h >>> 0).toString(16).padStart(8, '0');

 };



 if (hasData) {

 var studyVar = (APP.config && APP.config.studyVar) ? APP.config.studyVar : 'study_id';

 var treatmentVar = (APP.config && APP.config.treatmentVar) ? APP.config.treatmentVar : 'treatment';

 snapshot.studies = safeRun('count_studies', function() {
 return new Set(APP.data.map(function(row) { return row[studyVar]; })).size;
 }) ?? 0;

 snapshot.treatments = safeRun('count_treatments', function() {
 return new Set(APP.data.map(function(row) { return row[treatmentVar]; })).size;
 }) ?? 0;

 }



 if (hasData && typeof runStrictPreAnalysisQCGate === 'function') {

 if (!APP.lastStrictQCReport) {

 APP.lastStrictQCReport = safeRun('strict_qc', function() {
 return runStrictPreAnalysisQCGate({ silent: true, mode: 'reporting_export' });
 });

 }

 snapshot.strictQC = APP.lastStrictQCReport || null;

 }



 if ((APP.config && APP.config.sopLockEnabled) || APP.sopLock) {

 if (!APP.lastSOPComplianceReport && typeof SOPGovernance !== 'undefined' && SOPGovernance && typeof SOPGovernance.complianceCheck === 'function') {

 APP.lastSOPComplianceReport = safeRun('sop_compliance', function() {
 return SOPGovernance.complianceCheck({ silent: true, mode: 'reporting_export' });
 });

 }

 snapshot.sopCompliance = APP.lastSOPComplianceReport || null;

 }



 if (hasData && typeof buildExternalRevalidationBundleV1 === 'function') {

 if (!APP.lastExternalRevalidationBundle) {

 APP.lastExternalRevalidationBundle = safeRun('external_revalidation_bundle', function() {
 return buildExternalRevalidationBundleV1();
 });

 }

 snapshot.externalRevalidation = APP.lastExternalRevalidationBundle || null;

 }



 if (hasData && typeof buildIndependentVerificationChallengeBundle === 'function') {

 if (!APP.lastIndependentVerificationBundle) {

 APP.lastIndependentVerificationBundle = safeRun('independent_verification_bundle', function() {
 return buildIndependentVerificationChallengeBundle();
 });

 }

 snapshot.independentVerification = APP.lastIndependentVerificationBundle || null;

 }



 if (hasData && typeof buildIPDPublicationPackage === 'function') {

 if (!APP.beyondR40PublicationPackage) {

 APP.beyondR40PublicationPackage = safeRun('publication_package_v1', function() {
 return buildIPDPublicationPackage();
 });

 }

 snapshot.publicationPackageV1 = APP.beyondR40PublicationPackage || null;

 }



 if (hasData && typeof buildIPDPublicationPackageV2 === 'function') {

 if (!APP.beyondR40PublicationPackageV2) {

 APP.beyondR40PublicationPackageV2 = safeRun('publication_package_v2', function() {
 return buildIPDPublicationPackageV2();
 });

 }

 snapshot.publicationPackageV2 = APP.beyondR40PublicationPackageV2 || null;

 }



 if (hasData && typeof buildPersonaAdoptionForecast12 === 'function') {

 if (!APP.lastPersonaAdoptionForecast12) {

 APP.lastPersonaAdoptionForecast12 = safeRun('adoption_forecast_12', function() {
 return buildPersonaAdoptionForecast12();
 });

 }

 snapshot.adoptionForecast12 = APP.lastPersonaAdoptionForecast12 || null;

 }



 if (typeof generatePRISMAChecklist === 'function') {

 snapshot.prismaChecklist = safeRun('prisma_checklist', function() {
 return generatePRISMAChecklist(APP.results || {}, APP.config || {});
 });

 }



 snapshot.hashes = {

 dataHash: hasData ? hashFn(APP.data) : null,

 configHash: hashFn(APP.config || {}),

 resultsHash: hasResults ? hashFn(APP.results) : null

 };



 return snapshot;

}



function buildComprehensiveReportingBundleMarkdown(bundle) {

 var b = bundle || {};

 var s = b.reportingSnapshot || {};

 var strictQC = s.strictQC || {};

 var sop = s.sopCompliance || {};

 var iv = s.independentVerification || {};

 var ivSignoff = iv.independentSignoff || {};

 var forecast = s.adoptionForecast12 || {};

 var prisma = s.prismaChecklist || {};

 var prismaItems = Array.isArray(prisma.items) ? prisma.items : [];

 var reported = Number(prisma.reportedCount);

 if (!Number.isFinite(reported)) {
 reported = prismaItems.filter(function(item) { return !!item.reported; }).length;
 }

 var total = Number(prisma.totalItems);

 if (!Number.isFinite(total)) {
 total = prismaItems.length;
 }

 var lines = [];

 lines.push('# IPD Comprehensive Reporting Bundle');
 lines.push('');
 lines.push('- Generated: `' + (b.generatedAt || 'NA') + '`');
 lines.push('- Has data: `' + (s.hasData ? 'Yes' : 'No') + '`');
 lines.push('- Has pooled results: `' + (s.hasResults ? 'Yes' : 'No') + '`');
 lines.push('- Rows: `' + (s.rows || 0) + '`');
 lines.push('- Studies: `' + (s.studies || 0) + '`');
 lines.push('- Treatments: `' + (s.treatments || 0) + '`');
 lines.push('');
 lines.push('## Validation and Governance');
 lines.push('');
 lines.push('- Strict QC pass: `' + (strictQC.pass ? 'Yes' : 'No') + '`');
 lines.push('- Strict QC score: `' + Number(strictQC.qualityScore || 0).toFixed(0) + '%`');
 lines.push('- SOP compliance pass: `' + (sop.pass ? 'Yes' : 'No') + '`');
 lines.push('- SOP compliance score: `' + Number(sop.score || 0).toFixed(0) + '%`');
 lines.push('- External revalidation bundle: `' + (s.externalRevalidation ? 'Ready' : 'Not ready') + '`');
 lines.push('- Independent verification bundle: `' + (s.independentVerification ? 'Ready' : 'Not ready') + '`');
 lines.push('- Signoffs: `' + ((ivSignoff.signoffs || []).length || 0) + '/' + (ivSignoff.requiredSignoffs || 0) + '`');
 lines.push('');
 lines.push('## Reporting Coverage');
 lines.push('');
 lines.push('- Publication package v1: `' + (s.publicationPackageV1 ? 'Ready' : 'Not ready') + '`');
 lines.push('- Publication package v2: `' + (s.publicationPackageV2 ? 'Ready' : 'Not ready') + '`');
 lines.push('- PRISMA-IPD checklist: `' + reported + '/' + total + ' (' + (total > 0 ? ((reported / total) * 100).toFixed(1) : '0.0') + '%)`');
 lines.push('- Adoption forecast: `' + (s.adoptionForecast12 ? ((forecast.adoptCount || 0) + '/12') : 'Not available') + '`');
 lines.push('- Automation API available: `' + (s.automationAvailable ? 'Yes' : 'No') + '`');
 lines.push('');
 lines.push('## Reproducibility Hashes');
 lines.push('');
 lines.push('- dataHash: `' + (((s.hashes || {}).dataHash) || 'NA') + '`');
 lines.push('- configHash: `' + (((s.hashes || {}).configHash) || 'NA') + '`');
 lines.push('- resultsHash: `' + (((s.hashes || {}).resultsHash) || 'NA') + '`');
 lines.push('');
 lines.push('## Notes');
 lines.push('');
 lines.push('- Use this bundle as a high-level audit/reporting index and pair it with publication package + revalidation bundle for submissions.');
 if ((s.errors || []).length) {
 lines.push('- Runtime warnings/errors:');
 (s.errors || []).forEach(function(err) { lines.push('  - ' + String(err)); });
 }
 return lines.join('\n') + '\n';

}



function buildComprehensiveReportingBundle() {

 var snapshot = buildReportingCompletenessSnapshot();

 var pooled = (APP.results && APP.results.pooled) ? APP.results.pooled : null;

 var bundle = {

 title: 'IPD Comprehensive Reporting Bundle',

 version: '1.0',

 generatedAt: new Date().toISOString(),

 application: 'IPD Meta-Analysis Pro',

 reportingSnapshot: snapshot,

 pooledSummary: pooled ? {
 pooled: pooled.pooled,
 lower: pooled.lower,
 upper: pooled.upper,
 se: pooled.se,
 pValue: pooled.pValue,
 I2: pooled.I2,
 tau2: pooled.tau2
 } : null

 };

 bundle.markdown = buildComprehensiveReportingBundleMarkdown(bundle);

 APP.lastComprehensiveReportingBundle = bundle;

 return bundle;

}



function exportComprehensiveReportingBundle() {

 if (!APP.results) {

 showNotification('Run analysis first to export complete reporting bundle', 'warning');

 return null;

 }

 var bundle = buildComprehensiveReportingBundle();

 if (!bundle) {

 showNotification('Could not build complete reporting bundle', 'error');

 return null;

 }

 var stamp = new Date().toISOString().replace(/[:.]/g, '-');

 var blobJson = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });

 var urlJson = URL.createObjectURL(blobJson);

 var aJson = document.createElement('a');

 aJson.href = urlJson;

 aJson.download = 'ipd_complete_reporting_bundle_' + stamp + '.json';

 aJson.click();

 URL.revokeObjectURL(urlJson);

 var blobMd = new Blob([bundle.markdown || buildComprehensiveReportingBundleMarkdown(bundle)], { type: 'text/markdown' });

 var urlMd = URL.createObjectURL(blobMd);

 var aMd = document.createElement('a');

 aMd.href = urlMd;

 aMd.download = 'ipd_complete_reporting_bundle_' + stamp + '.md';

 aMd.click();

 URL.revokeObjectURL(urlMd);

 showNotification('Complete reporting bundle exported (JSON + MD)', 'success');

 return bundle;

}



function generateReport() {

 const r = APP.results || {};

 const pooled = r.pooled || {};

 const studies = Array.isArray(r.studies) ? r.studies : [];

 const cfg = APP.config || {};

 const isLogScale = cfg.outcomeType === 'survival' ||

 (cfg.outcomeType === 'binary' && cfg.effectMeasure !== 'RD');

 const bundle = buildComprehensiveReportingBundle();

 const snapshot = bundle && bundle.reportingSnapshot ? bundle.reportingSnapshot : buildReportingCompletenessSnapshot();

 const esc = reportingEscapeText;

 const statusBadge = function(ok) {
 return ok ? '<span class="status-pass">PASS</span>' : '<span class="status-fail">PENDING</span>';
 };

 const displayPooled = Number.isFinite(Number(pooled.pooled))
 ? (isLogScale ? Math.exp(Number(pooled.pooled)) : Number(pooled.pooled))
 : null;

 const strictQC = snapshot.strictQC || {};

 const sop = snapshot.sopCompliance || {};

 const ext = snapshot.externalRevalidation || null;

 const extAvail = ext && ext.benchmarkAvailability ? ext.benchmarkAvailability : {};

 const iv = snapshot.independentVerification || null;

 const ivSignoff = iv && iv.independentSignoff ? iv.independentSignoff : { requiredSignoffs: 0, signoffs: [] };

 const signoffs = Array.isArray(ivSignoff.signoffs) ? ivSignoff.signoffs : [];

 const requiredSignoffs = Number(ivSignoff.requiredSignoffs ?? 0);

 const forecast = snapshot.adoptionForecast12 || null;

 const prisma = snapshot.prismaChecklist || {};

 const prismaItems = Array.isArray(prisma.items) ? prisma.items : [];

 const prismaReported = Number.isFinite(Number(prisma.reportedCount))
 ? Number(prisma.reportedCount)
 : prismaItems.filter(function(item) { return !!item.reported; }).length;

 const prismaTotal = Number.isFinite(Number(prisma.totalItems))
 ? Number(prisma.totalItems)
 : prismaItems.length;

 const completenessRows = [
 { label: 'Data loaded', ok: snapshot.hasData, detail: (snapshot.rows || 0) + ' rows' },
 { label: 'Pooled analysis result', ok: snapshot.hasResults, detail: studies.length + ' studies analyzed' },
 { label: 'Strict QC gate', ok: !!strictQC.pass, detail: 'Score ' + Number(strictQC.qualityScore || 0).toFixed(0) + '%' },
 { label: 'SOP governance compliance', ok: !!sop.pass, detail: sop ? ('Score ' + Number(sop.score || 0).toFixed(0) + '%') : 'Not evaluated' },
 { label: 'External revalidation bundle', ok: !!ext, detail: ext ? 'Ready' : 'Not built' },
 { label: 'Independent verification bundle', ok: !!iv, detail: iv ? 'Ready' : 'Not built' },
 { label: 'Independent signoffs', ok: requiredSignoffs > 0 ? (signoffs.length >= requiredSignoffs) : signoffs.length > 0, detail: signoffs.length + '/' + requiredSignoffs },
 { label: 'Publication package v1', ok: !!snapshot.publicationPackageV1, detail: snapshot.publicationPackageV1 ? 'Ready' : 'Not built' },
 { label: 'Publication package v2', ok: !!snapshot.publicationPackageV2, detail: snapshot.publicationPackageV2 ? 'Ready' : 'Not built' },
 { label: 'PRISMA-IPD checklist', ok: prismaTotal > 0 && prismaReported === prismaTotal, detail: prismaReported + '/' + prismaTotal + ' reported' },
 { label: 'Automation API', ok: !!snapshot.automationAvailable, detail: snapshot.automationAvailable ? 'Available' : 'Unavailable' },
 { label: 'Adoption forecast (12 personas)', ok: !!forecast, detail: forecast ? ((forecast.adoptCount || 0) + '/12 adopted') : 'Not built' }
 ];

 const completenessTableRows = completenessRows.map(function(row) {
 return '<tr><td>' + esc(row.label) + '</td><td>' + statusBadge(row.ok) + '</td><td>' + esc(row.detail) + '</td></tr>';
 }).join('');

 const signoffRows = signoffs.length ? signoffs.map(function(s, idx) {
 var hash = s && s.signoffHash ? String(s.signoffHash) : '';
 var shortHash = hash ? (hash.slice(0, 14) + '...' + hash.slice(-8)) : 'NA';
 return '<tr>' +
 '<td>' + esc(Number(s.sequence || (idx + 1))) + '</td>' +
 '<td>' + esc(s.reviewer || 'NA') + '</td>' +
 '<td>' + esc(s.reviewerEmail || 'NA') + '</td>' +
 '<td>' + esc(s.reviewerOrganization || 'NA') + '</td>' +
 '<td>' + esc(s.reviewerRole || 'NA') + '</td>' +
 '<td>' + esc(s.decision || 'agree') + '</td>' +
 '<td>' + esc(s.date || 'NA') + '</td>' +
 '<td><code>' + esc(shortHash) + '</code></td>' +
 '</tr>';
 }).join('') : '<tr><td colspan="8">No independent signoffs recorded.</td></tr>';

 const prismaRows = prismaItems.length ? prismaItems.slice(0, 20).map(function(item, idx) {
 var itemId = item.item || item.num || String(idx + 1);
 var status = item.reported ? '<span class="status-pass">REPORTED</span>' : '<span class="status-fail">MISSING</span>';
 return '<tr>' +
 '<td>' + esc(itemId) + '</td>' +
 '<td>' + esc(item.section || 'NA') + '</td>' +
 '<td>' + esc(item.description || item.item || 'NA') + '</td>' +
 '<td>' + status + '</td>' +
 '<td>' + esc(item.location || 'NA') + '</td>' +
 '</tr>';
 }).join('') : '<tr><td colspan="5">PRISMA checklist data not available.</td></tr>';

 const benchmarkRows = ext ? [
 { name: 'Parity artifact', ok: !!extAvail.parity },
 { name: 'Frontier artifact', ok: !!extAvail.frontier },
 { name: 'Simulation artifact', ok: !!extAvail.simulation },
 { name: 'Replication artifact', ok: !!extAvail.replication }
 ].map(function(item) {
 return '<tr><td>' + esc(item.name) + '</td><td>' + statusBadge(item.ok) + '</td></tr>';
 }).join('') : '<tr><td colspan="2">External revalidation bundle not available.</td></tr>';

 const runtimeWarning = (snapshot.errors || []).length
 ? '<div class="warn-box"><strong>Runtime warnings:</strong><ul>' +
 snapshot.errors.map(function(err) { return '<li>' + esc(err) + '</li>'; }).join('') +
 '</ul></div>'
 : '';

 return `<!DOCTYPE html>

<html>

<head>

 <title>IPD Meta-Analysis Report</title>

 <style>
 body{font-family:Arial,sans-serif;max-width:1100px;margin:0 auto;padding:2rem;line-height:1.5;color:#111827}
 h1{color:#4f46e5;margin-bottom:0.25rem}
 h2{color:#1f2937;margin-top:1.8rem;border-bottom:2px solid #e5e7eb;padding-bottom:0.35rem}
 h3{color:#374151;margin-top:1.2rem}
 table{width:100%;border-collapse:collapse;margin:0.75rem 0 1rem 0;font-size:0.9rem}
 th,td{padding:0.55rem;text-align:left;border:1px solid #e5e7eb;vertical-align:top}
 th{background:#f8fafc}
 .stat-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:0.75rem;margin:1rem 0}
 .stat{border:1px solid #e5e7eb;border-radius:8px;padding:0.75rem;background:#fafafa}
 .stat-value{font-size:1.35rem;font-weight:700;color:#4f46e5}
 .stat-label{font-size:0.78rem;color:#6b7280;text-transform:uppercase;letter-spacing:0.35px}
 .status-pass{display:inline-block;padding:0.15rem 0.5rem;border-radius:999px;background:#dcfce7;color:#166534;font-size:0.75rem;font-weight:700}
 .status-fail{display:inline-block;padding:0.15rem 0.5rem;border-radius:999px;background:#fee2e2;color:#991b1b;font-size:0.75rem;font-weight:700}
 .warn-box{border:1px solid #f59e0b;background:#fffbeb;border-radius:8px;padding:0.75rem 0.9rem;font-size:0.86rem}
 code{font-size:0.78rem;background:#f3f4f6;padding:0.1rem 0.25rem;border-radius:4px}
 .muted{color:#6b7280;font-size:0.86rem}
 </style>

</head>

<body>

 <h1>IPD Meta-Analysis Report</h1>

 <p class="muted">Generated: ${new Date().toLocaleString()}</p>

 <h2>Summary</h2>
 <div class="stat-grid">
 <div class="stat"><div class="stat-value">${studies.length}</div><div class="stat-label">Studies</div></div>
 <div class="stat"><div class="stat-value">${Array.isArray(APP.data) ? APP.data.length : 0}</div><div class="stat-label">Patients</div></div>
 <div class="stat"><div class="stat-value">${displayPooled === null ? 'NA' : displayPooled.toFixed(2)}</div><div class="stat-label">Pooled ${esc(cfg.effectMeasure || 'effect')}</div></div>
 <div class="stat"><div class="stat-value">${reportingFormatNumber(pooled.I2, 1)}%</div><div class="stat-label">I-squared</div></div>
 </div>

 <h2>Study Results</h2>
 <table>
 <thead><tr><th>Study</th><th>N</th><th>Effect</th><th>95% CI</th><th>Weight</th></tr></thead>
 <tbody>
 ${studies.map(function(s) {
 var eff = Number(s.effect);
 var lower = Number(s.lower);
 var upper = Number(s.upper);
 var w = Number(s.weight);
 var dispEff = Number.isFinite(eff) ? (isLogScale ? Math.exp(eff) : eff) : null;
 var dispLow = Number.isFinite(lower) ? (isLogScale ? Math.exp(lower) : lower) : null;
 var dispUpp = Number.isFinite(upper) ? (isLogScale ? Math.exp(upper) : upper) : null;
 return '<tr>' +
 '<td>' + esc(s.study || 'NA') + '</td>' +
 '<td>' + esc(Number.isFinite(Number(s.n)) ? Number(s.n) : 'NA') + '</td>' +
 '<td>' + (dispEff === null ? 'NA' : dispEff.toFixed(2)) + '</td>' +
 '<td>' + (dispLow === null ? 'NA' : dispLow.toFixed(2)) + ' - ' + (dispUpp === null ? 'NA' : dispUpp.toFixed(2)) + '</td>' +
 '<td>' + (Number.isFinite(w) ? (w * 100).toFixed(1) + '%' : 'NA') + '</td>' +
 '</tr>';
 }).join('')}
 </tbody>
 </table>

 ${(APP.results.excludedStudies || []).map(s => '<p>' + esc(String(s.study)) + ': Excluded: ' + esc(s.reason) + '</p>').join('')}

 <h2>Heterogeneity</h2>
 <p>Q = ${reportingFormatNumber(pooled.Q, 2)}, df = ${Number.isFinite(Number(pooled.df)) ? Number(pooled.df) : 'NA'}, p = ${reportingFormatNumber(pooled.pQ, 4)}</p>
 <p>I² = ${reportingFormatNumber(pooled.I2, 1)}%, τ² = ${reportingFormatNumber(pooled.tau2, 4)}</p>

 <h2>Methods</h2>
 <p>Analysis type: ${esc(cfg.analysisApproach || 'NA')}</p>
 <p>Outcome type: ${esc(cfg.outcomeType || 'NA')}</p>
 <p>Effect measure: ${esc(cfg.effectMeasure || 'NA')}</p>
 <p>Heterogeneity estimator: ${esc(cfg.reMethod || 'NA')}</p>
 ${cfg.useHKSJ ? '<p>Hartung-Knapp-Sidik-Jonkman adjustment applied.</p>' : ''}

 <h2>Reporting Completeness and Governance</h2>
 <table>
 <thead><tr><th>Check</th><th>Status</th><th>Detail</th></tr></thead>
 <tbody>${completenessTableRows}</tbody>
 </table>

 <h3>Benchmark Artifact Availability</h3>
 <table>
 <thead><tr><th>Artifact</th><th>Status</th></tr></thead>
 <tbody>${benchmarkRows}</tbody>
 </table>

 <h3>Independent Signoff Ledger</h3>
 <table>
 <thead><tr><th>#</th><th>Reviewer</th><th>Email</th><th>Organization</th><th>Role</th><th>Decision</th><th>Date</th><th>Hash</th></tr></thead>
 <tbody>${signoffRows}</tbody>
 </table>

 <h3>PRISMA-IPD Coverage (Top 20 Items)</h3>
 <p>Reported items: <strong>${prismaReported}/${prismaTotal}</strong> (${prismaTotal > 0 ? ((prismaReported / prismaTotal) * 100).toFixed(1) : '0.0'}%).</p>
 <table>
 <thead><tr><th>Item</th><th>Section</th><th>Description</th><th>Status</th><th>Location</th></tr></thead>
 <tbody>${prismaRows}</tbody>
 </table>

 <h3>Reproducibility Hashes</h3>
 <table>
 <thead><tr><th>Object</th><th>Hash</th></tr></thead>
 <tbody>
 <tr><td>Data</td><td><code>${esc((snapshot.hashes || {}).dataHash || 'NA')}</code></td></tr>
 <tr><td>Configuration</td><td><code>${esc((snapshot.hashes || {}).configHash || 'NA')}</code></td></tr>
 <tr><td>Results</td><td><code>${esc((snapshot.hashes || {}).resultsHash || 'NA')}</code></td></tr>
 </tbody>
 </table>

 ${runtimeWarning}

 <hr>
 <p><em>Generated by IPD Meta-Analysis Pro</em></p>

 <div id="methodologyDisclaimer" style="display:none; position:fixed; bottom:20px; right:20px; max-width:420px; background:#ffffff; border:1px solid #d1d5db; border-radius:12px; padding:16px; box-shadow:0 10px 25px rgba(0,0,0,0.12); z-index:1000;">
 <button onclick="this.parentElement.style.display='none'" style="position:absolute;top:8px;right:8px;background:none;border:none;color:#6b7280;cursor:pointer;font-size:1.2rem;">&times;</button>
 <h4 style="margin:0 0 8px 0;color:#374151;">Methodology Note</h4>
 <p style="font-size:0.85rem;color:#4b5563;margin:0;">
 This browser-based tool provides <strong>approximate</strong> implementations of statistical methods for educational and exploratory purposes.
 For publication-quality analyses, validate results against R (metafor, lme4, survival) or Stata reference implementations.
 </p>
 <p style="font-size:0.75rem;color:#6b7280;margin:8px 0 0 0;">
 <a href="#" onclick="showAllCitations();return false;" style="color:#2563eb;">View methodological references</a>
 </p>
 </div>

 <scr` + `ipt>
 if (!localStorage.getItem('disclaimerSeen')) {
 setTimeout(function() {
 var el = document.getElementById('methodologyDisclaimer');
 if (el) el.style.display = 'block';
 localStorage.setItem('disclaimerSeen', 'true');
 }, 2000);
 }
 </scr` + `ipt>

</body>

</html>`;

 }



/* moved to dev/modules/export_schema_module.js: function exportResults */

function downloadForest(format) {

 const canvas = document.getElementById('forestPlot');

 downloadCanvas(canvas, 'forest_plot', format);

 }



function downloadFunnel(format) {

 const canvas = document.getElementById('funnelPlot');

 downloadCanvas(canvas, 'funnel_plot', format);

 }



function downloadNetwork(format) {

 const canvas = document.getElementById('networkPlot');

 downloadCanvas(canvas, 'network_plot', format);

 }



function downloadSurvivalPlot(format) {

 const canvas = document.getElementById('survivalPlotLarge') || document.getElementById('survivalPlot');

 if (!canvas) {

 showNotification('Survival plot is not available to download.', 'warning');

 return;

 }

 downloadCanvas(canvas, 'survival_plot', format || 'png');

}



function downloadCanvas(canvas, name, format) {
 if (!canvas || !canvas.width || !canvas.height) {
  showNotification('Run the required analysis before exporting this plot.', 'warning');
  return;
 }
 if (name === 'forest_plot' && (!APP.results || !getIPDFittedDisplay(APP.results).ci)) {
  showNotification('Saved confidence limits are unavailable. Rerun the analysis before exporting.', 'warning');
  return;
 }

 if (format === 'png') {

 const link = document.createElement('a');

 link.download = `${name}.png`;

 link.href = canvas.toDataURL('image/png');

 link.click();

 } else if (format === 'svg') {

 // Generate publication-quality SVG for forest plot

 let svg;
 try { svg = generateForestPlotSVG(canvas, name); }
 catch (error) { showNotification(error.message, 'warning'); return; }

 const blob = new Blob([svg], { type: 'image/svg+xml' });

 const url = URL.createObjectURL(blob);

 const link = document.createElement('a');

 link.download = `${name}.svg`;

 link.href = url;

 link.click();

 URL.revokeObjectURL(url);

 showNotification(name === 'forest_plot' ? 'Vector forest SVG exported from saved results.' : 'Canvas image exported inside an SVG wrapper (not editable vectors).', 'success');

 }

 }



// Generate publication-quality SVG from forest plot data

// Provides vector graphics for journal submission

function generateForestPlotSVG(canvas, name) {

 // Non-forest requests must export that canvas, never substitute a forest.
 if (name !== 'forest_plot') return generateCanvasBackedSVG(canvas, canvas.width, canvas.height);
 const width = Math.max(800, canvas.width);
 const height = Math.max(400, canvas.height, 140 + 30 * (APP.results?.studies?.length || 0));



 // Get results data for SVG generation

 const results = APP.results;

 if (!results || !results.studies) {

 // Fallback: convert canvas to embedded image in SVG

 return generateCanvasBackedSVG(canvas, width, height);

 }



 const studies = results.studies;

 const pooled = results.pooled;

 const view = getIPDFittedDisplay(results);
 if (!view.ci || !Number.isFinite(view.effect) || !studies.length) throw new Error('Finite saved confidence limits are required for SVG export.');
 const isLogScale = view.ratio;
 const confPct = Math.round(view.level * 100);



 // Reserve separate baselines for tick text and the x-axis label.
 const margin = { ...PlotDefaults.largeLabel(), bottom: 80 };

 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 // Saved intervals are the same as those displayed on screen. Include the
 // null and pad additively; multiplicative padding clips negative intervals.
 const effects = studies.map(s => view.transform(s.effect));
 const lowers = studies.map(s => view.transform(s.lower));
 const uppers = studies.map(s => view.transform(s.upper));
 if (!studies.every(s => [s.effect, s.lower, s.upper].every(Number.isFinite))
     || ![...effects, ...lowers, ...uppers].every(Number.isFinite)) {
  throw new Error('Finite saved study intervals are required for SVG export.');
 }
 const nullValue = isLogScale ? 1 : 0;
 const lo = Math.min(...lowers, view.ci[0], nullValue);
 const hi = Math.max(...uppers, view.ci[1], nullValue);
 const pad = Math.max((hi - lo) * .08, 1e-6);
 const minVal = lo - pad, maxVal = hi + pad;

 const xScale = (val) => margin.left + ((val - minVal) / (maxVal - minVal)) * plotWidth;

 const rowHeight = plotHeight / (studies.length + 2);



 let svg = `<?xml version="1.0" encoding="UTF-8"?>

<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">

 <style>

 .study-label { font-family: Arial, sans-serif; font-size: 11px; fill: #333; }

 .effect-label { font-family: Arial, sans-serif; font-size: 10px; fill: #333; text-anchor: end; }

 .pooled-label { font-family: Arial, sans-serif; font-size: 12px; font-weight: bold; fill: #333; }

 .axis-label { font-family: Arial, sans-serif; font-size: 12px; fill: #333; text-anchor: middle; }

 .title { font-family: Arial, sans-serif; font-size: 14px; font-weight: bold; fill: #333; text-anchor: middle; }

 .tick-label { font-family: Arial, sans-serif; font-size: 10px; fill: #666; text-anchor: middle; }

 </style>



 <!-- Background -->

 <rect width="${width}" height="${height}" fill="white"/>



 <!-- Title -->

 <text x="${width/2}" y="30" class="title">Forest Plot - ${escapeHTML(view.measure)}</text>



 <!-- Null effect line -->

 <line x1="${xScale(nullValue)}" y1="${margin.top}" x2="${xScale(nullValue)}" y2="${height - margin.bottom + 20}" stroke="#999" stroke-dasharray="4,4" stroke-width="1"/>

`;



 // Add study rows

 studies.forEach((study, i) => {

 const y = margin.top + (i + 0.5) * rowHeight;

 const effect = effects[i];

 const lower = lowers[i];

 const upper = uppers[i];

 const weight = study.weight || (1 / study.variance);

 const maxWeight = Math.max(...studies.map(s => s.weight || (1 / s.variance)));

 const squareSize = 4 + (weight / maxWeight) * 12;



 // Study label

 svg += ` <text x="${margin.left - 10}" y="${y + 4}" class="study-label" text-anchor="end">${escapeHTML(study.study)}</text>\n`;



 // Confidence interval line

 svg += ` <line x1="${xScale(lower)}" y1="${y}" x2="${xScale(upper)}" y2="${y}" stroke="#333" stroke-width="1.5"/>\n`;



 // CI whiskers

 svg += ` <line x1="${xScale(lower)}" y1="${y - 4}" x2="${xScale(lower)}" y2="${y + 4}" stroke="#333" stroke-width="1.5"/>\n`;

 svg += ` <line x1="${xScale(upper)}" y1="${y - 4}" x2="${xScale(upper)}" y2="${y + 4}" stroke="#333" stroke-width="1.5"/>\n`;



 // Effect size square (size proportional to weight)

 svg += ` <rect x="${xScale(effect) - squareSize/2}" y="${y - squareSize/2}" width="${squareSize}" height="${squareSize}" fill="#333"/>\n`;



 // Effect label on right

 svg += ` <text x="${width - 20}" y="${y + 4}" class="effect-label">${effect.toFixed(2)} [${lower.toFixed(2)}, ${upper.toFixed(2)}]</text>\n`;

 });



 // Pooled effect (diamond)

 const pooledY = margin.top + (studies.length + 0.5) * rowHeight;

 const pooledEffect = view.effect;

 const pooledLower = view.ci[0];

 const pooledUpper = view.ci[1];



 // Horizontal line before pooled

 svg += ` <line x1="${margin.left}" y1="${pooledY - rowHeight/2}" x2="${width - margin.right}" y2="${pooledY - rowHeight/2}" stroke="#ccc" stroke-width="1"/>\n`;



 // Diamond for pooled effect

 const diamondHeight = 10;

 svg += ` <polygon points="${xScale(pooledLower)},${pooledY} ${xScale(pooledEffect)},${pooledY - diamondHeight} ${xScale(pooledUpper)},${pooledY} ${xScale(pooledEffect)},${pooledY + diamondHeight}" fill="#1a56db" stroke="#1a56db"/>\n`;



 // Pooled label

 svg += ` <text x="${margin.left - 10}" y="${pooledY + 4}" class="pooled-label" text-anchor="end">Overall (${pooled.I2.toFixed(0)}% I²)</text>\n`;

 svg += ` <text x="${width - 20}" y="${pooledY + 4}" class="effect-label" font-weight="bold">${pooledEffect.toFixed(2)} [${pooledLower.toFixed(2)}, ${pooledUpper.toFixed(2)}]</text>\n`;



 // X-axis with ticks

 const nTicks = 5;

 for (let i = 0; i <= nTicks; i++) {

 const val = minVal + (i / nTicks) * (maxVal - minVal);

 const x = xScale(val);

 svg += ` <line x1="${x}" y1="${height - margin.bottom + 20}" x2="${x}" y2="${height - margin.bottom + 25}" stroke="#333" stroke-width="1"/>\n`;

 svg += ` <text x="${x}" y="${height - margin.bottom + 40}" class="tick-label">${val.toFixed(2)}</text>\n`;

 }



 // X-axis label

 const axisLabel = escapeHTML(view.measure) + (isLogScale ? ' (ratio scale)' : ' (effect scale)');

 svg += ` <text x="${width/2}" y="${height - 15}" class="axis-label">${axisLabel}</text>\n`;



 // Metadata comment for reproducibility

 svg += `\n <!-- Generated by IPD Meta-Analysis Pro -->

 <!-- Date: ${new Date().toISOString()} -->

 <!-- Studies: ${studies.length} -->

 <!-- Pooled Effect: ${pooledEffect.toFixed(4)} -->

 <!-- ${confPct}% CI: [${pooledLower.toFixed(4)}, ${pooledUpper.toFixed(4)}] -->

 <!-- I²: ${pooled.I2.toFixed(1)}% -->

 <!-- τ²: ${pooled.tau2.toFixed(4)} -->

`;



 svg += `</svg>`;

 return svg;

}



// Fallback: embed canvas as image in SVG wrapper

function generateCanvasBackedSVG(canvas, width, height) {

 const dataUrl = canvas.toDataURL('image/png');

 return `<?xml version="1.0" encoding="UTF-8"?>

<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}">

 <image xlink:href="${dataUrl}" width="${width}" height="${height}"/>

 <!-- Generated by IPD Meta-Analysis Pro - Canvas fallback -->

</svg>`;

}



function clearData() {

 APP.data = null;

 APP.currentData = null;

 window.currentData = null;

 APP.variables = [];

 APP.results = null;
 APP.lastResults = null;
 APP.analysisSettings = null;
 APP.analysisFormSnapshot = null;
 APP.lastRunRefused = false;

 document.getElementById('dataPreviewCard').style.display = 'none';

 document.getElementById('analysisSettingsCard').style.display = 'none';

 }



function editData() {

 alert('Data editor coming soon. For now, edit your CSV and re-upload.');

 }



function toggleContour() {



 const canvas = document.getElementById('funnelPlot');

 if (APP.results) {

 const effects = APP.results.studies.map(s => s.effect);

 const ses = APP.results.studies.map(s => s.se);

 Plots.drawFunnel(canvas, effects, ses, APP.results.pooled.pooled, { showContour: true });

 }

 }



function runSelectionModel() {

 alert('Selection models (3PSM, Copas) coming soon.');

 }


function networkDistinctCount(field) {

 if (!field || !APP.data || !APP.data.length) return 0;

 return new Set(APP.data.map(function(d) { return d[field]; }).filter(function(v) {

 return v !== null && v !== undefined && v !== '';

 })).size;

}



function networkResolveTreatmentVar() {

 let treatmentVar = APP.config.treatmentVar || 'treatment_name';

 const configuredTreatments = networkDistinctCount(treatmentVar);

 const namedTreatments = networkDistinctCount('treatment_name');

 if (configuredTreatments < 3 && namedTreatments >= 3) {

 treatmentVar = 'treatment_name';

 // IPD-Modal: the network column is returned (buildNetworkFromData records it on the network); it is no longer
 // written into APP.config.treatmentVar, which the two-arm surfaces read. runAnalysis calls this after any run
 // whose treatment_name has 3+ values, so on SGLT2 CVD the Power Monitor, entropy balancing and predictive
 // patient selection then split the arms on drug names.

 }

 return treatmentVar;

}



function networkOutcomeConfig() {

 const outcomeType = APP.config.outcomeType || 'binary';

 const fallback = outcomeType === 'continuous' ? 'hamd_change' : (outcomeType === 'survival' ? 'event' : 'event');

 return {

 outcomeType: outcomeType,

 outcomeVar: APP.config.eventVar || APP.config.outcomeVar || fallback,

 beneficialHigher: outcomeType === 'continuous'

 };

}



function networkCanonicalPair(a, b) {

 return [String(a), String(b)].sort().join('|');

}



function networkPairKey(a, b) {

 return String(a) + '|' + String(b);

}



function networkArmSummary(rows, outcomeType, outcomeVar, treatmentLabel, studyLabel) {

 if (!rows || !rows.length) return null;

 if (outcomeType === 'continuous') {

 var outcomes = rows.map(function(d) { return Number(d[outcomeVar]); }).filter(Number.isFinite);

 if (outcomes.length < 2) return null;

 return {

 study: studyLabel,

 treatment: treatmentLabel,

 n: outcomes.length,

 mean: Stats.mean(outcomes),

 sd: Math.max(Stats.sd(outcomes, 1), 1e-6)

 };

 }

 var events = rows.filter(function(d) { return Number(d[outcomeVar]) === 1; }).length;

 return {

 study: studyLabel,

 treatment: treatmentLabel,

 n: rows.length,

 events: events

 };

}



function networkPairwiseComparison(armA, armB, outcomeType) {

 if (!armA || !armB) return null;

 if (outcomeType === 'continuous') {

 var variance = (armA.sd * armA.sd / armA.n) + (armB.sd * armB.sd / armB.n);

 if (!Number.isFinite(variance) || variance <= 0) return null;

 return {

 treatment1: armA.treatment,

 treatment2: armB.treatment,

 study: armA.study,

 effect: armA.mean - armB.mean,

 se: Math.sqrt(variance),

 variance: variance

 };

 }

 var e1 = armA.events;

 var n1 = armA.n;

 var e2 = armB.events;

 var n2 = armB.n;

 if (n1 <= 0 || n2 <= 0) return null;

 var logOR = Math.log(((e1 + 0.5) * (n2 - e2 + 0.5)) / ((e2 + 0.5) * (n1 - e1 + 0.5)));

 var varLogOR = 1 / (e1 + 0.5) + 1 / (n1 - e1 + 0.5) + 1 / (e2 + 0.5) + 1 / (n2 - e2 + 0.5);

 if (!Number.isFinite(varLogOR) || varLogOR <= 0) return null;

 return {

 treatment1: armA.treatment,

 treatment2: armB.treatment,

 study: armA.study,

 effect: -logOR,

 se: Math.sqrt(varLogOR),

 variance: varLogOR

 };

}



function networkCholesky(matrix) {

 if (!Array.isArray(matrix) || !matrix.length) return null;

 var n = matrix.length;

 var L = Array.from({ length: n }, function() { return new Array(n).fill(0); });

 for (var i = 0; i < n; i++) {

 for (var j = 0; j <= i; j++) {

 var sum = 0;

 for (var k = 0; k < j; k++) sum += L[i][k] * L[j][k];

 if (i === j) {

 var diag = Number(matrix[i][i]) - sum;

 if (diag <= 1e-12) diag = 1e-12;

 L[i][j] = Math.sqrt(diag);

 } else {

 L[i][j] = (Number(matrix[i][j]) - sum) / Math.max(L[j][j], 1e-12);

 }

 }

 }

 return L;

}



function networkStandardNormalSample() {

 var u1 = Math.max(Math.random(), 1e-12);

 var u2 = Math.max(Math.random(), 1e-12);

 return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);

}



function networkSampleBasicEffects(means, vcov) {

 if (!Array.isArray(means) || !Array.isArray(vcov) || means.length !== vcov.length || !means.length) return means ? means.slice() : [];

 var chol = networkCholesky(vcov);

 if (!chol) return means.slice();

 var z = means.map(function() { return networkStandardNormalSample(); });

 var draw = new Array(means.length).fill(0);

 for (var i = 0; i < means.length; i++) {

 var acc = means[i];

 for (var j = 0; j <= i; j++) acc += chol[i][j] * z[j];

 draw[i] = acc;

 }

 return draw;

}



function fitReferenceNetworkModel(pairwiseRows, treatments, reference) {

 if (!Array.isArray(pairwiseRows) || !pairwiseRows.length || !Array.isArray(treatments) || treatments.length < 2) return null;

 var basicTreatments = treatments.filter(function(t) { return t !== reference; });

 if (!basicTreatments.length) return null;

 var index = {};

 basicTreatments.forEach(function(t, i) { index[t] = i; });

 var p = basicTreatments.length;

 var XtWX = Array.from({ length: p }, function() { return new Array(p).fill(0); });

 var XtWy = new Array(p).fill(0);

 var usable = 0;

 pairwiseRows.forEach(function(row) {

 if (!row || !Number.isFinite(row.effect) || !Number.isFinite(row.variance) || row.variance <= 0) return;

 var x = new Array(p).fill(0);

 if (row.treatment1 !== reference && index[row.treatment1] !== undefined) x[index[row.treatment1]] += 1;

 if (row.treatment2 !== reference && index[row.treatment2] !== undefined) x[index[row.treatment2]] -= 1;

 if (x.every(function(v) { return v === 0; })) return;

 var w = 1 / row.variance;

 usable++;

 for (var i = 0; i < p; i++) {

 XtWy[i] += w * x[i] * row.effect;

 for (var j = 0; j < p; j++) XtWX[i][j] += w * x[i] * x[j];

 }

 });

 if (!usable) return null;

 // Work on X'WX divided by its mean diagonal, so that the ridge and the solver's pivot checks are

 // relative to the data. Absolute constants here made the fit depend on the unit of the outcome.

 var wScale = 0;

 for (var d0 = 0; d0 < p; d0++) wScale += XtWX[d0][d0] / p;

 if (!(wScale > 0) || !Number.isFinite(wScale)) return null;

 for (var r0 = 0; r0 < p; r0++) {

 XtWy[r0] /= wScale;

 for (var c0 = 0; c0 < p; c0++) XtWX[r0][c0] /= wScale;

 }

 for (var d = 0; d < p; d++) XtWX[d][d] += 1e-12;

 var beta;

 var vcov;

 try {

 beta = solveLinearSystem(XtWX.map(function(row) { return row.slice(); }), XtWy.slice());

 vcov = MatrixUtils.inverse(XtWX.map(function(row) { return row.slice(); }));

 vcov = vcov.map(function(row) { return row.map(function(v) { return v / wScale; }); });

 } catch (e) {

 return null;

 }

 var basicEffects = {};

 treatments.forEach(function(t) {

 basicEffects[t] = t === reference ? 0 : beta[index[t]];

 });

 var pairwiseEffects = {};

 var getCov = function(a, b) {

 if (a === reference || b === reference) return 0;

 return (vcov[index[a]] && Number.isFinite(vcov[index[a]][index[b]])) ? vcov[index[a]][index[b]] : 0;

 };

 for (var i = 0; i < treatments.length; i++) {

 for (var j = 0; j < treatments.length; j++) {

 if (i === j) continue;

 var a = treatments[i];

 var b = treatments[j];

 var effect = basicEffects[a] - basicEffects[b];

 var varAB = getCov(a, a) + getCov(b, b) - 2 * getCov(a, b);

 pairwiseEffects[networkPairKey(a, b)] = {

 effect: effect,

 se: Math.sqrt(Math.max(varAB, 0)),

 variance: Math.max(varAB, 0)

 };

 }

 }

 return {

 reference: reference,

 basicTreatments: basicTreatments,

 basicEffects: basicEffects,

 basicVcov: vcov,

 pairwiseEffects: pairwiseEffects

 };

}



function buildNetworkFromData() {

 if (!APP.data || APP.data.length === 0) return;

 let treatmentVar = networkResolveTreatmentVar();
 const studyVar = APP.config.studyVar || 'study_id';
 const outcomeConfig = networkOutcomeConfig();

 const treatments = [...new Set(APP.data.map(d => d[treatmentVar] || d.treatment_name))];
 const studies = [...new Set(APP.data.map(d => d[studyVar]))];

 const treatmentCounts = {};
 treatments.forEach(t => {
 treatmentCounts[t] = APP.data.filter(d => (d[treatmentVar] || d.treatment_name) === t).length;
 });

 const maxCount = Math.max(...Object.values(treatmentCounts));
 const nodes = treatments.map((t) => ({
 id: t,
 label: t.length > 15 ? t.substring(0, 12) + '...' : t,
 size: 20 + (treatmentCounts[t] / Math.max(maxCount, 1)) * 40
 }));

 const edgeMap = {};
 studies.forEach(study => {
 const studyData = APP.data.filter(d => d[studyVar] === study);
 const studyTreatments = [...new Set(studyData.map(d => d[treatmentVar] || d.treatment_name))];
 for (let i = 0; i < studyTreatments.length; i++) {
 for (let j = i + 1; j < studyTreatments.length; j++) {
 const t1 = studyTreatments[i];
 const t2 = studyTreatments[j];
 const key = [t1, t2].sort().join('|');
 if (!edgeMap[key]) edgeMap[key] = { from: t1, to: t2, weight: 0, studies: [] };
 edgeMap[key].weight++;
 edgeMap[key].studies.push(study);
 }
 }
 });

 const edges = Object.values(edgeMap).map(e => ({ ...e, label: String(e.weight) }));
 const canvas = document.getElementById('networkPlot');
 if (canvas) Plots.drawNetwork(canvas, nodes, edges);

 document.getElementById('networkNodes').textContent = nodes.length;
 document.getElementById('networkEdges').textContent = edges.length;
 document.getElementById('networkConnected').textContent = edges.length >= nodes.length - 1 ? 'Yes' : 'No';

 const netBody = document.getElementById('networkTableBody');
 if (netBody && edges.length > 0) {
 netBody.innerHTML = edges.map(e => {
 const fromData = APP.data.filter(d => (d[treatmentVar] || d.treatment_name) === e.from);
 const toData = APP.data.filter(d => (d[treatmentVar] || d.treatment_name) === e.to);
 const totalN = fromData.length + toData.length;
 let outcomeSummary = 'NA';
 if (outcomeConfig.outcomeType === 'continuous') {
 const fromVals = fromData.map(d => Number(d[outcomeConfig.outcomeVar])).filter(Number.isFinite);
 const toVals = toData.map(d => Number(d[outcomeConfig.outcomeVar])).filter(Number.isFinite);
 if (fromVals.length && toVals.length) outcomeSummary = (Stats.mean(fromVals) - Stats.mean(toVals)).toFixed(2);
 } else {
 outcomeSummary = String(fromData.filter(d => Number(d[outcomeConfig.outcomeVar]) === 1).length + toData.filter(d => Number(d[outcomeConfig.outcomeVar]) === 1).length);
 }
 return `<tr>
 <td>${escapeHTML(e.from)} vs ${escapeHTML(e.to)}</td>
 <td>${e.weight}</td>
 <td>${totalN}</td>
 <td>${outcomeSummary}</td>
 <td><span class="badge badge-success">Yes</span></td>
 </tr>`;
 }).join('');
 }

 return { nodes, edges, treatments, treatmentVar, studyVar, outcomeType: outcomeConfig.outcomeType, outcomeVar: outcomeConfig.outcomeVar };

}



