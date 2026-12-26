'use strict';
// Found by lane res-b5 (PR 1351, uc-validation/b5-residual): buildValidatedSurvivalFeatureBundle read
// compareRMST().seDiff, but compareRMST returns the standard error as .se, so the guard
// Number.isFinite(undefined) was false for EVERY study and the per-study rmst_diff / se never reached the bundle.
// The same function also looked for schoenfeld_p on SurvivalAnalysis.testPHAssumption, which does not exist there
// (it lives on AdvancedSurvival and is a simplified screen, not Schoenfeld residuals), so schoenfeld_p was never
// produced and nothing said so.
// Requirements checked here:
//   1. every study that has both arms carries a finite rmst_diff and se > 0, equal to compareRMST(...) for that study;
//   2. a field that cannot be produced is NOT silently dropped: it is named in study.droppedFields (with a reason)
//      and the fields never produced by the bundle are named in bundle.notProduced;
//   3. schoenfeld_p is not fabricated from the simplified screen.
//   node dev/tests/survival_bundle_rmst_diff.test.cjs [path/to/ipd-meta-pro.html]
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
// schoenfeld_p: not produced, and the bundle says so
check('schoenfeld_p is not fabricated from the simplified PH screen', (bundle.studies || []).every(s => !('schoenfeld_p' in s)), 'present');
check('bundle.notProduced names schoenfeld_p', Array.isArray(bundle.notProduced) && bundle.notProduced.some(d => d.field === 'schoenfeld_p' && d.reason), JSON.stringify(bundle.notProduced));
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
