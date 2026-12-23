// component-nma: contribution of each comparison and study to a component effect (Yang et al. 2026,
// doi:10.1186/s12874-026-02766-8).
// References: (a) netmeta::netcontrib(method = "shortestpath") on ordinary networks, where every treatment is one
// component; (b) the paper's published worked example (Tables 1 and 2); (c) the R script the page exports, run in R on
// netmeta's Linde2016. (a) and (c) are in component-nma/validate/contributions-reference.json.
// Tolerances, fixed before comparing: 1e-9 for contributions and effects; the paper's printed three decimals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url), root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const M = require('../../../../component-nma/cnma-multiarm.js');
let K = null, P = null, ref = null;
try {
  K = require('../../../../component-nma/cnma-contrib.js');
  P = require('../../../../component-nma/cnma-contrib-panel.js');
  ref = JSON.parse(read('component-nma/validate/contributions-reference.json'));
} catch (_) { /* missing before the change: every test below fails */ }

const stats = { isquared: () => ({ I2: null, lower: null, upper: null }), chisqUpper: () => NaN, normQuantile: () => 1.96, pTwoSided: () => NaN };
const analyse = (text, model, extra) => P.analyse(M, K, text, Object.assign({ model, inactive: 'placebo', interactions: [], stats }, extra));
const near = (a, b, tol, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const T1 = [['A', 'Placebo', -0.43, 0.34], ['B', 'Placebo', -0.39, 0.32], ['A', 'B', -0.12, 0.33], ['A+B', 'Placebo', -0.82, 0.18], ['A', 'C', 0.26, 0.23], ['C', 'Placebo', -0.51, 0.46], ['A+C', 'Placebo', -0.22, 0.29], ['A+C', 'C', -0.19, 0.45]];
const toText = (rows) => 'study | treat1 | treat2 | TE | seTE\n' + rows.map((r, i) => ['S' + (i + 1), ...r].join(' | ')).join('\n');

test('the page loads the engine and the panel', () => {
  assert.ok(K && P && ref, 'component-nma/cnma-contrib.js, cnma-contrib-panel.js and the reference file');
  const html = read('component-nma/index.html');
  assert.match(html, /<script src="cnma-contrib\.js" defer><\/script>/);
  assert.match(html, /<script src="cnma-contrib-panel\.js" defer><\/script>/);
});

test('ordinary networks: every contribution equals netmeta::netcontrib(method = "shortestpath")', () => {
  let cells = 0, effects = 0;
  for (const [name, n] of Object.entries(ref.ordinary)) {
    const { X, w, y, comps, studies } = n.design, I = comps.map((_, i) => i);
    const L = I.map((a) => I.map((b) => X.reduce((t, x, i) => t + x[a] * w[i] * x[b], 0)));
    const cov = I.map((c) => K.solveTall(I.map((j) => L.map((r) => r[j])), I.map((i) => (i === c ? 1 : 0))));
    const v = I.map((b) => X.reduce((q, x, i) => q + x[b] * w[i] * y[i], 0)), beta = cov.map((r) => r.reduce((t, z, b) => t + z * v[b], 0));
    for (const c of comps) {
      const r = K.contributions({ X, w, y, cov, beta, comps, off: n.ref, studies }, c);
      const row = n.rows.findIndex((x) => { const q = x.split(n.sep); return q.includes(c) && q.includes(n.ref); });
      assert.ok(row >= 0, `${name} ${c}: row in netcontrib`);
      const mine = new Map(r.comparisons.map((q) => [q.label.split(' vs ').sort().join('|'), q.contribution]));
      n.cols.forEach((x, j) => { near(mine.get(x.split(n.sep).sort().join('|')) ?? 0, n.contrib[row][j], 1e-9, `${name} ${c} ${x}`); cells++; });
      effects++;
    }
  }
  assert.equal(Object.keys(ref.ordinary).length, 7);
  assert.equal(effects, 31);
  assert.equal(cells, 266);
});

test("the paper's worked example: flows and path estimates of component B (Table 2)", () => {
  const r = analyse(toText(T1), 'common', { component: 'b' })[0];
  const got = r.paths.map((p) => [p.flow, p.est]).sort((a, b) => a[1] - b[1]);
  const want = [[0.168, -0.840], [0.006, -0.570], [0.080, -0.477], [0.221, -0.390], [0.525, -0.350]];
  assert.equal(got.length, 5);
  got.forEach((g, i) => { near(g[0], want[i][0], 6e-4, 'flow'); near(g[1], want[i][1], 6e-4, 'path estimate'); });
  near(r.rebuilt, r.estimate, 1e-12, 'flow-weighted path estimates');
  near(r.estimate, -0.453, 6e-4, 'effect of B');
});

test('Linde2016: netcontrib refuses the component model; here all 18 components are complete in both models', () => {
  assert.match(ref.linde.refusal, /must be an object of class "+netmeta"+/);
  let worst = 0;
  for (const model of ['common', 'random']) {
    const all = analyse(ref.linde.text, model);
    assert.equal(all.length, 18);
    for (const r of all) {
      const i = ref.linde.comps.findIndex((c) => c.toLowerCase() === r.component);
      near(r.estimate, ref.linde.beta[model][i], 1e-9, `${model} ${r.component} effect vs netcomb`);
      near(r.rebuilt, ref.linde.beta[model][i], 1e-9, `${model} ${r.component} rebuilt from its paths`);
      near(r.assigned, 1, 1e-9, `${model} ${r.component} flows`);
      near(r.comparisons.reduce((a, q) => a + q.contribution, 0), 1, 1e-9, 'comparison contributions');
      near(r.studies.reduce((a, q) => a + q.contribution, 0), 1, 1e-9, 'study contributions');
      assert.ok(r.comparisons.every((q, j) => q.contribution >= 0 && q.contribution >= r.range.lo[j] - 1e-9 && q.contribution <= r.range.hi[j] + 1e-9));
      worst = Math.max(worst, 1 - r.assignedShort);
    }
  }
  assert.ok(worst > 0.4 && worst < 0.5, `largest share beyond four-comparison paths ${worst}`);
});

test('the exported R script, run in R, gives the same contributions as the page', () => {
  const key = (l) => l.toLowerCase().split(' vs ').map((s) => s.split('+').sort().join('+')).join('|');
  let n = 0;
  for (const r of analyse(ref.linde.text, 'random')) {
    const R = ref.linde.exported.find((x) => x.component.toLowerCase() === r.component), m = new Map(R.comparison.map((l, i) => [key(l), R.contribution[i]]));
    assert.equal(m.size, r.comparisons.length);
    r.comparisons.forEach((q) => { near(q.contribution, m.get(key(q.label)), 1e-9, `${r.component} ${q.label}`); n++; });
  }
  assert.equal(n, 599);
});

test('the order in which studies are entered does not change the contributions', () => {
  const lines = ref.linde.text.split('\n'), rev = [lines[0], ...lines.slice(1).reverse()].join('\n');
  const a = analyse(ref.linde.text, 'random', { component: 'ind drug' })[0], b = analyse(rev, 'random', { component: 'ind drug' })[0];
  const m = new Map(b.comparisons.map((q) => [q.label.split(' vs ').map((s) => s.split('+').sort().join('+')).join('|'), q.contribution]));
  a.comparisons.forEach((q) => near(m.get(q.label.split(' vs ').map((s) => s.split('+').sort().join('+')).join('|')), q.contribution, 1e-9, q.label));
});

test('an interaction column is decomposed as a component of its own', () => {
  const rows = [['a', 'placebo', -0.4, 0.2], ['b', 'placebo', -0.3, 0.2], ['a+b', 'placebo', -0.9, 0.2], ['a+b', 'a', -0.45, 0.25]];
  const all = analyse(toText(rows), 'common', { interactions: [['a', 'b']] });
  assert.equal(all.length, 3);
  for (const r of all) { near(r.assigned, 1, 1e-12, r.component); near(r.rebuilt, r.estimate, 1e-12, r.component); }
});

test('an unknown component is refused', () => assert.throws(() => analyse(toText(T1), 'common', { component: 'z' }), /not a component of the fitted model/));
