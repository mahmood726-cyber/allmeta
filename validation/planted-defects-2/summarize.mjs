// Rebuild the report from measured archives; reject unclassified survivors or unproved gap closures.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
const here = new URL('./', import.meta.url), root = new URL('../../', import.meta.url);
const json = p => JSON.parse(readFileSync(new URL(p, here), 'utf8'));
const manifest = json('mutants.json');
const comparison = json('results/comparison-multi-outcome-nma_everything-model.json');
const verification = json('results/final-verification.json');
const python = json('python-kills.json').kills;
const pythonVerification = json('results/python-verification.json');
assert.equal(verification.fail, 0);
const equivalent = {
  'multi-outcome-nma/M03': 'Changes the Jacobi rotation angle, but each step remains an orthogonal similarity transform and converges to the same eigensystem. All output fields on 72 archived networks and 70 seeded 2-to-8 dimensional correlation probes agree to 9.67e-14 (scaled); convergence flags agree. Numerical equivalence at 1e-6, not bit identity or a proof beyond the tested domain.',
  'multi-outcome-nma/M27': 'The local kArms value is never read: buildStudySigma receives rowIdx.length directly. Changing this unused local cannot affect an output. The differential battery has exactly zero differences.',
  'everything-model/M11': 'Changing -yBar to +yBar adds the same constant to all centred responses in a study. Its contribution is zero because the precision-weighted centred design columns sum to zero. All battery outputs agree within 3.11e-15 (scaled).',
  'everything-model/M16': 'Multiplying the score by -0.6 instead of -0.5 preserves its sign and zeros. Every caller uses only >0, <0 or <=0, never the magnitude. The finite numerical battery has exactly zero differences.'
};
const cosmetic = {
  'everything-model/M23': 'Initial outcome weights',
  'everything-model/M24': 'Initial bias-adjusted outcome mean',
  'everything-model/M25': 'Preliminary study-effect residual',
  'everything-model/M27': 'Preliminary posterior variance',
  'everything-model/M28': 'Preliminary between-study variance update'
};
const escape = s => String(s).replaceAll('|', '\\|').replaceAll('\n', ' ');
let text = '# Planted defects, batch 2: results\n\n';
text += 'Offline Node campaign; 30 curated single edits per page. Scope, paper mapping, reproducible commands and hardcode disclosure: [README](README.md). The four B4 pages and all existing tests are unchanged. The original Node campaign never mutated production files on disk; the Python recount temporarily planted the same edits and restored every source byte for byte.\n\n';
text += '| Page | Planted | Killed before, recorded Node tests | Killed after | Equivalent | Cosmetic | Tests added | Gaps closed in the Node tests | Also caught by older Python tests | Real gaps in all existing tests (offline scope below) |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|\n';
const totals = [0, 0, 0, 0, 0, 0, 0, 0, 0], details = [], summary = [];
const provedPython = new Set();
for (const [id, spec] of Object.entries(manifest.pages)) {
  const before = json(`results/${id}-before.json`), after = json(`results/${id}-after.json`);
  const pageEvidence = pythonVerification.pages.find(p => p.page === id);
  assert.ok(pageEvidence?.sourceRestoredByteForByte, `${id}: missing Python restoration evidence`);
  assert.deepEqual(pageEvidence.mutants.map(m => m.id), before.mutants.filter(m => !m.killed).map(m => m.id), `${id}: incomplete Python survivor coverage`);
  if (pageEvidence.mutants.length) assert.equal(pageEvidence.sourceNormalizedSha256, spec.sourceSha256);
  for (const baseline of [...pageEvidence.baselines, ...pageEvidence.restoredBaselines]) {
    assert.equal(baseline.exitCode, 0); assert.equal(baseline.failures.length, 0); assert.equal(baseline.skipped.length, 0);
    assert.equal(baseline.sourceBeforeSha256, pageEvidence.sourceRawSha256);
    assert.equal(baseline.sourceAfterSha256, pageEvidence.sourceRawSha256);
  }
  for (const mutant of pageEvidence.mutants) {
    assert.deepEqual(mutant.runs.map(r => r.selection), pageEvidence.selections, `${id}/${mutant.id}: missing Python selection`);
    assert.equal(mutant.runs.some(r => r.failures.length > 0), Boolean(python[`${id}/${mutant.id}`]), `${id}/${mutant.id}: Python kill list disagrees with executions`);
    for (const run of mutant.runs) {
      assert.equal(run.exitCode, run.failures.length ? 1 : 0); assert.equal(run.skipped.length, 0);
      assert.equal(run.plantedSha256, mutant.sha256);
      assert.equal(run.sourceBeforeSha256, pageEvidence.sourceRawSha256);
      assert.equal(run.sourceAfterSha256, pageEvidence.sourceRawSha256);
      assert.ok(run.nodeSourceLoads > 0 || run.sourceReadMethod, `${id}/${mutant.id}: source load unproved`);
    }
  }
  assert.equal(before.sourceSha256, spec.sourceSha256); assert.equal(after.sourceSha256, spec.sourceSha256);
  assert.equal(before.baseline.killed, false); assert.equal(after.baseline.killed, false);
  for (const [file, digest] of Object.entries(before.testHashes)) assert.equal(after.testHashes[file], digest, file);
  assert.equal(before.mutants.length, 30); assert.equal(after.mutants.length, 30);
  const newFile = new URL(`hub/shared/tests/unit/planted-defects-2-${id}.test.mjs`, root);
  const addedFiles = [...new Set([...(existsSync(newFile) ? [newFile.href] : []),
    ...(spec.addedTests || []).map(t => new URL(`hub/shared/tests/unit/${t}`, root).href)])];
  const testsAdded = addedFiles.reduce((n, f) => n + [...readFileSync(new URL(f), 'utf8').matchAll(/^test\(/gm)].length, 0);
  let eq = 0, cos = 0, gaps = 0, caughtByPython = 0;
  for (const old of before.mutants) {
    const now = after.mutants.find(m => m.id === old.id);
    assert.ok(now); assert.equal(now.from, old.from); assert.equal(now.to, old.to);
    if (old.killed) { assert.ok(now.killed, `${id}/${old.id}: lost a kill`); continue; }
    const key = id + '/' + old.id;
    let kind, reason;
    if (now.killed) {
      assert.ok(now.proof?.killed, `${key}: no added-only mutant failure`);
      assert.equal(after.addedBaseline.killed, false);
      kind = python[key] ? 'gap in the Node tests only' : 'a: real test gap (closed)'; gaps++;
      reason = (python[key] ? `Already caught by an older Python test, ${python[key]}. ` : '') + 'Original: added suite passes. Mutant: added suite fails: ' + now.proof.failures.join('; ');
    } else if (equivalent[key]) { kind = 'b: equivalent'; reason = equivalent[key]; eq++; }
    else if (cosmetic[key]) {
      kind = 'c: cosmetic diagnostics'; cos++;
      reason = cosmetic[key] + ' changes only n_iter and/or converged in the deterministic battery. The subsequent exact profile/score solution supplies the final statistical result; all other fields agree within 4e-16 (scaled). This classification is scoped to observed output behaviour, not a universal proof that an arbitrary failed preliminary fit is harmless.';
    } else throw new Error(`${key}: unclassified survivor`);
    if (python[key]) {
      assert.ok(now.killed, `${key}: Python kill would require reviewing the equivalent/cosmetic classification`);
      assert.ok(pageEvidence?.sourceRestoredByteForByte, `${key}: source restoration unproved`);
      assert.equal(pageEvidence.sourceNormalizedSha256, spec.sourceSha256);
      const run = pageEvidence.mutants.find(m => m.id === old.id)?.runs.find(r => r.failures.includes(python[key]));
      assert.ok(run, `${key}: no recorded Python failure`);
      for (const baselines of [pageEvidence.baselines, pageEvidence.restoredBaselines]) {
        const baseline = baselines.find(r => r.selection === run.selection);
        assert.ok(baseline, `${key}: missing original baseline`);
        assert.equal(baseline.exitCode, 0); assert.equal(baseline.failures.length, 0); assert.equal(baseline.skipped.length, 0);
        assert.equal(baseline.testSha256, run.testSha256);
      }
      assert.equal(run.exitCode, 1);
      assert.equal(run.sourceBeforeSha256, run.sourceAfterSha256);
      provedPython.add(key); caughtByPython++;
    }
    if (!now.killed) {
      const evidence = comparison[id].find(m => m.id === old.id);
      assert.equal(evidence.sourceSha256, spec.sourceSha256);
      assert.equal(evidence.material.length, 0);
      assert.ok(evidence.maxScaledDifference < 1e-6);
      assert.equal(evidence.diagnostics.length > 0, Boolean(cosmetic[key]));
    }
    details.push(`| ${id}/${old.id} | ${old.line} | \`${escape(old.from)}\` → \`${escape(old.to)}\` | ${kind} | ${escape(reason)} |`);
  }
  const realGaps = gaps - caughtByPython;
  const vals = [30, before.killed, after.killed, eq, cos, testsAdded, gaps, caughtByPython, realGaps];
  assert.equal(after.killed + eq + cos, 30);
  assert.equal(after.killed - before.killed, gaps);
  vals.forEach((v, i) => totals[i] += v);
  text += `| ${id} | ${vals.join(' | ')} |\n`;
  summary.push({ page: id, planted: 30, killedBefore: before.killed, killedAfter: after.killed, equivalent: eq, cosmetic: cos, testsAdded, gapsClosed: gaps, caughtByOlderPython: caughtByPython, killedBeforeCombined: before.killed + caughtByPython, realGaps });
}
assert.deepEqual([...provedPython].sort(), Object.keys(python).sort(), 'Every Python kill must be a proved initial Node gap');
text += `| **Total** | **${totals.join('** | **')}** |\n\n`;
text += `Combined accounting: **${totals[0]} planted; ${totals[1]} caught before by the recorded Node tests; ${totals[7]} additional defects caught by older Python tests; ${totals[8]} real gaps; ${totals[3]} equivalent; ${totals[4]} cosmetic**. Node plus Python therefore caught **${totals[1] + totals[7]}** before the additions. The published **${totals[6]} gaps closed** remains the historical Node-only figure; the repository-wide figure is **${totals[8]}** after this recount ([Python test IDs](python-kills.json)).\n\n`;
text += 'Real gaps counts distinct planted defects requiring additional coverage, not the number of new test cases: one Node case can kill several defects. The original Tests added count is retained. The all-existing-tests label is bounded by the offline discovery and browser exclusions below.\n\n';
text += '“Tests added” counts top-level Node test cases, not assertions or test files. Killed after is the total caught by existing plus added tests. Equivalent and cosmetic columns classify remaining survivors; neither is counted as killed. Counts describe this curated batch only and must not be added to historical experiments as independent coverage.\n\n';
text += '## Every initial survivor\n\nSource line numbers are tied to the LF-normalized source hashes in mutants.json and each result archive. The archives retain the full before/after source expression, selected tests, fingerprints, failure names and added-only proof.\n\n';
text += '| Page / mutant | Line | Edit | Classification | Evidence / reason |\n|---|---:|---|---|---|\n' + details.join('\n') + '\n\n';
text += '## Evidence and limits\n\n';
text += `Archived final direct Node verification on original sources: **${verification.pass}/${verification.tests} tests pass across ${verification.files} files**, ${verification.fail} failures, ${verification.skipped} skipped. Command and source hashes: [final-verification.json](results/final-verification.json); complete [TAP](results/final-tests.tap). Checkout: ${verification.commit}, Node ${verification.node}. This historical run was not rerun or overwritten by the counts-only repair.\n\n`;
text += `Python recount on ${pythonVerification.date}, checkout ${pythonVerification.commit}: all ${pythonVerification.initialSurvivors} initial Node survivors were checked, including the equivalent/cosmetic cases. ${pythonVerification.originalTests} original-source tests pass before planting and again after restoration; ${pythonVerification.mutantRuns} serial pytest invocations cover the mutants. PYTEST_DISABLE_PLUGIN_AUTOLOAD=1; no test files were edited. [Execution records and byte hashes](results/python-verification.json) retain passing baselines, failed test IDs, test fingerprints, source-load counts and restoration evidence.\n\n`;
text += '- Discovery: six engine-specific Python files use Node require; tests/test_achana2014_citation.py uses Path.read_text and git grep on the working tree; tests/test_real_data_calibration.py contributes its two BCG tests for cross-design/cross-network. Other matching Python files check catalogues, metadata, README text, other engines or static HTML without loading these shared engines; the discovery record explains exclusions.\n';
text += '- Not run under the no-network constraint: ' + pythonVerification.notRun.map(r => `\`${r.test}\` (${r.reason})`).join('; ') + '. These browser exclusions are not passes or kills.\n';
text += '- All four engines with initial survivors match their archived normalized source hashes. Cross-network has no initial survivors and its current engine differs from the archive after the dominant-weight arithmetic change; only current-source Python baselines were run there. Its historical Node counts are retained, not revalidated on the changed source. All six current engine files retain their original raw SHA-256 hashes.\n';
text += '- [Manifest](mutants.json): all 180 edits and frozen existing-test lists. [Raw results](results/): per-mutant before/after outcomes and passing original baselines. Scratch TAP logs retain complete failure diagnostics.\n';
text += '- NMI additions use analytic matrix, correlation, covariance, response-plane and independent subgroup examples, plus standard normal quantiles. Multi-outcome NMA additions use three identical-effect independent study inputs, reducing exactly to SE/sqrt(3). These are declared artificial unit fixtures, not study findings. No archived R reference was regenerated or changed.\n';
text += '- [Differential runner](compare-survivors.mjs) compares every output field and records numeric differences separately from diagnostics. Multi-outcome inputs: 72 unchanged archived networks plus 70 seeded matrix probes. Everything-model inputs: the unchanged historical battery-em.mjs (98 shared-variance fits and 34 outcome-specific fits). All numerical equivalence judgements use 1e-6 scaled tolerance; finite batteries are not universal proofs.\n';
text += '- Cross-network needed no new tests for these selected sites. Cross-design and multi-outcome NMA now also use analytic two-study dominant-weight fixtures, checking heterogeneity, pooled effects and confidence limits in both row orders. Existing tests have not been weakened or edited.\n';
text += '- One living-pool run was interrupted to enable early stopping after the first failing file; a subsequent aggregate baseline timed out under concurrent load. Neither published counts. The completed runner gives each test file 120 seconds and fails closed on timeout. Only complete successful page experiments enter this table.\n';
text += '- The first all-six verification after the arithmetic review timed out at 300 seconds under concurrent mutation load; it was not counted as a pass. The final verification was rerun after mutation work completed.\n';
text += '- This is an offline computing-code test campaign, not new browser E2E, full-page validation, a new R comparison, a release or an Overmind certification.\n\n';
text += '## Pages left for the next batch\n\nSee [NEXT_BATCH.md](NEXT_BATCH.md) for the remaining mapped pages/panels and sources, including nonnumeric pages that need a different mutation method. The next six numerical candidates are living-meta, grade-sof, gsdesign, tsa, HTA and pubbias-tests. No result is claimed for them here.\n';
writeFileSync(new URL('RESULTS.md', here), text);
writeFileSync(new URL('results/summary.json', here), JSON.stringify({ pages: summary, totals: { planted: totals[0], killedBefore: totals[1], killedAfter: totals[2], equivalent: totals[3], cosmetic: totals[4], testsAdded: totals[5], gapsClosed: totals[6], caughtByOlderPython: totals[7], killedBeforeCombined: totals[1] + totals[7], realGaps: totals[8] } }, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
