'use strict';
// Extract named top-level functions from the Pairwiseai bundle (no DOM), as Pairwiseai/tests/r4_extract.cjs does.
const path = require('node:path');
const { load } = require(path.join(__dirname, '..', '..', 'Pairwiseai', 'tests', 'r4_extract.cjs'));
exports.load = load;
exports.rows = [];
exports.check = function (panel, what, page, ref, tol, note) {
  const ok = (Number.isNaN(page) && Number.isNaN(ref)) || (isFinite(page) && isFinite(ref) && Math.abs(page - ref) <= tol);
  exports.rows.push({ panel, what, page, ref, diff: (isFinite(page) && isFinite(ref)) ? Math.abs(page - ref) : NaN, tol, ok, note: note || '' });
  return ok;
};
exports.report = function (title, explained) {
  let bad = 0, n = 0, exp = 0;
  for (const r of exports.rows) {
    n++;
    const tag = r.ok ? 'PASS' : (explained && explained(r) ? 'EXPLAINED' : 'FAIL');
    if (tag === 'FAIL') bad++; if (tag === 'EXPLAINED') exp++;
    console.log(`${tag}\t${r.panel}\t${r.what}\tpage=${r.page}\tR=${r.ref}\t|diff|=${r.diff}\ttol=${r.tol}\t${r.note}`);
  }
  console.log(`${title}: ${n} comparisons, ${n - bad - exp} pass, ${exp} explained differences, ${bad} unexplained`);
  return bad;
};
