// Path-based inconsistency (Tahmasebi et al., Stat Med 2026, doi:10.1002/sim.70752) for the nma-inconsistency page.
// The definition, computed here by brute force over all paths, is the reference; the module must not need the path list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { harness } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';
const require = createRequire(import.meta.url);
const P = require('../../../../nma-inconsistency/path-inconsistency.js');
const { c: page } = harness();
const E = { fitNMA: page.fitNMA, chiSqSF: page.chiSqSF };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const row = (A, B, te, se, study) => ({ A, B, te, se, study });
const net = (list) => list.map(([A, B, te, se], i) => row(A, B, te, se, 's' + i));
const find = (out, a, b) => out.comparisons.find((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a));

// Section 3 of the paper: four treatments, every direct estimate with variance 0.3^2.
const TOY = net([['1', '3', 2, 0.3], ['1', '2', 0.5, 0.3], ['2', '3', 0.5, 0.3], ['1', '4', 1.5, 0.3], ['4', '3', 1.5, 0.3]]);

// Senn 2013 diabetes network as shipped with netmeta (one three-arm study).
const SENN = (() => {
  const c = JSON.parse(readFileSync(new URL('../../../../nma-inconsistency/validate/netimpact-reference.json', import.meta.url), 'utf8')).cases.find((x) => /senn/i.test(x.id)).input;
  return c.studlab.map((s, i) => row(c.treat1[i], c.treat2[i], c.TE[i], c.seTE[i], s));
})();

function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
// The definition: directed flow network of a:b, all its paths, an independent subset, Q = d' (B V B')^-1 d.
function brute(rows, tau2, a, b) {
  const f = page.fitNMA(rows, undefined, tau2), th = (t) => (f.idx[t] > 0 ? f.beta[f.idx[t] - 1] : 0);
  const cov = (i, j) => (f.idx[i] > 0 && f.idx[j] > 0 ? f.cov[f.idx[i] - 1][f.idx[j] - 1] : 0);
  const edges = new Map();
  for (const r of rows) {
    const [x, y, s] = r.A < r.B ? [r.A, r.B, 1] : [r.B, r.A, -1], k = x + '|' + y, w = 1 / (r.se ** 2 + tau2);
    const e = edges.get(k) || { x, y, w: 0, wy: 0 }; e.w += w; e.wy += w * s * r.te; edges.set(k, e);
  }
  const E1 = [...edges.values()].map((e) => ({ ...e, d: e.wy / e.w, flow: e.w * (cov(e.x, a) - cov(e.x, b) - cov(e.y, a) + cov(e.y, b)) })).filter((e) => Math.abs(e.flow) > 1e-9);
  const paths = [];
  const walk = (at, vec) => { if (at === b) { paths.push(vec); return; } E1.forEach((e, i) => { const s = e.flow > 0 ? 1 : -1; const [from, to] = s > 0 ? [e.x, e.y] : [e.y, e.x]; if (from === at) walk(to, vec.map((v, j) => (j === i ? s : v))); }); };
  walk(a, E1.map(() => 0));
  const keep = [], basis = [];
  for (const p of paths) {
    let v = p.slice(); for (const q of basis) { const piv = q.findIndex((x) => Math.abs(x) > 1e-9); const m = v[piv] / q[piv]; v = v.map((x, i) => x - m * q[i]); }
    if (v.some((x) => Math.abs(x) > 1e-9)) { basis.push(v); keep.push(p); }
  }
  const nma = th(a) - th(b), d = keep.map((p) => p.reduce((s, x, i) => s + x * E1[i].d, 0) - nma);
  const S = keep.map((p) => keep.map((q) => p.reduce((s, x, i) => s + x * q[i] / E1[i].w, 0)));
  return { Q: d.reduce((s, x, i) => s + x * solve(S, d)[i], 0), df: keep.length - 1, paths: paths.length };
}
let seed = 20261223;
const u = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const randomNet = (n, extra) => {
  const T = Array.from({ length: n }, (_, i) => 't' + i), rows = [];
  for (let i = 1; i < n; i++) rows.push([T[Math.floor(u() * i)], T[i]]);
  while (rows.length < n - 1 + extra) { const a = Math.floor(u() * n), b = Math.floor(u() * n); if (a !== b) rows.push([T[a], T[b]]); }
  return net(rows.map(([a, b]) => [a, b, 2 * u() - 1, 0.1 + 0.4 * u()]));
};

test('worked example of the paper: published p-values', () => {
  const out = P.analyse(E, TOY, 0), c13 = find(out, '1', '3'), c23 = find(out, '2', '3');
  // The paper cuts its p-values off instead of rounding them: it prints 0.003 here for exp(-50/9) = 0.00387, and 0.0008
  // for the loop p-value 0.00086. The exact values are pinned, and the printed ones are compared after the same cut.
  near(c13.Q, 100 / 9, 1e-9, 'Q of 1:3'); near(c13.p, Math.exp(-50 / 9), 1e-9, 'p of 1:3');
  const cut = (p) => Math.floor(p * 1000) / 1000;
  assert.equal(cut(c13.p), 0.003); assert.equal(cut(c23.p), 0.003);
  assert.equal(c13.independentPaths, 3); assert.equal(c13.df, 2);
  // side-splitting of 1:3 sees nothing (published p = 1): the indirect paths 1 and 3 average to the direct 2
  const split = page.nodeSplit(TOY, undefined, 0).find((s) => s.comparison === '1 vs 3');
  near(split.p, 1, 1e-9, 'node split of 1:3');
});

test('equals the definition over all paths, on random two-arm networks, common and random effects', () => {
  let checked = 0;
  for (let i = 0; i < 40; i++) {
    const rows = randomNet(4 + (i % 4), 2 + (i % 5)), tau2 = i % 2 ? 0.05 : 0;
    for (const c of P.analyse(E, rows, tau2).comparisons) {
      const b = brute(rows, tau2, c.a, c.b);
      assert.equal(c.df, b.df, `net ${i} ${c.a}:${c.b} df`); assert.equal(c.paths, b.paths, `net ${i} ${c.a}:${c.b} number of paths`);
      near(c.Q, b.Q, 1e-8 * Math.max(1, b.Q), `net ${i} ${c.a}:${c.b} Q`); checked++;
    }
  }
  assert.ok(checked > 300, `${checked} comparisons`);
});

test('comparisons without direct evidence are tested; a tree is not testable', () => {
  const rows = net([['a', 'b', 0.4, 0.1], ['b', 'c', 0.3, 0.1], ['a', 'd', 0.1, 0.1], ['d', 'c', 0, 0.1]]);
  const c = find(P.analyse(E, rows, 0), 'a', 'c');
  assert.equal(c.direct, false); assert.equal(c.df, 1); near(c.Q, 0.36 / 0.04, 1e-9, 'Q'); assert.ok(c.p < 0.01);
  for (const x of P.analyse(E, net([['a', 'b', 1, 1], ['b', 'c', 1, 1], ['c', 'd', 1, 1]]), 0).comparisons) { assert.equal(x.df, 0); assert.equal(x.p, null); }
});

test('when every direct comparison carries flow, the test is the global one: it says so', () => {
  const out = P.analyse(E, TOY, 0), g = page.dbt(TOY, 0), c = find(out, '1', '3');
  assert.equal(c.global, true); near(c.Q, g.Q, 1e-9, 'Q equals the design-by-treatment Q');
});

test('paths of one comparison: estimate, distance from the network estimate, direct path', () => {
  const list = P.paths(E, TOY, 0, '1', '3');
  assert.deepEqual(list.items.map((p) => [p.nodes.join('-'), +p.estimate.toFixed(9)]).sort(), [['1-2-3', 1], ['1-3', 2], ['1-4-3', 3]]);
  near(list.network.estimate, 2, 1e-9, 'network');
  const far = list.items.find((p) => p.nodes.length === 3);
  near(far.se, Math.sqrt(0.18), 1e-9, 'se of a two-step path');
  near(far.z, (far.estimate - 2) / Math.sqrt(0.18 - list.network.se ** 2), 1e-9, 'z against the network');
});

test('a complete network of 12 treatments: every comparison without listing its paths', () => {
  const T = Array.from({ length: 12 }, (_, i) => 't' + String(i).padStart(2, '0')), rows = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) rows.push([T[i], T[j], 0.1 * (i - j) + 0.2 * (u() - 0.5), 0.2 + 0.1 * u()]);
  const t0 = performance.now(), out = P.analyse(E, net(rows), 0);
  assert.equal(out.comparisons.length, 66); assert.ok(out.comparisons.every((c) => c.p > 0 && c.p <= 1));
  assert.ok(Math.max(...out.comparisons.map((c) => c.paths)) > 100, 'many paths');
  assert.ok(performance.now() - t0 < 5000);
});

test('multi-arm studies: a loop inside one study is not a loop; order and direction of rows do not matter', () => {
  const one = [row('a', 'b', 0.5, 0.2, 'm'), row('b', 'c', 0.3, 0.2, 'm'), row('a', 'c', 0.8, 0.2, 'm')];
  for (const c of P.analyse(E, one, 0).comparisons) assert.equal(c.df, 0);
  const more = [...one, row('a', 'c', 0.2, 0.15, 'x'), row('c', 'd', 0.4, 0.2, 'y'), row('a', 'd', 1.4, 0.2, 'z')];
  const flip = [...more].reverse().map((r) => ({ ...r, A: r.B, B: r.A, te: -r.te }));
  const x = P.analyse(E, more, 0.02), y = P.analyse(E, flip, 0.02);
  for (const c of x.comparisons) { const d = find(y, c.a, c.b); near(c.Q, d.Q, 1e-8, `${c.a}:${c.b}`); assert.equal(c.df, d.df); }
  assert.ok(x.comparisons.some((c) => c.df > 0));
});

test('published real-data example (Senn 2013, metformin vs placebo): 7 paths, Q, largest conflict', () => {
  const c = find(P.analyse(E, SENN, 0), 'metf', 'plac');
  assert.equal(c.paths, 7); assert.equal(c.df, 6); assert.equal(c.p.toFixed(3), '0.001');
  // printed Q 22.45; the paper takes the direct comparisons as independent, the module keeps the covariance within the
  // three-arm study, which moves Q to 22.48
  near(c.Q, 22.45, 0.05, 'Q'); near(c.Q, 22.484959545, 1e-8, 'Q with the multi-arm covariance'); near(c.network, -1.11, 0.005, 'network');
  const l = P.paths(E, SENN, 0, 'metf', 'plac');
  // Table 1 of the paper (two routes through acarbose also touch the three-arm study and differ by up to 0.015)
  const T1 = { 'metf-plac': -1.15, 'metf-piog-plac': -1.46, 'metf-rosi-plac': -1.07, 'metf-sulf-rosi-plac': -0.32, 'metf-piog-rosi-plac': -1.21, 'metf-acar-plac': -1.02, 'metf-sulf-acar-plac': -0.79 };
  for (const [k, v] of Object.entries(T1)) near(l.items.find((x) => x.nodes.join('-') === k).estimate, v, 0.0151, k);
  let worst = [0]; l.items.forEach((p) => l.items.forEach((q) => { const z = l.conflict(p, q); if (z > worst[0]) worst = [z, p.nodes.join('-'), q.nodes.join('-')]; }));
  near(worst[0], 4.64, 0.005, 'largest conflict'); assert.deepEqual(worst.slice(1).sort(), ['metf-piog-plac', 'metf-sulf-rosi-plac']);
});
