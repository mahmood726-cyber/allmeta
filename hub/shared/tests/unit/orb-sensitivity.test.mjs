// w_D, the beta/gamma sensitivity table, and the paper's epilepsy example (Saracini & Held, Stat Med 2025;44:e70238).
// Independent base-R reference: validation/b12-orb-missing/gen_sensitivity.R.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const S = createRequire(import.meta.url)(path.join(root, 'shared/orb-selection.js'));
const json = f => JSON.parse(readFileSync(path.join(root, 'validation/b12-orb-missing', f), 'utf8'));
const ref = json('reference.json').data, sens = json('sensitivity-reference.json');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const arr = x => Array.isArray(x) ? x : [x];
const D = (beta, gamma) => ({ type: 'D', beta, gamma });
// Table 1, seizure freedom. Trials with no events in either arm carry no log RR; 0.5 added when one arm has none.
const FREE = [[4, 41, 2, 45], [10, 171, 2, 92], [7, 91, 1, 86], [2, 23, 0, 24]].map(([a, n, c, m]) => {
  const N = n + m; if (!a || !c) { a += 0.5; c += 0.5; n += 0.5; m += 0.5; }
  return { y: Math.log(a / n / (c / m)), se: Math.sqrt(1 / a - 1 / n + 1 / c - 1 / m), n: N };
});
const UN = [56, 181, 190, 209, 46, 103];
const y = FREE.map(r => r.y), s = FREE.map(r => r.se), su = S.imputeSE(s, FREE.map(r => r.n), UN);
const pub = (f, want, msg) => [f.mu, f.lo, f.hi].forEach((v, i) => near(Math.exp(v), want[i], 0.00501, `${msg} [${i}]`));
const input = (o = {}) => ({ reported: FREE, unreported: UN, benefit: 'positive', ...o });

test('epilepsy, seizure freedom: risk ratios printed in the paper (figure of the example), two decimals', () => {
  pub(S.fit({ y, s, su: [], selection: 'strict' }), [3.22, 1.27, 8.65], 'naive');
  pub(S.fit({ y, s, su, selection: 'strict' }), [2.07, 0.91, 4.24], 'wA');
  pub(S.fit({ y, s, su, selection: 'mild' }), [1.95, 0.84, 3.99], 'wB(3)');
  pub(S.fit({ y, s, su, selection: 'severe' }), [2.17, 0.96, 4.50], 'wC(3)');
});
test('epilepsy, w_D: the printed numbers belong to the opposite parameter label', () => {
  // The figure labels 2.14 as (gamma 7, beta 1.5) and 1.99 as (gamma 1.5, beta 7). Equation w_D gives the reverse.
  pub(S.fit({ y, s, su, selection: D(7, 1.5) }), [2.14, 0.94, 4.44], 'wD(beta 7, gamma 1.5)');
  const f = S.fit({ y, s, su, selection: D(1.5, 7) }); near(Math.exp(f.mu), 1.99, 0.00501, 'wD(beta 1.5, gamma 7)'); near(Math.exp(f.lo), 0.85, 0.00501, 'lower');
  near(Math.exp(f.hi), 4.10, 0.01, 'upper: 4.094 here and in the base-R check, 4.1 printed (a looser root search)');
});
test('epilepsy, 50% reduction: printed table does not give the printed result; 12 events in Zhang 2011 does', () => {
  const fit = (h, sel) => S.fit({ y: h.y, s: h.s, su: sel ? S.imputeSE(h.s, h.n, [103]) : [], selection: sel || 'strict' });
  const z = sens.half.zhang12, p = fit(sens.half.printed);
  near(Math.exp(p.mu), 2.886, 0.001, 'printed table'); assert.ok(Math.abs(Math.exp(p.mu) - 2.75) > 0.1);
  pub(fit(z), [2.75, 2.13, 3.87], 'naive'); pub(fit(z, 'strict'), [2.62, 2.06, 3.60], 'wA');
  pub(fit(z, 'mild'), [2.61, 2.05, 3.60], 'wB(3)'); pub(fit(z, 'severe'), [2.63, 2.06, 3.61], 'wC(3)');
});
test('w_D, and w_B and w_C away from 3, equal the independent base-R fits', () => {
  let count = 0;
  for (const r of sens.data) { const d = ref.find(x => x.name === r.name);
    for (const f of r.fits) { const g = S.fit({ y: d.y, s: d.s, su: arr(d.su), selection: { type: f.type, beta: f.beta, gamma: f.gamma } }), m = `${r.name} ${f.type} ${f.beta} ${f.gamma}`;
      near(g.logLik, f.ll, 1e-5, m); near(g.mu, f.mu, 5e-4, m); near(g.lo, f.lo, 5e-4, m); near(g.hi, f.hi, 5e-4, m); count++; } }
  assert.equal(count, 28);
});
test('identities: w_B(3) and w_C(3) equal the fixed rows; constant reporting changes nothing', () => {
  const eq = (a, b, m) => ['mu', 'lo', 'hi'].forEach(k => near(a[k], b[k], 2e-5, m + k));
  const f = sel => S.fit({ y, s, su, selection: sel }), naive = S.fit({ y, s, su: [], selection: 'strict' });
  eq(f({ type: 'B', beta: 3 }), f('mild'), 'B'); eq(f({ type: 'C', gamma: 3 }), f('severe'), 'C');
  eq(f({ type: 'D', beta: 3, gamma: 2, omega: 1 }), f('mild'), 'D omega 1');
  eq(f({ type: 'D', beta: 3, gamma: 3, omega: 0 }), f('severe'), 'D omega 0');
  // gamma 0 with a missing study far to the right: the flat weight beyond the table must be counted
  const far = { y: [4, 4.1, 3.9], s: [0.1, 0.1, 0.1] }; eq(S.fit({ ...far, su: [0.1], selection: D(0, 0) }), S.fit({ ...far, su: [], selection: 'strict' }), 'far');
  eq(f({ type: 'C', gamma: 0 }), naive, 'C gamma 0'); eq(f(D(0, 0)), naive, 'D 0 0');
});
test('very precise, very positive data: the weight far in the tail is still counted', () => {
  // 25 consistent studies keep tau small, so the one missing result sits near z = 19. Compared with direct quadrature.
  const k = 25, o = { y: Array.from({ length: k }, (_, i) => 2 + 0.05 * Math.sin(i)), s: Array(k).fill(0.1), su: [0.1], selection: { type: 'C', gamma: 0.05 } }, f = S.fit(o);
  const v = 0.01 + f.tau ** 2, sd = Math.sqrt(v), h = sd / 400; let q = 0, r = 0;
  o.y.forEach(u => { r -= 0.5 * (Math.log(2 * Math.PI * v) + (u - f.mu) ** 2 / v); });
  for (let x = f.mu - 12 * sd; x < f.mu + 12 * sd; x += h) { const p = S.logPhi(-x / 0.1), a = Math.log(0.05);
    q += h * Math.exp(-0.5 * (x - f.mu) ** 2 / v) / Math.sqrt(2 * Math.PI * v) * (p <= a ? Math.exp(0.05 * (p - a)) : 1); }
  assert.ok(f.tau < 0.1 && f.mu / 0.1 > 15, 'the case is really in the tail'); near(f.logLik, r + Math.log(q), 1e-3, 'tail');
});
test('sensitivity table: paper grid, refused cell explained, and where the conclusion changes', () => {
  const a = S.sensitivity(input());
  assert.deepEqual(a.B.map(r => r.beta), [0.5, 1, 1.5, 2, 2.5, 3]); // beta 0 would mean every result is reported
  assert.deepEqual(a.C.map(r => r.gamma), [0, 0.5, 1, 1.5, 2, 2.5, 3]);
  assert.equal(a.D.length, 16); assert.equal(a.paper.length, 2);
  const all = [...a.B, ...a.C, ...a.D, ...a.paper];
  assert.ok(all.every(r => [r.mu, r.lo, r.hi].every(Number.isFinite) && r.lo < r.mu && r.mu < r.hi));
  all.forEach(r => assert.equal(r.changed, (r.lo > 0 || r.hi < 0) !== a.naive.excludesNull));
  assert.ok(a.naive.excludesNull); assert.ok(a.B.every(r => r.changed)); assert.ok(!a.C[0].changed && a.C[6].changed);
  assert.deepEqual(S.tally(a), { tried: 26, changed: 22 });
  [1, 2, 3].forEach(c => near(a.D.find(r => r.beta === 0 && r.gamma === c).mu, a.C.find(r => r.gamma === c).mu, 1e-5, 'w_D at beta 0 repeats w_C'));
  // directions stated in the paper: smaller beta stricter, smaller gamma less strict
  for (let i = 1; i < a.B.length; i++) assert.ok(a.B[i].mu > a.B[i - 1].mu);
  for (let i = 1; i < a.C.length; i++) assert.ok(a.C[i].mu < a.C[i - 1].mu);
});
test('sensitivity: study order does not matter and a swapped direction mirrors', () => {
  const pick = a => [...a.B, ...a.D].map(r => r.mu), a = S.sensitivity(input());
  pick(S.sensitivity(input({ reported: [...FREE].reverse(), unreported: [...UN].reverse() }))).forEach((v, i) => near(v, pick(a)[i], 1e-6, 'order'));
  const m = S.sensitivity(input({ reported: FREE.map(r => ({ ...r, y: -r.y })), benefit: 'negative' }));
  pick(m).forEach((v, i) => near(-v, pick(a)[i], 1e-9, 'mirror')); near(m.B[0].lo, -a.B[0].hi, 1e-9, 'interval');
});
test('unusable assumptions are refused', () => {
  const f = sel => () => S.fit({ y, s, su, selection: sel });
  assert.throws(f({ type: 'B', beta: 0 }), /beta/); assert.throws(f(D(-1, 1)), /beta/); assert.throws(f(D(1, NaN)), /gamma/);
  assert.throws(f({ type: 'C' }), /gamma/); assert.throws(f({ type: 'D', beta: 1, gamma: 1, omega: 2 }), /omega/);
  assert.throws(f({ type: 'E' }), /unknown/); assert.throws(() => S.sensitivity(input({ unreported: [] })), /unreported/);
});
