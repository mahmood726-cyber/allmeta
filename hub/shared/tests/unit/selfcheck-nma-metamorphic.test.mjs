// Self-checks on the multi-arm network meta-analysis engine (shared/nma-multiarm-v1.js):
//  - shuffle the rows; write each contrast the other way round (t1<->t2, effect negated); change the
//    reference treatment (the contrast between two treatments must not move); negate every effect
//    (all effects flip, tau2 and Q unchanged);
//  - two ways: a network of two treatments is a pairwise meta-analysis, so the NMA effect, SE and tau2
//    must equal ma-core's inverse-variance pool (fixed effect, DL and REML), also with a three-arm study
//    left out; and the common-effect network estimates satisfy the loop (A-C = A-B + B-C) exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, rng, gauss, perm, pick, collector } from './_selfcheck.mjs';
globalThis.AlmMaCore = load('ma-core.js');
const N = load('nma-multiarm-v1.js'), M = globalThis.AlmMaCore;

// consistent random network: true effects vs A, two- and three-arm studies, multi-arm rows carry the full clique
function network(seed, nStudies, trts = ['A', 'B', 'C', 'D'], tau = 0.15) {
  const r = rng(seed * 13 + 1), eff = { A: 0 }; trts.slice(1).forEach((t) => { eff[t] = 0.6 * gauss(r); });
  const rows = [];
  for (let s = 0; s < nStudies; s++) {
    const m = r() < 0.25 && trts.length > 2 ? 3 : 2, arms = perm(trts.length, seed * 100 + s).slice(0, m).map((i) => trts[i]).sort(), id = 's' + s;
    const v = arms.map(() => 0.01 + 0.09 * r()), u = arms.map((t) => eff[t] + tau * gauss(r)), y = arms.map((_, i) => u[i] + Math.sqrt(v[i]) * gauss(r));
    for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) rows.push({ study: id, t1: arms[i], t2: arms[j], est: y[j] - y[i], se: Math.sqrt(v[i] + v[j]) });
  }
  return rows;
}
const connected = (rows) => { const seen = new Set([rows[0].t1]); let ch = true; while (ch) { ch = false; for (const r of rows) { if (seen.has(r.t1) !== seen.has(r.t2)) { seen.add(r.t1); seen.add(r.t2); ch = true; } } } return new Set(rows.flatMap((r) => [r.t1, r.t2])).size === seen.size; };
const eff = (f, a, b) => { const g = (t) => (t === f.refTreat ? 0 : f.d[f.nonref.indexOf(t)]); return g(b) - g(a); };

test('NMA: shuffle, direction swap, reference change and sign flip, common-effect and random-effects', () => {
  const c = collector(); let fits = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const rows = network(seed, 6 + (seed % 6)); if (!connected(rows)) continue;
    for (const o of [{ model: 'fe' }, { model: 're', method: 'DL' }, { model: 're', method: 'REML' }]) {
      const f = N.fit(rows, o); if (!f.ok) continue; fits++; const tag = `seed=${seed} ${o.model}/${o.method || ''}`, ts = f.treatments;
      const pairs = []; for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) pairs.push([ts[i], ts[j]]);
      const key = (g) => Object.fromEntries([['tau2', g.tau2], ['Q', g.Q], ...pairs.map(([a, b]) => [a + b, eff(g, a, b)])]), ks = ['tau2', 'Q', ...pairs.map(([a, b]) => a + b)];
      c.same(tag + ' shuffle', key(f), key(N.fit(pick(rows, perm(rows.length, seed)), o)), ks, 1e-6, 1e-9);
      c.same(tag + ' direction', key(f), key(N.fit(rows.map((r, i) => (i % 2 ? { ...r, t1: r.t2, t2: r.t1, est: -r.est } : r)), o)), ks, 1e-6, 1e-9);
      c.same(tag + ' reference', key(f), key(N.fit(rows, { ...o, ref: ts[ts.length - 1] })), ks, 1e-6, 1e-9);
      const fl = N.fit(rows.map((r) => ({ ...r, est: -r.est })), o), neg = key(f); pairs.forEach(([a, b]) => { neg[a + b] = -neg[a + b]; });
      c.same(tag + ' sign flip', neg, key(fl), ks, 1e-6, 1e-9);
      if (o.model === 'fe') for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) for (let l = j + 1; l < ts.length; l++)
        c.same(tag + ` loop ${ts[i]}${ts[j]}${ts[l]}`, { v: eff(f, ts[i], ts[l]) }, { v: eff(f, ts[i], ts[j]) + eff(f, ts[j], ts[l]) }, ['v'], 1e-9, 1e-12);
    }
  }
  assert.ok(fits >= 60, 'fits ' + fits);
  c.done(assert);
});

test('NMA with two treatments equals the pairwise pool (FE, DL, REML)', () => {
  const c = collector();
  for (let seed = 1; seed <= 40; seed++) {
    const r = rng(seed), k = 3 + (seed % 9), rows = [], yi = [], vi = [];
    for (let i = 0; i < k; i++) { const v = 0.01 + 0.1 * r(), y = 0.3 + (0.1 + 0.2 * (seed % 3)) * gauss(r) + Math.sqrt(v) * gauss(r); rows.push({ study: 's' + i, t1: 'A', t2: 'B', est: y, se: Math.sqrt(v) }); yi.push(y); vi.push(v); }
    for (const [o, m] of [[{ model: 'fe' }, 'FE'], [{ model: 're', method: 'DL' }, 'DL'], [{ model: 're', method: 'REML' }, 'REML']]) {
      const f = N.fit(rows, o), p = M.pool(yi, vi, { method: m }); if (!f.ok) { c.ok(`seed=${seed} ${m}`, false, f.error); continue; }
      c.same(`seed=${seed} ${m}`, { d: f.d[0], se: Math.sqrt(f.cov[0][0]), tau2: f.tau2 }, { d: p.mu, se: p.se, tau2: p.tau2 }, ['d', 'se', 'tau2'], 1e-6, 1e-9);
    }
  }
  c.done(assert);
});
