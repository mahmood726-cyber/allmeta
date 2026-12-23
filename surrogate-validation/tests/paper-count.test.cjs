// Rebuilt agreement count of the surrogate engine against R (see validate/paper-count/PREREG.md).
// Frozen counts: validate/paper-count/expected/counts.json. R was run once to make corpus.json and reference.json;
// regenerate and diff with validate/paper-count/run.sh.
const { test } = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const D = path.resolve(__dirname, '../validate/paper-count'), E = path.join(D, 'expected');
const { score } = require(path.join(D, 'score.cjs'));
const ref = JSON.parse(fs.readFileSync(path.join(E, 'reference.json'), 'utf8'));
const counts = JSON.parse(fs.readFileSync(path.join(E, 'counts.json'), 'utf8'));
function page(engine) {
  const out = path.join(require('node:os').tmpdir(), 'sv-page-' + process.pid + '-' + Math.random().toString(36).slice(2) + '.json');
  const args = [path.join(D, 'run_page.cjs'), path.join(E, 'corpus.json'), out]; if (engine) args.push(engine);
  cp.execFileSync(process.execPath, args, { stdio: 'pipe' });
  const o = JSON.parse(fs.readFileSync(out, 'utf8')); fs.unlinkSync(out); return o;
}
const tally = rows => ({ passed: rows.filter(r => r[1]).length, total: rows.length });
test('current engine: exactly the frozen "N of M"', () => {
  assert.equal(Object.keys(ref).length, 113);
  assert.deepEqual(tally(score(ref, page())), { passed: counts.passed, total: counts.total });
});
test('control: the engine before the degenerate-input fix (a2d8eef^) FAILS the harness, with the frozen count', () => {
  const t = tally(score(ref, page(path.join(D, counts.prefix_engine.file))));
  assert.ok(t.passed < t.total);
  assert.deepEqual(t, { passed: counts.prefix_engine.passed, total: counts.prefix_engine.total });
});
test('planted defects each turn a passing check into a failure', () => {
  const base = tally(score(ref, page()));
  // a plant is detected when the gate no longer reads exactly the baseline "N of N" (a missing configuration changes the row set)
  const failedAfter = rows => { const t = tally(rows); return t.passed === base.passed && t.total === base.total ? [] : [t]; };
  const clone = () => JSON.parse(JSON.stringify(page()));
  const ids = Object.keys(ref);
  let p = clone(); delete p[ids[3]]; assert.ok(failedAfter(score(ref, p)).length > 0, 'removed configuration');
  p = clone(); p[ids[5]].slope *= 1 + 1e-6; assert.ok(failedAfter(score(ref, p)).length > 0, 'slope changed by 1e-6 relative');
  p = clone(); const nd = ids.find(i => !ref[i].refuse && ref[i].adj_degenerate === false); p[nd].adj_degenerate = true;
  assert.ok(failedAfter(score(ref, p)).length > 0, 'non-degenerate relabelled degenerate');
});
