// B7: sequential-ma boundaries vs RTSA/ldbounds/gsDesign and tsa cumulative pooling/RIS vs metafor, on the pre-declared sets in
// validation/b7/prereg.json. Re-runs page -> R and asserts the exact N-of-M counts of validation/b7/expected-counts.json
// (arm A = declared, *_perside = post hoc arm, see prereg.json _post_hoc_amendment), plus a planted-defect control.
// The counts include DISAGREEMENTS (they are not N-of-N); the test pins them so a change in the page or a reference is noticed.
const { test } = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'); const { spawnSync } = require('node:child_process');
const V = path.join(__dirname, '..', 'validation', 'b7'), rscript = process.env.RSCRIPT || 'Rscript';
const have = spawnSync(rscript, ['-e', 'if(nzchar(Sys.getenv("B7_RLIB"))) .libPaths(c(Sys.getenv("B7_RLIB"),.libPaths())); for(p in c("RTSA","ldbounds","gsDesign","metafor","jsonlite")) if(!requireNamespace(p,quietly=TRUE)) quit(status=3)'],
  { env: { ...process.env, B7_RLIB: process.env.B7_RLIB || '' }, encoding: 'utf8' });
if (have.status !== 0 && process.env.B7_REQUIRE_R === '1') throw new Error('B7_REQUIRE_R=1 but R packages unavailable');
const t = have.status === 0 ? test : (n, o, f) => test(n, { skip: 'Rscript with RTSA, ldbounds, gsDesign, metafor not available' }, () => {});
function run(extra = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b7tsa-')), page = path.join(dir, 'page.json'), res = path.join(dir, 'res.json');
  let r = spawnSync(process.execPath, [path.join(V, 'run-page.cjs'), page], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
  r = spawnSync(rscript, [path.join(V, 'compare.R'), page, res, ...extra], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, B7_RLIB: process.env.B7_RLIB || '' } });
  assert.equal(r.status, 0, r.stdout + r.stderr); return JSON.parse(fs.readFileSync(res, 'utf8'));
}
const expected = JSON.parse(fs.readFileSync(path.join(V, 'expected-counts.json'), 'utf8'));
t('counts reproduce exactly', { timeout: 900000 }, () => {
  const r = run(); for (const c of Object.keys(expected)) { assert.equal(r[c].n_total, expected[c].n_total, c + ' total'); assert.equal(r[c].n_match, expected[c].n_match, c + ' matched'); } });
t('planted defect: the three boundary comparators each lose exactly one match', { timeout: 900000 }, () => {
  const r = run(['--plant']);
  for (const c of ['RTSA', 'ldbounds', 'gsDesign']) { assert.equal(r[c].n_total, expected[c].n_total); assert.equal(r[c].n_match, expected[c].n_match - 1, c); assert.ok(r[c].mismatches.some(m => m.planted)); }
  assert.equal(r.metafor.n_match, expected.metafor.n_match); });
