// Truthcert1 (TruthCert-PairwisePro production page, app.min.js), p-curve: studies with a large z must not be dropped.
//
// Class: extreme inputs (a huge z whose p-value underflows). Found while checking Ahmadmeta's p-curve code against fault
// classes seen in publication-bias R packages. pCurveAnalysis() took p = 2 * (1 - pnorm(|z|)) from a normal CDF that
// is 1 to rounding from z = 8.3, so p came out 0, and the filter "p < .05 && p > 0" removed the study: five studies
// with z from 9 to 12 gave "Insufficient significant studies", and three strong studies beside three weak ones gave
// the verdict of the weak ones alone. Pairwiseai/app.js already takes the upper tail directly.
//
// Reference: exact arithmetic on counts (the right-skew test of this page is a binomial tail: studies with p < .02
// among the significant ones, chance 0.4 each) and the upper normal tail of shared/upper-tail.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const src = readFileSync(join(root, 'Truthcert1', 'app.min.js'), 'utf8');
function grab(name) {
  const i = src.indexOf('\nfunction ' + name + '('); assert.ok(i >= 0, name + ' not found');
  let depth = 0;
  for (let p = src.indexOf('{', i); p < src.length; p++) { if (src[p] === '{') depth++; else if (src[p] === '}' && --depth === 0) return src.slice(i, p + 1); }
  throw Error('unbalanced ' + name);
}
const ctx = vm.createContext({ Math, console });
vm.runInContext(readFileSync(join(root, 'shared', 'upper-tail.js'), 'utf8'), ctx);      // the page loads it before app.min.js
vm.runInContext('var AlmTail = this.AlmTail || globalThis.AlmTail;', ctx);
for (const n of ['pnorm', 'qnorm', 'binomialCoeff', 'binomialPMF', 'binomialCDF', 'pCurveAnalysis']) vm.runInContext(grab(n), ctx);
const run = (zs) => ctx.pCurveAnalysis(zs.map((z, i) => ({ yi: z, sei: 1, name: 'S' + (i + 1) })));

test('five studies with z from 9 to 12 are five significant studies, all below p = .01', () => {
  const r = run([9, 10, 12, 11, 9.5]);
  assert.equal(r.ok, true, r.message);
  assert.equal(r.n, 5); assert.equal(r.bins[0].count, 5);
  assert.ok(Math.abs(r.pRightSkew - Math.pow(0.4, 5)) < 1e-15, String(r.pRightSkew));        // all five below .02: 0.4^5 = 0.01024
  assert.equal(r.evidentialValue, 'PRESENT');
});

test('strong studies are counted beside weak ones: three at z of 9 to 12 and three just significant', () => {
  const r = run([9, 10, 12, 2.5, 2.6, 2.2]);
  assert.equal(r.n, 6);
  // p < .02 for z = 9, 10, 12, 2.5 (.0124) and 2.6 (.0093); z = 2.2 gives .0278: 5 of 6, P(X >= 5 | 6, 0.4) = 0.04096
  assert.ok(Math.abs(r.pRightSkew - (6 * Math.pow(0.4, 5) * 0.6 + Math.pow(0.4, 6))) < 1e-12, String(r.pRightSkew));
  assert.equal(r.evidentialValue, 'PRESENT');
  for (const s of r.significant) assert.ok(s.p > 0 && s.p < 0.05, String(s.p));
});

test('control: ordinary z values give the same counts and the same test (the old normal CDF was good to 1e-7 there)', () => {
  const r = run([3, 3.5, 2.1, 2.4, 2.0, 1.5, 0.3]);
  assert.equal(r.n, 5);                                                                    // 1.5 and 0.3 are not significant
  const want = [3, 3.5, 2.1, 2.4, 2.0].map((z) => 2 * ctx.AlmTail.pnormUpper(z));
  r.significant.forEach((s, i) => assert.ok(Math.abs(s.p - want[i]) < 1e-6));
  assert.ok(Math.abs(r.pRightSkew - 0.31744) < 1e-12);                                     // 3 of 5 below .02: P(X >= 3 | 5, 0.4)
});

test('the combined Z stays a number when a p is far below 1e-16', () => {
  const r = run([9, 10, 12, 2.5, 2.6, 2.2]);
  assert.ok(Number.isFinite(r.stoufferZ) && r.stoufferZ > 5, String(r.stoufferZ));
});
