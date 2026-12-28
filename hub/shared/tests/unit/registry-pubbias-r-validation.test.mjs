// registry-pubbias against R (archived reference: registry-pubbias-r-validation.R -> .json).
// Published-only and registry-complete pools = metafor::rma(method = "PM"); Egger = regtest(model =
// "lm", predictor = "sei"); classification rebuilt in R from those numbers. Page example +
// 40 random sets on three scales, 0-4 ghost trials, plus synthetic threshold regressions.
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
import { spawnSync } from 'node:child_process';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
require('../../../../shared/ma-core.js');
require('../../../../shared/egger.js');
const M = require('../../../../shared/registry-pubbias-v1.js');
const REF = JSON.parse(readFileSync(new URL('./registry-pubbias-r-validation.json', import.meta.url), 'utf8'));
const rows = a => a.map(([est, se]) => ({ est, se }));
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} vs R ${b}`);

test(`registry-pubbias: pools, shift, Egger and classification match R (${REF.cases.length} cases)`, () => {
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

// Synthetic inputs deliberately straddle the page's rounded 1.96 threshold.
const boundaries = [
  ['threshold-positive', 4.1577454469700283, 'no-bias'],
  ['threshold-negative', -4.1577454469700283, 'no-bias'],
  ['measured-positive', 4.2, 'measured-bias'],
  ['measured-negative', -4.2, 'measured-bias'],
];

test('registry-pubbias: native R agrees at both sides of the 1.96 threshold', {
  skip: process.env.RSCRIPT ? false : 'set RSCRIPT to run the metafor oracle',
}, () => {
  const source = readFileSync(new URL('./registry-pubbias-r-validation.R', import.meta.url), 'utf8');
  const calls = boundaries.map(([name, effect]) => `case("${name}", c(0,0), c(1,1), c(${effect}), c(1))`);
  const input = `invisible(capture.output({\n${source}\n}))\ncat('[', paste(c(${calls.join(',')}), collapse=','), ']')`;
  const run = spawnSync(process.env.RSCRIPT, ['--vanilla', '-'], { input, encoding: 'utf8', timeout: 30000 });
  assert.equal(run.status, 0, run.error?.message || run.stderr);
  const cases = JSON.parse(run.stdout);
  for (const [i, c] of cases.entries()) {
    const r = M.assess({ published: rows(c.published), ghosts: rows(c.ghosts) });
    close(r.measuredShift, c.shift, c.name);
    assert.equal(c.classification, boundaries[i][2], `R ${c.name}`);
    assert.equal(r.classification, c.classification, c.name);
  }
});

test('registry-pubbias: archive covers the threshold and measured-bias in both directions', () => {
  for (const [name, effect, classification] of boundaries) {
    const c = REF.cases.find(c => c.name === name);
    assert.ok(c, `missing ${name}`);
    assert.deepEqual(c.published, [[0, 1], [0, 1]]);
    assert.deepEqual(c.ghosts, [[effect, 1]]);
    assert.equal(c.classification, classification, name);
  }
});

test('registry-pubbias: documented agreement bound uses scaled absolute, not relative, difference', () => {
  let scaled = 0, relative = 0;
  for (const c of REF.cases) {
    const r = M.assess({ published: rows(c.published), ghosts: rows(c.ghosts) });
    const pairs = ['mu', 'se', 'tau2'].flatMap(k => [[r.published[k], c.pub[k]], [r.complete[k], c.complete[k]]]);
    pairs.push([r.measuredShift, c.shift]);
    if (c.egger.p !== null) pairs.push([r.egger.p, c.egger.p], [r.egger.intercept, c.egger.intercept]);
    for (const [actual, reference] of pairs) {
      const difference = Math.abs(actual - reference);
      scaled = Math.max(scaled, difference / Math.max(1, Math.abs(reference)));
      if (reference !== 0) relative = Math.max(relative, difference / Math.abs(reference));
    }
  }
  const html = readFileSync(new URL('../../../../registry-pubbias/index.html', import.meta.url), 'utf8');
  const claim = html.match(/largest scaled absolute difference is below <code>([\de.+-]+)<\/code>/);
  assert.ok(claim, 'document the bound as scaled absolute difference');
  assert.ok(html.includes('|JS - R| / max(1, |R|)'), 'document the denominator floor');
  const bound = Number(claim[1]);
  assert.ok(bound > 0 && bound <= 5e-14);
  assert.ok(scaled < bound, `scaled absolute difference ${scaled} exceeds ${bound}`);
  assert.ok(relative > bound, `relative difference ${relative} must not be described by this bound`);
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
  assert.equal(last, null);
  assert.match(out, /Input refused, nothing was computed/);
  assert.match(out, /Skipped published line 1 \("STEP-1, 52 wk, -12\.4, 0\.3"\)/);
});

test('registry-pubbias: a number with trailing text is not read as the number', () => {
  const { out, last } = page('A, -12.4, 0.3\nB, -11.5, 0.35\nC, -13.0, 0.4', 'G, -10.5, 0.7x');
  assert.equal(last, null);
  assert.match(out, /Input refused, nothing was computed/);
  assert.match(out, /Skipped ghost line 1 \("G, -10\.5, 0\.7x"\): SE "0\.7x" is not a number/);
});
