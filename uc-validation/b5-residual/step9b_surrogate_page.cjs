// surrogate-validation: its own inline script + shared engines, driven through its controls (Validate, 6-column bivariate)
'use strict';
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..'), out = path.join(__dirname, 'out');
const { makePage } = require('./page_dom.cjs');
const only = /surrogate|toast|view\.js/;
const results = {};
function runCase(name, fmt, text, clickId) {
  const pg = makePage(root, 'surrogate-validation', only);
  const e = pg.els;
  if (clickId) { e[clickId].fire('click'); }
  else { e['f-format'].value = fmt; e['f-data'].value = text; e['btn-run'] ? e['btn-run'].fire('click') : null; }
  const w = pg.ctx.window;
  const r = w.__lastSurrogate;
  results[name] = JSON.parse(JSON.stringify({ pairs: w.__lastSurrogatePairs, r, biv: w.__lastSurrogateBivariate || null, dh: w.__lastSurrogateDH ? { ok: w.__lastSurrogateDH.ok } : null, errs: pg.errs }));
  console.log(name, r ? ('ok slope ' + r.slope + ' naiveR2 ' + r.r2_naive) : 'NO RESULT', pg.errs.join(';'), results[name].biv ? 'biv' : '');
}
runCase('page_example_4col', '4', null, 'btn-example');
runCase('page_example_bivariate_6col', '6', null, 'btn-example-biv');
runCase('real_berkey98_6col', '6', fs.readFileSync(path.join(out, 'surrogate_berkey98.txt'), 'utf8'));
runCase('real_hyp_6col', '6', fs.readFileSync(path.join(out, 'surrogate_hyp.txt'), 'utf8'));
fs.writeFileSync(path.join(out, 'page_surrogate.json'), JSON.stringify(results, null, 1));
