// TruthCert1 (sibling build of the Pairwise app): review defects. The page a visitor reaches is
// Truthcert1/index.html, which links to TruthCert-PairwisePro-v1.0-production.html; that page loads app.min.js.
// The functions are taken from those two files and run with a small stub of the page.
// R values: R 4.6.0, metafor 5.0.1, meta 8.x (calls in the comments).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// TC1_ROOT points the test at another copy of Truthcert1 (used to show that it fails on the old code).
const ROOT = process.env.TC1_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../Truthcert1');
const A = 'app.min.js', H = 'TruthCert-PairwisePro-v1.0-production.html';
const cache = {};
const src = f => cache[f] ??= fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

// End of the bracketed group that opens at i.
function close(s, i) {
  const o = s[i], c = { '(': ')', '{': '}' }[o];
  for (let d = 0, j = i; j < s.length; j++) {
    if (s[j] === o) d++;
    else if (s[j] === c && --d === 0) return j + 1;
  }
  throw new Error('not closed');
}
// Source of the named function, or '' when the file has none.
function fn(f, name) {
  const s = src(f), m = new RegExp(`(?<=[\\n;}]) *function ${name}\\s*\\(`).exec(s);
  if (!m) return '';
  const p = s.indexOf('(', m.index + m[0].length - 1), b = s.indexOf('{', close(s, p));
  return s.slice(m.index, close(s, b));
}
const PROB = ['lgamma', 'betainc', 'regularizedBeta', 'dnorm', 'pnorm', 'qnorm', 'dt', 'pt', 'qt'];
const SCALE = ['pooledScale', 'pooledDirection', 'pwIsRatio', 'pwBack', 'pwPlotX', 'pwNull', 'pwAxis', 'pwPad', 'pooledChange',
  'pwDroppedNote', 'pwGradeInput', 'formatEffect', 'pwHKSJDescription'];
function page(names, extra = {}, f = A) {
  const els = {}, calls = { toast: [], alert: [], rows: [] };
  const el = id => els[id] ??= { id, innerHTML: '', textContent: '', value: '', style: {}, click() {} };
  const ctx = vm.createContext({
    console, Math, JSON, isFinite, calls, els, setTimeout() {},
    document: { getElementById: el, querySelector: el, querySelectorAll: () => [] },
    log: { error() {}, warn() {}, info() {} },
    showToast: m => calls.toast.push(m), alert: m => calls.alert.push(m),
    sanitizeHTML: String, sum: x => x.reduce((a, b) => a + b, 0),
    CONFIG: { CONTINUITY_CORRECTION: 0.5 }, AppState: { settings: { dataType: 'binary', continuityCorrection: 'constant' } },
    addStudyRow: r => calls.rows.push(r), updateDataSummary() {}, updateEffectMeasures() {}, updateTableHeaders() {},
    updateFloatingNav() {}, Plotly: undefined,
    ...extra,
  });
  ctx.window = ctx;
  vm.runInContext(fs.readFileSync(path.join(ROOT, '../shared/upper-tail.js'), 'utf8'), ctx);
  vm.runInContext([...PROB, ...SCALE].map(n => fn(A, n)).join('\n'), ctx);
  vm.runInContext(names.map(n => fn(f, n) || `/* missing ${n} */`).join('\n'), ctx);
  return ctx;
}
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);
const text = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

// BCG vaccine trials (metafor dat.bcg), log odds ratios.
const BCG = [[4, 123, 11, 139], [6, 306, 29, 303], [3, 231, 11, 220], [62, 13598, 248, 12867], [33, 5069, 47, 5808],
  [180, 1541, 372, 1451], [8, 2545, 10, 629], [505, 88391, 499, 88391], [29, 7499, 45, 7277], [17, 1716, 65, 1665],
  [186, 50634, 141, 27338], [5, 2498, 3, 2341], [27, 16913, 29, 17854]].map(([a, n1, c, n2], i) => {
  const b = n1 - a, d = n2 - c, vi = 1 / a + 1 / b + 1 / c + 1 / d;
  return { events_t: a, n_t: n1, events_c: c, n_c: n2, yi: Math.log(a * d / (b * c)), vi, sei: Math.sqrt(vi), name: `Trial ${i + 1}` };
});
const result = (measure, theta, lo, hi, hk) => ({
  measure, direction: 'lower', k: 3, tau2: 0, tau2Result: { method: 'REML' }, studies: [], yi: [], vi: [], sei: [], names: [],
  pooled: { theta, ci_lower: lo, ci_upper: hi, p_value: 1e-4, se: 1, weights: [], weightsPercent: [] },
  hksj: hk ? { ci_lower: hk[0], ci_upper: hk[1], p_value: hk[2], df: 2 } : null,
  het: { I2: 0, Q: 1, df: 2, p_Q: 0.5, interpretation: 'Low', I2_ci: { lower: 0, upper: 1 } },
  pi: { standard: { lower: lo, upper: hi, df: 2, valid: true } }, droppedRows: [],
  bayesian: { summary: { theta: { mean: theta, ci_lower: lo, ci_upper: hi }, tau2: null }, diagnostics: null },
});

// 1. The headline showed exp() of every measure except RD.
// R: rma(yi, vi, method="DL", data=escalc("MD", m1i=c(128,130,126), sd1i=c(14,14,15), n1i=c(40,60,50),
//    m2i=c(138,139,138), sd2i=c(14,14,15), n2i=c(40,55,52)))  ->  -10.2216 (-13.4804, -6.9629)
test('1 the headline is on the scale of the measure', () => {
  const c = page(['renderAnalysisPanel']);
  const show = r => { try { c.renderAnalysisPanel(r) } catch { /* plots are not stubbed */ } return text(c.els['panel-analysis'].innerHTML) };
  let h = show(result('MD', -10.22163, -13.48039, -6.96288));
  assert.match(h, /-10\.222 MD/);
  assert.match(h, /-13\.480 .{1,3} -6\.963/);
  assert.match(h, /MD=-10\.222 suggests treatment benefit/);
  assert.doesNotMatch(h, /0\.000 MD|Infinity/);
  h = show(result('OR', -0.747392, -1.124221, -0.370564));   // exp: 0.474 (0.325, 0.690)
  assert.match(h, /0\.474 OR/);
  assert.match(h, /0\.325 .{1,3} 0\.690/);
  // a proportion is not tested against a null value
  h = show(result('PLO', -2.2591, -2.5544, -1.9638, [-2.8995, -1.6189, 1e-3]));
  assert.match(h, /9\.5% PLO/);
  assert.match(h, /no null value/);
});

// 2. The page showed REML as the estimator and ran DL.
test('2 the estimator that runs is the one shown (REML)', () => {
  assert.match(src(A), /effectMeasure:"OR",\ntau2Method:"REML",/);
  assert.match(src(H), /<option value="REML" selected>/);
});

// 3. The report said Hartung-Knapp and printed the Wald interval and p.
// R: rma(yi, vi, data=dat.bcg[1:6] as escalc("OR"), method="REML", test="adhoc") -> 0.3497 (0.1889, 0.6475), p = 0.0071
test('3 the report prints the interval and p-value in use', () => {
  const c = page(['generateResultsSection']);
  const r = result('OR', Math.log(0.3497), Math.log(0.2190), Math.log(0.5586), [Math.log(0.1889), Math.log(0.6475), 0.0071]);
  r.studies = BCG.slice(0, 6); r.k = 6;
  const h = text(c.generateResultsSection(r, { length: 'standard' }));
  assert.match(h, /Hartung-Knapp\):0\.19 to 0\.65;p=0\.0071/);
  assert.doesNotMatch(h, /CI:0\.22 to 0\.56/);
});

// 4. CSV import read every file as events/N, put blank cells in as 0, and export dropped the other data types.
test('4 CSV import keeps the columns of the file', () => {
  const c = page(['schemaFromHeader', 'pairwiseCsvCount', 'pairwiseCsvRow', 'pairwiseCsvRows', 'pairwiseCsvText']);
  assert.equal(typeof c.pairwiseCsvRows, 'function', 'no CSV reader');
  const md = c.pairwiseCsvRows('study,mean_t,sd_t,n_t,mean_c,sd_c,n_c\r\n"Adams, 2001",128,14,40,138,14,40\r\nBell 2005,130,14,60,139,,55\r\n');
  assert.equal(md.type, 'continuous');
  assert.equal(md.rows[0].name, 'Adams, 2001');
  assert.equal(md.rows[0].mean_c, 138);
  assert.equal(md.rows[1].sd_c, '');                                  // blank stays blank, it is not 0
  assert.equal(c.pairwiseCsvRows('study\tevents_t\tn_t\tevents_c\tn_c\nA\t4\t123\t11\t139\n').rows[0].n_c, 139);
  assert.equal(c.pairwiseCsvRows('a,b,c\n1,2,3\n'), null);           // unknown columns: nothing is imported
  const out = c.pairwiseCsvText([{ name: 'A', yi: 0.5, vi: 0.04, subgroup: '' }], ['name', 'yi', 'vi', 'subgroup']);
  assert.equal(c.pairwiseCsvRows(out).rows[0].vi, 0.04);
  assert.doesNotMatch(src(A), /e\.key\.includes\("mean"\)\|\|"yi"===e\.key \? NaN:0/);
});

// Review of #926: the importer read ai, n1, bi, n2 (and n1i, ci, n2i) before, and a column it could not name
// by its place in the file. Never newly refuse what main read; say when columns were read by place.
test('4b CSV import still reads the column names and the order main read', () => {
  const c = page(['schemaFromHeader', 'pairwiseCsvCount', 'pairwiseCsvRow', 'pairwiseCsvRows', 'pairwiseCsvText']);
  for (const head of ['study,ai,n1,bi,n2', 'Study,ai,n1,bi,n2', 'study,ai,n1i,ci,n2i']) {
    const r = c.pairwiseCsvRows(head + '\nA,1,10,2,10\nB,2,20,4,20\n');
    assert.ok(r, head);
    assert.equal(r.rows.length, 2, head);
    assert.deepEqual([r.rows[1].name, r.rows[1].events_t, r.rows[1].n_t, r.rows[1].events_c, r.rows[1].n_c], ['B', 2, 20, 4, 20], head);
    assert.equal(r.byOrder, false, head);
  }
  const byOrder = c.pairwiseCsvRows('trial,x,y,z,w\nA,1,10,2,10\n');
  assert.equal(byOrder.byOrder, true);
  assert.deepEqual([byOrder.rows[0].name, byOrder.rows[0].events_t, byOrder.rows[0].n_c], ['A', 1, 10]);
  assert.match(src(A), /were read by their place/);
});

// 5. Peters' test was unweighted. R: metabias(metabin(event.e, n.e, event.c, n.c, data=dat.bcg, sm="OR",
//    method="Inverse"), method.bias="Peters")  ->  t = -1.362476199, p = 0.2002917923; slope -563.688, se 413.723
test("5 Peters' test matches R", () => {
  const c = page(['petersTest']);
  const p = c.petersTest(BCG);
  near(p.slope, -563.6882039133, 1e-4);
  near(p.se, 413.7233400208, 1e-4);
  near(p.t, -1.362476199, 1e-6);
  near(p.p, 0.2002917923, 1e-6);
});

// Review of #906/#926, round 2: three OR studies of N = 200 each. 1/N does not vary, so the regression on 1/N has no
// slope; it gave slope 0, SE 2.28e9, p 1 and "No significant small-study effects". It must refuse, exactly.
test("5b Peters' test refuses studies that all have the same N", () => {
  const c = page(['petersTest', 'pwPeters']);
  const same = [[10, 100, 20, 100], [20, 100, 30, 100], [30, 100, 40, 100]].map(([a, n1, cc, n2]) => {
    const vi = 1 / a + 1 / (n1 - a) + 1 / cc + 1 / (n2 - cc);
    return { events_t: a, n_t: n1, events_c: cc, n_c: n2, yi: Math.log(a * (n2 - cc) / ((n1 - a) * cc)), vi, sei: Math.sqrt(vi) };
  });
  const r = c.pwPeters(same);
  assert.equal(r.p_value, undefined);
  assert.match(r.interpretation, /same total sample size/);
  assert.doesNotMatch(r.interpretation, /No significant/);
  assert.ok(Number.isFinite(c.pwPeters(same.map((s, i) => i ? s : { ...s, n_c: 101 })).p_value));
});

// Review of #906/#926, round 3: PFT, A 1/10, B 10000/100000, C 10000/100000. The points were back-transformed at each
// study's own n and the funnel at the harmonic mean n of all three, so B and C were drawn as outliers though neither is
// outside the funnel on the analysis scale. The PFT funnel is drawn on the double-arcsine scale; outliers are judged there.
function funnel(counts) {
  const plots = [], c = page(['pwIpft', 'pwHm', 'pwPftN', 'pwStudyN', 'calculateFreemanTukeyProportion', 'renderFunnelPlot'], {
    Plotly: { newPlot: (id, data, layout) => plots.push({ data, layout }), purge() {} },
    getThemeColors: () => ({}), registerPlotCleanup() {}, showPlotError: (...a) => { throw new Error(a.join(' ')); },
    log: { error: (...a) => { throw new Error(a.join(' ')); }, warn() {}, info() {} },
  });
  const studies = counts.map(([x, n]) => ({ ...c.calculateFreemanTukeyProportion(x, n), n }));
  const w = studies.map(s => 1 / s.vi), theta = studies.reduce((a, s, i) => a + w[i] * s.yi, 0) / w.reduce((a, b) => a + b);
  c.AppState.funnelSettings = { xAxisLabel: 'auto' };
  const r = { measure: 'PFT', studies, yi: studies.map(s => s.yi), sei: studies.map(s => Math.sqrt(s.vi)), pooled: { theta },
    names: counts.map((_, i) => 'ABCDEFG'[i]) };
  c.AppState.results = r;
  c.renderFunnelPlot(r);
  assert.equal(plots.length, 1);
  return { r, data: JSON.parse(JSON.stringify(plots[0].data)), layout: JSON.parse(JSON.stringify(plots[0].layout)) };
}
test('5c the PFT funnel judges outliers on the analysis scale', () => {
  const { r, data, layout } = funnel([[1, 10], [10000, 100000], [10000, 100000]]);
  assert.equal(data.find(t => t.name === 'Outliers'), undefined, 'B and C are not outliers');
  const pts = data.find(t => t.name === 'Studies');
  assert.deepEqual(pts.text, ['A', 'B', 'C']);
  pts.x.forEach((x, i) => near(x, r.yi[i], 1e-12));
  assert.match(JSON.stringify(layout.xaxis.title), /Freeman-Tukey/);
  const out = funnel([[11, 100], [11, 100], [11, 100], [11, 100], [11, 100], [11, 100], [40, 100]]).data.find(t => t.name === 'Outliers');
  assert.deepEqual(out && out.text, ['G']);
});

// 6. "Assess GRADE" read fields the results do not have, so it always said High.
test('6 GRADE reads the results of the run', () => {
  const names = ['assessGRADEDomains', 'assessRiskOfBiasDomain', 'assessInconsistencyDomain', 'assessIndirectnessDomain',
    'assessImprecisionDomain', 'assessPublicationBiasDomain', 'generateGRADEDomainSummary', 'pairwiseGRADE', 'runGRADEAssessment'];
  const c = page(names);
  const r = result('OR', Math.log(0.35), Math.log(0.22), Math.log(0.56), [Math.log(0.189), Math.log(0.648), 0.007]);
  Object.assign(r.het, { I2: 82.8, p_Q: 0.0002 }); r.studies = BCG.slice(0, 6); r.egger = { p_value: 0.95 };
  r.pi.standard = { lower: Math.log(0.089), upper: Math.log(1.375) };
  c.AppState.results = r;
  c.runGRADEAssessment();
  const h = text(c.els.gradeResults.innerHTML);
  assert.match(h, /At most Low/);
  assert.match(h, /Inconsistency Very serious/);
  assert.doesNotMatch(h, /High/);
});

// 7. Studies without a year were given 2000 (cumulative) or 2000 + row (meta-regression).
// R: rma(yi, vi, mods=~c(2001,2005,2009), method="DL", data=the MD data in 1)  ->  slope -0.2606 (0.5392)
test('7 no invented years', () => {
  const c = page(['pairwiseStudyYears', 'pairwiseMetaRegTau2'], {}, H);
  assert.equal(typeof c.pairwiseStudyYears, 'function', 'no year reader');
  assert.equal(c.pairwiseStudyYears([{ name: 'A' }, { name: 'B 2001' }]), null);
  assert.deepEqual([...c.pairwiseStudyYears([{ name: 'Adams 2001' }, { name: 'Bell 2005' }])], [2001, 2005]);
  assert.doesNotMatch(src(H), /s\.year \|\| 2000|s\.year \|\| \(2000 \+ i\)/);
  assert.doesNotMatch(src(A), /return t \? parseInt\(t\[0\]\):2020/);
  // R: rma(yi, vi, mods=~year, data=dat.bcg (escalc OR), method="DL")  ->  tau2 = 0.296826
  const x = [1948, 1949, 1960, 1977, 1973, 1953, 1973, 1980, 1968, 1961, 1974, 1969, 1976];
  near(c.pairwiseMetaRegTau2(BCG.map(s => s.yi), BCG.map(s => s.vi), x), 0.296826, 1e-5);
});

// 8 and 9. CR2 and TSA gave wrong numbers: now a plain refusal.
test('8, 9 CR2 and TSA refuse', () => {
  const c = page(['runCR2Analysis', 'runTSAAnalysis']);
  c.AppState.results = result('OR', -0.7, -1, -0.4); c.AppState.results.studies = BCG;
  c.runCR2Analysis(); c.runTSAAnalysis();
  assert.match(c.els.cr2Results.innerHTML, /Not available/);
  assert.match(c.els.tsaResults.innerHTML, /Not available/);
});

// 10. The treatment-arm correction was reversed and the empirical one ignored the pooled odds ratio.
// R: escalc("OR", ai, n1i, ci, n2i, add = 0.5 cc) with treatment-arm (Sweeting 2004) and empirical corrections,
//    data (events_t, n_t, events_c, n_c): (0,200,4,100) (3,400,0,100) (5,300,4,150) (0,600,2,200)
test('10 continuity corrections match R', () => {
  const ZERO = [[0, 200, 4, 100], [3, 400, 0, 100], [5, 300, 4, 150], [0, 600, 2, 200]]
    .map(([a, n1, c, n2], i) => ({ events_t: a, n_t: n1, events_c: c, n_c: n2, name: `S${i}` }));
  const names = ['pairwiseNonZeroOR', 'getContinuityCorrection', 'convertToEffectSizes', 'calculateLogOR'];
  const run = cc => {
    const c = page(names);
    c.AppState.settings.continuityCorrection = cc;
    return c.convertToEffectSizes(ZERO, 'OR');
  };
  let r = run('treatment');
  [-2.605632934, 1.565657801, -0.4802251833, -2.207262303].forEach((y, i) => near(r[i].yi, y, 1e-8));
  [1.746133242, 5.275651761, 0.4602391456, 1.7844865].forEach((v, i) => near(r[i].vi, v, 1e-8));
  r = run('empirical');
  [-2.81665076, 1.179411399, -0.4802251833, -2.393467922].forEach((y, i) => near(r[i].yi, y, 1e-8));
  [2.048446014, 3.756444346, 0.4602391456, 1.971024289].forEach((v, i) => near(r[i].vi, v, 1e-8));
  // "None": the zero-cell studies are left out, not kept as NaN
  r = run('none').filter(s => s.yi !== null && isFinite(s.yi));
  assert.equal(r.length, 1);
});

// Also wrong there.
// E-value of an SMD: R EValue::evalues.MD(0.427, se) -> point 2.311752499 (RR = exp(0.91 d)); none for an MD.
test('E-value: SMD uses exp(0.91 d); none for MD', () => {
  const c = page(['eValueRR', 'eValueOR', 'eValueHR', 'eValueRD', 'eValueSMD', 'calculateEValue']);
  near(c.eValueSMD(0.427), 2.311752499, 1e-8);
  assert.ok(!isFinite(c.calculateEValue(-10.2, -13.5, -7, 'MD').point));
});
test('no fixed validation results or invented inputs are shown', () => {
  const h = src(H);
  assert.doesNotMatch(h, /validated against metafor 4\.6-0|V6 Algorithm Validated|Validation Study \(V7\.1\)|validated against brms/);
  assert.doesNotMatch(h, /id="prisma_records" value="500"|records_other: 20/);
  assert.doesNotMatch(h, /<option value="correlation">/);
  assert.doesNotMatch(h, /Math\.sqrt\(vi\[i\] \+ pooled\.tau2\)/);   // outliers: pooled has no tau2, so NaN
  assert.doesNotMatch(src(A), /function runValidation\(\)\{\nshowToast\("Running/);
  assert.doesNotMatch(fn(A, 'renderHeterogeneityPanel'), /Noma 2023|Conformal/);
  assert.doesNotMatch(src(A), /tau2Method\]:p,\nskipped:!0/);       // the estimator table said "Error"
});
test('a run with fewer than 2 studies clears the old results', () => {
  const ra = fn(A, 'runAnalysis');
  assert.match(ra, /pwClearResults\("at least 2 valid studies are needed\."\)/);
  assert.match(ra, /log\.error\("Analysis failed:",n\),pwClearResults\(n\.message\)/);
  const c = page(['pwClearResults'], { clearTruthCertVerdict() { c.cleared = 1 } });
  c.AppState.results = { k: 3 };
  c.pwClearResults('test');
  assert.equal(c.AppState.results, null);
  assert.match(c.els['panel-analysis'].innerHTML, /No results: test/);
  assert.equal(c.cleared, 1);
});
test('rows that cannot be used are listed, not dropped silently', () => {
  const c = page(['getTableColumns', 'pwBadRows']);
  const bad = c.pwBadRows([{ index: 1, name: 'A', events_t: 30, n_t: 20, events_c: 5, n_c: 100, valid: false },
    { index: 2, name: 'Study 2', events_t: NaN, n_t: NaN, events_c: NaN, n_c: NaN, valid: false }]);
  assert.deepEqual(bad.map(r => r.name), ['A']);
  assert.match(fn(A, 'getStudyData'), /r\.events_t>=0&&r\.events_c>=0/);
});

// Review of the fixes (lane ra).
// R: f <- rma(measure="PFT", xi=c(1,3,0,2), ni=c(12,30,9,15)); transf.ipft.hm(c(f$b, f$ci.lb, f$ci.ub), targs=list(ni=ni))
//    -> 0.0791769319 (0.0176001229, 0.1673962011); f$b etc. are on half the page's scale.
test('Freeman-Tukey proportions are back-transformed as R does (harmonic-mean n)', () => {
  const c = page(['pwIpft']);
  c.pwPftN = 1 / ((1 / 12 + 1 / 30 + 1 / 9 + 1 / 15) / 4);
  [[0.3309188099, 0.0791769319], [0.2120785374, 0.0176001229], [0.4497590824, 0.1673962011]]
    .forEach(([half, p]) => near(c.pwBack('PFT', 2 * half), p, 1e-8));
});
test('the verdict GRADE does not rate risk of bias or indirectness without input', () => {
  const c = page(['assessGRADE'], { TruthCertConfig: {} });
  const g = c.assessGRADE({ k: 6, I2: 20, ci_lower: -1, ci_upper: -0.2, theta: -0.6, studies: BCG.slice(0, 6) }, {});
  assert.equal(g.domains.riskOfBias.rating, 'Not assessed');
  assert.equal(g.domains.indirectness.rating, 'Not assessed');
  assert.match(g.certainty, /^At most /);
});
test('a year is read from names like "Smith 2001a"', () => {
  const c = page(['pairwiseStudyYears'], {}, H);
  assert.deepEqual([...c.pairwiseStudyYears([{ name: 'Smith 2001a' }, { name: 'Smith 2001b' }])], [2001, 2001]);
  assert.match(src(A), /e\.match\(\/\(\?<!\\d\)\(19\|20\)\\d\{2\}\(\?!\\d\)\/g\)/);
});
test('E-value of the interval is 1 when it includes no effect (as R EValue)', () => {
  const c = page(['eValueRR', 'eValueOR', 'eValueHR', 'eValueRD', 'eValueSMD', 'calculateEValue']);
  assert.equal(c.calculateEValue(0.2, -0.1, 0.5, 'SMD').ci, 1);
});
test('meta-regression says which tau2 it uses and where the intercept is', () => {
  assert.match(src(H), /Intercept \(at the mean \$\{covName\}\)/);
  assert.match(src(H), /τ² by DerSimonian-Laird/);
});

// Review of #926 (the defect #906 had in Pairwise AI): the R export applied exp() to every measure, so 10/100 as PLO
// was printed as the odds 0.1111. A proportion is now back-transformed as the page does (bt() pooled, bts() each
// study at its own n, btl() leave-one-out); a ratio keeps exp(); any other measure is on its own scale. The page's R
// text is compacted ("res<-rma(", "atransf=exp,"), so the patterns allow for no spaces.
// R check (R 4.6.0, metafor 5.2.1; lane ci1): the exported PFT, PLO and PAS scripts for 1/10, 100/1000, 30/300,
// 12/80 print the page's pooled proportion, and with test="adhoc" (the page's HKSJ) its CI.
test('the R export shows a proportion back-transformed, in the compacted R text', () => {
  const c = page(['pwHmN', 'pwStudyN', 'pwExportNnt', 'pwExportBt', 'pwExportCode']);
  const code = 'library(metafor)\nres<-rma(yi=yi,vi=vi)\ncat("PFT:",round(exp(coef(res)),4),"\\n")\nforest(res,\n atransf=exp,# Back-transform\n at=log(c(0.5,1,2)),# ticks\n header=TRUE)\nyi_exp=exp(yi),\nloo<-leave1out(res)\nx<-round(exp(loo$estimate),4)\n geom_vline(xintercept=1,linetype="dashed")+\n';
  const r = { measure: 'PFT', studies: [{ n: 12 }, { n: 30 }] };
  const pft = c.pwExportCode(code, 'PFT', r);
  assert.doesNotMatch(pft, /\b(exp|identity)\(|atransf|at=log/);
  assert.match(pft, /^ni <- c\(12, 30\)/m);
  assert.match(pft, /cat\("Proportion:",round\(bt\(coef\(res\)\),4\)/);
  assert.match(pft, /yi_value=bts\(yi\)/);
  assert.match(pft, /round\(btl\(loo\$estimate\),4\)/);
  assert.match(pft, /xintercept = bt\(coef\(res\)\)/);
  assert.ok(c.pwExportCode(code, 'PLO', r).includes('bt <- function(x) metafor::transf.ilogit(x)'));
  assert.match(c.pwExportCode(code, 'MD', r), /round\(identity\(coef\(res\)\),4\)/);
  assert.equal(c.pwExportCode(code, 'OR', r), code);
  assert.equal((src(A).match(/escapeHtml\(pwExportCode\([nasi],e\.measure,e\)\)/g) || []).length, 4);
});

// Review of #906/#926, round 4: the exported code printed "P(exceeds MCID)" for a mean difference, computed at 0.15 in
// the units of the MD (a log-ratio constant relabelled), and 0.223 as a "large benefit"; with higher better the R label
// said a 14% reduction where the threshold is exp(0.15) = 1.162; Python and Stata used the "lower is better" tail always.
test('exported code states no MCID the page does not have', () => {
  const c = page(['generateRCode', 'generatePythonCode', 'generateStataCode']);
  const r = (measure, direction) => ({ measure, direction, yi: [-0.9, -0.4, -0.7], vi: [0.1, 0.2, 0.15], names: ['a', 'b', 'c'] });
  for (const gen of ['generateRCode', 'generatePythonCode', 'generateStataCode']) {
    const md = c[gen](r('MD', 'lower'), { mcid: 0.15 });
    assert.match(md, /P\(exceeds MCID\) (and P\(large benefit\) are|is) not computed/, gen);
    assert.doesNotMatch(md, /pnorm\(-?0\.15,|cdf\(-0\.15,|normal\(\(-0\.15-|P\(exceeds MCID[^)]*\):|0\.223,mean/, gen);
    const hi = c[gen](r('OR', 'higher'), { mcid: 0.15 });
    assert.doesNotMatch(hi, /14% reduction|ratio below/, gen);
    const lo = c[gen](r('OR', 'lower'), { mcid: 0.15 });
    assert.match(lo, /P\(exceeds MCID, a ratio below 0\.861\)/, gen);
  }
  const hi = c.generateRCode(r('OR', 'higher'), { mcid: 0.15 });
  assert.match(hi, /P\(exceeds MCID, a ratio above 1\.162\)/);
  assert.match(hi, /mcid_labels<-paste0\(round\(\(exp\(mcid_values\)-1\)\*100\),"% increase"\)/);
  assert.match(c.generateRCode(r('MD', 'lower'), { mcid: 0.15 }), /P_mcid<-NA\nP_large<-NA/);
});

// Review of #926, round 5: the exported Python and Stata gave P(benefit) as P(effect < 0) whatever the direction, so
// with "higher is better" they printed the probability of harm. R already took the direction. Pooled log OR +0.5:
// higher is better -> P(benefit) is the upper tail (above one half), lower is better -> the lower tail.
test('exported code gives P(benefit) in the direction of benefit', () => {
  const c = page(['generateRCode', 'generatePythonCode', 'generateStataCode']);
  const r = direction => ({ measure: 'OR', direction, yi: [0.4, 0.6, 0.5], vi: [0.1, 0.2, 0.15], names: ['a', 'b', 'c'] });
  const py = d => c.generatePythonCode(r(d), {}).match(/^P_benefit=.*$/m)[0];
  const st = d => c.generateStataCode(r(d), {}).match(/^local P_benefit=.*$/m)[0];
  assert.match(py('higher'), /^P_benefit=stats\.norm\.sf\(0,loc=theta_re,scale=se_re\)/);
  assert.match(py('lower'), /^P_benefit=stats\.norm\.cdf\(0,loc=theta_re,scale=se_re\)/);
  assert.match(st('higher'), /^local P_benefit=normal\(\(`theta'-0\)\/`se'\)/);
  assert.match(st('lower'), /^local P_benefit=normal\(\(0-`theta'\)\/`se'\)/);
  // R: pnorm(0) for lower, pnorm(0, lower.tail = FALSE) or 1 - pnorm(0) for higher
  const R = d => c.generateRCode(r(d), {}).match(/^P_benefit ?<- ?.*$/m)[0];
  assert.match(R('lower'), /^P_benefit ?<- ?pnorm\(0, ?mean ?= ?theta, ?sd ?= ?se_conf\)$/);
  assert.match(R('higher'), /^P_benefit ?<- ?(1 ?- ?pnorm\(0, ?mean ?= ?theta, ?sd ?= ?se_conf\)|pnorm\(0, ?mean ?= ?theta, ?sd ?= ?se_conf, ?lower\.tail ?= ?FALSE\))/);
});

// Review of #926, round 5: the Bayesian card's P(benefit), P(>MCID) and P(benefit | new setting) counted posterior
// draws below 0 whatever the direction, so with "higher is better" they gave the probability of harm. Draws of mu
// around +0.4 (sd 0.02: all above 0.25), tau2 = 0.001: higher is better -> 1, lower is better -> 0.
test('the Bayesian probabilities of benefit follow the direction of benefit', () => {
  let x = 7; const u = () => ((x = (x * 16807) % 2147483647) / 2147483647);
  const mu = Array.from({ length: 4000 }, () => 0.4 + 0.02 * Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()));
  const draws = { mu, tau2: mu.map(() => 0.001), tau: mu.map(() => Math.sqrt(0.001)), theta_i: mu.map(() => [0.4, 0.4, 0.4]) };
  const c = page(['rnorm', 'computeBayesianSummary', 'computeFullBayesianSummary'], { pwRng: () => Math.random, pwSeedFor: () => 1 });
  const runs = {
    computeBayesianSummary: d => c.computeBayesianSummary(draws, [0.4, 0.4, 0.4], [0.01, 0.01, 0.01], d).ddma,
    computeFullBayesianSummary: d => c.computeFullBayesianSummary(draws, [0.4, 0.4, 0.4], [0.01, 0.01, 0.01], Math.random, d).ddma,
  };
  for (const [n, run] of Object.entries(runs)) {
    const hi = run('higher'), lo = run('lower');
    assert.deepEqual([hi.P_benefit, hi.P_mcid, hi.P_large, lo.P_benefit, lo.P_mcid, lo.P_large], [1, 1, 1, 0, 0, 0], n);
    assert.ok(hi.P_benefit_pred > 0.99 && lo.P_benefit_pred < 0.01, `${n} ${hi.P_benefit_pred} ${lo.P_benefit_pred}`);
  }
  // the page passes its direction in
  const s = src(A);
  assert.match(s, /bayesianMetaAnalysis\(r,o,\{direction:AppState\.settings\.direction,/);
  assert.match(s, /summary:computeBayesianSummary\(f,e,t,n\.direction\)/);
  assert.match(s, /computeFullBayesianSummary\(combined,yi,vi,rng,options\.direction\)/);
  assert.match(s, /fullMCMCBayesianMA\(yi,vi,\{direction:results\.direction\|\|AppState\.settings\.direction,/);
});

// Gemini, review of #926: a year given as " " or as a boolean was read as the year 0 (isFinite(" ") and isFinite(true)
// are true); the Sample Size covariate was n_t + n_c, NaN for a single-group study (a proportion), so meta-regression on
// it refused every proportion data set; PRISMA's "records from other sources" is the text 'not entered', never a number.
test('years must be numbers; Sample Size is n for a single-group study; PRISMA other records stay text', () => {
  const c = page(['pairwiseStudyYears'], {}, H);
  assert.deepEqual([...c.pairwiseStudyYears([{ name: 'Adams 2001', year: ' ' }, { name: 'Bell 2005', year: true }])], [2001, 2005]);
  assert.deepEqual([...c.pairwiseStudyYears([{ name: 'A', year: ' 2003 ' }, { name: 'B', year: 2004 }])], [2003, 2004]);
  assert.equal(c.pairwiseStudyYears([{ name: 'A', year: false }, { name: 'B 2001' }]), null);
  // the Sample Size covariate of runMetaRegression, evaluated on two-arm, single-group and generic studies
  const line = /covariate === 'n_total'\) \{\n[^\n]*\n? *covValues = (studies\.map\([^\n]*\));/.exec(src(H));
  assert.ok(line, 'no Sample Size covariate');
  const cov = vm.runInNewContext(`studies => ${line[1]}`);
  assert.deepEqual(cov([{ n_t: 50, n_c: 60 }, { n: 120 }]), [110, 120]);
  assert.ok(Number.isNaN(cov([{ yi: 0.1, vi: 0.01 }])[0]));
  // 'not entered' reaches the diagram as text
  const p = page(['generatePRISMAData', 'renderPRISMADiagram']);
  const d = p.generatePRISMAData({ records_identified: 100, duplicates_removed: 10, records_after_duplicates: 90, records_screened: 90,
    records_excluded: 60, reports_assessed: 30, reports_excluded: 20, studies_included: 10, reports_included: 10, records_other: 'not entered' });
  assert.equal(d.identification.records_other, 'not entered');
  p.renderPRISMADiagram(d, 'prismaContainer');
  const out = text(p.els.prismaContainer.innerHTML);
  assert.match(out, /Records from other sources ?\(n=not entered\)/);
  assert.doesNotMatch(out, /NaN|undefined/);
});

// Review of #906, round 7, checked here too: everything that judges or shows the pooled CI must use the interval chosen
// for inference (HKSJ when it is on). Three identical MD studies (n = 200 per arm, SD 1, means 0.2 and 0):
// R: rma(yi = rep(-0.2, 3), vi = rep(0.01, 3), method = "DL") -> (-0.3132, -0.0868); test = "adhoc" -> (-0.4484, 0.0484), p 0.0742
test('GRADE, the forest diamond, the export and the orchard plot use the interval chosen for inference', () => {
  const names = ['assessGRADEDomains', 'assessRiskOfBiasDomain', 'assessInconsistencyDomain', 'assessIndirectnessDomain',
    'assessImprecisionDomain', 'assessPublicationBiasDomain', 'generateGRADEDomainSummary', 'pairwiseGRADE', 'runGRADEAssessment'];
  const c = page(names);
  const grade = hk => {
    const r = result('MD', -0.2, -0.3131585734, -0.0868414266, hk);
    r.studies = [0, 1, 2].map(i => ({ name: `s${i}`, n_t: 200, n_c: 200 })); r.egger = { p_value: 0.5 };
    r.pi.standard = { lower: -0.6, upper: 0.2 };
    c.AppState.results = r; c.runGRADEAssessment();
    return text(c.els.gradeResults.innerHTML);
  };
  assert.match(grade([-0.4484137712, 0.0484137712, 0.0741799002]), /Confidence interval crosses null/);
  assert.doesNotMatch(grade(null), /Confidence interval crosses null/);
  assert.match(fn(A, 'renderForestPlot'), /f=void 0!==\(e\.hksj\|\|e\.pooled\)\.ci_lower/);
  assert.match(fn(A, 'exportAnalysisJSON'), /ci_lower:\(e\.hksj\|\|e\.pooled\)\.ci_lower,\s*ci_upper:\(e\.hksj\|\|e\.pooled\)\.ci_upper,\s*ci_method:/);
  assert.doesNotMatch(src(A), /generateOrchardPlotData\(e\.yi,e\.vi,e\.studies\.map\(e=>e\.name\),e\.pooled,/);
  assert.equal(src(A).split('generateOrchardPlotData(e.yi,e.vi,e.studies.map(e=>e.name),(e.hksj?').length - 1, 2);
});

// Checking the plots for the same mismatch: the orchard plot drew its prediction interval on t with k - 2 df (the page
// reports k - 1) and exponentiated every measure but RD. MD -5, -4, -6 (vi 1), tau2 0:
// R: theta -5, SE sqrt(1/3); PI -5 +/- qt(0.975, 2) * sqrt(1/3) = (-7.4841, -2.5159)
test('the orchard plot shows the reported prediction interval on the scale of the measure', () => {
  const c = page(['generateOrchardPlotData'], { pwJitter: () => 0.5 });
  const o = c.generateOrchardPlotData([-5, -4, -6], [1, 1, 1], ['a', 'b', 'c'], { theta: -5, ci_lower: -6.13, ci_upper: -3.87 }, 0, 'MD');
  near(o.pooled.x, -5);
  near(o.pooled.pi_lower, -7.484138, 1e-5);
  near(o.pooled.pi_upper, -2.515862, 1e-5);
  assert.deepEqual(o.studies.map(s => s.x), [-5, -4, -6]);
  const r = c.generateOrchardPlotData([-0.5, -0.4, -0.6], [1, 1, 1], ['a', 'b', 'c'], { theta: -0.5, ci_lower: -1, ci_upper: 0 }, 0, 'OR');
  near(r.pooled.pi_lower, Math.exp(-0.5 - 4.302653 * Math.sqrt(1 / 3)), 1e-5);
});

// Review of #926, round 8: the orchard plot back-transformed each Freeman-Tukey study at the pooled harmonic mean n,
// so 1/10, 100/1000 and 30/300 were drawn at 12.08%, 8.71% and 8.81%. A study is drawn at its own n (each 10%); the
// pooled values stay at the harmonic mean n.
test('the orchard plot draws a Freeman-Tukey study at its own n', () => {
  const ns = [10, 1000, 300], xs = [1, 100, 30], hm = 3 / (1 / 10 + 1 / 1000 + 1 / 300);
  const c = page(['pwIpft', 'pwStudyN', 'calculateFreemanTukeyProportion', 'generateOrchardPlotData'], { pwJitter: () => 0.5, pwPftN: hm });
  const st = xs.map((x, i) => c.calculateFreemanTukeyProportion(x, ns[i]));
  const o = c.generateOrchardPlotData(st.map(s => s.yi), st.map(s => s.vi), ['a', 'b', 'c'], { theta: st[1].yi, ci_lower: st[1].yi - 0.01, ci_upper: st[1].yi + 0.01 }, 0, 'PFT', ns);
  o.studies.forEach(s => near(s.x, 0.1, 1e-9));
  o.study_cis.forEach((s, i) => assert.ok(s.lower < 0.1 && s.upper > 0.1, `study ${i}`));
  near(o.pooled.x, c.pwIpft(st[1].yi, hm), 1e-12);
  // both calls pass each study's n
  assert.equal((src(A).match(/e\.tau2,e\.measure,e\.studies\.map\(\(s,j\)=>pwStudyN\(e,j\)\)\)/g) || []).length, 2);
});
// The code tab's Python printed a z interval whatever was chosen; it prints the page's (HKSJ: t with k - 1 df, the SE
// scaled by sqrt(max(1, q)), = metafor test = "adhoc").
test('the code tab\'s Python prints the interval the page chose', () => {
  const t = fn(H, 'updateCodePanel');
  assert.ok(t.includes("hksj = ${r.hksj ? 'True' : 'False'}"));
  assert.ok(t.includes('se_ci = se_re * np.sqrt(max(1.0, q_hk)) if hksj else se_re'));
  assert.ok(t.includes('crit = stats.t.ppf(0.975, df) if hksj else stats.norm.ppf(0.975)'));
  assert.doesNotMatch(t, /1\.96\*se_re/);
});
