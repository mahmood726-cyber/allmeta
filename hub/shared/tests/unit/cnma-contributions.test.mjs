// Evidence contributions in component NMA (Yang et al., BMC Med Res Methodol 2026, doi:10.1186/s12874-026-02766-8).
// The published tables are the reference for the worked example; the identities hold for every network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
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

test('worked example: published path flows and coefficients for component B', () => {
  const b = K.contributions(fit(HYPO), { model: 'common', ties: 'input' }).find((c) => c.component === 'b');
  assert.equal(b.paths.length, 5);
  [0.221, 0.524, 0.080, 0.006, 0.169].forEach((x, i) => near(b.paths[i].flow, x, 1e-3, `flow ${i + 1}`));
  assert.deepEqual(b.paths[1].coefficients.map((x) => +x.toFixed(9)), [0.5, 0.5]);
  // comparison contributions, Table 3 column B
  const pub = { 'a:placebo': 0.040, 'b:placebo': 0.221, 'a:b': 0.262, 'a+b:placebo': 0.389, 'a:c': 0.044, 'c:placebo': 0.002, 'a+c:placebo': 0.042 };
  for (const [k, v] of Object.entries(pub)) near(b.edges.find((e) => canon(e.key) === canon(k)).contribution, v, 1.1e-3, k);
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

const REF = new URL('../../../../component-nma/validate/contributions-reference.json', import.meta.url);
test('stored R reference: the authors\' function and netmeta::netcontrib', () => {
  assert.ok(existsSync(REF), 'reference file present');
  const ref = JSON.parse(readFileSync(REF, 'utf8'));
  const rowsOf = (id) => ref.data[id].rows;
  const get = (d, ties) => K.contributions(fit(rowsOf(d.data), { inactive: ref.data[d.data].inactive }), { model: 'common', ties }).find((x) => x.component === d.component);
  assert.ok(ref.authors.length > 0 && ref.netcontrib.length > 0);
  for (const d of ref.authors) {
    const c = get(d, 'input');
    near(ref.data[d.data].estimates[d.component], sum(c.paths.map((p) => p.flow * p.estimate)), 1e-9, `${d.data} ${d.component}: netmeta estimate`);
    if (!d.comparable) continue; // left-over flow or a length cap in the authors' run; listed in RESULTS.md
    assert.equal(c.paths.length, d.flows.length, `${d.data} ${d.component}: number of paths`);
    // the authors' function rounds to 4 decimals and drops flows under 1e-4
    c.paths.forEach((p, i) => near(p.flow, d.flows[i], 3e-4, `${d.data} ${d.component} path ${i + 1}`));
  }
  for (const d of ref.netcontrib) {
    const c = get(d, 'input');
    for (const [name, v] of Object.entries(d.contributions)) {
      const e = c.edges.find((x) => canon(x.key) === canon(name));
      near(e ? e.contribution : 0, v, 1e-9, `${d.data} ${d.component} ${name}`);
    }
  }
});
