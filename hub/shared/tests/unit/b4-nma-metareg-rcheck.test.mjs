// [B4] C15, part 2: the nma-meta-reg page's R self-check (nma-meta-reg/rcheck.js, "Download R script" and "Verify in
// R") compared every displayed number with an ABSOLUTE tolerance (1e-9 for FE; 5e-5 / 5e-4 for REML/ML). Below unit
// scale that is vacuous: with effects x 1e-6 every SE is ~1e-7, so a page SE 7% wrong (the C15 symptom) still
// printed "MATCH n/n". The check is now relative to |R|, floored at the quantity's own unit and capped at the former
// absolute tolerance (as nma-inconsistency's check after PR #809): |page - R| <= tol * min(max(|R|, unit), 1).
//
// Mutation test: a planted 7% error in a slope SE (and a planted 70% error in tau2) must give MISMATCH at small
// scales where R still fits and where the former absolute rule printed MATCH; the unplanted scripts must give MATCH,
// and the ordinary-scale scripts must still give MATCH (and still catch planted errors).
// Native R is opt-in, as in the other b4 R tests: set RSCRIPT=<path to Rscript> (needs netmeta).
// B4_NMR_RCHECK may name another rcheck.js (absolute path), e.g. origin/main's, to show the failure there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = new URL('../../../../', import.meta.url);
const require = createRequire(import.meta.url);
const NMR = require(fileURLToPath(new URL('shared/nma-meta-regression.js', root)));
const RC = require(process.env.B4_NMR_RCHECK || fileURLToPath(new URL('nma-meta-reg/rcheck.js', root)));
const ref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-nma-metareg-scale-reference.json', root), 'utf8'));
const D = ref.data, TRT = ['A', 'B', 'C'];
const RSCRIPT = process.env.RSCRIPT;
const RSKIP = RSCRIPT ? false : 'set RSCRIPT=<path to Rscript> to run the exported script in R';

function state(ce, method, plant) {
  const rows = D.yi.map((yi, i) => ({ studyId: D.study[i], trtA: D.trtA[i], trtB: D.trtB[i], yi: yi * ce, sei: D.sei[i] * ce, covariate: D.x[i] }));
  const page = JSON.parse(JSON.stringify(NMR.fit(rows, TRT, { method })));
  if (plant) plant(page);
  return { rows, treatments: TRT, method, page };
}
function runR(script) {
  const r = spawnSync(RSCRIPT, ['--vanilla', '-'], { input: script, encoding: 'utf8', timeout: 300000 });
  const line = (r.stdout || '').split(/\r?\n/).filter(l => /^(MATCH|MISMATCH) /.test(l)).pop();
  assert.ok(line, 'R printed no verdict:\n' + r.stdout + r.stderr);
  return line;
}
const seC = p => { p.gamma.C.se *= 1.07; };
const tau = p => { p.tau2 *= 1.7; };

test('every non-count comparison in the script carries a unit and the relative, capped rule', () => {
  for (const method of ['FE', 'REML']) {
    const s = RC.buildScript(state(1e-6, method));
    assert.match(s, /abs_diff <= \.chk\$tol \* pmin\(pmax\(/, 'relative rule capped at 1');
    const chks = s.split('\n').filter(l => /^\s*chk\("/.test(l));
    for (const l of chks) {
      if (/, 0\)$/.test(l)) continue;                       // exact counts (tol 0)
      if (/^\s*chk\("QE",/.test(l)) continue;                 // unit-free statistic: unit 1 (default)
      assert.match(l, /, (us|ug|ux|us\^2)\)$/, 'unit given: ' + l);
    }
  }
});

// Scales where R itself still fits correctly (netmeta 3.6.1): FE (closed form) down to x 1e-6 (at x 1e-7 and below
// netmeta stops: "system is computationally singular", and the script honestly prints "R did not complete");
// REML at x 1e-2 and x 1e-3 (at x 1e-6 netmetareg's own REML returns tau2 = 0, R's copy of the C15 defect).
for (const ce of [1e-5, 1e-6]) {
  test(`FE, effects x ${ce}: unplanted script MATCHes; planted slope SE x 1.07 MISMATCHes`, { skip: RSKIP }, () => {
    assert.match(runR(RC.buildScript(state(ce, 'FE'))), /^MATCH /);
    assert.match(runR(RC.buildScript(state(ce, 'FE', seC))), /^MISMATCH /);
  });
}
for (const ce of [1e-2, 1e-3]) {
  test(`REML, effects x ${ce}: unplanted script MATCHes; planted tau2 x 1.7 (the C15 size) and slope SE x 1.07 MISMATCH`, { skip: RSKIP }, () => {
    assert.match(runR(RC.buildScript(state(ce, 'REML'))), /^MATCH /);
    assert.match(runR(RC.buildScript(state(ce, 'REML', tau))), /^MISMATCH /);
    assert.match(runR(RC.buildScript(state(ce, 'REML', seC))), /^MISMATCH /);
  });
}
test('FE, effects x 1e-8: R (netmeta) cannot fit, and the script does not claim a match', { skip: RSKIP }, () => {
  assert.match(runR(RC.buildScript(state(1e-8, 'FE'))), /^MISMATCH 0\/0 \(R did not complete the check\)/);
});
test('ordinary scale: unplanted FE, REML and ML scripts still MATCH; planted errors still MISMATCH', { skip: RSKIP }, () => {
  for (const method of ['FE', 'REML', 'ML']) assert.match(runR(RC.buildScript(state(1, method))), /^MATCH /, method);
  assert.match(runR(RC.buildScript(state(1, 'FE', p => { p.gamma.C.se *= 1.001; }))), /^MISMATCH /);
  assert.match(runR(RC.buildScript(state(1, 'REML', p => { p.gamma.C.estimate += 1e-3; }))), /^MISMATCH /);
});
