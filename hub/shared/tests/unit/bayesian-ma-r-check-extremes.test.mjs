// The R script of /bayesian-ma/ printed MISMATCH (77 of 86) for a correct page: estimates -2, 2, 0 with SE 0.05, half-normal(0.5)
// tau and N(0, 4^2) for the effect. bayesmeta's Bayes factor for tau = 0 underflows to 0 there (its log is -1588), and bayesmeta
// falls back to its default grid. Run in webR with bayesmeta's source from CRAN on 26 Dec 2026: 87 of 87 with this script, and
// 112 of 112 on the ordinary five-study example, at the fine grid and the unchanged tolerances.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../../../bayesian-ma/r-check.js', import.meta.url), 'utf8').replace(/\\"/g, '"');

test('a Bayes factor outside the range of R is not logged and compared', () => {
  assert.doesNotMatch(src, /log\((?:BF\[\[|bm\$marginal\.likelihood)/);
  assert.match(src, /if \(is\.finite\(x\) && x > 1e-300\) chkf\(what, log\(x\) \+ add, page/);
  for (const what of ['log BF for tau = 0', 'log BF for mu = 0', 'log marginal likelihood']) assert.ok(src.includes(`lchk("${what}"`), what);
});
test('the wider tolerance holds only after the fall-back to the default grid, and the script says so', () => {
  assert.match(src, /bm <- fitb\(list\(delta = 1e-4, epsilon = 1e-7\)\); bt <- 1"/);
  assert.match(src, /if \(inherits\(bm, "error"\)\) \{ bm <- fitb\(list\(\)\); bt <- 5; .*say\(/);
});
