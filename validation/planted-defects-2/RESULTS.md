# Planted defects, batch 2: results

Offline Node campaign; 30 curated single edits per page. Scope, paper mapping, reproducible commands and hardcode disclosure: [README](README.md). The four B4 pages and all existing tests are unchanged. Production files were never mutated on disk.

| Page | Planted | Killed before | Killed after | Equivalent | Cosmetic | Tests added |
|---|---:|---:|---:|---:|---:|---:|
| nmi | 30 | 18 | 30 | 0 | 0 | 7 |
| multi-outcome-nma | 30 | 26 | 28 | 2 | 0 | 2 |
| cross-network | 30 | 30 | 30 | 0 | 0 | 0 |
| living-rob-pool | 30 | 30 | 30 | 0 | 0 | 0 |
| everything-model | 30 | 23 | 23 | 2 | 5 | 0 |
| cross-design | 30 | 29 | 30 | 0 | 0 | 1 |
| **Total** | **180** | **156** | **171** | **4** | **5** | **10** |

“Tests added” counts top-level Node test cases, not assertions or test files. Killed after is the total caught by existing plus added tests. Equivalent and cosmetic columns classify remaining survivors; neither is counted as killed. Counts describe this curated batch only and must not be added to historical experiments as independent coverage.

## Every initial survivor

Source line numbers are tied to the LF-normalized source hashes in mutants.json and each result archive. The archives retain the full before/after source expression, selected tests, fingerprints, failure names and added-only proof.

| Page / mutant | Line | Edit | Classification | Evidence / reason |
|---|---:|---|---|---|
| nmi/M01 | 108 | `1 / M[i][i]` → `1 * M[i][i]` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 1 - PD2 NMI: exported inverse has the analytic 2x2 inverse, including a pivot swap |
| nmi/M03 | 145 | `n - 1` → `n + 1` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 2 - PD2 NMI: IPD Pearson matrix has unit diagonals and the hand-calculated correlation -1/2 |
| nmi/M06 | 178 | `8 * M` → `9 * M` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 3 - PD2 NMI: triangular covariance vector reconstructs all eight dimensions |
| nmi/M18 | 381 | `1 - x` → `1 + x` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 4 - PD2 NMI: raw subgroup summaries recover an independently constructed two-modifier response plane |
| nmi/M19 | 389 | `sg.level - xbar[ind]` → `sg.level + xbar[ind]` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 4 - PD2 NMI: raw subgroup summaries recover an independently constructed two-modifier response plane |
| nmi/M20 | 445 | `1 - alpha / 2` → `1 + alpha / 2` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 5 - PD2 NMI: confidence limits and z statistic follow analytic independent subgroup pooling at two alpha levels |
| nmi/M21 | 445 | `alpha / 2` → `alpha / 3` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 5 - PD2 NMI: confidence limits and z statistic follow analytic independent subgroup pooling at two alpha levels |
| nmi/M26 | 456 | `lo: est - z * se` → `lo: est + z * se` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 5 - PD2 NMI: confidence limits and z statistic follow analytic independent subgroup pooling at two alpha levels |
| nmi/M27 | 456 | `hi: est + z * se` → `hi: est - z * se` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 5 - PD2 NMI: confidence limits and z statistic follow analytic independent subgroup pooling at two alpha levels |
| nmi/M28 | 456 | `est / se` → `est * se` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 5 - PD2 NMI: confidence limits and z statistic follow analytic independent subgroup pooling at two alpha levels |
| nmi/M29 | 82 | `-2 * Math.log(p)` → `-3 * Math.log(p)` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 6 - PD2 NMI: fallback normal quantile handles the lower tail without ma-core |
| nmi/M30 | 84 | `Math.log(1 - p)` → `Math.log(1 + p)` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 7 - PD2 NMI: fallback normal quantile handles the upper tail without ma-core |
| multi-outcome-nma/M03 | 128 | `2 * M[p][q]` → `3 * M[p][q]` | b: equivalent | Changes the Jacobi rotation angle, but each step remains an orthogonal similarity transform and converges to the same eigensystem. All output fields on 72 archived networks and 70 seeded 2-to-8 dimensional correlation probes agree to 9.67e-14 (scaled); convergence flags agree. Numerical equivalence at 1e-6, not bit identity or a proof beyond the tested domain. |
| multi-outcome-nma/M27 | 529 | `rowIdx.length + 1` → `rowIdx.length + 2` | b: equivalent | The local kArms value is never read: buildStudySigma receives rowIdx.length directly. Changing this unused local cannot affect an output. The differential battery has exactly zero differences. |
| multi-outcome-nma/M29 | 260 | `Math.max(0, (Q - df) / denom)` → `denom > 1e-12 * w.reduce(function (sum, value) { return sum + value; }, 0) ? Math.max(0, (Q - df) / denom) : 0` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 1 - PD2 multi-outcome NMA: dominant-weight contrasts retain analytic heterogeneity and GLS uncertainty |
| multi-outcome-nma/M30 | 596 | `ci_hi: b + Z975 * se` → `ci_hi: b + Z975 / se` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 1 - PD2 multi-outcome NMA: both confidence limits use SE, not inverse SE, for each outcome |
| everything-model/M11 | 102 | `rowBias[idx[i]] - yBar` → `rowBias[idx[i]] + yBar` | b: equivalent | Changing -yBar to +yBar adds the same constant to all centred responses in a study. Its contribution is zero because the precision-weighted centred design columns sum to zero. All battery outputs agree within 3.11e-15 (scaled). |
| everything-model/M16 | 138 | `-0.5 *` → `-0.6 *` | b: equivalent | Multiplying the score by -0.6 instead of -0.5 preserves its sign and zeros. Every caller uses only >0, <0 or <=0, never the magnitude. The finite numerical battery has exactly zero differences. |
| everything-model/M23 | 238 | `1 / rows[i].vi` → `1 * rows[i].vi` | c: cosmetic diagnostics | Initial outcome weights changes only n_iter and/or converged in the deterministic battery. The subsequent exact profile/score solution supplies the final statistical result; all other fields agree within 4e-16 (scaled). This classification is scoped to observed output behaviour, not a universal proof that an arbitrary failed preliminary fit is harmless. |
| everything-model/M24 | 239 | `rows[i].yi - rowBias[i]` → `rows[i].yi + rowBias[i]` | c: cosmetic diagnostics | Initial bias-adjusted outcome mean changes only n_iter and/or converged in the deterministic battery. The subsequent exact profile/score solution supplies the final statistical result; all other fields agree within 4e-16 (scaled). This classification is scoped to observed output behaviour, not a universal proof that an arbitrary failed preliminary fit is harmless. |
| everything-model/M25 | 255 | `r2.yi - mu[oIdx[r2.outcome]]` → `r2.yi + mu[oIdx[r2.outcome]]` | c: cosmetic diagnostics | Preliminary study-effect residual changes only n_iter and/or converged in the deterministic battery. The subsequent exact profile/score solution supplies the final statistical result; all other fields agree within 4e-16 (scaled). This classification is scoped to observed output behaviour, not a universal proof that an arbitrary failed preliminary fit is harmless. |
| everything-model/M27 | 260 | `1 / denom` → `2 / denom` | c: cosmetic diagnostics | Preliminary posterior variance changes only n_iter and/or converged in the deterministic battery. The subsequent exact profile/score solution supplies the final statistical result; all other fields agree within 4e-16 (scaled). This classification is scoped to observed output behaviour, not a universal proof that an arbitrary failed preliminary fit is harmless. |
| everything-model/M28 | 266 | `sumD2 / studies.length` → `sumD2 * studies.length` | c: cosmetic diagnostics | Preliminary between-study variance update changes only n_iter and/or converged in the deterministic battery. The subsequent exact profile/score solution supplies the final statistical result; all other fields agree within 4e-16 (scaled). This classification is scoped to observed output behaviour, not a universal proof that an arbitrary failed preliminary fit is harmless. |
| cross-design/M07 | 129 | `before + suffix[i + 1]` → `sw - w[i]` | a: real test gap (closed) | Original: added suite passes. Mutant: added suite fails: not ok 1 - PD2 cross-design: dominant-weight power prior retains analytic two-study heterogeneity |

## Evidence and limits

Final direct verification on original sources: **341/341 tests pass across 47 files**, 0 failures, 0 skipped. Command and source hashes: [final-verification.json](results/final-verification.json); complete [TAP](results/final-tests.tap). Checkout: 732298ee7aabba742bb8432e23f4c731cb96afc8, Node v24.15.0.

- [Manifest](mutants.json): all 180 edits and frozen existing-test lists. [Raw results](results/): per-mutant before/after outcomes and passing original baselines. Scratch TAP logs retain complete failure diagnostics.
- NMI additions use analytic matrix, correlation, covariance, response-plane and independent subgroup examples, plus standard normal quantiles. Multi-outcome NMA additions use three identical-effect independent study inputs, reducing exactly to SE/sqrt(3). These are declared artificial unit fixtures, not study findings. No archived R reference was regenerated or changed.
- [Differential runner](compare-survivors.mjs) compares every output field and records numeric differences separately from diagnostics. Multi-outcome inputs: 72 unchanged archived networks plus 70 seeded matrix probes. Everything-model inputs: the unchanged historical battery-em.mjs (98 shared-variance fits and 34 outcome-specific fits). All numerical equivalence judgements use 1e-6 scaled tolerance; finite batteries are not universal proofs.
- Cross-network needed no new tests for these selected sites. Cross-design and multi-outcome NMA now also use analytic two-study dominant-weight fixtures, checking heterogeneity, pooled effects and confidence limits in both row orders. Existing tests have not been weakened or edited.
- One living-pool run was interrupted to enable early stopping after the first failing file; a subsequent aggregate baseline timed out under concurrent load. Neither published counts. The completed runner gives each test file 120 seconds and fails closed on timeout. Only complete successful page experiments enter this table.
- The first all-six verification after the arithmetic review timed out at 300 seconds under concurrent mutation load; it was not counted as a pass. The final verification was rerun after mutation work completed.
- This is an offline computing-code test campaign, not new browser E2E, full-page validation, a new R comparison, a release or an Overmind certification.

## Pages left for the next batch

See [NEXT_BATCH.md](NEXT_BATCH.md) for the remaining mapped pages/panels and sources, including nonnumeric pages that need a different mutation method. The next six numerical candidates are living-meta, grade-sof, gsdesign, tsa, HTA and pubbias-tests. No result is claimed for them here.
