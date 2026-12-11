// Pairwise AI (Pairwiseai/): review defects B1 to B9, in every build that carries the code.
// The functions are taken from the pages themselves and run with a small stub of the page.
// R values: R 4.6.0, metafor 5.2.1, meta 8.5-0.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../Pairwiseai');
const P = 'TruthCert-PairwisePro-v1.0-', E = 'e156-submission/assets/';
// Full builds of the engine in app.js (pretty or minified).
const FULL = ['app.js', 'app.min.js', `${P}bundle.html`, `${P}dist.html`, `${P}min.html`,
  `${E}Main screen.html`, `${E}${P}bundle.html`, `${E}${P}dist.html`, `${E}${P}min.html`];
// Pages with the "Advanced" code after the engine.
const TAIL = [...FULL.filter(f => f.endsWith('.html')), `${P}fast.html`, `${E}${P}fast.html`];
// The older engine. Pairwiseai/index.html opens the e156-submission copy of pairwise-pro-v2_2_evalue (5).html.
const OLD = ['pairwise-pro-v2_2_evalue (5).html', `${P}optimized.html`,
  `${E}pairwise-pro-v2_2_evalue (5).html`, `${E}${P}optimized.html`];
const ALL = [...FULL, ...OLD];

const cache = {};
const src = f => cache[f] ??= fs.readFileSync(path.join(ROOT, f), 'utf8');

// End of the bracketed group that opens at i.
function close(s, i) {
  const o = s[i], c = { '(': ')', '{': '}' }[o];
  for (let d = 0, j = i; j < s.length; j++) {
    if (s[j] === o) d++;
    else if (s[j] === c && --d === 0) return j + 1;
  }
  throw new Error('not closed');
}
// Source of the named function (parameters and body), or '' when the file has none.
function fn(f, name, head = new RegExp(`function\\s+${name}\\s*\\(`)) {
  const s = src(f), m = head.exec(s);
  if (!m) return '';
  const p = s.indexOf('(', m.index + m[0].length - 1), b = s.indexOf('{', close(s, p));
  return s.slice(m.index, close(s, b));
}
function page(f, names, extra = {}) {
  const els = {}, calls = { toast: [], alert: [], rows: [], plots: [] };
  const el = id => els[id] ??= { id, innerHTML: '', value: '', click() {} };
  const ctx = vm.createContext({
    console, Math, JSON, isFinite, calls, els, setTimeout() {},
    document: { getElementById: el, querySelector: el, createElement: () => (els.input = { click() {} }) },
    log: { error: (...a) => calls.toast.push(a.join(' ')), warn() {}, info() {} },
    showToast: m => calls.toast.push(m), alert: m => calls.alert.push(m),
    sanitizeHTML: String, sum: x => x.reduce((a, b) => a + b, 0),
    CONFIG: { CONTINUITY_CORRECTION: 0.5 }, AppState: { settings: { dataType: 'binary' } },
    // Tail areas are not under test here.
    AlmTail: { ptUpper: () => 0.1, pnormUpper: () => 0.1 }, pt: () => 0.9, pnorm: () => 0.9,
    renderPairwisePoolingSummaryCard() {}, addStudyRow: r => calls.rows.push(r), updateDataSummary() {},
    ...extra,
  });
  ctx.window = ctx;
  vm.runInContext(names.map(n => fn(f, n)).join('\n'), ctx);
  ctx.calls = calls; ctx.els = els;
  return ctx;
}
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);
const each = (files, what, go) => files.forEach(f => test(`${what}: ${f}`, () => go(f)));

// BCG vaccine trials (metafor dat.bcg): events and group sizes, and log odds ratios.
const BCG = [[4, 123, 11, 139, 1948], [6, 306, 29, 303, 1949], [3, 231, 11, 220, 1960], [62, 13598, 248, 12867, 1977],
  [33, 5069, 47, 5808, 1973], [180, 1541, 372, 1451, 1953], [8, 2545, 10, 629, 1973], [505, 88391, 499, 88391, 1980],
  [29, 7499, 45, 7277, 1968], [17, 1716, 65, 1665, 1961], [186, 50634, 141, 27338, 1974], [5, 2498, 3, 2341, 1969],
  [27, 16913, 29, 17854, 1976]].map(([a, n1, c, n2, year], i) => {
  const b = n1 - a, d = n2 - c, vi = 1 / a + 1 / b + 1 / c + 1 / d;
  return { events_t: a, n_t: n1, events_c: c, n_c: n2, yr: year, yi: Math.log(a * d / (b * c)), vi, sei: Math.sqrt(vi), name: `Trial ${i + 1}` };
});

// --- B1 -----------------------------------------------------------------------------------------------------------
// R: rma(yi, vi, method="DL", data=escalc("MD", m1i=c(128,130,126), sd1i=c(14,14,15), n1i=c(40,60,50),
//    m2i=c(138,139,138), sd2i=c(14,14,15), n2i=c(40,55,52)))  ->  -10.2216 (-13.4804, -6.9629)
const result = (measure, theta, lo, hi) => ({
  measure, direction: 'lower', k: 3, tau2: 0, tau2Result: { method: 'DL' }, studies: [], yi: [], vi: [], sei: [], names: [],
  pooled: { theta, ci_lower: lo, ci_upper: hi, p_value: 1e-4, se: 1, weights: [], weightsPercent: [] }, hksj: { ci_lower: lo - 1, ci_upper: hi + 1 },
  het: { I2: 0, Q: 1, df: 2, p_Q: 0.5, interpretation: 'Low', I2_ci: { lower: 0, upper: 1 } },
  pi: Object.fromEntries(['standard', 'noma', 'conformal', 'ensemble'].map(k => [k, { lower: lo, upper: hi, df: 2, valid: true }])),
  bayesian: { summary: { theta: { mean: theta, ci_lower: lo, ci_upper: hi, exp_mean: Math.exp(theta), exp_ci: [Math.exp(lo), Math.exp(hi)] }, tau2: null }, diagnostics: null },
});
const headline = (f, r) => {
  const c = page(f, ['formatEffect', 'pooledScale', 'pooledDirection', 'renderAnalysisPanel']);
  try { c.renderAnalysisPanel(r); } catch { /* the plots after the panel are not stubbed */ }
  const h = c.els['panel-analysis'].innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.doesNotMatch(h, /Error rendering/);
  return h;
};
each(ALL, 'B1 the headline is on the scale of the measure', f => {
  let h = headline(f, result('MD', -10.22163, -13.48039, -6.96288));
  assert.match(h, /-10\.222 MD/);
  assert.match(h, /-13\.480 .{1,3} -6\.963 95% CI \(Wald\)/);
  assert.match(h, /-14\.480 .{1,3} -5\.963 95% CI \(HKSJ\)/);
  assert.match(h, /MD = -10\.222 suggests treatment benefit/);
  assert.match(h, /-10\.222 Posterior Mean \(MD\)/);
  h = headline(f, result('SMD', 0.427, 0.197, 0.658));
  assert.match(h, /0\.427 SMD/);
  assert.match(h, /suggests treatment harm/);
  h = headline(f, result('RD', -0.0123, -0.02, -0.004));
  assert.match(h, /-1\.23% RD/);
  h = headline(f, result('OR', -0.747392, -1.124221, -0.370564));   // exp: 0.474 (0.325, 0.690)
  assert.match(h, /0\.474 OR/);
  assert.match(h, /0\.325 .{1,3} 0\.690 95% CI \(Wald\)/);
  assert.match(h, /OR = 0\.474 suggests treatment benefit/);
});

// --- B2 -----------------------------------------------------------------------------------------------------------
function importCsv(f, text) {
  const s = src(f), m = /getElementById\((["'])importCsvBtn\1\)\.addEventListener\((["'])click\2,\s*\(\)\s*=>\s*\{/.exec(s);
  const b = m.index + m[0].length - 1;
  const c = page(f, ['pairwiseCsvColumns'], {
    FileReader: class { readAsText() { this.onload({ target: { result: text } }); } },
  });
  c.els.studyTableBody = { innerHTML: 'old rows' };
  vm.runInContext(`(() => ${s.slice(b, close(s, b))})()`, c);
  c.els.input.onchange({ target: { files: [{ name: 'x.csv' }] } });
  return JSON.parse(JSON.stringify({ rows: c.calls.rows, alerts: c.calls.alert, body: c.els.studyTableBody.innerHTML }));
}
each(ALL, 'B2 CSV import', f => {
  const want = [{ name: 'A', events_t: 10, n_t: 100, events_c: 20, n_c: 110 }];
  for (const t of ['Study,Events_T,N_T,Events_C,N_C\nA,10,100,20,110', 'Study,Events_C,N_C,Events_T,N_T\r\nA,20,110,10,100\r\n',
    'Author,Treatment Events,Treatment Total,Control Events,Control Total\nA,10,100,20,110', 'study,ai,n1i,ci,n2i\nA,10,100,20,110',
    'study,events1,n1,events2,n2\nA,10,100,20,110'])
    assert.deepEqual(importCsv(f, t).rows, want, t);
  const bad = importCsv(f, 'Study,yi,vi,x,y\nA,10,100,20,110');
  assert.deepEqual(bad.rows, []);
  assert.equal(bad.body, 'old rows');
  assert.match(bad.alerts[0], /Nothing was imported/);
});

// --- B3 -----------------------------------------------------------------------------------------------------------
// R: r <- rma(yi, vi, data=escalc("OR", ...dat.bcg), method="DL"); I2 92.6, QEp 1.2e-28, -0.7474 (-1.1242, -0.3706);
//    regtest(r, model="lm")$pval 0.160; prediction interval (t, k-1) -2.13 to 0.63.
each(FULL, 'B3 GRADE reads the results', f => {
  const c = page(f, ['assessGRADEDomains', 'assessRiskOfBiasDomain', 'assessInconsistencyDomain', 'assessIndirectnessDomain', 'assessImprecisionDomain',
    'assessPublicationBiasDomain', 'summarizeGRADEDomains', 'generateGRADESummary', 'pairwiseGRADE', 'runGRADEAssessment']);
  c.AppState.results = { studies: BCG, pooled: { theta: -0.7474, ci_lower: -1.1242, ci_upper: -0.3706 }, het: { I2: 92.6, p_Q: 0 },
    egger: { p_value: 0.16 }, pi: { standard: { lower: -2.13, upper: 0.63 } } };
  c.runGRADEAssessment();
  let h = c.els.gradeResults.innerHTML;
  assert.match(h, />At most Low</);
  assert.match(h, /I.{1,2}=92\.6%/);
  assert.match(h, /Prediction interval crosses null/);
  assert.match(h, /Indirectness<\/td><td[^>]*>Not assessed/);
  c.AppState.results = { studies: BCG, pooled: { theta: -0.7, ci_lower: -0.9, ci_upper: -0.5 }, het: { I2: 0, p_Q: 0.8 }, egger: { p_value: NaN }, pi: { standard: { lower: -0.9, upper: -0.5 } } };
  c.runGRADEAssessment();
  h = c.els.gradeResults.innerHTML;
  assert.match(h, />At most High</);
  assert.match(h, /Publication Bias<\/td><td[^>]*>Not assessed/);
});

// --- B4 -----------------------------------------------------------------------------------------------------------
// R: rma(yi, vi, mods = ~ I(year - mean(year)), data=<BCG log OR>, method="DL")
//    slope 0.0305766 (SE 0.0171013), z 1.788, intercept -0.783654 (0.178198), tau2 0.296826, R2 18.976%
function metareg(f, studies, covariate = 'year') {
  const c = page(f, ['estimateTau2_DL', 'calculatePooledEstimate', 'pairwiseStudyYears', 'pairwiseMetaRegTau2'],
    { estimateTau2_DL: () => ({ tau2: 0.3663434067 }) });
  c.estimateTau2_DL = () => ({ tau2: 0.3663434067 });   // R: rma(yi, vi, method="DL")$tau2
  vm.runInContext(fn(f, '', /window\.runMetaRegression\s*=\s*function\s*\(/), c);
  c.els.metaregCovariateSelect = { value: covariate };
  c.els.metaregResults = { innerHTML: '' };
  c.AppState.results = { studies, tau2: 0.3663434067, het: {} };
  c.runMetaRegression();
  return c.els.metaregResults.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}
each(TAIL, 'B4 meta-regression', f => {
  for (const [st, cov] of [[BCG, 'year'], [BCG.map(s => ({ yi: s.yi, vi: s.vi, sei: s.sei, name: s.name })), 'n_total']]) {
    const h = metareg(f, st, cov);
    assert.match(h, /Not run/);
    assert.doesNotMatch(h, /significant|heterogeneity|Estimate/);
  }
  const h = metareg(f, BCG.map(s => ({ ...s, name: `${s.name}, ${s.yr}` })));
  assert.match(h, /Year 0\.0306 0\.0171 1\.79 /);
  assert.match(h, /Intercept -0\.7837 0\.1782 -4\.40 /);
  assert.match(h, /19\.0% of heterogeneity explained; residual τ² = 0\.2968/);
});
each(TAIL, 'B4 cumulative plot has no invented years', f => {
  const c = page(f, ['pairwiseStudyYears', 'runCumulativeAnalysis'], {
    cumulativeByYear: (y, v, years) => years, cumulativeByPrecision: () => [], renderCumulativePlot() {} });
  c.renderCumulativePlot = (d, id) => c.calls.plots.push([id, d]);
  c.AppState.results = { studies: BCG };
  c.runCumulativeAnalysis();
  assert.deepEqual(c.calls.plots.map(p => p[0]), ['cumPrecisionPlot']);
  assert.match(c.els.cumYearPlot.innerHTML, /Not run/);
});
each(TAIL, 'B4 the power card reads tau2', f => assert.doesNotMatch(src(f), /r\.heterogeneity\?\.tau2 \|\| 0;/));
each(ALL, 'B4 the cumulative analysis has no default year', f => assert.doesNotMatch(src(f), /parseInt\((t|match)\[0\]\)\s*:\s*2020/));

// --- B5 -----------------------------------------------------------------------------------------------------------
// R: meta::metabias(metabin(tpos, tpos+tneg, cpos, cpos+cneg, data=dat.bcg, sm="OR", method="Inverse"), method.bias="Peters")
//    = lm(yi ~ I(1/n), weights = 1/(1/S + 1/(n-S))), S = all events: slope -563.6882 (413.7233), t -1.362476, p 0.2003
each(ALL, 'B5 Peters test', f => {
  const r = page(f, ['petersTest']).petersTest(BCG);
  near(r.slope, -563.6882039133, 1e-4);
  near(r.se, 413.7233400208, 1e-4);
  near(r.t ?? r.t_statistic, -1.362476199);
});

// --- B6 -----------------------------------------------------------------------------------------------------------
// R: t1 <- rma(yi, vi, method="DL")$tau2; rma(yi, vi, method="GENQ", weights=1/(vi+t1))$tau2
each(FULL.filter(f => !f.includes('Main screen')), 'B6 two-step DL', f => {
  const c = page(f, ['estimateTau2_DL2']);
  for (const [k, dl, want] of [[13, 0.3663434067, 0.3413982988], [5, 0.4454064898, 0.201435406]]) {
    c.estimateTau2_DL = () => ({ tau2: dl });
    const d = BCG.slice(0, k);
    near(c.estimateTau2_DL2(d.map(s => s.yi), d.map(s => s.vi)).tau2, want, 1e-7);
  }
});

// --- B7 -----------------------------------------------------------------------------------------------------------
each(FULL, 'B7 the CR2 and GLMM cards refuse', f => {
  for (const [go, box] of [['runCR2Analysis', 'cr2Results'], ['runGLMMAdvanced', 'glmmAdvancedResults']]) {
    if (!fn(f, go)) { assert.match(f, /Main screen/); continue; }   // an older copy without the GLMM card
    const c = page(f, [go]);
    c[go]();
    assert.match(c.els[box].innerHTML, /^<p class="text-warning">Not available: .* did not match R/);
  }
});
each(TAIL, 'B7 the CR2 button is off', f => assert.doesNotMatch(src(f), /onclick="runCR2Analysis\(\)"/));

// --- B8 -----------------------------------------------------------------------------------------------------------
// Sweeting 2004. R: escalc("OR", ai=a+kt, bi=b+kt, ci=c+kc, di=d+kc) with kt = n1/(n1+n2), kc = n2/(n1+n2) in studies
// with a zero cell; "empirical": R = n2/n1, kt = OR/(R+OR), kc = R/(R+OR), OR = rma.mh() of the others = 0.6186440678
const ZERO = [[0, 200, 4, 100], [3, 400, 0, 100], [5, 300, 4, 150], [0, 600, 2, 200]].map(([events_t, n_t, events_c, n_c], i) => ({ name: `s${i}`, events_t, n_t, events_c, n_c }));
each(ALL, 'B8 continuity corrections', f => {
  const c = page(f, ['calculateLogOR', 'pairwiseNonZeroOR', 'getContinuityCorrection', 'convertToEffectSizes']);
  const run = (m, d, e = 'OR') => { c.AppState.settings = { dataType: 'binary', continuityCorrection: m }; return c.convertToEffectSizes(d, e); };
  const check = (m, yi, vi) => run(m, ZERO).forEach((s, i) => { near(s.yi, yi[i]); near(s.vi, vi[i]); });
  check('treatment', [-2.605632934, 1.565657801, -0.4802251833, -2.207262303], [1.746133242, 5.275651761, 0.4602391456, 1.7844865]);
  check('empirical', [-2.81665076, 1.179411399, -0.4802251833, -2.393467922], [2.048446014, 3.756444346, 0.4602391456, 1.971024289]);
  assert.throws(() => run('empirical', [ZERO[0], ZERO[3]]), /at least one study with no zero cells/);
});

// --- B9 -----------------------------------------------------------------------------------------------------------
// R: EValue::evalues.MD(0.427) = exp(0.91*0.427) + sqrt(rr*(rr-1)) = 2.311752 (VanderWeele & Ding 2017)
each(ALL, 'B9 E-value', f => {
  const c = page(f, ['eValueRR', 'eValueOR', 'eValueHR', 'eValueRD', 'eValueSMD', 'calculateEValue']);
  const r = c.calculateEValue(0.427, 0.2, 0.65, 'SMD', {});
  near(r.point, 2.311752499);
  near(r.ci, Math.exp(0.182) + Math.sqrt(Math.exp(0.182) * (Math.exp(0.182) - 1)));
  near(c.calculateEValue(-0.427, -0.65, -0.2, 'SMD', {}).point, 2.311752499);
  const md = c.calculateEValue(-10.3, -13, -7, 'MD', {});
  assert.ok(Number.isNaN(md.point) && Number.isNaN(md.ci));
  assert.match(md.interpretation, /could not be calculated/);
  near(c.calculateEValue(Math.log(2), 0.1, 1, 'RR', {}).point, 2 + Math.SQRT2);   // unchanged
});
