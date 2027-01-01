'use strict';
// Found by lane res-b5 (PR 1351, uc-validation/b5-residual): buildValidatedSurvivalFeatureBundle read
// compareRMST().seDiff, but compareRMST returns the standard error as .se, so the guard
// Number.isFinite(undefined) was false for EVERY study and the per-study rmst_diff / se never reached the bundle.
// Main now has a model-based PH score test on AdvancedSurvival, reported as ph_p / ph_slope.
// Keep that implementation; explain the absent legacy names instead of restoring the obsolete draft branch.
// Requirements checked here:
//   1. every usable RMST comparison carries rmst_diff and se > 0, equal to compareRMST(...) for that study;
//   2. a field that cannot be produced is NOT silently dropped: it is named in study.droppedFields (with a reason)
//      and the fields never produced by the bundle are named in bundle.notProduced;
//   3. the current PH results are preserved and the absent legacy field names are explained.
//   node dev/tests/survival_bundle_rmst_diff.test.cjs [path/to/ipd-meta-pro.html]
//   survival_bundle_rmst_reference.R regenerates the independent survival::survfit reference CSV.
const path = require('node:path');
const { loadPage } = require('./p60_page_loader.cjs');
const pageFile = process.argv[2] || path.join(__dirname, '..', '..', 'ipd-meta-pro.html');
const { run, sandbox } = loadPage(pageFile);
let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  [' + detail + ']')); };

// deterministic IPD: 3 studies x 2 arms x 30 patients. S3 has identical times and no events (RMST SE is 0 there).
const rows = [];
for (const [sid, scale] of [['S1', 1.0], ['S2', 1.4]]) {
  for (let arm = 0; arm < 2; arm++) {
    for (let i = 0; i < 30; i++) {
      const t = (3 + ((i * 7 + arm * 5) % 23) + i / 10) * (arm ? scale * 1.3 : scale);
      rows.push({ study_id: sid, treatment: arm, time: Math.round(t * 100) / 100, event: (i + arm) % 4 === 0 ? 0 : 1 });
    }
  }
}
for (let arm = 0; arm < 2; arm++) for (let i = 0; i < 30; i++) rows.push({ study_id: 'S3', treatment: arm, time: 10, event: 0 });
sandbox.__rows = rows;
const bundle = run('buildValidatedSurvivalFeatureBundle(__rows, { studyVar: "study_id", treatmentVar: "treatment", timeVar: "time", eventVar: "event" })');
check('bundle is built', bundle && !bundle.error && Array.isArray(bundle.studies), JSON.stringify(bundle).slice(0, 300));

const byId = {};
(bundle.studies || []).forEach(s => { byId[s.study] = s; });
for (const sid of ['S1', 'S2']) {
  const s = byId[sid];
  sandbox.__tr = rows.filter(r => r.study_id === sid && r.treatment === 1).map(r => ({ __time: r.time, __event: r.event }));
  sandbox.__co = rows.filter(r => r.study_id === sid && r.treatment === 0).map(r => ({ __time: r.time, __event: r.event }));
  sandbox.__tau = bundle.tau;
  const direct = run('compareRMST(__tr, __co, __tau, { timeVar: "__time", eventVar: "__event" })');
  check(sid + ': rmst_diff reaches the bundle', s && Number.isFinite(s.rmst_diff), JSON.stringify(s && Object.keys(s)));
  check(sid + ': rmst_diff equals compareRMST().difference', s && Math.abs(s.rmst_diff - direct.difference) < 1e-12, (s && s.rmst_diff) + ' vs ' + direct.difference);
  check(sid + ': se equals compareRMST().se and is positive', s && s.se > 0 && Math.abs(s.se - direct.se) < 1e-12, (s && s.se) + ' vs ' + direct.se);
}
// defense: no silent drop. Every study either has rmst_diff or says why not.
const everyAccounted = (bundle.studies || []).every(s => Number.isFinite(s.rmst_diff) ||
  (Array.isArray(s.droppedFields) && s.droppedFields.some(d => d.field === 'rmst_diff' && typeof d.reason === 'string' && d.reason.length > 0)));
check('every study carries rmst_diff or a droppedFields entry naming it with a reason', everyAccounted, JSON.stringify((bundle.studies || []).map(s => [s.study, s.rmst_diff, s.droppedFields])));
// Legacy field names stay absent; main's model-based PH test remains available under its current names.
check('legacy schoenfeld_p is not fabricated', (bundle.studies || []).every(s => !('schoenfeld_p' in s)), 'present');
check('bundle.notProduced names schoenfeld_p', Array.isArray(bundle.notProduced) && bundle.notProduced.some(d => d.field === 'schoenfeld_p' && d.reason), JSON.stringify(bundle.notProduced));
check('bundle.notProduced names scaled_schoenfeld_slope', Array.isArray(bundle.notProduced) && bundle.notProduced.some(d => d.field === 'scaled_schoenfeld_slope' && d.reason), JSON.stringify(bundle.notProduced));
check('zero-variance study is retained with all RMST omissions explained', byId.S3 && ['rmst_diff', 'se', 'tau_used'].every(field =>
  !(field in byId.S3) && byId.S3.droppedFields.some(d => d.field === field && d.reason)), JSON.stringify(byId.S3));
for (const sid of ['S1', 'S2']) {
  sandbox.__studyRows = rows.filter(r => r.study_id === sid);
  const ph = run('AdvancedSurvival.testPHAssumption(__studyRows.map(r => r.time), __studyRows.map(r => r.event), __studyRows.map(r => r.treatment))');
  check(sid + ': current model-based PH fields are preserved', Number.isFinite(ph.pValue) && byId[sid].ph_p === ph.pValue &&
    byId[sid].ph_slope === ph.slope && byId[sid].ph_chisq === ph.chiSquare, JSON.stringify(byId[sid]));
  check(sid + ': successful RMST has no dropped fields', !byId[sid].droppedFields && byId[sid].tau_used === bundle.tau, JSON.stringify(byId[sid]));
}

// Every unusable comparison explains the whole omitted RMST result, including explicit engine errors.
run('var __originalCompareRMST = compareRMST;');
try {
  for (const result of [null, { error: 'Synthetic RMST failure' }, { difference: NaN, se: 1 },
    { difference: 1, se: Infinity }, { difference: 1, se: 0 }, { difference: 1, se: -1 }]) {
    sandbox.__comparison = result;
    run('compareRMST = function() { return __comparison; };');
    const bad = run('buildValidatedSurvivalFeatureBundle(__rows)');
    check('unusable comparison explains every RMST field: ' + JSON.stringify(result), !bad.error && bad.studies.length === 3 &&
      bad.studies.every(s => ['rmst_diff', 'se', 'tau_used'].every(field => !(field in s) && s.droppedFields.some(d =>
        d.field === field && typeof d.reason === 'string' && d.reason.length && (!result || !result.error || d.reason === result.error)))), JSON.stringify(bad));
  }
} finally { run('compareRMST = __originalCompareRMST;'); }

const fs = require('node:fs');
const bundleSource = source => source.replace(/\r\n/g, '\n').match(/function buildValidatedSurvivalFeatureBundle\([\s\S]*?(?=function ipdClampProbability\()/)[0];
check('source module and shipped bundle implementation match',
  bundleSource(fs.readFileSync(pageFile, 'utf8')) === bundleSource(fs.readFileSync(path.join(__dirname, '../modules/02_01_math-utils.js'), 'utf8')), 'source/page mismatch');

{
  const ref = fs.readFileSync(path.join(__dirname, 'survival_bundle_rmst_reference.csv'), 'utf8');
  check('RMST restriction time matches the R reference', bundle.tau === 10, bundle.tau);
  const referenceRows = ref.trim().split(/\r?\n/).slice(1);
  check('R reference includes all studies and both pooled estimates', referenceRows.length === 5, referenceRows.length);
  sandbox.__bundle = bundle;
  const pooled = run('BeyondR40.rmstMetaAnalysis(__bundle.studies.filter(s => Number.isFinite(s.rmst_diff) && s.se > 0), __bundle.tau)');
  // Exercise the button's real handler with only its output elements supplied by the simulated DOM.
  const originalGetElementById = sandbox.document.getElementById;
  const output = { innerHTML: '' };
  const panel = { style: {} };
  sandbox.document.getElementById = id => id === 'beyondR40Output' ? output :
    id === 'beyondR40Results' ? panel : originalGetElementById(id);
  run('APP.data = __rows; APP.config = Object.assign({}, APP.config, { studyVar: "study_id", treatmentVar: "treatment", timeVar: "time", eventVar: "event", outcomeType: "survival" });');
  try {
    const displayed = run('runBeyondR40("rmstMetaAnalysis")');
    check('RMST button pools usable bundle studies', JSON.stringify(displayed) === JSON.stringify(pooled), JSON.stringify(displayed));
    check('RMST output renders the checked pooled estimate and interval',
      [pooled.randomEffects.estimate, pooled.randomEffects.ci.lower, pooled.randomEffects.ci.upper].every(n => output.innerHTML.includes(String(n))), output.innerHTML);
  } finally { sandbox.document.getElementById = originalGetElementById; }
  for (const line of referenceRows) {
    const [sid, difference, se, lower, upper, Q, df, p, tau2, I2] = line.split(',');
    if (sid === 'FE' || sid === 'DL') {
      const got = sid === 'FE' ? pooled.fixedEffect : pooled.randomEffects;
      const near = (a, b) => Number.isFinite(a) && Math.abs(a - Number(b)) < 1e-8;
      check(sid + ': pooled estimate, SE and CI agree with R', got && near(got.estimate, difference) && near(got.se, se) &&
        near(got.ci.lower, lower) && near(got.ci.upper, upper), JSON.stringify(got));
      if (sid === 'DL') {
        const h = pooled.heterogeneity;
        check('pooled heterogeneity agrees with R', h && near(h.Q, Q) && near(h.df, df) && near(h.pValue, p) &&
          near(h.tau2, tau2) && near(h.I2, I2), JSON.stringify(h));
      }
    } else {
      if (Number(se) > 0) {
        check(sid + ': bundle difference and SE agree with R within 1e-10',
          Math.abs(byId[sid].rmst_diff - Number(difference)) < 1e-10 && Math.abs(byId[sid].se - Number(se)) < 1e-10, line);
      } else {
        check(sid + ': R confirms zero SE for the omitted RMST comparison', Number(se) === 0 && Number(difference) === 0 && !!byId[sid].droppedFields, line);
      }
    }
    console.log('R reference ' + line);
  }
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
