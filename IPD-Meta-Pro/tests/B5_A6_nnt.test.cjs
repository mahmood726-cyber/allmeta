'use strict';
// node --test IPD-Meta-Pro/tests/B5_A6_nnt.test.cjs
// Review of PR #770 (KNOWN_BUGS A6), Individual Patient Risk Prediction panel, number needed to treat.
// The panel computed the risk under treatment as baseline risk x pooled ratio for every measure. That is right only
// for a risk ratio, but Run Analysis fits an odds ratio (binary) or a hazard ratio (time-to-event), so the NNT shown
// was wrong (OR 0.48 at a 50% baseline risk: 4 instead of 6). A ratio above 1 was shown as an "NNT" (it is an NNH).
// A baseline risk of 0 or one above 100% was silently replaced or used (0 -> 20%, 150% -> risk 1.5).
// Requirements:
//   1. Risk under treatment p_T for a control risk p: OR -> OR p / (1 - p + OR p); HR -> 1 - (1 - p)^HR; RR -> RR p.
//      NNT = 1 / |p - p_T|, shown rounded up, and called NNH when p_T > p. Reference: B5_A6_nnt_reference.R
//      (metafor + survival on the same IPD, B5_A6_nnt_data.json) -> B5_A6_nnt_reference.json; live R recomputes it
//      when Rscript with metafor, survival and jsonlite is available.
//   2. The panel names the ratio it shows (OR for a binary outcome, HR for time-to-event), and no longer claims
//      personalised prediction or "simplified effect modification" (it estimates none).
//   3. A baseline risk outside (0, 100)%, empty or not a number gives no NNT, and the panel says why.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { page } = require('./lane-harness.cjs');

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'B5_A6_nnt_data.json'), 'utf8'));
const REF = JSON.parse(fs.readFileSync(path.join(__dirname, 'B5_A6_nnt_reference.json'), 'utf8'));
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const TYPE = { binary_benefit: 'binary', binary_harm: 'binary', survival: 'survival' };

function analysed(set) {
  const p = page();
  p.run('confirm = function () { return true; }');
  p.analyse(DATA[set], TYPE[set]);
  return p;
}
function predict(p, baselineRisk) {
  p.sandbox.__pd = { age: 60, sex: 1, baselineRisk, stage: 'II' };
  return p.run('IndividualRiskPredictor.predict(__pd, APP.results, APP.config)');
}
function rendered(p, baselinePct) {
  p.run(`(function(){var g=document.getElementById;var m={predAge:{value:'60'},predSex:{value:'1'},
    predBaseline:{value:${JSON.stringify(baselinePct)}},predStage:{value:'II'},predictionResults:{innerHTML:''}};
    document.getElementById=function(id){return m[id]||g(id);};window.__m=m;})()`);
  p.run('runRiskPrediction()');
  return String(p.run('__m.predictionResults.innerHTML'));
}

for (const c of REF.cases) test(`A6 NNT: ${c.set} (${c.measure}) at baseline risk ${c.baseline} equals R: ${c.kind} ${c.nnt}`, () => {
  const p = analysed(c.set);
  // the page pools the same set to the same estimate as R (REML is iterative on both sides: 1e-6)
  assert.ok(near(p.run('APP.results.pooled.pooled'), c.mu, 1e-6), 'pooled ' + p.run('APP.results.pooled.pooled') + ' vs R ' + c.mu);
  const r = predict(p, c.baseline);
  assert.equal(r.nnt, c.nnt, 'rounded-up NNT');
  assert.ok(near(r.nntExact, c.nnt_exact, 1e-6), `NNT exact page ${r.nntExact} R ${c.nnt_exact}`);
  assert.equal(r.nntKind, c.kind, 'NNT or NNH');
  // the old formula (baseline x ratio) is not within the tolerance, so this comparison can tell them apart
  if (c.measure !== 'RR') assert.ok(!near(c.nnt_risk_times_ratio, c.nnt_exact, 1e-3), 'reference separates the old formula');
});

test('A6 NNT: the shown NNT/NNH is the R value, and the ratio is named by the measure fitted', () => {
  const ben = analysed('binary_benefit');
  const h1 = rendered(ben, '50');
  const want = REF.cases.find(c => c.set === 'binary_benefit' && c.baseline === 0.5);
  assert.match(h1, new RegExp('>' + want.nnt + '</div>\\s*<div[^>]*>NNT'), 'NNT ' + want.nnt + ' shown');
  assert.match(h1, /Predicted OR/, 'binary: odds ratio');
  assert.doesNotMatch(h1, /Predicted HR/, 'binary results are not hazard ratios');
  const harm = analysed('binary_harm');
  const wantH = REF.cases.find(c => c.set === 'binary_harm' && c.baseline === 0.2);
  assert.match(rendered(harm, '20'), new RegExp('>' + wantH.nnt + '</div>\\s*<div[^>]*>NNH'), 'NNH ' + wantH.nnt + ' shown');
  const sv = analysed('survival');
  assert.match(rendered(sv, '20'), /Predicted HR/, 'survival: hazard ratio');
});

test('A6 NNT: the panel makes no claim of personalisation or effect modification it does not estimate', () => {
  const p = analysed('binary_benefit');
  const html = rendered(p, '20');
  assert.doesNotMatch(html, /simplified effect modification/i);
  assert.doesNotMatch(html, /Personali[sz]ed Treatment Effect/i);
  p.run('var __m2 = null; document.body.appendChild = function (el) { __m2 = el; return el; };');
  p.run('showRiskPredictor()');
  const modal = String(p.run('__m2 ? __m2.innerHTML : ""'));
  assert.ok(modal.length > 0, 'the panel opened');
  assert.doesNotMatch(modal, /personali[sz]ed treatment effect prediction/i);
  assert.doesNotMatch(modal, /Personali[sz]ed Risk/i, 'the button does not promise a personalised risk');
});

for (const bad of ['0', '100', '150', '-5', '', 'abc']) test(`A6 NNT: baseline risk "${bad}"% gives no NNT and says why`, () => {
  const p = analysed('binary_benefit');
  const html = rendered(p, bad);
  assert.doesNotMatch(html, />\s*\d+\s*<\/div>\s*<div[^>]*>NN[TH]</, 'no NNT/NNH shown');
  assert.match(html, /baseline risk/i, 'the panel says the baseline risk is why');
  if (bad !== '' && bad !== 'abc') {
    const r = predict(p, Number(bad) / 100);
    assert.equal(r.nnt, null, 'predict() gives no NNT for baseline ' + bad);
  }
});

test('A6 NNT: a decimal-comma baseline risk is read as a decimal, not truncated', () => {
  const p = analysed('binary_benefit');
  const want = predict(p, 0.125);
  const html = rendered(p, '12,5');
  assert.match(html, new RegExp('>' + want.nnt + '</div>\\s*<div[^>]*>NNT'), '12,5% gives the 12.5% NNT ' + want.nnt);
});

const RSCRIPT = process.env.RSCRIPT || 'Rscript';
const probe = spawnSync(RSCRIPT, ['-e', 'cat(all(sapply(c("metafor","survival","jsonlite"), requireNamespace, quietly = TRUE)))'], { encoding: 'utf8', timeout: 300000 });
const R_SKIP = probe.status === 0 && /TRUE/.test(probe.stdout || '') ? false : 'Rscript with metafor, survival and jsonlite not available';

test('A6 NNT: live R reproduces the committed reference', { skip: R_SKIP }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a6nnt-'));
  for (const f of ['B5_A6_nnt_reference.R', 'B5_A6_nnt_data.json']) fs.copyFileSync(path.join(__dirname, f), path.join(dir, f));
  const out = spawnSync(RSCRIPT, ['--vanilla', 'B5_A6_nnt_reference.R'], { cwd: dir, encoding: 'utf8', timeout: 300000 });
  assert.equal(out.status, 0, out.stderr);
  const live = JSON.parse(fs.readFileSync(path.join(dir, 'B5_A6_nnt_reference.json'), 'utf8'));
  assert.equal(live.cases.length, REF.cases.length);
  live.cases.forEach((c, i) => {
    assert.ok(near(c.nnt_exact, REF.cases[i].nnt_exact, 1e-6), `${c.set} ${c.baseline}: live ${c.nnt_exact} committed ${REF.cases[i].nnt_exact}`);
    assert.equal(c.nnt, REF.cases[i].nnt);
  });
});

// Continuous outcome (mean difference). The panel called P(MD > 0) the "probability of benefit", although which
// direction is better depends on the outcome (lower blood pressure, higher score), and it graded the effect as
// "Large Effect" / "Minimal Effect" and recommended treatment from |MD| > 0.8 / 0.2 in the outcome's raw units, so the
// same trial data in mmHg and in cmHg got opposite verdicts. Requirements: the probability is labelled by direction
// (P(MD > 0)), and the grade and recommendation do not change with the outcome's unit.
function contRows(scale) {
  const out = []; let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (const [st, d] of [['A', 1], ['B', 3], ['C', 0.2], ['D', 2]])
    for (let i = 0; i < 30; i++) {
      const t = i % 2;
      out.push({ study: st, treatment: t, event: scale * Math.round((10 + d * t + 3 * (rnd() + rnd() + rnd() - 1.5)) * 100) / 100, time: 1 });
    }
  return out;
}
function contPanel(scale) {
  const p = page();
  p.run('confirm = function () { return true; }');
  p.analyse(contRows(scale), 'continuous');
  const html = rendered(p, '20');
  const badge = (html.match(/class="badge[^"]*"[^>]*>\s*([^<]*?)\s*</) || [])[1];
  const rec = (html.match(/<p style="margin:0;color:var\(--text-secondary\);">([^<]*)<\/p>/) || [])[1];
  return { html, badge, rec, md: p.run('APP.results.pooled.pooled') };
}
test('A6 continuous: grade and recommendation do not depend on the outcome unit; probability labelled by direction', () => {
  const a = contPanel(1), b = contPanel(0.1);
  assert.ok(near(b.md, a.md * 0.1, 1e-9), 'the MD rescales with the unit: ' + a.md + ' / ' + b.md);
  assert.ok(a.badge !== undefined && a.rec !== undefined, 'grade and recommendation found');
  assert.equal(b.badge, a.badge, 'grade in unit x1 vs x0.1');
  assert.equal(b.rec, a.rec, 'recommendation in unit x1 vs x0.1');
  assert.doesNotMatch(a.html, /Prob\. of Benefit/, 'no direction is known for a mean difference');
  assert.match(a.html, /P\(MD &gt; 0\)|P\(MD > 0\)/, 'the probability says which direction it is');
});

test('A6: NNT at tiny baseline risks and just above whole numbers (Codex #770, #830)', () => {
  const nnt = (measure, ratio, p0) => {
    const p = page();
    p.sandbox.__r = { pooled: { pooled: Math.log(ratio), se: 0.1, tau2: 0, df: 4 } };
    p.sandbox.__d = { baselineRisk: p0 };
    p.sandbox.__c = { outcomeType: measure === 'HR' ? 'survival' : 'binary', effectMeasure: measure };
    p.run('window.__m = IndividualRiskPredictor.effectMeasureName; IndividualRiskPredictor.effectMeasureName = function () { return "' + measure + '"; }');
    return p.run('IndividualRiskPredictor.predict(__d, __r, __c)');
  };
  const rel = (a, b) => assert.ok(Math.abs(a - b) <= 1e-9 * b, a + ' vs ' + b);
  let r = nnt('HR', 2, 1e-20); assert.equal(r.nntKind, 'NNH'); rel(r.nntExact, 1e20);
  r = nnt('HR', 1, 1e-20); assert.equal(r.nnt, null); assert.match(r.nntNote, /does not change the risk/);
  r = nnt('HR', 0.5, 1e-18); assert.equal(r.nntKind, 'NNT'); rel(r.nntExact, 2e18);
  assert.equal(nnt('OR', 0.6666666668055556, 0.5).nnt, 11);
  assert.equal(nnt('OR', 0.5000000000625, 0.5).nnt, 7);
  assert.ok(nnt('OR', 0.5, 1e-12).nnt >= 2000000000001);
  assert.equal(nnt('OR', 0.5, 0.5).nnt, 6, 'control: exactly 6');
});

// Codex review of PR #830: after a refused rerun the panel computed P(OR < 1) from the saved (binary) analysis
// settings but labelled it from the form's current settings, "P(OR > 0)". Reproduction: binary_benefit with a constant
// time = 1, run as binary OR; then continuous MD with time as the outcome is refused (zero variance) and the binary
// result stays on screen. Requirement: every label, scale and input of the Risk Predict and Living SR panels comes
// from the settings of the results shown, not from the form.
function refusedOutcomeSwitch(extra = {}) {
  const p = page();
  p.run('confirm = function () { return true; }');
  p.analyse(DATA.binary_benefit.map(r => ({ ...r, time: 1 })), 'binary');
  const mu = p.run('APP.results.pooled.pooled');
  for (const [id, v] of Object.entries({ outcomeType: 'continuous', effectMeasure: 'MD', varEvent: 'time', ...extra })) {
    if (id === 'useHKSJ') p.document.getElementById(id).checked = v; else p.document.getElementById(id).value = v;
  }
  assert.equal(p.run('APP.analysisSettings.outcomeType'), 'binary');
  p.run('runAnalysis()');
  assert.equal(p.run('APP.lastRunRefused'), true, 'the continuous rerun is refused');
  assert.equal(p.run('APP.results.pooled.pooled'), mu, 'the binary result stays on screen');
  assert.equal(p.document.getElementById('outcomeType').value, 'continuous', 'the form holds the refused settings');
  return { p, mu };
}
test('A6: after a refused outcome switch the probability is labelled by the measure it was computed for (Codex #830)', () => {
  const { p } = refusedOutcomeSwitch();
  p.sandbox.__pd = { age: 60, sex: 1, baselineRisk: 0.5, stage: 'II' };
  const saved = p.run('IndividualRiskPredictor.predict(__pd, APP.results, Object.assign({}, APP.config, APP.analysisSettings))');
  assert.ok(saved && saved.nnt, 'reference from the saved settings');
  const html = rendered(p, '50');
  assert.match(html, /Predicted OR/);
  assert.match(html, new RegExp('>' + (saved.probabilityOfBenefit * 100).toFixed(0) + '%</div>\\s*<div[^>]*>Prob\\. of Benefit \\(ratio &lt; 1\\)'),
    'P(OR < 1) is labelled as the probability of a ratio below 1');
  assert.doesNotMatch(html, /P\(OR &gt; 0\)/, 'not as P(OR > 0)');
  assert.match(html, new RegExp('>' + saved.nnt + '</div>\\s*<div[^>]*>NNT'), 'the NNT of the binary result is shown');
  // the panel's form also follows the result: the binary result needs the baseline-risk field
  p.run('var __m2 = null; document.body.appendChild = function (el) { __m2 = el; return el; };');
  p.run('showRiskPredictor()');
  assert.match(String(p.run('__m2 ? __m2.innerHTML : ""')), /id="predBaseline"/, 'baseline-risk field offered for the binary result');
});
test('A6: after a refused outcome switch the Living SR panel shows the pooled ratio, not the log ratio (Codex #830)', () => {
  const { p, mu } = refusedOutcomeSwitch();
  p.run('LivingReviewMonitor.state.history = []; var __m3 = null; document.body.appendChild = function (el) { __m3 = el; return el; };');
  p.run('showLivingReviewDashboard()');
  const html = String(p.run('__m3 ? __m3.innerHTML : ""'));
  assert.match(html, new RegExp(Math.exp(mu).toFixed(3) + '\\s*</div>\\s*<div[^>]*>\\s*Pooled HR/OR'), 'exp(log OR) labelled as a ratio');
  assert.doesNotMatch(html, new RegExp('>\\s*' + mu.toFixed(3).replace('-', '\\-') + '\\s*<'), 'the log odds ratio is not shown as the effect');
});
test('A6: after a refused outcome switch the CSV tables still give the odds ratio, not the log odds ratio as "MD" (Codex #830)', () => {
  const { p, mu } = refusedOutcomeSwitch();
  p.run('var __csv = null; Blob = function (parts) { __csv = parts.join(""); }; URL.createObjectURL = function () { return "blob:x"; }; URL.revokeObjectURL = function () {};');
  p.run('downloadTablesCSV()');
  const csv = String(p.run('__csv'));
  assert.match(csv, /Study,N,Events,OR,/, 'effect column named OR');
  assert.doesNotMatch(csv, /Study,N,Events,MD,/, 'not MD');
  assert.ok(csv.includes(Math.exp(mu).toFixed(4)), 'pooled OR ' + Math.exp(mu).toFixed(4) + ' in the table');
});

// Codex review of PR #991: the exports and the reproducibility report still read the form's variable mapping and
// model (eventVar, reMethod, useHKSJ, the whole config and its hash), so after the refused switch Study A's events
// became 20/20 (the constant time column) beside its OR, and a REML result was reported as "continuous / MD / FE".
// Requirement: a refused run leaves no setting of its own in APP.config (the invariant PR #655 set for the approach
// and measure), so every reader of APP.config describes the results on screen.
test('A6: a refused run leaves the settings of the shown results in APP.config (Codex #991)', () => {
  const { p } = refusedOutcomeSwitch({ reMethod: 'FE', useHKSJ: true });
  const saved = p.run('APP.analysisSettings');
  for (const k of ['studyVar', 'treatmentVar', 'timeVar', 'eventVar', 'outcomeType', 'analysisApproach', 'effectMeasure', 'reMethod', 'confLevel', 'useHKSJ'])
    assert.deepEqual(p.run('APP.config.' + k), saved[k], k + ' is the saved value');
  assert.equal(p.run('APP.config.eventVar'), 'event');
  assert.equal(p.run('APP.config.reMethod'), 'REML');
});
test('A6: after a refused outcome switch the CSV and publication tables count events from the analysed variable (Codex #991)', () => {
  const { p } = refusedOutcomeSwitch();
  const rowsA = DATA.binary_benefit.filter(r => r.study === 'A');
  const evT = rowsA.filter(r => r.treatment === 1 && r.event === 1).length, evC = rowsA.filter(r => r.treatment === 0 && r.event === 1).length;
  assert.ok(evT !== rowsA.filter(r => r.treatment === 1).length, 'fixture separates event from time');
  p.run('var __csv = null; Blob = function (parts) { __csv = parts.join(""); }; URL.createObjectURL = function () { return "blob:x"; }; URL.revokeObjectURL = function () {};');
  p.run('downloadTablesCSV()');
  const line = String(p.run('__csv')).split(/\r?\n/).find(l => /^"?A"?,/.test(l));
  assert.ok(line, 'study A row');
  const cells = line.split(',').map(s => s.replace(/"/g, ''));
  assert.deepEqual([Number(cells[3]), Number(cells[4])], [evT, evC], 'treatment/control events of study A: ' + line);
  p.run('var __m4 = null; document.body.appendChild = function (el) { __m4 = el; return el; };');
  p.run('exportPublicationTables()');
  const html = String(p.run('__m4 ? __m4.innerHTML : ""'));
  assert.ok(html.length > 0, 'tables opened');
  assert.doesNotMatch(html, />\s*A\s*<\/td>\s*<td>\s*\d+\s*<\/td>\s*<td>\s*\d+\s*<\/td>\s*<td>\s*20\s*<\/td>\s*<td>\s*20\s*</, 'no 20/20 events (the time column)');
});
test('A6: after a refused rerun the reproducibility report describes the analysis that produced the results (Codex #991)', () => {
  const { p } = refusedOutcomeSwitch({ reMethod: 'FE' });
  p.run('var __m5 = null; document.body.appendChild = function (el) { __m5 = el; return el; };');
  p.run('generateReproducibilityReport()');
  const txt = String(p.run('__m5 ? __m5.innerHTML : ""'));
  assert.match(txt, /"outcomeType": "binary"/);
  assert.match(txt, /"reMethod": "REML"/);
  assert.match(txt, /Random effects method: REML/);
  assert.doesNotMatch(txt, /"outcomeType": "continuous"|"effectMeasure": "MD"|"reMethod": "FE"/);
  const want = p.run('simpleHash(JSON.stringify(APP.analysisSettings))');
  const got = (txt.match(/Config hash: (\w+)/) || [])[1];
  assert.equal(got, want, 'config hash of the saved settings');
});
