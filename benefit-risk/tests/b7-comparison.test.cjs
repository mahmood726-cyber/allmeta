// B7: benefit-risk page vs smaa over the pre-declared configurations in validation/b7/prereg.json.
// Re-runs page -> R and asserts the exact N-of-M counts in expected-counts.json, plus a planted-defect control.
// Scope (prereg.json scope_statement): R replays the page's own draws; this checks ranking/value/EVPI aggregation, not the sampler.
const { test } = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'); const { spawnSync } = require('node:child_process');
const V = path.join(__dirname, '..', 'validation', 'b7'), rscript = process.env.RSCRIPT || 'Rscript';
const have = spawnSync(rscript, ['-e', 'if(nzchar(Sys.getenv("B7_RLIB"))) .libPaths(c(Sys.getenv("B7_RLIB"),.libPaths())); for(p in c("smaa","jsonlite")) if(!requireNamespace(p,quietly=TRUE)) quit(status=3)'],
  { env: { ...process.env, B7_RLIB: process.env.B7_RLIB || '' }, encoding: 'utf8' });
if (have.status !== 0 && process.env.B7_REQUIRE_R === '1') throw new Error('B7_REQUIRE_R=1 but R/smaa unavailable');
const t = have.status === 0 ? test : (n, o, f) => test(n, { skip: 'Rscript with smaa not available' }, () => {});
function run(extra = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b7br-')), page = path.join(dir, 'page.json'), res = path.join(dir, 'res.json');
  let r = spawnSync(process.execPath, [path.join(V, 'run-page.cjs'), page], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
  r = spawnSync(rscript, [path.join(V, 'compare.R'), page, res, ...extra], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, B7_RLIB: process.env.B7_RLIB || '' } });
  assert.equal(r.status, 0, r.stdout + r.stderr); return JSON.parse(fs.readFileSync(res, 'utf8'));
}
const expected = JSON.parse(fs.readFileSync(path.join(V, 'expected-counts.json'), 'utf8'));
t('page vs smaa and base-R reproduce the committed N-of-M counts exactly', { timeout: 600000 }, () => {
  const r = run(); for (const c of ['smaa', 'base_R']) { assert.equal(r[c].n_total, expected[c].n_total, c); assert.equal(r[c].n_match, expected[c].n_match, c); } });
t('planted defect: the smaa count drops by exactly 1', { timeout: 600000 }, () => {
  const r = run(['--plant']); assert.equal(r.smaa.n_total, expected.smaa.n_total); assert.equal(r.smaa.n_match, expected.smaa.n_match - 1);
  assert.ok(r.smaa.mismatches.some(m => m.planted)); assert.equal(r.base_R.n_match, expected.base_R.n_match); });
