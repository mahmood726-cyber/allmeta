// RoBMA 5.0.0 register, class F5 (row 18 analogue: a probability estimated from draws printed as exactly 0 or 1).
// bayesian-nma, MCMC panel: P(best) and P(rank k) are counts of posterior draws divided by the draws kept, printed with
// toFixed(3). With well separated treatments every kept draw ranks them the same way, and the table reads
// "P(best) 1.000" / "0.000": N draws cannot resolve a probability below about 1/N, so these are bounds, not values.
// Even the built-in smoking example prints 0.000 (treatment A is best in 0 of 24,000 draws at the spec settings).
// Reference (closed form, no sampling): two-arm fixed-effect comparison of C against B from 185/200 v 100/200 events:
//   log OR = log(185 * 100 / (15 * 100)) = 2.512, se = sqrt(1/185 + 1/15 + 1/100 + 1/100) = 0.3035, z = 8.28,
//   P(B better than C) = pnorm(-8.28) = 6.3e-17: tiny, and not 0.
// Run: node --test hub/shared/tests/unit/robma-bench-c-fix-bayesian-nma-rank-prob-display.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const P = createRequire(import.meta.url)(path.join(ROOT, 'bayesian-nma/mcmc-panel.js'));
// The ranking-table rows as the panel writes them. On main the panel has no separate function for this: render()
// writes [treatment, fmt(sucra), fmt(pBest), fmt(meanRank, 2), ...probs.map(fmt)] with fmt(x, d) = x.toFixed(d ?? 3).
const f = (x, d) => x.toFixed(d === undefined ? 3 : d);
const rows = (rep) => (typeof P.rankCells === 'function' ? P.rankCells(rep)
  : rep.ranking.slice().sort((a, b) => b.sucra - a.sucra).map((r) => [r.treatment, f(r.sucra), f(r.pBest), f(r.meanRank, 2)].concat(r.probs.map((p) => f(p)))));

const SEPARATED = 's1, A, 2, 200\ns1, B, 100, 200\ns2, A, 3, 200\ns2, B, 110, 200\ns3, A, 1, 200\ns3, C, 180, 200\ns4, B, 100, 200\ns4, C, 185, 200';

test('rank probabilities of 0 of N and N of N draws are written as bounds, not 0.000 and 1.000', () => {
  const rep = P.analyse(SEPARATED, 'binom', { nChain: 2, nAdapt: 500, nIter: 2000, seed: 1, direction: 'high', linearModel: 'fixed' });
  assert.equal(rep.run.kept, 4000);
  const c = rep.ranking.find((r) => r.treatment === 'C'); assert.equal(c.pBest, 1);       // 4000 of 4000 draws
  const t = rows(rep);
  assert.deepEqual(t.map((r) => r[0]), ['C', 'B', 'A']);
  for (const r of t) for (const cell of r.slice(2, 3).concat(r.slice(4))) assert.doesNotMatch(cell, /^[01]\.000$/, `${r[0]}: ${r.join(' | ')}`);
  assert.deepEqual(t[0].slice(2, 3).concat(t[0].slice(4)), ['> 0.999', '> 0.999', '< 0.001', '< 0.001']);   // C: P(best), P(rank 1..3)
});

test('with few draws the bound is 1/N, not 0.001', () => {
  const rep = P.analyse(SEPARATED, 'binom', { nChain: 1, nAdapt: 200, nIter: 400, seed: 1, direction: 'high', linearModel: 'fixed' });
  assert.equal(rep.run.kept, 400);
  const top = rows(rep)[0];
  assert.equal(top[2], '> 0.997');                                     // 400 of 400 draws: 1 - 1/400 = 0.9975, written to 3 decimals outward
  assert.equal(top[5], '< 0.003');
});

test('probabilities that the draws do resolve keep 3 decimals (built-in smoking example, top row)', () => {
  const ex = P.EXAMPLES.smoking;
  const rep = P.analyse(ex.text, ex.kind, { nChain: 4, nAdapt: 2000, nIter: 6000, thin: 1, seed: 42, direction: ex.direction });
  const top = rep.ranking.slice().sort((a, b) => b.sucra - a.sucra)[0];
  assert.deepEqual(rows(rep)[0].slice(0, 3), [top.treatment, f(top.sucra), f(top.pBest)]);   // as hub/shared/tests/bayesian-nma-mcmc.spec.mjs expects
  const a = rows(rep).find((r) => r[0] === 'A');
  assert.equal(a[2], '< 0.001');                                       // A best in 0 of 24,000 draws: printed 0.000 on main
});
