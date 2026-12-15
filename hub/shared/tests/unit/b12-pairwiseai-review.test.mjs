// Pairwise AI (Pairwiseai/): review defects B1 to B21, in every build that carries the code.
// The functions are taken from the pages themselves and run with a small stub of the page.
// R values: R 4.6.0, metafor 5.2.1, meta 8.5-0.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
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
const PROB = ['lgamma', 'betainc', 'regularizedBeta', 'erf', 'dnorm', 'pnorm', 'qnorm', 'dt', 'pt', 'qt'];
// The helpers that show a value on the scale of its measure.
const SCALE = ['pooledScale', 'pooledDirection', 'pwIsRatio', 'pwBack', 'pwPlotX', 'pwNull', 'pwAxis', 'pwPad', 'pooledChange', 'pwCrossDisc', 'pwExportNnt', 'pwExportCode', 'pwExportPy', 'pwNoVerdict', 'pwDdmaText', 'pwMcidText', 'pwMcidMethods', 'pwDdmaReport', 'pwBayesMcid',
  'pwIpft', 'pwHm', 'pwPftN', 'pwSetPftN', 'pwStudyN', 'pwSel'];
function page(f, names, extra = {}) {
  const els = {}, calls = { toast: [], alert: [], rows: [], plots: [] };
  const el = id => els[id] ??= { id, innerHTML: '', value: '', style: {}, click() {} };
  const ctx = vm.createContext({
    console, Math, JSON, isFinite, calls, els, setTimeout() {},
    document: { getElementById: el, querySelector: el, createElement: () => (els.input = { click() {} }) },
    log: { error: (...a) => calls.toast.push(a.join(' ')), warn() {}, info() {} },
    showToast: m => calls.toast.push(m), alert: m => calls.alert.push(m),
    sanitizeHTML: String, sum: x => x.reduce((a, b) => a + b, 0),
    CONFIG: { CONTINUITY_CORRECTION: 0.5 }, AppState: { settings: { dataType: 'binary' } },
    renderPairwisePoolingSummaryCard() {}, addStudyRow: r => calls.rows.push(r), updateDataSummary() {},
    ...extra,
  });
  ctx.window = ctx;
  // The page's own probability functions, and the shared files that some builds load.
  for (const js of ['upper-tail.js', 'stats-qt.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, '../shared', js), 'utf8'), ctx);
  vm.runInContext([...PROB.map(n => fn(f, n, new RegExp(`(?<=[\\n;}]) *function ${n}\\(`))), ...SCALE.map(n => fn(f, n))].join('\n'), ctx);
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
  const c = page(f, ['schemaFromHeader', 'pairwiseCsvCount', 'pairwiseCsvRow', 'pairwiseCsvImport'], {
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
  // Columns it cannot name are read by their place, as main did (the owner's rule: never newly refuse what main
  // read), and the user is told so. #906 had refused this file ("Nothing was imported").
  const byPlace = importCsv(f, 'Study,yi,vi,x,y\nA,10,100,20,110');
  assert.deepEqual(byPlace.rows, want);
  assert.match(byPlace.alerts[0], /Imported 1 studies[\s\S]*read by their place/);
  assert.doesNotMatch(importCsv(f, 'Study,Events_T,N_T,Events_C,N_C\nA,10,100,20,110').alerts[0], /read by their place/);
  // review of #906, round 3: a CI column (a range) neither turns bi into non-events nor is read as a count
  assert.deepEqual(importCsv(f, 'Study,ai,n1,bi,n2,CI\nA,10,100,20,110,0.2-0.9').rows, want);
  // review of #906, round 6/7: a count is read as main read it (0.2-0.9 as 0), and the alert names the row and the field and
  // says it may be wrong; one main had no number
  // for (NA, text, blank) or a negative one leaves its row out
  const ranged = importCsv(f, 'Study,Events_T,N_T,Events_C,N_C\nA,10,100,20,110\nB,10,100,0.2-0.9,110');
  assert.deepEqual(ranged.rows, [...want, { name: 'B', events_t: 10, n_t: 100, events_c: 0, n_c: 110 }]);
  assert.match(ranged.alerts[0], /Imported 2 studies[\s\S]*Row B, events C: '0\.2-0\.9' was read as 0 \(as earlier versions did\); check this cell\./);
  const bad = importCsv(f, 'Study,Events_T,N_T,Events_C,N_C\nA,+10,100,20,110.0\nB,10,100,see text,110\nC,10,-100,20,110');
  assert.deepEqual(bad.rows, want);
  assert.doesNotMatch(bad.alerts[0], /as earlier versions did|was read as/);
  assert.match(bad.alerts[0], /Imported 1 studies[\s\S]*Left out 2 row\(s\) with a count that is missing, not a number or negative: B, C/);
  // review of #906/#926, round 4: the schema comes from the header alone. metafor's cells with totals read ci as the
  // control events and say so; a malformed row is left out without changing the other rows
  const cells = importCsv(f, 'study,ai,bi,ci,di,n1,n2\nA,1,9,2,98,10,100');
  assert.deepEqual(cells.rows, [{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 100 }]);
  assert.match(cells.alerts[0], /read with metafor's cell names/);
  const na = importCsv(f, 'study,n1i,ci,ai,n2i\nA,100,20,10,110\nB,100,NA,10,110');
  assert.deepEqual(na.rows, want);
  assert.match(na.alerts[0], /Left out 1 row\(s\)[^:]*: B/);
  // a header that names some fields but not all is read as main read it, and the user is told which fields were read
  // by place (the owner's rule: never newly refuse what main read)
  const part = importCsv(f, 'study,events_t,n_t,x,y\nA,10,100,20,110');
  assert.deepEqual(part.rows, want);
  assert.match(part.alerts[0], /does not name events C, N C, so they were read by their place/);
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
// Gemini, review of #926 (the same code here): a year given as " " or a boolean was read as the year 0; the Sample Size
// covariate was n_t + n_c, NaN for a single-group study (a proportion), so meta-regression on it refused every proportion
// data set; and the PRISMA diagram showed records from other sources (20), databases and 10 included studies nobody entered.
each(TAIL, 'B4 years are numbers; Sample Size is n for a single-group study', f => {
  const c = page(f, ['pairwiseStudyYears']);
  assert.deepEqual([...c.pairwiseStudyYears([{ name: 'Adams 2001', year: ' ' }, { name: 'Bell 2005', year: true }])], [2001, 2005]);
  assert.deepEqual([...c.pairwiseStudyYears([{ name: 'A', year: ' 2003 ' }, { name: 'B', year: 2004 }])], [2003, 2004]);
  assert.equal(c.pairwiseStudyYears([{ name: 'A', year: false }, { name: 'B 2001' }]), null);
  const two = metareg(f, BCG, 'n_total'), one = metareg(f, BCG.map(s => ({ yi: s.yi, vi: s.vi, sei: s.sei, name: s.name, n: s.n_t + s.n_c })), 'n_total');
  assert.match(two, /Sample Size -?\d/);
  assert.equal(one, two);
});
each(TAIL.filter(f => /bundle|dist|min|fast|Main screen/.test(f)), 'B4 PRISMA shows only what was entered', f => {
  const s = src(f);
  assert.doesNotMatch(s, /id="prisma_(records|duplicates|excluded|ft_excluded)" value="\d/);
  assert.doesNotMatch(s, /records_other: 20|databases: \[(?:'|&#39;)PubMed|AppState\.results \? AppState\.results\.k : 10/);
  // each button that draws the diagram refuses until the four numbers and a run exist
  const n = s.split("records_other: 'not entered'").length - 1;
  assert.ok(n >= 1);
  assert.equal(s.split("const pwMissing = ['prisma_records','prisma_duplicates','prisma_excluded','prisma_ft_excluded']").length - 1, n);
  // the diagram itself (fast.html loads the engine from app.js)
  const c = page(s.includes('function generatePRISMAData') ? f : 'app.js', ['generatePRISMAData', 'renderPRISMADiagram']);
  const d = c.generatePRISMAData({ records_identified: 100, duplicates_removed: 10, records_after_duplicates: 90, records_screened: 90,
    records_excluded: 60, reports_assessed: 30, reports_excluded: 20, studies_included: 10, reports_included: 10, records_other: 'not entered' });
  c.renderPRISMADiagram(d, 'prismaContainer');
  const out = c.els.prismaContainer.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(out, /Records from other sources ?\(n=not entered\)/);
  assert.match(out, /Not specified/);
  assert.doesNotMatch(out, /NaN|undefined/);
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
  near(r.p ?? r.p_value, 0.2002917923, 1e-9);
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

// --- B1, the other panels ------------------------------------------------------------------------------------------
// A pooled MD of -1.20 (-2.00, -0.40) must stay -1.20: exp(-1.20) is 0.301, exp(-2) 0.135, exp(-0.4) 0.670.
const EXP = /0\.301|0\.135|0\.670|-69\.9/;
const text = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const shown = (measure, theta, lo, hi) => ({ ...result(measure, theta, lo, hi), k: 4, yi: [-1.5, -1.1, -0.9, -1.3], vi: [.2, .2, .2, .2], sei: Array(4).fill(Math.sqrt(.2)),
  names: ['a', 'b', 'c', 'd'], studies: [-1.5, -1.1, -0.9, -1.3].map((yi, i) => ({ name: 'abcd'[i], yi, vi: .2, sei: Math.sqrt(.2) })) });
// Draws one plot and returns every x value in it, with the layout.
function drawn(f, name, r) {
  const any = new Proxy({}, { get: () => '#000' });
  const c = page(f, [name, 'generateOrchardPlotData', 'pwJitter', 'pwHash32', 'isRatioBasedMeasure'], {
    Plotly: { newPlot: (id, data, layout) => c0.plots.push({ data, layout }), purge() {}, react: (id, data, layout) => c0.plots.push({ data, layout }) },
    getThemeColors: () => any, getSortedStudyIndices: s => s.map((_, i) => i), registerPlotCleanup() {}, safeTimeout() {},
  });
  const c0 = c.calls;
  c.AppState.forestSettings = { xAxisScale: 'auto', digits: 2, showPooled: true, showCI: true, showNullLine: true, showEffectText: true };
  c.AppState.funnelSettings = { showNullLine: true };
  c.AppState.settings = { direction: 'lower' };
  c.pwResult = r;
  try { vm.runInContext(`${name}(pwResult)`, c); } catch (e) { c0.toast.push(e.message); }
  assert.ok(c0.plots.length, `${name} drew nothing: ${c0.toast}`);
  const { data, layout } = c0.plots[0];
  return { xs: data.flatMap(d => Array.from(d.x ?? [])), layout };
}
for (const name of ['renderForestPlot', 'renderFunnelPlot', 'renderOrchardPlot'])
  each(ALL, `B1 ${name}`, f => {
    for (const m of ['MD', 'SMD', 'GEN']) {
      const { xs, layout } = drawn(f, name, shown(m, -1.2, -2, -0.4));
      assert.ok(xs.some(x => Math.abs(x + 1.2) < 1e-9), `${m}: no point at -1.2 in ${xs.slice(0, 20)}`);
      assert.ok(!xs.some(x => Math.abs(x - 0.3011942) < 1e-4), `${m}: exp(-1.2) is drawn`);
      assert.notEqual(layout.xaxis.type, 'log');
      assert.ok(!xs.includes(1), `${m}: the line of no effect is at 1`);
    }
    const or = drawn(f, name, shown('OR', -1.2, -2, -0.4));
    assert.ok(or.xs.some(x => Math.abs(x - Math.exp(-1.2)) < 1e-9));
  });

each(ALL, 'B1 the report text', f => {
  for (const m of ['MD', 'SMD']) {
    const r = { ...shown(m, -1.2, -2, -0.4), direction: 'lower', egger: null, peters: null, trimfill: null, loo: null };
    const c = page(f, ['generateResultsSection', 'formatEffect', 'getJournalStyleConfig']);
    const h = text(c.generateResultsSection(r, { sections: {}, length: 'standard', style: 'general' }, {}, 'standard'));
    assert.match(h, new RegExp(`pooled .{0,60}${m} = -1\\.20`), h);
    assert.doesNotMatch(h, EXP);
    assert.doesNotMatch(h, /reduction in (the )?(risk|odds|hazard)/);
  }
});

each(ALL, 'B1 the R export keeps the scale', f => {
  const c = page(f, []);
  assert.equal(c.pwExportCode('x <- exp(coef(res))', 'OR'), 'x <- exp(coef(res))');
  assert.doesNotMatch(c.pwExportCode('x <- exp(coef(res))', 'MD'), /\bexp\b/);
});

each(ALL, 'B1 NNT is refused for a difference in means', f => {
  const c = page(f, ['renderClinicalPanel'], { formatEffect: (x, m) => c.pooledScale(m, x) });
  try { c.renderClinicalPanel({ ...shown('MD', -1.2, -2, -0.4), nnt_range: [] }); } catch { /* plots */ }
  const h = text(c.els['panel-clinical'].innerHTML);
  assert.match(h, /not calculated for MD/);
  assert.match(h, /-1\.200 /);
  assert.doesNotMatch(h, EXP);
});

// R: pnorm(1.2/0.4) = 0.9986501, pnorm(1.2/sqrt(0.16+0.5)) = 0.9301817
each(ALL.filter(f => f !== `${P}bundle.html`), 'B1 no MCID or advice for a difference in means', f => {
  const c = page(f, ['renderDDMAPanel']);
  const r = shown('MD', -1.2, -2, -0.4);
  c.renderDDMAPanel({ ...r, tau2: 0.5, pooled: { ...r.pooled, se: 0.4 } });
  const h = text(c.els['panel-ddma'].innerHTML);
  assert.match(h, /P\(benefit\): 99\.9% for the average effect, 93\.0% for a new study/);
  assert.doesNotMatch(h, /ADOPT|REJECT|50\.0%/);
});

// The deferred panel showed 50% for every probability. R: pnorm(0.747392/0.192262) = 0.99995, pnorm(0.747392/sqrt(0.192262^2+0.366343)) = 0.8804
each(FULL.filter(f => f !== `${P}bundle.html` && !f.includes('Main screen')), 'B1 the decision panel has no default 50%', f => {
  assert.doesNotMatch(src(f), /P_benefit:\s*\.5\b/);
  const c = page(f, ['renderDDMAPanel', 'calculateDDMA', 'calculateLaEV', 'generateDecisionRecommendation', 'mcidSensitivityAnalysis', 'formatPct', 'sanitizeHTML']);
  const r = shown('OR', -0.747392, -1.124221, -0.370564);
  c.renderDDMAPanel({ ...r, tau2: 0.366343, pooled: { ...r.pooled, se: 0.192262 }, ddma: { skipped: true }, laev: { skipped: true }, decision: { skipped: true } });
  const h = text(c.els['panel-ddma'].innerHTML);
  assert.match(h, /P\(Benefit\) 100\.0%/);
  assert.match(h, /88\.0% P\(benefit\)/);
  assert.doesNotMatch(h, /50\.0%|undefined/);
});

// --- B10 ----------------------------------------------------------------------------------------------------------
// rma(yi, vi) of 12 studies: -0.005 (-0.033, 0.023). Crossing no effect is one step down, not three.
each(FULL, 'B10 a tight null is not very imprecise', f => {
  const run = r => {
    const c = page(f, ['assessGRADEDomains', 'assessRiskOfBiasDomain', 'assessInconsistencyDomain', 'assessIndirectnessDomain', 'assessImprecisionDomain',
      'assessPublicationBiasDomain', 'summarizeGRADEDomains', 'generateGRADESummary', 'pairwiseGRADE', 'runGRADEAssessment']);
    c.AppState.results = { studies: BCG.slice(1), het: { I2: 0, p_Q: 0.8 }, egger: { p_value: 0.5 }, pi: { standard: { lower: -0.04, upper: 0.03 } }, ...r };
    c.runGRADEAssessment();
    return text(c.els.gradeResults.innerHTML);
  };
  let h = run({ measure: 'OR', pooled: { theta: -0.005, ci_lower: -0.033, ci_upper: 0.023 } });
  assert.doesNotMatch(h, /Very wide|Very Low/);
  assert.match(h, /Confidence interval crosses null/);
  h = run({ measure: 'PLO', pooled: { theta: -1, ci_lower: -1.2, ci_upper: -0.8 } });
  assert.match(h, /not calculated for a single-group proportion/);
  assert.doesNotMatch(h, /At most/);
});

// --- B11 ----------------------------------------------------------------------------------------------------------
each(ALL, 'B11 CSV columns', f => {
  const want = [{ name: 'A', events_t: 10, n_t: 100, events_c: 20, n_c: 110 }];
  for (const t of ['Study,CI,Events_T,N_T,Events_C,N_C\nA,0.2-0.9,10,100,20,110',
    'Study,Non-events treatment,Events treatment,Total treatment,Non-events control,Events control,Total control\nA,90,10,100,90,20,110'])
    assert.deepEqual(importCsv(f, t).rows, want, t);
  // Three of the four metafor names are not enough (and a row of four cells is not read, as on main).
  assert.deepEqual(importCsv(f, 'study,ai,n1i,ci\nA,10,100,0.2').rows, []);
});
// Review of #906: main read ai, n1, bi, n2; #906 refused them ("Nothing was imported").
each(ALL, 'B11 CSV columns main read: ai, n1, bi, n2', f => {
  const want = [{ name: 'A', events_t: 10, n_t: 100, events_c: 20, n_c: 110 }, { name: 'B', events_t: 2, n_t: 20, events_c: 4, n_c: 20 }];
  for (const t of ['Study,ai,n1,bi,n2\nA,10,100,20,110\nB,2,20,4,20', 'study,n1,ai,n2,bi\nA,100,10,110,20\nB,20,2,20,4']) {
    const r = importCsv(f, t);
    assert.deepEqual(r.rows, want, t);
    assert.doesNotMatch(r.alerts[0], /read by their place/, t);
  }
});

// --- B12 ----------------------------------------------------------------------------------------------------------
// R: pt(2,1) 0.8524164, qt(.975,1) 12.7062, qt(.975,12) 2.178813, pt(1.5,11) 0.919121
each(ALL, 'B12 the t distribution', f => {
  const c = page(f, []);
  near(c.pt(2, 1), 0.8524163823, 1e-8);
  near(c.pt(1.5, 11), 0.9191209915, 1e-8);
  near(c.qt(0.975, 1), 12.7062047362, 1e-5);
  near(c.qt(0.975, 12), 2.1788128297, 1e-7);
});

// --- B13 ----------------------------------------------------------------------------------------------------------
// R: regtest(rma(yi, vi, data=<BCG log OR>, method="DL"), model="lm") = lm(I(yi/sei) ~ I(1/sei)): -2.345341 (1.556349), p 0.1599915
each(ALL, 'B13 Egger test', f => {
  const c = page(f, ['eggersTest']);
  const r = c.eggersTest(BCG.map(s => s.yi), BCG.map(s => s.sei));
  near(r.intercept, -2.3453412421);
  near(r.se, 1.5563490214);
  near(r.p_value, 0.1599914851, 1e-8);
});

// --- B14 ----------------------------------------------------------------------------------------------------------
each(FULL, 'B14 the Peters card has a result', f => {
  const c = page(f, ['petersTest', 'pwPeters']);
  const r = c.pwPeters(BCG);
  near(r.slope, -563.6882039133, 1e-4);
  near(r.p_value, 0.2002917923, 1e-9);
  assert.match(r.interpretation, /No significant/);
  const none = c.pwPeters([{ yi: 1, sei: 1 }]);
  assert.equal(none.p_value, undefined);
  assert.match(none.interpretation, /at least 3 studies/);
  assert.match(fn(f, 'runAnalysis'), /T\s*=\s*pwPeters\(i\)/);
});

// Review of #906, round 2: three OR studies of N = 200 each. 1/N is the same for every study, so the regression on 1/N
// has no slope; the page gave slope 0, SE 2.28e9, p 1 and "No significant small-study effects". It must refuse.
const SAME_N = [[10, 100, 20, 100], [20, 100, 30, 100], [30, 100, 40, 100]].map(([a, n1, c, n2], i) => {
  const b = n1 - a, d = n2 - c, vi = 1 / a + 1 / b + 1 / c + 1 / d;
  return { events_t: a, n_t: n1, events_c: c, n_c: n2, yi: Math.log(a * d / (b * c)), vi, sei: Math.sqrt(vi), name: `S${i + 1}` };
});
each(FULL, 'B14 the Peters card refuses studies that all have the same N', f => {
  const c = page(f, ['petersTest', 'pwPeters']);
  const r = c.pwPeters(SAME_N);
  assert.equal(r.p_value, undefined);
  assert.equal(r.slope, undefined);
  assert.match(r.interpretation, /same total sample size/);
  assert.doesNotMatch(r.interpretation, /No significant/);
  // one study of a different N is enough to identify the slope (the check is exact, not a tolerance)
  const one = SAME_N.map((s, i) => i ? s : { ...s, n_c: 101 });
  assert.ok(Number.isFinite(c.pwPeters(one).p_value));
});
each(OLD, 'B14 the old Peters test refuses studies that all have the same N', f => {
  // (in the optimized build the engine's petersTest is the live one: {ok, reason}, shown through an adapter)
  const r = page(f, ['petersTest']).petersTest(SAME_N);
  assert.equal(r.p_value ?? r.p, undefined);
  assert.match(r.interpretation ?? r.reason, /same total sample size/);
});

// Review of #906, round 2: every build writes the same exports as the bundle (tests/playwright/pairwise-export-runs
// runs them in R and Python for every measure). The app.js builds and the older builds wrote an R script that began
// with install.packages() without a mirror and printed exp() of every measure, and Python with np.identity / np.bt.
const EXPORTERS = ['generateRCode', 'generateRCodeForestOptions', 'generatePythonCode', 'generateStataCode', 'rExportBackTransform',
  'rExportNNTSection', 'rExportPetersEvents', 'rExportPftForests', 'rExportSampleSizes', 'pwExportPy', 'pwExportCode'];
const norm = t => t.replace(/\r\n/g, '\n').replace(/^[ \t]+/gm, '');
each(ALL, 'B14 the code exports are the bundle\'s', f => {
  for (const n of EXPORTERS) assert.equal(norm(fn(f, n)), norm(fn(`${P}bundle.html`, n)), n);
  assert.doesNotMatch(src(f), /install\.packages\(new_packages\)/);
  // the page passes every export through pwExportCode, which gives Python and R their own rules
  // (once only: run twice, the Python's own definition of bt was rewritten into a call to itself)
  assert.equal((fn(f, 'renderCodePanel').match(/pwExportCode\(/g) || []).length, 4);
  for (const g of ['generateRCode', 'generateRCodeForestOptions', 'generatePythonCode', 'generateStataCode'])
    assert.doesNotMatch(src(f), new RegExp(`pwExportCode\\(${g}\\(`), g);
});
each(ALL, 'B14 the Python export defines what it calls, for every measure', f => {
  const c = page(f, ['pwExportPy']);
  // the lines generatePythonCode writes (round 8: the CI is crit * se_ci, the page's CI method)
  const py = 'import numpy as np\nprint(f"Effect: {theta_re:.4f} ({np.exp(theta_re):.4f})")\nprint(f"95% CI: [{theta_re - crit*se_ci:.4f}, {theta_re + crit*se_ci:.4f}]")\n';
  const r = { measure: 'PFT', studies: [{ n: 10 }, { n: 20 }] };
  for (const m of ['OR', 'RR', 'HR']) assert.equal(c.pwExportCode(py, m, r), py, m);
  for (const m of ['MD', 'SMD', 'RD']) {
    const t = c.pwExportCode(py, m, r);
    assert.doesNotMatch(t, /\b(exp|identity|bt)\(/, m);
  }
  for (const m of ['PLO', 'PAS', 'PFT']) {
    const t = c.pwExportCode(py, m, r);
    assert.doesNotMatch(t.split('\n').filter(l => l.startsWith('print')).join('\n'), /np\.(exp|identity|bt)\(/, m);
    assert.doesNotMatch(t, /np\.(identity|bt)\(/, m);
    assert.match(t, /^def bt\(/m, m);
    assert.match(t, /95% CI \(proportion\)/, m);
  }
  assert.match(c.pwExportCode(py, 'PFT', r), /^ni = np\.array\(\[10, 20\]\)/m);
  // passing a script through twice changes nothing
  for (const m of ['PLO', 'PAS', 'PFT', 'MD']) assert.equal(c.pwExportCode(c.pwExportCode(py, m, r), m, r), c.pwExportCode(py, m, r), m);
});

// --- B15 ----------------------------------------------------------------------------------------------------------
each(ALL, 'B15 a failed run clears the last result', f => {
  const c = page(f, ['pwClearResults']);
  c.AppState.results = { k: 13 };
  c.els['panel-analysis'] = { innerHTML: 'old result' };
  c.pwClearResults('refused');
  assert.equal(c.AppState.results, null);
  assert.match(c.els['panel-analysis'].innerHTML, /No results: refused/);
  const run = src(f);
  assert.match(run, /Analysis failed:["'], \w+\)[;,]\s*pwClearResults\(/);
  assert.match(run, /pwClearResults\(["']At least 2 valid studies/);
});
// Codex note on #906, round 6: a failed run left the last power, GRADE and meta-regression output (Advanced panel) and
// the meta-regression plot on screen, with the panels above them cleared.
each(ALL, 'B15 a failed run also clears the power, GRADE and meta-regression output', f => {
  const purged = [];
  const c = page(f, ['pwClearResults'], { Plotly: { purge: el => purged.push(el.id) } });
  for (const id of ['powerResults', 'powerAnalysisResults', 'gradeResults', 'metaregResults', 'metaregPlot']) c.els[id] = { id, innerHTML: 'old ' + id, style: {} };
  c.pwClearResults('refused');
  for (const id of ['powerResults', 'powerAnalysisResults', 'gradeResults', 'metaregResults']) {
    assert.doesNotMatch(c.els[id].innerHTML, /old/, id);
    assert.match(c.els[id].innerHTML, /No results: refused/, id);
  }
  assert.equal(c.els.metaregPlot.innerHTML, '');
  assert.deepEqual(purged, ['metaregPlot']);
});
each(OLD, 'B15 log.error does not call itself', f => {
  const m = /const log = \{[\s\S]*?\};/.exec(src(f))[0];
  const seen = [], c = vm.createContext({ DEBUG_MODE: true, console: { info: x => seen.push(x), warn: x => seen.push(x), error: x => seen.push(x) } });
  vm.runInContext(`${m} log.info('a'); log.warn('b'); log.error('c')`, c);
  assert.equal(seen.length, 3);
});

// --- B16 ----------------------------------------------------------------------------------------------------------
test('B16 every link inside Pairwiseai on the front page opens', () => {
  for (const [, href] of src('index.html').matchAll(/href="([^"#:]+)"/g))
    if (!href.startsWith('../')) assert.ok(fs.existsSync(path.join(ROOT, decodeURIComponent(href))), href);
});

// --- B17 ----------------------------------------------------------------------------------------------------------
each(ALL, 'B17 the Validation tab claims nothing', f => {
  const c = page(f, ['renderValidationPanel']);
  c.renderValidationPanel(null);
  c.renderValidationPanel({ k: 3 });
  assert.match(text(c.els['panel-validation'].innerHTML), /No validation is run on this page/);
  assert.doesNotMatch(src(f), /Grade A\+|approved for clinical research|validated against the metafor package|<td>SGLT2_ACM<\/td>/i);
});

// --- B18 ----------------------------------------------------------------------------------------------------------
const VERDICT = ALL.filter(f => !f.includes('pairwise-pro'));
each(VERDICT.filter(f => f !== `${P}bundle.html`), 'B18 no verdict for a measure that is not a ratio', f => {
  for (const m of ['MD', 'SMD', 'RD']) {
    const c = page(f, ['runTruthCertAnalysis', 'generateVerdictReportSection', 'pwClearResults']);
    c.els.severityContainer = { style: { display: 'block' }, innerHTML: '' };
    Object.assign(c.AppState, { results: shown(m, -1.2, -2, -0.4), verdict: { verdict: 'STABLE' }, truthcert: {}, grade: {} });
    c.runTruthCertAnalysis();
    assert.match(c.els.verdictCardContainer.innerHTML, new RegExp(`No verdict for ${m}\\..*log scale`));
    assert.equal(c.AppState.verdict, null);
    assert.equal(c.els.severityContainer.style.display, 'none');
    assert.match(c.generateVerdictReportSection(), new RegExp(`No verdict for ${m}`));
    c.pwClearResults('refused');
    assert.match(c.els.verdictCardContainer.innerHTML, /No verdict: refused/);
  }
});
each(VERDICT, 'B18 the verdict section of the report', f => {
  const c = page(f, ['generateVerdictReportSection']);
  Object.assign(c.AppState, { verdict: { verdict: 'STABLE', tier: 'A', severity: { total: 2, triggers: [{ trigger: 'Low fragility', points: 1 }, { trigger: 'PI crosses null', points: 1 }] } },
    threatLedger: [{ name: 'Heterogeneity', status: 'red', detail: 'I2 = 80%' }, { name: 'Influence', status: 'green' }, { name: 'OIS', status: 'amber' }], grade: { certainty: 'Low', domains: {} } });
  const h = text(c.generateVerdictReportSection());
  assert.match(h, /Low fragility, PI crosses null/);
  assert.match(h, /1 passed, 1 failed .*out of 3/);
  assert.match(h, /Heterogeneity: I2 = 80%/);
  assert.match(h, /Overall Certainty: Low/);
  assert.doesNotMatch(h, /object Object|undefined/);
});

// --- B19 ----------------------------------------------------------------------------------------------------------
each(ALL, 'B19 the conformal interval is never "undefined"', f => {
  for (const conformal of [{ lower: NaN, upper: NaN, valid: false }, { lower: NaN, upper: NaN, valid: false, warning: 'Requires k' }]) {
    const r = result('OR', -0.7, -1.1, -0.3);
    r.pi.conformal = conformal;
    assert.match(headline(f, r), conformal.warning ? /Distribution-free\) Requires k/ : /Distribution-free\) Not available/);
  }
});

// --- B20 ----------------------------------------------------------------------------------------------------------
// R, theta = log(0.4736), baseline risk 10%: plogis(qlogis(.1) + theta) = 0.0499916, NNT 19.997; RR: 0.04736, NNT 18.997;
// HR: 1 - .9^.4736 = 0.0486743, NNT 19.483; RD of -0.02: NNT 50
const NNT_R = '# Baseline risks to evaluate\nold RR code\nprint(nnt_table)\nnext <- 1';
each(ALL, 'B20 NNT in the R export', f => {
  const c = page(f, []);
  const out = m => c.pwExportCode(NNT_R, m);
  const risk = m => /treated_risks <- (.*)/.exec(out(m))[1];
  assert.equal(risk('OR'), 'plogis(qlogis(baseline_risks) + theta)');
  assert.equal(risk('RR'), 'baseline_risks * exp(theta)');
  assert.equal(risk('HR'), '1 - (1 - baseline_risks)^exp(theta)');
  assert.equal(risk('RD'), 'baseline_risks + theta');
  for (const m of ['OR', 'RR', 'HR', 'RD', 'MD', 'IRR']) {
    assert.doesNotMatch(out(m), /old RR code/);
    assert.match(out(m), /\nnext <- 1$|^cat.*\nnext <- 1$/);
  }
  assert.match(out('MD'), /^cat\("NNT from a baseline risk needs OR, RR, HR or RD\.\\n"\)/);
});

// --- B21 ----------------------------------------------------------------------------------------------------------
each(ALL, 'B21 the report shows a risk difference as a percentage', f => {
  const c = page(f, ['generateResultsSection', 'getJournalStyleConfig']);
  // (the R interval is the Wald one, so HKSJ is off here: with it on the report gives the HKSJ interval, see B27)
  const r = { ...shown('RD', -0.0070553, -0.0101195, -0.0039911), hksj: null, egger: null, peters: null, trimfill: null, loo: null };
  const h = text(c.generateResultsSection(r, { sections: {}, length: 'standard', style: 'general' }, {}, 'standard'));
  assert.match(h, /RD = -0\.71% \(95% CI: -1\.01% to -0\.40%/);
});
test('B21 every script in the old engine parses', () => {
  for (const f of OLD) for (const [, js] of src(f).matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(js, { filename: f });
});

// --- B22 ----------------------------------------------------------------------------------------------------------
// Proportions 1/12, 3/30, 0/9, 2/15. R: d <- escalc("PFT", xi=c(1,3,0,2), ni=c(12,30,9,15)); r <- rma(yi, vi, data=d,
// method="REML"): b 0.3309188099 (0.2120785374, 0.4497590824); predict(r, transf=transf.ipft.hm, targs=list(ni=ni))
// -> 0.0791769319 (0.0176001229, 0.1673962011), as meta::metaprop. The page's PFT yi is twice metafor's (2 * d$yi =
// 0.6840919760 0.6837569051 0.3217505544 0.8091995208), so its pooled value is 2 * b. sin(x/2)^2 gave 10.6% (4.4% to 18.9%).
const PFT_N = [12, 30, 9, 15], PFT_X = [1, 3, 0, 2];
const PFT_B = [0.3309188099, 0.2120785374, 0.4497590824].map(x => 2 * x), PFT_R = [0.0791769319, 0.0176001229, 0.1673962011];
const pftPage = (f, names = []) => {
  const c = page(f, ['calculateFreemanTukeyProportion', ...names]);
  c.AppState.results = { measure: 'PFT', studies: PFT_N.map(n => ({ n })) };
  return c;
};
each(ALL, 'B22 a pooled Freeman-Tukey proportion uses the Miller inverse at the harmonic mean n', f => {
  const c = pftPage(f);
  PFT_B.forEach((x, i) => near(c.pwBack('PFT', x), PFT_R[i], 1e-8));
  assert.deepEqual(PFT_B.map(x => c.pooledScale('PFT', x)), ['7.9%', '1.8%', '16.7%']);
  near(c.pwPlotX('PFT', PFT_B[0]), 7.91769319, 1e-6);
  near(c.pwHm(PFT_N), 13.58490566, 1e-7);
});
// R: transf.ipft(d$yi, ni) = 1/12, 0.1, 0, 2/15; transf.ipft(d$yi + 1.96*sqrt(d$vi), ni) = 0.3238679225 0.2380384489
// 0.1827117831 0.3612469951; transf.ipft(c(0.3, 1.5, -0.1, 3.2)/2, 20) = 0.0050025430 0.4629053105 0 1
each(ALL, 'B22 a study\'s Freeman-Tukey proportion uses its own n', f => {
  const c = pftPage(f);
  PFT_X.forEach((x, i) => {
    const s = c.calculateFreemanTukeyProportion(x, PFT_N[i]);
    near(c.pwBack('PFT', s.yi, PFT_N[i]), x / PFT_N[i], 1e-9);
    near(c.pwBack('PFT', s.yi + 1.96 * Math.sqrt(s.vi), PFT_N[i]), [0.3238679225, 0.2380384489, 0.1827117831, 0.3612469951][i], 1e-8);
  });
  [0.3, 1.5, -0.1, 3.2].forEach((x, i) => near(c.pwBack('PFT', x, 20), [0.0050025430, 0.4629053105, 0, 1][i], 1e-8));
});
each(ALL, 'B22 no Freeman-Tukey proportion without the group sizes', f => {
  const c = page(f, []);
  assert.ok(Number.isNaN(c.pwBack('PFT', PFT_B[0])));
  assert.equal(c.pooledScale('PFT', PFT_B[0]), 'N/A (no group sizes)');
  c.AppState.results = { studies: [{ n: 12 }, { n: undefined }] };
  assert.ok(Number.isNaN(c.pwBack('PFT', PFT_B[0])));
});
// R: rma(escalc("PLO", ...), method="REML") b -2.1929000253 -> transf.ilogit 0.1003898835; "PAS" b 0.2844455090 ->
// transf.iarcsin 0.0787505502; transf.iarcsin(c(-0.1, 0.3, 1.7)) = 0 0.0873321925 1; "PR" is not transformed.
each(ALL, 'B22 the PLO, PAS and PR back-transformations agree with metafor', f => {
  const c = page(f, []);
  near(c.pwBack('PLO', -2.1929000253), 0.1003898835, 1e-9);
  near(c.pwBack('PAS', 0.2844455090), 0.0787505502, 1e-9);
  [-0.1, 0.3, 1.7].forEach((x, i) => near(c.pwBack('PAS', x), [0, 0.0873321925, 1][i], 1e-9));
  assert.equal(c.pwBack('PR', 0.0893861126), 0.0893861126);
  assert.deepEqual([c.pooledScale('PLO', -2.1929000253), c.pooledScale('PAS', 0.2844455090), c.pooledScale('PR', 0.0893861126)], ['10.0%', '7.9%', '8.9%']);
});
each(ALL, 'B22 formatEffect shows the Freeman-Tukey proportion as metafor does', f => {
  const c = pftPage(f, ['formatEffect']);
  assert.equal(c.formatEffect(PFT_B[0], 'PFT'), '7.9%');
  const s = c.calculateFreemanTukeyProportion(2, 15);
  assert.equal(c.formatEffect(s.yi, 'PFT', 15), '13.3%');
});
each(ALL.filter(f => !src(f).includes('x: B(e[a])')), 'B22 the orchard plot puts each study at its own proportion', f => {
  const c = pftPage(f, ['generateOrchardPlotData', 'pwJitter', 'pwHash32', 'isRatioBasedMeasure']);
  const st = PFT_X.map((x, i) => c.calculateFreemanTukeyProportion(x, PFT_N[i]));
  const o = c.generateOrchardPlotData(st.map(s => s.yi), st.map(s => s.vi), ['a', 'b', 'c', 'd'],
    { theta: PFT_B[0], ci_lower: PFT_B[1], ci_upper: PFT_B[2] }, 0, 'PFT', PFT_N);
  o.studies.forEach((s, i) => near(s.x, PFT_X[i] / PFT_N[i], 1e-9));
  near(o.pooled.x, PFT_R[0], 1e-8);
  near(o.pooled.ci_upper, PFT_R[2], 1e-8);
});
each(ALL, 'B22 a run records its group sizes, and the study plots pass each study\'s n', f => {
  const s = src(f);
  assert.match(s, /pwSetPftN\(convertToEffectSizes\(\w+,\s*\w+\)\)/);
  assert.doesNotMatch(s, /Math\.sin\([^;\n]{0,40}\/\s*2\)\s*(\*\*\s*2|,\s*2\))/);
  assert.equal((s.match(/\.yi\.map\(\(y, j\) => pwX\(y, pwStudyN\(\w, j\)\)\)/g) || []).length, 2);
  if (s.includes('generateOrchardPlotData(e.yi') || s.includes('generateOrchardPlotData(\n')) assert.match(s, /\.studies\.map\((\w) => \1\.n\)/);
});
// R: the exported script for the proportions above, run in R 4.6.0 (metafor), printed "PFT: 0.0792" and
// bts(yi) = 0.083333 0.100000 0.000000 0.133333.
test('B22 the R export of the root bundle back-transforms PFT as metafor does', () => {
  const c = page(`${P}bundle.html`, ['rExportBackTransform', 'isRatioBasedMeasure']);
  const d = c.rExportBackTransform('PFT').def;
  assert.match(d, /bt <- function\(x\) transf\.ipft\.hm\(x \/ 2, targs = list\(ni = ni\)\)/);
  assert.match(d, /bts <- function\(x\) transf\.ipft\(x \/ 2, ni\)/);
  assert.doesNotMatch(src(`${P}bundle.html`), /\bbt\(yi\b/);
});

// --- B23 (review of #906) -----------------------------------------------------------------------------------------
// The R export showed a proportion on the analysis scale (exp() was replaced by identity() for every measure that
// is not a ratio: 10/100 as PLO printed -2.1972). It now back-transforms as the page does: bt() for a pooled value,
// bts() for each study at its own n, btl() for leave-one-out at the n of the studies left in.
// R 4.6.0, metafor 5.2.1, the PFT proportions of B22: yi = 2 * escalc("PFT")$yi, vi = 1/(n + 0.5);
// r <- rma(yi, vi, method="REML", test="z"); l <- leave1out(r);
// transf.ipft.hm(c(r$b, r$ci.lb, r$ci.ub)/2, targs=list(ni=ni)) = 0.0791769319 0.0176001229 0.1673962011;
// transf.ipft.hm(l$estimate[i]/2, targs=list(ni=ni[-i])) = 0.0786321681 0.0692333977 0.1016389383 0.0649027161;
// transf.ipft(yi/2, ni) = 1/12, 0.1, 0, 2/15.
const B23_YI = [0.684091975969, 0.683756905129, 0.321750554397, 0.809199520836];
const B23_R = `library(metafor)
options(digits = 15)
yi <- c(${B23_YI.join(', ')})
vi <- c(${PFT_N.map(n => 1 / (n + 0.5)).join(', ')})
sei <- sqrt(vi)
res <- rma(yi = yi, vi = vi, method = "REML", test = "z")
cat("PFT:", round(exp(coef(res)), 10), "\\n")
cat("CI:", round(exp(res$ci.lb), 10), round(exp(res$ci.ub), 10), "\\n")
cat("STUDY:", round(exp(yi), 10), round(exp(yi - 1.96 * sei), 10)[1], "\\n")
loo <- leave1out(res)
cat("LOO:", round(exp(loo$estimate), 10), "\\n")
`;
const noRb23 = (() => { const r = spawnSync(process.env.RSCRIPT || 'Rscript', ['-e', 'library(metafor)']); return r.status !== 0 && 'R with metafor not found'; })();
each(ALL, 'B23 the R export back-transforms a proportion (code)', f => {
  const c = page(f, ['pwExportBt']);
  const r = { measure: 'PFT', studies: PFT_N.map(n => ({ n })) };
  const pft = c.pwExportCode(B23_R, 'PFT', r);
  assert.doesNotMatch(pft, /\b(exp|identity)\(/);
  assert.match(pft, /^ni <- c\(12, 30, 9, 15\)/m);
  assert.match(pft, /bt <- function\(x\) metafor::transf\.ipft\.hm\(x \/ 2, targs = list\(ni = ni\)\)/);
  assert.match(pft, /round\(bts\(yi\), 10\)/);
  assert.match(pft, /round\(btl\(loo\$estimate\), 10\)/);
  assert.match(pft, /cat\("Proportion:", round\(bt\(coef\(res\)\), 10\)/);
  for (const [m, fn] of [['PLO', 'transf.ilogit'], ['PAS', 'transf.iarcsin']]) {
    const t = c.pwExportCode(B23_R, m, r);
    assert.doesNotMatch(t, /\b(exp|identity)\(/, m);
    assert.ok(t.includes(`bt <- function(x) metafor::${fn}(x)`), m);
    assert.doesNotMatch(t, /^ni <- /m, m);
  }
  assert.match(c.pwExportCode(B23_R, 'MD', r), /round\(identity\(coef\(res\)\), 10\)/);
  assert.equal(c.pwExportCode(B23_R, 'OR', r), B23_R);
  // the Python and Stata code has no R definitions put in front of it
  assert.equal(c.pwExportCode('print(1)\n', 'PFT', r), 'print(1)\n');
});
each(ALL, 'B23 the code panel passes the result to the R export', f => {
  assert.equal((src(f).match(/pwExportCode\(\w+, (\w)\.measure, \1\)/g) || []).length, 4);
});
test('B23 the exported R back-transforms PFT as the page does', { skip: noRb23 }, () => {
  const c = page('app.js', ['pwExportBt']);
  const code = c.pwExportCode(B23_R, 'PFT', { measure: 'PFT', studies: PFT_N.map(n => ({ n })) });
  const file = path.join(os.tmpdir(), `b23-${process.pid}.R`);
  fs.writeFileSync(file, code);
  const out = spawnSync(process.env.RSCRIPT || 'Rscript', ['--vanilla', file], { encoding: 'utf8' });
  fs.unlinkSync(file);
  assert.equal(out.status, 0, out.stderr);
  const line = k => out.stdout.split('\n').find(l => l.startsWith(k)).split(/\s+/).slice(1).filter(Boolean).map(Number);
  line('Proportion:').forEach((x, i) => near(x, PFT_R[i], 1e-9));
  line('CI:').forEach((x, i) => near(x, PFT_R[i + 1], 1e-9));
  line('STUDY:').slice(0, 4).forEach((x, i) => near(x, PFT_X[i] / PFT_N[i], 1e-9));
  line('LOO:').forEach((x, i) => near(x, [0.0786321681, 0.0692333977, 0.1016389383, 0.0649027161][i], 1e-9));
});

// Review of #906: a value pooled from some of the studies is back-transformed at the harmonic mean n of those
// studies: a cumulative step, a leave-one-out row, a subgroup. A 0/9, B 0/9, C 90/900: the second cumulative step
// pools two studies of 0/9 and is 0 (at the n of all three, 13.4, it was not).
// Review of #906, round 3: PFT, DL, A 1/10, B 10000/100000, C 10000/100000. Each point was back-transformed at its own
// n and the 95% funnel at the harmonic mean n of all three (about 30), so B and C (10%) fell outside bounds of
// 8.5%-8.9% and were drawn as outliers, though neither is outside the funnel on the analysis scale. The funnel of a
// PFT analysis is drawn on the double-arcsine scale, and an outlier is judged there for every measure.
function funnel(f, counts, measure = 'PFT') {
  const plots = [], c = page(f, ['calculateFreemanTukeyProportion', 'renderFunnelPlot'], {
    Plotly: { newPlot: (id, data, layout) => plots.push({ data, layout }), purge() {} },
    getThemeColors: () => ({}), registerPlotCleanup() {}, showPlotError: (...a) => { throw new Error(a.join(' ')); },
  });
  const studies = counts.map(([x, n]) => ({ ...c.calculateFreemanTukeyProportion(x, n), n }));
  const w = studies.map(s => 1 / s.vi), theta = studies.reduce((a, s, i) => a + w[i] * s.yi, 0) / w.reduce((a, b) => a + b);
  c.AppState.funnelSettings = { xAxisLabel: 'auto' };
  const r = { measure, studies, yi: studies.map(s => s.yi), sei: studies.map(s => Math.sqrt(s.vi)), vi: studies.map(s => s.vi),
    pooled: { theta, se: Math.sqrt(1 / w.reduce((a, b) => a + b)) }, names: counts.map((_, i) => 'ABCDEFG'[i]) };
  c.AppState.results = r;
  c.renderFunnelPlot(r);
  assert.deepEqual(c.calls.toast, [], f);
  assert.equal(plots.length, 1);
  return { r, data: JSON.parse(JSON.stringify(plots[0].data)), layout: JSON.parse(JSON.stringify(plots[0].layout)) };
}
each(ALL, 'B24 the PFT funnel judges outliers on the analysis scale', f => {
  const { r, data, layout } = funnel(f, [[1, 10], [10000, 100000], [10000, 100000]]);
  assert.equal(data.find(t => t.name === 'Outliers'), undefined, 'B and C are not outliers');
  const pts = data.find(t => t.name === 'Studies');
  assert.deepEqual(pts.text, ['A', 'B', 'C']);
  // the points are the double-arcsine values, the scale of the funnel
  pts.x.forEach((x, i) => near(x, r.yi[i], 1e-12));
  assert.match(JSON.stringify(layout.xaxis.title), /Freeman-Tukey/);
  // a study outside the funnel is still shown as one (control)
  const out = funnel(f, [[11, 100], [11, 100], [11, 100], [11, 100], [11, 100], [11, 100], [40, 100]]).data.find(t => t.name === 'Outliers');
  assert.deepEqual(out && out.text, ['G']);
});

each(ALL, 'B23 subsets of the studies use their own harmonic mean n', f => {
  const c = page(f, ['pwSetN', 'pwLooN', 'pwLooPick', 'calculateFreemanTukeyProportion']);
  const r = { measure: 'PFT', studies: [9, 9, 900].map(n => ({ n })) };
  const y0 = c.calculateFreemanTukeyProportion(0, 9).yi;
  assert.equal(c.pwBack('PFT', y0, c.pwSetN(r, [0, 1])), 0);
  near(c.pwSetN(r, [0, 1, 2]), 3 / (2 / 9 + 1 / 900), 1e-9);
  near(c.pwLooN(r, 2), 9, 1e-12);
  assert.equal(c.pwSetN(r, undefined), undefined);
  r.loo = { loo_results: [{ index: 0, effect: 0.6 }, { index: 1, effect: 0.5 }, { index: 2, effect: 0.7 }] };
  assert.equal(c.pwLooPick(r, -1).index, 1);
  assert.equal(c.pwLooPick(r, 1).index, 2);
  const s = src(f);
  assert.match(s, /included: ?(a|subsetIdx),/);
  // (Main screen.html has no cumulative plot of the engine)
  if (/(e|r)\.cumulative\.cumulative/.test(s)) assert.match(s, /pwX\(c\.theta, pwSetN\((e|r), c\.included\)\)/);
  assert.match(s, /formatEffect\((t|l)\.effect, ?(e|r)\.measure, ?pwLooN\(\2, ?\1\.index\)\)/);
  assert.match(s, /pwSetN\((e|r), ?(t|sg)\.included\)/);
  assert.doesNotMatch(s, /formatEffect\(Math\.m(in|ax)\(\.\.\.(e|r)\.loo\.loo_results/);
});
each(OLD, 'B23 the old engine has one formatEffect', f => {
  assert.equal((src(f).match(/function formatEffect\(/g) || []).length, 1);
});

// --- B25 ----------------------------------------------------------------------------------------------------------
// Review of #906, round 4: the Extended report said "The minimum clinically important difference (MCID) threshold was
// set at 0.150 (MD)": the page's MCID is a log-ratio constant (0.15), and the decision panel refuses it for a measure
// that is not a ratio. For a ratio the report said 15% while the panel showed 14% (1 - exp(-0.15)), and with higher
// better the threshold is exp(0.15) = 1.162, a 16% increase. The results paragraph read fields calculateDDMA does not
// have (P_benefit_conf), so it printed "N/A%". R: pnorm(-10.22163/1.662) = 1; pnorm((-0.15 + 0.747392)/0.192262) = 0.99905.
const REPORT = ALL.filter(f => !f.endsWith(`${P}bundle.html`));
each(REPORT, 'B25 the report states no MCID the page does not have', f => {
  const c = page(f, ['generateMethodsSection', 'generateResultsSection', 'getJournalStyleConfig', 'formatEffect', 'calculateDDMA',
    'pwMcidText', 'pwMcidMethods', 'pwDdmaReport']);
  const report = (m, theta, lo, hi, se, direction = 'lower') => {
    const r = { ...shown(m, theta, lo, hi), direction, egger: null, peters: null, trimfill: null, loo: null };
    r.pooled = { ...r.pooled, se };
    r.ddma = c.calculateDDMA(theta, se, 0, 4, { mcid: 0.15, direction });
    const s = { sections: { ddma: true }, length: 'extended', style: 'general' };
    return text(c.generateMethodsSection(r, s) + ' ' + c.generateResultsSection(r, s, {}, 'extended'));
  };
  // Codex's case: MD
  let h = report('MD', -10.22163, -13.48039, -6.96288, 1.662);
  assert.doesNotMatch(h, /threshold was set|0\.150|N\/A%/, h);
  assert.match(h, /The MCID analysis was not available for the MD: it needs a minimum clinically important difference in the units of the measure/);
  assert.match(h, /probability of any beneficial effect \(\w+ &lt; 0\) was 100\.0%/);
  assert.doesNotMatch(h, /probability of exceeding the minimum clinically important difference/);
  // a ratio, lower better: the threshold the panel uses, as a ratio
  h = report('OR', -0.747392, -1.124221, -0.370564, 0.192262);
  assert.match(h, /MCID\) threshold was a ratio below 0\.861, a 14% relative reduction/);
  assert.match(h, /exceeding the minimum clinically important difference \(a ratio below 0\.861, a 14% relative reduction\) was 99\.9%/);
  assert.match(h, /probability of any beneficial effect \(\w+ &lt; 1\) was 100\.0%/);
  assert.doesNotMatch(h, /15% relative|N\/A%/);
  // higher better
  h = report('OR', 0.747392, 0.370564, 1.124221, 0.192262, 'higher');
  assert.match(h, /threshold was a ratio above 1\.162, a 16% relative increase/);
  // a single-group proportion: nothing to compare
  h = report('PLO', -1, -1.2, -0.8, 0.1);
  assert.match(h, /Decision probabilities were not calculated: a single-group proportion has no comparison/);
  assert.doesNotMatch(h, /MCID\) threshold|N\/A%/);
});
each(OLD.concat(FULL).filter(f => !f.endsWith(`${P}bundle.html`)), 'B25 the decision and Bayesian panels label the MCID in the direction of benefit', f => {
  const c = page(f, ['renderDDMAPanel', 'calculateDDMA', 'calculateLaEV', 'generateDecisionRecommendation', 'mcidSensitivityAnalysis', 'formatPct',
    'pwMcidText', 'pwBayesMcid']);
  const r = shown('OR', 0.747392, 0.370564, 1.124221);
  const ddma = c.calculateDDMA(0.747392, 0.192262, 0, 4, { mcid: 0.15, direction: 'higher' });
  c.renderDDMAPanel({ ...r, direction: 'higher', pooled: { ...r.pooled, se: 0.192262 }, ddma, laev: { skipped: true }, decision: { skipped: true },
    mcid_sens: c.mcidSensitivityAnalysis(0.747392, 0.192262, 0, { direction: 'higher' }) });
  const h = text(c.els['panel-ddma'].innerHTML);
  assert.match(h, /Effect beyond the MCID: a ratio above 1\.162, a 16% relative increase/, h);
  assert.match(h, /Large benefit: a ratio above 1\.284, a 28% relative increase/);
  assert.match(h, /0\.15 16\.2%/);                // the sensitivity table: 0.15 is a 16.2% increase
  assert.doesNotMatch(h, /22% reduction|13\.9%/);
  assert.equal(c.mcidSensitivityAnalysis(-0.747392, 0.192262, 0, { direction: 'lower' }).results[2].mcid_pct, '13.9');
  // the Bayesian panel's P(>MCID | Data) counts mu < -0.15: only a ratio with lower better
  const b = (measure, direction) => c.pwBayesMcid({ measure, direction, bayesian: { summary: { ddma: { P_mcid: 0.4321 } } } });
  assert.deepEqual([b('OR', 'lower'), b('MD', 'lower'), b('OR', 'higher'), b('SMD', 'higher')], ['43.2%', 'N/A', 'N/A', 'N/A']);
  assert.match(src(f), /\$\{pwBayesMcid\(\w\)\}<\/div>(\\n|\s)*<div class="stat-card__label">P\(>MCID \| Data\)/);
});

// --- B26 ----------------------------------------------------------------------------------------------------------
// Review of #906, round 5: the Bayesian P(benefit), P(MCID), P(large) and P(benefit in a new setting) counted the
// posterior draws below 0 whatever the direction, so with "higher is better" they gave the probability of harm.
// Posterior draws of mu around +0.4 (sd 0.02: all above 0.25) with tau2 = 0.001: higher is better -> P(benefit) = 1,
// lower is better -> 0. The page passes its direction to the summary.
const BAYES_DRAWS = (() => {
  let x = 7; const u = () => ((x = (x * 16807) % 2147483647) / 2147483647);
  const mu = Array.from({ length: 4000 }, () => 0.4 + 0.02 * Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()));
  return { mu, tau2: mu.map(() => 0.001), tau: mu.map(() => Math.sqrt(0.001)), theta_i: mu.map(() => [0.4, 0.4, 0.4]) };
})();
each(ALL, 'B26 the Bayesian probabilities of benefit follow the direction of benefit', f => {
  const names = ['computeBayesianSummary', 'computeFullBayesianSummary'].filter(n => fn(f, n));
  assert.ok(names.length > 0, f);
  const c = page(f, ['rnorm', ...names].filter(n => fn(f, n)), { pwRng: () => Math.random, pwSeedFor: () => 1, pwBaseSeed: () => 1 });
  for (const n of names) {
    const rng = /function computeFullBayesianSummary\(combined, ?yi, ?vi, ?rng/.test(fn(f, n));
    const run = dir => { const r = c[n](BAYES_DRAWS, [0.4, 0.4, 0.4], [0.01, 0.01, 0.01], ...(rng ? [Math.random] : []), dir); return r.ddma || r.summary?.ddma || r; };
    const hi = run('higher'), lo = run('lower');
    assert.equal(hi.P_benefit, 1, `${f} ${n} higher`);
    assert.equal(lo.P_benefit, 0, `${f} ${n} lower`);
    assert.ok(hi.P_benefit_pred > 0.99 && lo.P_benefit_pred < 0.01, `${f} ${n} new setting ${hi.P_benefit_pred} ${lo.P_benefit_pred}`);
    if (hi.P_mcid !== undefined) assert.deepEqual([hi.P_mcid, lo.P_mcid, hi.P_large, lo.P_large], [1, 0, 1, 0], `${f} ${n}`);
  }
  // and the page passes its direction in
  const s = src(f);
  assert.match(s, /bayesianMetaAnalysis\((r, ?o|yi, ?vi), ?\{\s*direction: ?AppState\.settings\.direction,/, f);
  assert.match(s, /computeBayesianSummary\([^()]*\b(n|options)\.direction\)/, f);
  if (names.includes('computeFullBayesianSummary')) {
    assert.match(s, /computeFullBayesianSummary\([^()]*options\.direction\)/, f);
    assert.match(s, /fullMCMCBayesianMA\(yi, ?vi, ?\{\s*direction: ?results\.direction ?\|\| ?AppState\.settings\.direction,/, f);
  }
});

// Review of #906, round 5: the exported Python and Stata gave P(benefit) as P(effect < 0) whatever the direction, so
// with "higher is better" they printed the probability of harm (the R export already took the direction).
each(ALL, 'B26 the exported Python and Stata give P(benefit) in the direction of benefit', f => {
  const c = page(f, EXPORTERS.filter(n => fn(f, n)));
  const r = direction => ({ measure: 'OR', direction, yi: [0.4, 0.6, 0.5], vi: [0.1, 0.2, 0.15], names: ['a', 'b', 'c'] });
  const py = d => c.generatePythonCode(r(d), {}).match(/^P_benefit ?=.*$/m)[0];
  const st = d => c.generateStataCode(r(d), {}).match(/^local P_benefit ?=.*$/m)[0];
  assert.match(py('higher'), /^P_benefit ?= ?stats\.norm\.sf\(0, ?loc=theta_re, ?scale=se_re\)/);
  assert.match(py('lower'), /^P_benefit ?= ?stats\.norm\.cdf\(0, ?loc=theta_re, ?scale=se_re\)/);
  assert.match(st('higher'), /^local P_benefit ?= ?normal\(\(`theta'-0\)\/`se'\)/);
  assert.match(st('lower'), /^local P_benefit ?= ?normal\(\(0-`theta'\)\/`se'\)/);
});

// Review of #906, round 7: GRADE, the report, the forest diamond and the exports took the Wald CI from e.pooled and
// ignored e.hksj. Three identical MD studies (n = 200 per arm, SD 1, means 0.2 and 0): yi -0.2, vi 0.01.
// R: rma(yi = rep(-0.2, 3), vi = rep(0.01, 3), method = "DL")                -> (-0.3131586, -0.0868414), p 0.000532
//    update(., test = "adhoc")                                                -> (-0.4484138,  0.0484138), p 0.0741799
const GRADE_FNS = ['assessGRADEDomains', 'assessRiskOfBiasDomain', 'assessInconsistencyDomain', 'assessIndirectnessDomain', 'assessImprecisionDomain',
  'assessPublicationBiasDomain', 'summarizeGRADEDomains', 'generateGRADESummary', 'pairwiseGRADE', 'runGRADEAssessment'];
const HK = (measure, yi, vi, ci, hksj) => ({ measure, direction: 'lower', k: yi.length, tau2: 0, tau2Result: { method: 'DL' },
  studies: yi.map((_, i) => ({ name: `s${i}`, n_t: 200, n_c: 200 })), yi, vi, sei: vi.map(Math.sqrt), names: yi.map((_, i) => `s${i}`),
  pooled: { theta: ci[0], se: ci[1], ci_lower: ci[2], ci_upper: ci[3], p_value: ci[4] }, hksj,
  het: { I2: 0, Q: 0, df: 2, p_Q: 1, interpretation: 'Low' }, egger: { p_value: 0.5 }, peters: null, trimfill: null, loo: null,
  pi: { standard: { lower: -0.6, upper: 0.2 } } });
const MD3 = [[-0.2, -0.2, -0.2], [0.01, 0.01, 0.01], [-0.2, Math.sqrt(0.01 / 3), -0.3131585734, -0.0868414266, 0.0005320055]];
each(FULL, 'B27 GRADE and the report judge the interval chosen for inference (HKSJ when it is on)', f => {
  const c = page(f, [...GRADE_FNS, 'calculateHKSJ', 'generateResultsSection', 'getJournalStyleConfig', 'formatEffect']);
  const hk = c.calculateHKSJ(MD3[0], MD3[1], -0.2, 0);
  near(hk.ci_lower, -0.4484137712); near(hk.ci_upper, 0.0484137712); near(hk.p_value, 0.0741799002);
  const grade = r => { c.AppState.results = r; c.runGRADEAssessment(); return text(c.els.gradeResults.innerHTML); };
  const on = HK('MD', ...MD3, hk), off = HK('MD', ...MD3, null);
  assert.match(grade(on), /Confidence interval crosses null/);
  assert.doesNotMatch(grade(off), /Confidence interval crosses null/);
  // (raw HTML: "p=<0.001" would read as a tag to text())
  const report = r => c.generateResultsSection(r, { sections: {}, length: 'standard', style: 'general' }, {}, 'standard').replace(/\s+/g, ' ');
  assert.match(report(on), /MD = -0\.20(<\/strong>)? \(95% CI: -0\.45 to 0\.05; p=0\.0742\), which did not reach statistical significance/);
  assert.match(report(off), /MD = -0\.20(<\/strong>)? \(95% CI: -0\.31 to -0\.09; p=<0\.001\), indicating a statistically significant/);
});
// The old engine: its GRADE table, report, forest diamond, export and verdict read the same interval.
// R: rma(yi = c(-0.2, 0, 0.2), vi = rep(0.03, 3), method = "DL") -> (-0.2263, 0.2263); test = "adhoc" -> (-0.4968, 0.4968)
each(OLD, 'B27 the old engine judges the interval chosen for inference', f => {
  const c = page(f, ['generateGRADESummary', 'generateResultsSection', 'getJournalStyleConfig', 'formatEffect']);
  const ci = [0, 0.1, -0.2263171468, 0.2263171468, 1];
  const on = HK('OR', [-0.2, 0, 0.2], [0.03, 0.03, 0.03], ci, { ci_lower: -0.4968275424, ci_upper: 0.4968275424, p_value: 1 });
  const off = HK('OR', [-0.2, 0, 0.2], [0.03, 0.03, 0.03], ci, null);
  const g = r => text(c.generateGRADESummary(r));
  assert.match(g(on), /Imprecision Serious \(-1\) CI width ratio: 2\.70/);
  assert.match(g(off), /Imprecision Not serious CI width ratio: 1\.57/);
  const md = HK('MD', ...MD3, { ci_lower: -0.4484137712, ci_upper: 0.0484137712, p_value: 0.0741799002 });
  assert.match(text(c.generateResultsSection(md, { sections: {}, length: 'standard', style: 'general' }, {}, 'standard')), /95% CI: -0\.45 to 0\.05; p=0\.0742\)/);
});
// Every build: the forest diamond, the JSON export and the verdict read the chosen interval.
each(ALL, 'B27 the forest diamond, the export and the verdict read the chosen interval', f => {
  assert.match(fn(f, 'renderForestPlot'), /pwSel\((e|r)\)\.ci_lower/);
  assert.match(fn(f, 'exportAnalysisJSON'), /ci_method: pwSel\((e|r)\)\.method/);
  if (fn(f, 'runTruthCertAnalysis')) assert.match(fn(f, 'runTruthCertAnalysis'), /pwSel\((e|r)\)/);
});

// Review of #906, round 7: the exported forest plots drew predict(res)'s interval (forest(res, addpred = TRUE), and
// segments() of predict(res) for Freeman-Tukey), which is z-based under test = "z" and uses the Knapp-Hartung SE under
// test = "adhoc"; the page and the script's own 2.2 report pred (t with k - 1 df, conventional SE). The R run that
// compares the plotted interval with the page's is tests/playwright/pairwise-export-forest-pi.spec.mjs.
each(ALL, 'B28 the R export plots the prediction interval it reports', f => {
  const s = src(f);
  // forest(res, ..., addpred = TRUE) had the argument on a line of its own; pft_forest() now takes addpred = TRUE by default
  assert.doesNotMatch(s, /\\n {7}addpred = TRUE|pr <- predict\(res\)/);
  assert.match(s, /pft_forest <- function\(res, order = NULL, mlab = \\"RE Model\\", addpred = TRUE,/);
  assert.match(s, /forest_pi <- function\(x, [^\n]*\\n {2}forest\(x, addfit = FALSE, [^\n]*\\n {2}addpoly\(as\.numeric\(coef\(x\)\), ci\.lb = x\$ci\.lb, ci\.ub = x\$ci\.ub, pi\.lb = pred\$pi\.lb, pi\.ub = pred\$pi\.ub,/);
  assert.equal(s.split('forest_pi(res,').length - 1, 4);
  assert.match(s, /if \(addpred\) segments\(bt\(pred\$pi\.lb\), -1\.6, bt\(pred\$pi\.ub\), -1\.6/);
});
// Found while checking the plotted interval against the page's: the e156-submission copies (bundle, dist, min, Main
// screen, optimized, v2_2) still gave the page's prediction interval on t with k - 2 df, so their PFT case read
// 29.5-99.7 (yi) where the root builds and R give 52.8-76.5. Every prediction interval is on t with k - 1 df.
// R: theta 0, SE 0.1, tau2 0.01, k 3: 0 +/- qt(0.975, 2) * sqrt(0.02) = +/- 0.6084873
each(ALL, 'B29 every prediction interval is on t with k - 1 df', f => {
  const c = page(f, ['predictionInterval_Standard', 'calculatePredictionInterval', 'interpretPredictionInterval']);
  const pi = c.predictionInterval_Standard(0, 0.1, 0.01, 3);
  assert.equal(pi.df, 2);
  near(pi.upper, 0.6084873, 1e-6);
  if (fn(f, 'calculatePredictionInterval')) assert.equal(c.calculatePredictionInterval([0, 0.1, 0.2], [0.01, 0.01, 0.01], 0).df, 2);
  assert.doesNotMatch(src(f), /qt\(\.975, ?Math\.max\(1, ?r ?- ?2\)\)|u = Math\.max\(1, r - 2\)|const df_pi = Math\.max\(1, k - 2\)|qt\(1 ?- ?alpha ?\/ ?2, ?k ?- ?2\)|c ?= ?Math\.max\(1, ?s ?- ?2\)/);
});

// Review of #906, round 8: an interval the exports print or plot follows the fit's test. The leave-one-out forest drew
// estimate +/- 1.96 se (forest(res_loo$estimate, sei = res_loo$se), and for Freeman-Tukey btl(estimate -/+ 1.96 * se)),
// a z interval under test = "adhoc": three studies of 10/100 as PFT, DL with HKSJ, drew 6.1-14.6% where leave1out()
// gives 0-49.1%. It now draws leave1out()'s ci.lb / ci.ub. The example subgroup model (and the printed meta-regression
// template) took the z test whatever was
// chosen; the meta forest (forest options) used REML with a z interval; the Python printed a z interval. The R runs
// with HKSJ on are in tests/playwright/pairwise-export-runs.spec.mjs.
each(ALL, 'B30 the leave-one-out forest, the subgroup example and the meta forest follow the fit\'s test', f => {
  const s = src(f);
  assert.doesNotMatch(s, /sei = res_loo\$se|res_loo\$estimate [-+] 1\.96/);
  assert.match(s, /forest\(res_loo\$estimate, \\n {7}ci\.lb = res_loo\$ci\.lb, ci\.ub = res_loo\$ci\.ub,/);
  assert.ok(fn(f, 'rExportPftForests').includes('ci.lb = btl(res_loo$ci.lb), ci.ub = btl(res_loo$ci.ub)'));
  assert.ok(s.includes('mods = ~ subgroup_example, test = "${a?"adhoc":"z"}")'));
  assert.ok(s.includes(`mods = ~ year + sample_size, method = '\${n}', test = '\${a?"adhoc":"z"}')`));
  assert.ok(fn(f, 'generateRCodeForestOptions').includes('method.tau = res$method,'));
  assert.ok(fn(f, 'generateRCodeForestOptions').includes('method.random.ci = if (res$test == "adhoc") "HK" else "classic", adhoc.hakn.ci = if (res$test == "adhoc") "se" else ""'));
});
// R: rma(yi = rep(-0.2, 3), vi = rep(0.01, 3), method = "DL", test = "adhoc") CI -0.44841377118 to 0.04841377118;
// the same with test = "z": -0.3131585734 to -0.0868414266.
const PY = (() => { for (const c of [process.env.PYTHON, 'python', 'python3']) if (c && spawnSync(c, ['-c', 'import numpy, scipy'], { encoding: 'utf8' }).status === 0) return c; return null; })();
each(ALL, 'B30 the Python export prints the interval the page chose', f => {
  const c = page(f, ['generatePythonCode', 'pwExportPy']);
  for (const [hksj, want] of [[{ ci_lower: -0.4484, ci_upper: 0.0484 }, [-0.4484, 0.0484]], [null, [-0.3132, -0.0868]]]) {
    const e = { yi: [-0.2, -0.2, -0.2], vi: [0.01, 0.01, 0.01], names: ['a', 'b', 'c'], measure: 'MD', direction: 'lower', hksj, studies: [{}, {}, {}] };
    const code = c.pwExportCode(c.generatePythonCode(e), 'MD', e);
    assert.match(code, new RegExp(`^hksj = ${hksj ? 'True' : 'False'}$`, 'm'));
    if (!PY) continue;
    const r = spawnSync(PY, ['-I', '-c', code.replace(/^plt\.(savefig|show)\(.*$/gm, '')], { encoding: 'utf8', env: { ...process.env, MPLBACKEND: 'Agg' } });
    assert.equal(r.status, 0, r.stderr);
    const m = /^95% CI: \[(-?[\d.]+), (-?[\d.]+)\]/m.exec(r.stdout);
    assert.deepEqual([+m[1], +m[2]], want);
  }
});
// The code tab of Main screen and of the e156 bundle, dist and min (the R and Python it shows after a run): the page's
// estimator and test in R, and the page's CI in Python. The e156 bundle, dist and min had rma(method = "REML") with a
// z test whatever was chosen, and printed the analysis scale.
each(FULL.filter(f => fn(f, 'updateCodePanel')), 'B30 the short code tab follows the page\'s estimator and CI', f => {
  const t = fn(f, 'updateCodePanel');
  assert.ok(t.includes('res <- rma(yi, vi, method="${rMethod}", test="${rTest}", slab=names,'));
  assert.ok(t.includes('const rTest = r.hksj ? \'adhoc\' : \'z\';'));
  assert.ok(t.includes("se_ci = se_re * np.sqrt(max(1.0, q_hk)) if hksj else se_re"));
  assert.doesNotMatch(t, /1\.96\*se_re/);
});
