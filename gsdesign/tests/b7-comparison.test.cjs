// B7: the gsdesign engine against gsDesign and rpact over the pre-declared grid in validation/b7/prereg.json.
// The test RE-RUNS the whole pipeline (page engine -> R comparison) and asserts the exact "N of M" counts in
// validation/b7/expected-counts.json, so the numbers quoted in a paper are reproduced by `node --test`, not recalled.
// It also runs a planted-defect control: one page bound is shifted by 1e-3 (20x the tolerance) and the count for
// each comparator must drop by exactly one, proving the comparison can fail.
// Needs Rscript with gsDesign, rpact, jsonlite. B7_RLIB adds a library path; B7_REQUIRE_R=1 makes a missing R a failure.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const V = path.join(__dirname, '..', 'validation', 'b7');
const rscript = process.env.RSCRIPT || 'Rscript';
const have = spawnSync(rscript, ['-e', 'for(p in c("gsDesign","rpact","jsonlite")) if(!requireNamespace(p,quietly=TRUE)) quit(status=3)'],
  { env: { ...process.env, R_LIBS: process.env.B7_RLIB || process.env.R_LIBS || '' }, encoding: 'utf8' });
const rOk = have.status === 0;
if (!rOk && process.env.B7_REQUIRE_R === '1') throw new Error('B7_REQUIRE_R=1 but R/gsDesign/rpact is unavailable: ' + (have.stderr || have.error));
const t = rOk ? test : (n, f) => test(n, { skip: 'Rscript with gsDesign+rpact+jsonlite not available' }, f);

let memo = null;
function pipeline(extra = []) {
  if (!extra.length && memo) return memo;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b7gsd-'));
  const page = path.join(dir, 'page.json'), res = path.join(dir, 'result.json');
  let r = spawnSync(process.execPath, [path.join(V, 'run-page.cjs'), page], { encoding: 'utf8', maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, r.stderr);
  r = spawnSync(rscript, [path.join(V, 'compare.R'), page, res, ...extra], { encoding: 'utf8', maxBuffer: 1 << 28,
    env: { ...process.env, B7_RLIB: process.env.B7_RLIB || '' } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = { page: JSON.parse(fs.readFileSync(page, 'utf8')), result: JSON.parse(fs.readFileSync(res, 'utf8')) };
  if (!extra.length) memo = out;
  return out;
}
const expected = () => JSON.parse(fs.readFileSync(path.join(V, 'expected-counts.json'), 'utf8'));

t('the declared grid has the declared number of designs and every design is accounted for', { timeout: 600000 }, () => {
  const { page } = pipeline();
  const prereg = JSON.parse(fs.readFileSync(path.join(V, 'prereg.json'), 'utf8'));
  assert.equal(page.designs.length, prereg.expected_design_count);
  assert.equal(new Set(page.designs.map(d => d.id)).size, page.designs.length);
});

t('page vs gsDesign and vs rpact reproduce the committed N-of-M counts exactly', { timeout: 600000 }, () => {
  const { result } = pipeline(); const e = expected();
  for (const c of ['gsDesign', 'rpact']) {
    assert.equal(result[c].n_total, e[c].n_total, c + ' total');
    assert.equal(result[c].n_match, e[c].n_match, c + ' matched');
  }
});

t('planted defect: shifting one page bound by 1e-3 lowers each comparator count by exactly 1', { timeout: 600000 }, () => {
  // control on the first 6 designs only (one-sided, no futility: fast); same designs with and without the plant
  const base = pipeline(['--limit=6']).result, { result } = pipeline(['--limit=6', '--plant']);
  for (const c of ['gsDesign', 'rpact']) {
    assert.equal(result[c].n_total, base[c].n_total);
    assert.equal(result[c].n_match, base[c].n_match - 1, c + ' must detect the planted defect');
    assert.equal(result[c].mismatches.some(m => m.planted), true);
  }
});
