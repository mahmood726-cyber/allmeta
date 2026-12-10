// [B4] transported-nma: unit-free entropy-balancing convergence. AlmTransportedNMA.weights()
// (shared/transported-nma-v1.js) stopped Newton when the weighted mean of Z = X - target was below 1e-10 in
// ABSOLUTE covariate units, and the page's R check (transported-nma/r-verify.js) copied that rule. Entropy-balancing
// weights do not depend on the covariate's unit (lambda scales by 1/c), but the stop rule does:
//  - covariate x1e-8 (e.g. a dose in mol where x1 is in nmol): Newton stopped while the weighted mean was still
//    4e-3 % off the target and reported converged: achieved age 71.996 instead of 72, ESS 3.59210 instead of
//    3.59051, transported effect 0.345513 instead of 0.345532 - a silently different answer;
//  - covariate x1e8: rounding in the gradient never reaches 1e-10, so the page refused a well-posed transport
//    ("Entropy balancing did not converge").
// Runs the shared engines in node:vm, as the page loads them.
//  (1) covariate and target x1e-8, x1e-4, x1, x1e4, x1e8: weights, ESS and every source/transported output are
//      unchanged and the achieved weighted mean equals the target (1e-9 relative);
//  (2) the weights and ESS match the R reference (tests/fixtures/b4-transported-nma-pm-reference.R, Newton run to a
//      gradient 1e-14 relative to the covariate spread) at every factor;
//  (3) the page's R script applies a relative stop rule too (the R it generates for x1e-8 balances exactly).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const ref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-transported-nma-pm-reference.json', root), 'utf8'));
const SCALES = [1e-8, 1e-4, 1, 1e4, 1e8];
const TOL = 1e-9;

function engines() {
  const ctx = { console };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['shared/ma-core.js', 'shared/multiplicative-nma.js', 'shared/transported-nma-v1.js'])
    vm.runInContext(readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
  return ctx;
}
const input = cs => ({
  rows: ref.rows.map((r, i) => ({ trtA: r.trtA, trtB: r.trtB, yi: r.yi, sei: r.sei, study: i, _label: r.study })),
  studies: ref.rows.map(r => ({ label: r.study, cov: { age: r.age * cs } })),
  treatments: ref.treatments, target: { age: ref.target.age * cs }, higherIsBetter: true
});
const run = cs => engines().AlmTransportedNMA.run(input(cs));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
function compare(bad, what, page, expected) {
  if (!(Number.isFinite(page) && rel(page, expected) <= TOL)) bad.push(`${what}: page ${page}, expected ${expected}`);
}

test('(1) weights, ESS and both NMAs do not depend on the covariate unit, x1e-8 to x1e8', () => {
  const r0 = run(1), bad = [];
  assert.equal(r0.ok, true, r0.error);
  for (const cs of SCALES) {
    const r = run(cs), w = `covariate x${cs}`;
    if (!r.ok) { bad.push(`${w} refused: ${r.error}`); continue; }
    compare(bad, `${w} achieved mean / c`, r.transport.achieved.age / cs, ref.target.age);
    compare(bad, `${w} ESS`, r.transport.ess, r0.transport.ess);
    r.transport.weights.forEach((x, i) => compare(bad, `${w} weight ${i + 1}`, x, r0.transport.weights[i]));
    for (const part of ['source', 'transported']) {
      compare(bad, `${w} ${part} tau2`, r[part].tau2, r0[part].tau2);
      for (const t of ref.treatments) {
        compare(bad, `${w} ${part} P-score ${t}`, r[part].pScore[t], r0[part].pScore[t]);
        if (t === ref.treatments[0]) continue;
        compare(bad, `${w} ${part} ${t} estimate`, r[part].effects[t].estimate, r0[part].effects[t].estimate);
        compare(bad, `${w} ${part} ${t} CI lower`, r[part].effects[t].ciLo, r0[part].effects[t].ciLo);
      }
    }
  }
  assert.equal(bad.length, 0, `${bad.length} quantities depend on the covariate unit:\n  ` + bad.join('\n  '));
});

test('(2) weights and ESS match the R reference at every covariate factor', () => {
  const bad = [];
  for (const cs of SCALES) {
    const r = engines().AlmTransportedNMA.weights(input(cs).studies, input(cs).target);
    if (!r.ok || !r.converged) { bad.push(`x${cs}: not converged (${r.error || 'converged = false'})`); continue; }
    compare(bad, `x${cs} ESS`, r.ess, ref.ess);
    r.weights.forEach((x, i) => compare(bad, `x${cs} weight ${i + 1}`, x, ref.weights[i]));
  }
  assert.equal(bad.length, 0, `${bad.length} differ from R:\n  ` + bad.join('\n  '));
});

test('(3) the page R script stops entropy balancing on a gradient relative to the covariate spread', () => {
  const require = createRequire(import.meta.url);
  const RV = require(new URL('transported-nma/r-verify.js', root).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  const inp = input(1e-8), res = run(1e-8);
  const script = RV.buildScript({ input: inp, result: res.ok ? res : run(1) });
  assert.equal((script.match(/sqrt\(sum\(g\^2\)\) < 1e-10\)/g) || []).length, 0, 'absolute 1e-10 gradient stop in the R script');
  assert.ok(/spread/.test(script), 'R script scales the gradient stop by the covariate spread');
});
