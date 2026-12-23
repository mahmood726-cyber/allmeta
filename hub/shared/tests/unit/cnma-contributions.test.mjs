// Evidence contributions in component NMA (Yang et al., BMC Med Res Methodol 2026, doi:10.1186/s12874-026-02766-8).
// The published tables are the reference for the worked example; the identities hold for every network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const M = require('../../../../component-nma/cnma-multiarm.js');
const K = require('../../../../component-nma/cnma-contributions.js');
const stats = { isquared: () => ({ I2: 0, lower: 0, upper: 0 }), chisqUpper: () => 1, normQuantile: () => 1.96, pTwoSided: () => 1 };
const text = (rows) => 'study | treat1 | treat2 | TE | seTE\n' + rows.map((r) => r.join(' | ')).join('\n');
const fit = (rows, o) => M.fit(text(rows), { inactive: 'placebo', stats, ...o });
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) < tol, `${msg}: ${a} vs ${b}`);
const sum = (a) => a.reduce((s, x) => s + x, 0);
const canon = (k) => k.split(':').sort().join(':');

// Table 1 of the paper; standard errors as in the authors' illustration.
const HYPO = [['1', 'A', 'Placebo', -0.43, 0.34], ['2', 'B', 'Placebo', -0.39, 0.32], ['3', 'A', 'B', -0.12, 0.33],
  ['4', 'A+B', 'Placebo', -0.82, 0.18], ['5', 'A', 'C', 0.26, 0.23], ['6', 'C', 'Placebo', -0.51, 0.46],
  ['7', 'A+C', 'Placebo', -0.22, 0.29], ['8', 'A+C', 'C', -0.19, 0.45]];

function identities(res, opts) {
  const all = K.contributions(res, opts);
  assert.equal(all.length, res.comps.length);
  for (const c of all) {
    const est = res[opts.model].components.find((r) => r.name === c.component).est;
    const scale = Math.max(1, ...c.paths.map((p) => Math.abs(p.estimate)));
    near(sum(c.paths.map((p) => p.flow * p.estimate)), est, 1e-9 * scale, `${c.component}: recomposed estimate`);
    near(sum(c.paths.map((p) => p.flow)), 1, 1e-9, `${c.component}: path flows`);
    near(sum(c.edges.map((e) => e.contribution)), 1, 1e-9, `${c.component}: comparison contributions`);
    near(sum(c.studies.map((e) => e.contribution)), 1, 1e-9, `${c.component}: study contributions`);
    assert.ok(c.edges.every((e) => e.contribution >= 0) && c.paths.every((p) => p.flow > 0));
    assert.ok(c.unassigned < 1e-9, `${c.component}: left over ${c.unassigned}`);
  }
  return all;
}

// The published path flows, each tied to its path. Equally short paths may be taken in either order without changing any
// flow or contribution here: neither tie rule reproduces the printed order of all five steps, so paths are matched by
// their comparisons, not by position. Values and tolerances are those of the paper's tables (three decimals).
const STEPS = [[['b:placebo'], 0.221, [1]], [['a+b:placebo', 'a:b'], 0.524, [0.5, 0.5]], [['a+b:placebo', 'a:placebo'], 0.080, [1, 1]],
  [['a+b:placebo', 'a:c', 'c:placebo'], 0.006, null], [['a+b:placebo', 'a:c', 'a+c:placebo'], 0.169, null]];
// comparison contributions, Table 3 column B
const TABLE3B = { 'a:placebo': 0.040, 'b:placebo': 0.221, 'a:b': 0.262, 'a+b:placebo': 0.389, 'a:c': 0.044, 'c:placebo': 0.002, 'a+c:placebo': 0.042 };
for (const ties of ['flow', 'input']) test(`worked example, ${ties} tie rule: published path flows and contributions for component B`, () => {
  const b = K.contributions(fit(HYPO), { model: 'common', ties }).find((c) => c.component === 'b');
  const id = (keys) => keys.map(canon).sort().join(' & ');
  assert.deepEqual(b.paths.map((p) => id(p.comparisons)).sort(), STEPS.map((s) => id(s[0])).sort());
  for (const [keys, flow, coef] of STEPS) {
    const p = b.paths.find((x) => id(x.comparisons) === id(keys));
    near(p.flow, flow, 1e-3, `flow of ${id(keys)}`);
    if (coef) assert.deepEqual(p.coefficients.map((x) => +x.toFixed(9)), coef);
  }
  for (let i = 1; i < 5; i++) assert.ok(b.paths[i].length >= b.paths[i - 1].length, 'shorter paths first');
  for (const [k, v] of Object.entries(TABLE3B)) near(b.edges.find((e) => canon(e.key) === canon(k)).contribution, v, 1.1e-3, k);
});

test('worked example: identities hold for both models and both tie rules', () => {
  for (const model of ['common', 'random']) for (const ties of ['input', 'flow']) identities(fit(HYPO), { model, ties });
});

test('interaction terms and multi-arm studies keep the identities', () => {
  const rows = [['s1', 'A', 'Placebo', -0.3, 0.2], ['s1', 'B', 'Placebo', -0.1, 0.2], ['s1', 'A', 'B', -0.2, 0.2],
    ['s2', 'A+B', 'Placebo', -0.9, 0.25], ['s3', 'A+B', 'A', -0.4, 0.3], ['s4', 'B', 'Placebo', -0.2, 0.3], ['s5', 'A+B', 'B', -0.6, 0.22]];
  identities(fit(rows), { model: 'common' });
  identities(fit(rows), { model: 'random' });
  identities(fit(rows, { interactions: ['a+b'] }), { model: 'common' });
});

test('default result does not depend on the order or direction of the rows', () => {
  const key = (rows) => K.contributions(fit(rows), { model: 'common' }).map((c) => Object.fromEntries(c.studies.map((s) => [s.study, s.contribution])));
  const ref = key(HYPO);
  const orders = [[...HYPO].reverse(), [3, 7, 1, 5, 0, 2, 6, 4].map((i) => HYPO[i]), HYPO.map(([s, a, b, y, e]) => [s, b, a, -y, e])];
  for (const o of orders) key(o).forEach((c, i) => Object.keys(ref[i]).forEach((s) => near(c[s], ref[i][s], 1e-9, `component ${i}, study ${s}`)));
});

test('without combinations it is ordinary NMA: a triangle gives 2/3 direct, 1/3 indirect', () => {
  const rows = [['1', 'A', 'Placebo', 1, 1], ['2', 'B', 'Placebo', 0.2, 1], ['3', 'A', 'B', 0.5, 1]];
  const a = identities(fit(rows), { model: 'common' }).find((c) => c.component === 'a');
  assert.deepEqual(a.paths.map((p) => [p.length, +p.flow.toFixed(9)]), [[1, 0.666666667], [2, 0.333333333]]);
  assert.deepEqual(a.edges.map((e) => +e.contribution.toFixed(9)).sort(), [0.166666667, 0.166666667, 0.666666667]);
});

test('random networks: identities hold with nothing left over', () => {
  let s = 20261223;
  const u = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let done = 0;
  for (let r = 0; r < 60; r++) {
    const comps = ['A', 'B', 'C', 'D', 'E'].slice(0, 3 + (r % 3));
    const trt = () => comps.filter(() => u() < 0.45).join('+') || 'Placebo';
    const rows = [];
    while (rows.length < 9 + (r % 9)) { const a = trt(), b = trt(); if (a !== b) rows.push([`s${rows.length}`, a, b, (2 * u() - 1).toFixed(3), (0.1 + u()).toFixed(3)]); }
    let res;
    try { res = fit(rows); } catch (e) { if (/identifiable|not in the network/.test(e.message)) continue; throw e; }
    identities(res, { model: 'common' });
    done++;
  }
  assert.ok(done >= 30, `only ${done} networks were identifiable`);
});

const ref = JSON.parse(readFileSync(new URL('../../../../component-nma/validate/contributions-reference.json', import.meta.url), 'utf8'));
for (const [id, d] of Object.entries(ref.data)) test(`stored netmeta reference, ${id}: paths recompose netmeta's component effects, nothing left over`, () => {
  const all = identities(fit(d.rows, { inactive: d.inactive }), { model: 'common' });
  assert.deepEqual(all.map((c) => c.component).sort(), Object.keys(d.estimates).sort());
  for (const c of all) near(sum(c.paths.map((p) => p.flow * p.estimate)), d.estimates[c.component], 1e-9, `${id} ${c.component}`);
});

// On networks without combinations the method is netmeta::netcontrib (shortestpath). Which of several equally short paths
// goes first changes the split: the default rule gives netcontrib's rows, the row-order rule does not on every row.
test('stored netmeta reference: contributions equal netmeta::netcontrib', () => {
  assert.equal(ref.netcontrib.length, 12);
  for (const d of ref.netcontrib) {
    const x = ref.data[d.data], c = K.contributions(fit(x.rows, { inactive: x.inactive }), { model: 'common' }).find((q) => q.component === d.component);
    for (const [name, v] of Object.entries(d.contributions)) {
      const e = c.edges.find((q) => canon(q.key) === canon(name));
      near(e ? e.contribution : 0, v, 1e-9, `${d.data} ${d.component} ${name}`);
    }
  }
});

// Numbers returned by the authors' own R function (rounded to 4 decimals; its solver tolerance is 1e-4).
const own = JSON.parse(readFileSync(new URL('../../../../component-nma/validate/contributions-authors-reference.json', import.meta.url), 'utf8'));
test("authors' own R function, worked example: same paths and flows for all three components", () => {
  const all = K.contributions(fit(HYPO), { model: 'common' }), id = (keys) => keys.map(canon).sort().join(' & ');
  let n = 0;
  for (const [comp, paths] of Object.entries(own.paths)) {
    const c = all.find((x) => x.component === comp);
    assert.equal(c.paths.length, Object.keys(paths).length, comp);
    for (const [k, v] of Object.entries(paths)) {
      const p = c.paths.find((x) => id(x.comparisons) === id(k.split(' & ')));
      assert.ok(p, `${comp}: no path ${k}`); near(p.flow, v, 1e-4, `${comp} ${k}`); n++;
    }
  }
  assert.equal(n, 15);
  for (const [comp, edges] of Object.entries(own.edges)) for (const [k, v] of Object.entries(edges)) {
    near(all.find((x) => x.component === comp).edges.find((e) => canon(e.key) === canon(k)).contribution, v, 1e-4, `${comp} ${k}`);
  }
});

// Baker2009: their function lists a comparison entered in both directions as two edges, so one path appears twice (summed
// here); it takes equally short paths in row order; and it searches paths of at most 4 comparisons.
test("authors' own R function, Baker2009: same flows with ties in row order, except the weight on longer paths", () => {
  const x = ref.data.Baker2009, set = (keys) => keys.map((k) => canon(k.split(':').map((t) => t.split('+').sort().join('+')).join(':'))).sort().join(' & ');
  const all = K.contributions(fit(x.rows, { inactive: x.inactive }), { model: 'common', ties: 'input' });
  for (const [comp, o] of Object.entries(own.baker2009)) {
    const c = all.find((q) => q.component === comp), theirs = {}, page = {}, edges = {};
    for (const [k, v] of o.paths) { const i = set(k.split(' + ')); theirs[i] = (theirs[i] || 0) + v; }
    for (const p of c.paths) page[set(p.comparisons)] = p;
    const long = sum(c.paths.filter((p) => p.length > 4).map((p) => p.flow));
    assert.ok(long < 7e-4, `${comp}: ${long} on paths of more than 4 comparisons`);
    for (const i of new Set([...Object.keys(theirs), ...Object.keys(page)])) {
      if (page[i] && page[i].length > 4) continue;
      near(page[i] ? page[i].flow : 0, theirs[i] || 0, long + 2e-4, `${comp} ${i}`);
    }
    for (const [k, v] of Object.entries(o.edges)) { const i = set([k]); edges[i] = (edges[i] || 0) + v; }
    for (const e of c.edges) near(e.contribution, edges[set([e.key])] || 0, long + 2e-4, `${comp} ${e.key}`);
  }
});
