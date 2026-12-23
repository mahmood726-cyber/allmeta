// Planted-inconsistency simulation: path-based test vs node-splitting and the design-by-treatment test, same data.
//   node path-simulation.mjs [replicates=2000] [out.json]
// The three methods are the page's own functions; path-simulation-check.R recalculates a sample of the networks with
// netmeta (netsplit, decomp.design). Seeded. The settings were fixed before the first run, except the scenario "elsewhere",
// which was added after a trial run of 200 replicates.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { harness } from '../tests/numerics-harness.mjs';
const P = createRequire(import.meta.url)('../path-inconsistency.js');
const { c: page } = harness(), E = { fitNMA: page.fitNMA, chiSqSF: page.chiSqSF };
const R = Number(process.argv[2] || 2000), out = process.argv[3];

function rng(seed) {
  let s = seed | 0;
  const u = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
}
// edges: [t1, t2, studies]; shift: inconsistency planted on a direct comparison (t1 minus t2); target: comparison of interest
const SQUARE = [['a', 'b', 3], ['a', 'c', 3], ['c', 'b', 3], ['a', 'd', 3], ['d', 'b', 3]];
const NODIRECT = SQUARE.slice(1);
// a consistent square, with a second loop b-e-f beyond it that carries no flow for a:b
const TAIL = [...SQUARE, ['b', 'e', 3], ['e', 'f', 3], ['b', 'f', 3]];
const TRUE = { a: 0, b: 0.3, c: 0.1, d: 0.5, e: 0.2, f: 0.4 };
const SCENARIOS = [
  { id: 'none', label: 'consistent network', edges: SQUARE, shift: {} },
  { id: 'cancel', label: 'two indirect routes biased in opposite directions', edges: SQUARE, shift: { 'a:c': 0.6, 'a:d': -0.6 } },
  { id: 'one', label: 'one indirect route biased', edges: SQUARE, shift: { 'a:c': 0.6 } },
  { id: 'direct', label: 'direct comparison biased', edges: SQUARE, shift: { 'a:b': 0.6 } },
  { id: 'nodirect-none', label: 'no direct evidence, consistent', edges: NODIRECT, shift: {} },
  { id: 'nodirect', label: 'no direct evidence, one route biased', edges: NODIRECT, shift: { 'a:c': 0.6 } },
  { id: 'elsewhere', label: 'conflict in a loop that a:b does not use', edges: TAIL, shift: { 'b:f': 0.9 } },
];
const holm = (ps) => { const s = [...ps].sort((a, b) => a - b); return s.length && s[0] * s.length < 0.05; };

const results = [], sample = [];
for (const tau of [0, 0.2]) for (const sc of SCENARIOS) {
  const z = rng(20261223 + 1000 * results.length), n = {};
  const hit = (k, p) => { n[k] = n[k] || { tested: 0, rejected: 0 }; if (p !== null && Number.isFinite(p)) { n[k].tested++; if (p < 0.05) n[k].rejected++; } };
  for (let i = 0; i < R; i++) {
    const rows = [];
    for (const [x, y, k] of sc.edges) for (let j = 0; j < k; j++) {
      const se = 0.2 + 0.05 * j;
      rows.push({ A: x, B: y, te: TRUE[x] - TRUE[y] + (sc.shift[x + ':' + y] || 0) + tau * z() + se * z(), se, study: 's' + rows.length });
    }
    // tau = 0 in truth is analysed with the common-effect model, tau > 0 with random effects (DerSimonian-Laird tau^2)
    const t2 = tau === 0 ? 0 : page.estimateTau2(rows, 'DL');
    const target = P.analyse(E, rows, t2).comparisons.find((c) => c.a === 'a' && c.b === 'b');
    const splits = page.nodeSplit(rows, undefined, t2), own = splits.find((s) => s.comparison === 'a vs b');
    hit('path', target.p); hit('split', own ? own.p : null); hit('global', page.dbt(rows, t2).p);
    if (splits.length) { n.anySplitHolm = n.anySplitHolm || { tested: 0, rejected: 0 }; n.anySplitHolm.tested++; if (holm(splits.map((s) => s.p))) n.anySplitHolm.rejected++; }
    // the path test with common-effect weights although the studies are heterogeneous
    if (tau > 0) hit('pathCommonWeights', P.analyse(E, rows, 0).comparisons.find((c) => c.a === 'a' && c.b === 'b').p);
    if (i < 5) sample.push({ scenario: sc.id, tau, tau2: t2, rows, path: { Q: target.Q, df: target.df }, split: own ? own.p : null, global: { Q: page.dbt(rows, t2).Q, df: page.dbt(rows, t2).df } });
  }
  const row = { scenario: sc.id, label: sc.label, tau, replicates: R };
  for (const [k, v] of Object.entries(n)) row[k] = v.tested ? { rate: v.rejected / v.tested, tested: v.tested } : { rate: null, tested: 0 };
  results.push(row);
  const f = (k) => (row[k] && row[k].rate !== null ? (100 * row[k].rate).toFixed(1) : '  - ').padStart(6);
  console.log(`tau ${tau} ${sc.id.padEnd(14)} path ${f('path')} own split ${f('split')} any split (Holm) ${f('anySplitHolm')} global ${f('global')} path, common weights ${f('pathCommonWeights')}`);
}
if (out) writeFileSync(out, JSON.stringify({ replicates: R, seed: 20261223, results, sample }, null, 1) + '\n');
