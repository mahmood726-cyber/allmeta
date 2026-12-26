'use strict';
// node IPD-Meta-Pro/dev/tests/two_stage_random.test.cjs [path/to/ipd-meta-pro.html]
// End-to-end R check of the page's main Run Analysis (two-stage) path on random patient-level data:
// two_stage_random_reference.R -> .json (stage 1: escalc / base R / an independent Efron Cox fit; stage 2: metafor).
const path = require('node:path');
const fs = require('node:fs');
const { loadPage } = require(process.env.IPD_LOADER || './p60_page_loader.cjs');
const pageFile = process.argv[2] || path.join(__dirname, '..', '..', 'ipd-meta-pro.html');
const FIX = JSON.parse(fs.readFileSync(process.env.FIX || path.join(__dirname, 'two_stage_random_reference.json'), 'utf8'));
const { run, sandbox } = loadPage(pageFile);
let failed = 0, compared = 0; const worst = {};
function setField(id, v) { sandbox.document.getElementById(id).value = v; }
function analyse(rows, outcome, method, hksj) {
  sandbox.__rows = rows;
  run('APP.data = __rows; APP.results = null; APP.analysisRunning = false;');
  setField('varStudy', 'study'); setField('varTreatment', 'treatment'); setField('varTime', outcome === 'survival' ? 'time' : '');
  setField('varEvent', outcome === 'continuous' ? 'outcome' : 'event'); setField('outcomeType', outcome);
  setField('analysisApproach', 'two-stage'); setField('effectMeasure', outcome === 'binary' ? 'OR' : 'MD');
  setField('reMethod', method); setField('confLevel', '0.95'); sandbox.document.getElementById('useHKSJ').checked = !!hksj;
  try { run('runAnalysis()'); } catch (e) { /* display code may throw after APP.results is set */ }
  return run('APP.results');
}
function cmp(key, got, want, scale, tol, id) {
  compared++;
  const d = Math.abs(got - want) / Math.max(Math.abs(want), scale);
  if (!(d <= tol)) { failed++; console.log(`FAIL ${id} ${key}: page ${got} vs R ${want} (rel ${Number.isFinite(d) ? d.toExponential(2) : d})`); }
  else worst[key] = Math.max(worst[key] || 0, d);
}
for (const c of FIX.cases) {
  const rows = c.study.map((s, i) => c.type === 'survival' ? { study: 'S' + s, treatment: c.trt[i], time: c.time[i], event: c.y[i] }
    : c.type === 'binary' ? { study: 'S' + s, treatment: c.trt[i], event: c.y[i] } : { study: 'S' + s, treatment: c.trt[i], outcome: c.y[i] });
  if (!c.stage1_ok) { console.log('SKIP ' + c.id + ' (R finds no finite Cox estimate in a study)'); continue; }
  const unit = Math.sqrt(Math.max(...c.vi));
  for (const [m, R] of Object.entries(c.fits)) {
    if (!R) continue;
    const method = m.replace('+adhoc', ''), hksj = /adhoc/.test(m);
    const r = analyse(rows, c.type, method, hksj);
    const id = c.id + ' ' + m;
    if (!r || !r.pooled) { failed++; console.log('FAIL ' + id + ': the page produced no result'); continue; }
    if (m === 'FE') r.studies.forEach((s, k) => { cmp(c.type + '.stage1.effect', s.effect, c.yi[k], unit, 1e-9, id + ' study ' + (k + 1)); cmp(c.type + '.stage1.variance', s.variance, c.vi[k], unit * unit * 1e-6, 1e-8, id + ' study ' + (k + 1)); });
    const p = r.pooled, tolIter = /REML|PM|ML|SJ/.test(method) ? 1e-7 : 1e-9;
    cmp(m + '.mu', p.pooled, R.mu, unit, tolIter, id); cmp(m + '.se', p.se, R.se, unit, tolIter, id);
    cmp(m + '.lo', p.lower, R.lo, unit, tolIter, id); cmp(m + '.hi', p.upper, R.hi, unit, tolIter, id);
    cmp(m + '.tau2', p.tau2, R.tau2, unit * unit * 1e-3, tolIter * 100, id);
    cmp(m + '.I2', p.I2, R.I2, 1, tolIter * 100, id);
    cmp(m + '.Q', p.Q, R.Q, 1, 1e-9, id);
    cmp(m + '.p', /adhoc/.test(m) ? p.pHKSJ : p.p, R.p, 1e-12, tolIter * 100, id);
  }
}
// The page's HKSJ is the truncated variant (SE never below the unadjusted SE): metafor test = "adhoc". With plain
// test = "knha" the SE differs whenever q < 1, so the Help text must say which one it is.
{
  const html = fs.readFileSync(pageFile, 'utf8');
  const li = (html.match(/<li><strong>HKSJ:<\/strong>[^\n]*<\/li>/) || [''])[0];
  if (!/adhoc/.test(li) || !/never smaller/.test(li)) { failed++; console.log('FAIL Help > methods: the HKSJ line does not say the SE is floored (metafor test = "adhoc"): ' + li); }
}
console.log(compared + ' numbers compared with R; largest relative differences: ' + JSON.stringify(worst));
console.log(failed ? 'FAILED ' + failed : 'ALL PASS');
process.exit(failed ? 1 : 0);
