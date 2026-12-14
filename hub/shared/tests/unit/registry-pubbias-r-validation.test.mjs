// registry-pubbias against R (archived reference: registry-pubbias-r-validation.R -> .json).
// Published-only and registry-complete pools = metafor::rma(method = "PM"); Egger = regtest(model =
// "lm", predictor = "sei"); classification rebuilt in R from those numbers. 41 cases (page example +
// 40 random sets on three scales, 0-4 ghost trials).
//
// Fault found on main b7df9fca (fail-first below): input lines the parser could not read were
// dropped without a word, and a number with trailing text was read as the number.
//  - "STEP-1, 52 wk, -12.4, 0.3" (a comma inside the label) lost the trial: the effect column
//    held "52 wk". With a ghost line this can flip the read from measured-bias to no-bias.
//  - "-10.5, 0.7x" or "-10.5 (CI), 0.7" was read as -10.5 / 0.7 via parseFloat.
//  The page now lists every skipped line with its reason under the result; numbers must be
//  plain numbers. What is pooled for well-formed input is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
require('../../../../shared/ma-core.js');
require('../../../../shared/egger.js');
const M = require('../../../../shared/registry-pubbias-v1.js');
const REF = JSON.parse(readFileSync(new URL('./registry-pubbias-r-validation.json', import.meta.url), 'utf8'));
const rows = a => a.map(([est, se]) => ({ est, se }));
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} vs R ${b}`);

test('registry-pubbias: pools, shift, Egger and classification match R (41 cases)', () => {
  for (const c of REF.cases) {
    const r = M.assess({ published: rows(c.published), ghosts: rows(c.ghosts) });
    assert.ok(r.ok, c.name);
    for (const k of ['mu', 'se', 'tau2']) { close(r.published[k], c.pub[k], `${c.name} published ${k}`); close(r.complete[k], c.complete[k], `${c.name} complete ${k}`); }
    close(r.measuredShift, c.shift, `${c.name} shift`);
    if (c.egger.p === null) assert.equal(r.egger, null, c.name);
    else { close(r.egger.p, c.egger.p, `${c.name} Egger p`); close(r.egger.intercept, c.egger.intercept, `${c.name} Egger intercept`); }
    assert.equal(r.classification, c.classification, c.name);
  }
});

function page(pub, ghost) {
  const p = loadPage('registry-pubbias/index.html', { shared: ['shared/ma-core.js', 'shared/egger.js', 'shared/registry-pubbias-v1.js'] });
  p.el('f-pub').value = pub; p.el('f-ghost').value = ghost;
  p.fire('btn-run');
  return { p, out: text(p.el('result').innerHTML), last: p.ctx.__lastRPB };
}

test('registry-pubbias: the page example reproduces R', () => {
  const p = loadPage('registry-pubbias/index.html', { shared: ['shared/ma-core.js', 'shared/egger.js', 'shared/registry-pubbias-v1.js'] });
  p.fire('btn-example');
  const ref = REF.cases.find(c => c.name === 'page-example');
  close(p.ctx.__lastRPB.published.mu, ref.pub.mu, 'published mu');
  close(p.ctx.__lastRPB.complete.mu, ref.complete.mu, 'complete mu');
  assert.equal(p.ctx.__lastRPB.classification, ref.classification);
});

test('registry-pubbias: a line whose label holds a comma is reported, not silently dropped', () => {
  const { out, last } = page('STEP-1, 52 wk, -12.4, 0.3\nSTEP-3, -11.5, 0.35\nSTEP-4, -13.0, 0.4', '');
  assert.equal(last.published.k, 2);
  assert.match(out, /Skipped published line 1 \("STEP-1, 52 wk, -12\.4, 0\.3"\)/);
});

test('registry-pubbias: a number with trailing text is not read as the number', () => {
  const { out, last } = page('A, -12.4, 0.3\nB, -11.5, 0.35\nC, -13.0, 0.4', 'G, -10.5, 0.7x');
  assert.equal(last.hasGhostData, false);
  assert.match(out, /Skipped ghost line 1 \("G, -10\.5, 0\.7x"\): SE "0\.7x" is not a number/);
});
