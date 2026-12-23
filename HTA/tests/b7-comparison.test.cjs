// B7: HTA engines against dampack, BCEA and heemod over the pre-declared grids in validation/b7/prereg.json.
// Re-runs page engine -> R and asserts the exact "N of M" counts in validation/b7/expected-counts.json, plus a planted-defect
// control (one page number per comparator shifted by 1e-3 relative: each count must fall by exactly 1).
// heemod's 324 of 480 is an honest result, not a failure of the test: see validation/b7/README.md for the discount-timing convention.
// Needs Rscript with dampack, BCEA, heemod, jsonlite. B7_RLIB adds a library path; B7_REQUIRE_R=1 turns a missing R into a failure.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const V = path.join(__dirname, '..', 'validation', 'b7'), rscript = process.env.RSCRIPT || 'Rscript';
const have = spawnSync(rscript, ['-e', 'if(nzchar(Sys.getenv("B7_RLIB"))) .libPaths(c(Sys.getenv("B7_RLIB"),.libPaths())); for(p in c("dampack","BCEA","heemod","jsonlite")) if(!requireNamespace(p,quietly=TRUE)) quit(status=3)'],
  { env: { ...process.env, B7_RLIB: process.env.B7_RLIB || '' }, encoding: 'utf8' });
if (have.status !== 0 && process.env.B7_REQUIRE_R === '1') throw new Error('B7_REQUIRE_R=1 but R/dampack/BCEA/heemod unavailable');
const t = have.status === 0 ? test : (n, o, f) => test(n, { skip: 'Rscript with dampack+BCEA+heemod not available' }, () => {});
function run(extra = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b7hta-')), page = path.join(dir, 'page.json'), res = path.join(dir, 'res.json');
  let r = spawnSync(process.execPath, [path.join(V, 'run-page.cjs'), page], { encoding: 'utf8', maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, r.stderr);
  r = spawnSync(rscript, [path.join(V, 'compare.R'), page, res, ...extra], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, B7_RLIB: process.env.B7_RLIB || '' } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return JSON.parse(fs.readFileSync(res, 'utf8'));
}
const expected = JSON.parse(fs.readFileSync(path.join(V, 'expected-counts.json'), 'utf8'));
t('page vs dampack, BCEA, heemod reproduce the committed N-of-M counts exactly', { timeout: 900000 }, () => {
  const r = run();
  for (const c of ['dampack', 'BCEA', 'heemod']) { assert.equal(r[c].n_total, expected[c].n_total, c + ' total'); assert.equal(r[c].n_match, expected[c].n_match, c + ' matched'); }
  // the heemod disagreement is confined to discounted runs with a non-"start" half-cycle method
  assert.equal(r.heemod_by_method.find(b => b.method === 'start').mismatched_checks, 0);
});
t('planted defect: each comparator count drops by exactly 1', { timeout: 900000 }, () => {
  const r = run(['--plant']);
  for (const c of ['dampack', 'BCEA', 'heemod']) {
    assert.equal(r[c].n_total, expected[c].n_total);
    assert.equal(r[c].n_match, expected[c].n_match - 1, c);
    assert.ok(r[c].mismatches.some(m => m.planted), c + ' planted mismatch listed');
  }
});
