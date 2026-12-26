// Outcome-reporting-bias selection likelihood, checked against an independent base-R implementation and
// metasens::orbbound (validation/b12-orb-missing/gen_reference.R).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const S = createRequire(import.meta.url)(path.join(root, 'shared/orb-selection.js'));
const ref = JSON.parse(readFileSync(path.join(root, 'validation/b12-orb-missing/reference.json'), 'utf8'));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const arr = x => Array.isArray(x) ? x : [x];

test('imputed standard errors use the known sample sizes', () => {
  for (const d of ref.data) S.imputeSE(d.s, d.n, arr(d.un)).forEach((x, i) => near(x, arr(d.su)[i], 1e-7, d.name));
});
test('naive and four selection models equal the R fits (estimate, tau, profile interval)', () => {
  assert.equal(ref.data.length, 9);
  for (const d of ref.data) for (const [name, r] of [['naive', d.naive], ...Object.entries(d.fits)]) {
    const f = S.fit({ y: d.y, s: d.s, su: name === 'naive' ? [] : arr(d.su), selection: name === 'naive' ? 'strict' : name });
    near(f.logLik, r.ll, 1e-5, `${d.name} ${name} logLik`);
    near(f.mu, r.mu, 2e-4, `${d.name} ${name} mu`); near(f.lo, r.lo, 2e-4, `${d.name} ${name} lo`); near(f.hi, r.hi, 2e-4, `${d.name} ${name} hi`);
  }
});
test('bound equals metasens::orbbound with the suspected studies missing on the left', () => {
  for (const d of ref.data) {
    const b = S.bound({ y: d.y, s: d.s, kSuspect: arr(d.un).length });
    near(b.mu, d.bound.mu, 1e-4, d.name); near(b.lo, d.bound.lo, 1e-4, d.name); near(b.hi, d.bound.hi, 1e-4, d.name);
  }
});
test('direction: a harmful-is-positive outcome mirrors exactly', () => {
  const d = ref.data[1], a = S.analyse({ reported: d.y.map((y, i) => ({ y, se: d.s[i], n: d.n[i] })), unreported: arr(d.un), benefit: 'positive' });
  const b = S.analyse({ reported: d.y.map((y, i) => ({ y: -y, se: d.s[i], n: d.n[i] })), unreported: arr(d.un), benefit: 'negative' });
  a.rows.forEach((r, i) => { near(r.mu, -b.rows[i].mu, 1e-9, r.key); near(r.lo, -b.rows[i].hi, 1e-9, r.key); });
});
test('adjustment moves toward no benefit, and more unreported participants move it further', () => {
  const d = ref.data[0], rep = d.y.map((y, i) => ({ y, se: d.s[i], n: d.n[i] }));
  const mu = u => S.analyse({ reported: rep, unreported: u, benefit: 'positive' }).rows.find(r => r.key === 'strict').mu;
  const naive = S.analyse({ reported: rep, unreported: [100], benefit: 'positive' }).rows[0].mu;
  assert.ok(mu([100]) < naive); assert.ok(mu([1000]) < mu([100]));
});
test('bad input is refused', () => {
  const ok = { reported: [{ y: 0.1, se: 0.1, n: 50 }, { y: 0.2, se: 0.1, n: 50 }], unreported: [40], benefit: 'positive' };
  assert.throws(() => S.analyse({ ...ok, reported: ok.reported.slice(1) }), /two/);
  assert.throws(() => S.analyse({ ...ok, unreported: [] }), /unreported/);
  assert.throws(() => S.analyse({ ...ok, unreported: [0] }), /sample size/);
  assert.throws(() => S.analyse({ ...ok, reported: [{ y: 0.1, se: 0, n: 50 }, ok.reported[1]] }), /standard error/);
  assert.throws(() => S.analyse({ ...ok, benefit: 'x' }), /direction/);
});
test('R script is self-contained and free of placeholders', () => {
  const s = S.rScript({ reported: [{ y: 0.1, se: 0.1, n: 50 }, { y: 0.2, se: 0.1, n: 50 }], unreported: [40], benefit: 'positive' });
  assert.match(s, /optimize/); assert.doesNotMatch(s, /undefined|NaN|null/);
});
