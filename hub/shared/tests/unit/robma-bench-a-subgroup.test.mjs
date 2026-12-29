// allmeta vs RoBMA 5.0.0 fault register, lane A: cumulative-subgroup (page subgroup view and the "tests of subgroup
// differences" panel, cumulative-subgroup/subgroup-tests.js).
// RoBMA fault F3: `mods = ~ 0 + group` should give one mean per level; RoBMA pins the reference level (or the average)
// at 0. allmeta analogue: the panel's subgroup estimates and "moderator_coef" rows (described as the cell-means design,
// R: mods = ~ factor(g) - 1), the between-subgroup test, and awkward subgroup labels.
// Result on unmodified main: the fault is NOT shown on the inputs below (pinned here).
// Reference: fixtures/robma-bench-a-reference.json (numpy GLS on the no-intercept indicator design, and on the
// intercept + treatment-dummy design for the test of differences; written by fixtures/robma-bench-a-reference.py).
// Data D: 9 studies, g2 = 7 + 2, g3 = 5 + 3 + 1 (a one-study level).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const S = require('../../../../cumulative-subgroup/subgroup-tests.js');
const { data: D, ref: R } = JSON.parse(readFileSync(new URL('./fixtures/robma-bench-a-reference.json', import.meta.url), 'utf8'));
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: page ${a}, reference ${b}`);
const TOL = { REML: 1e-6, DL: 1e-9, PM: 1e-9 };
const studies = (gk) => D.D.y.map((y, i) => ({ yi: y, vi: D.D.se[i] ** 2, group: D.D[gk][i] }));

for (const gk of ['g2', 'g3']) for (const [method, t] of [['REML', 'z'], ['DL', 'z'], ['DL', 'knha'], ['PM', 'z']]) {
  test(`F3 subgroup panel, ${gk}, common tau2, ${method}/${t}: one mean per level = no-intercept indicator fit`, () => {
    const ref = R[`cell|D${gk}|${method}|${t}`], tol = TOL[method];
    const r = S.analyze(studies(gk), { method, tau: 'common', ci: t === 'knha' ? 'HK' : 'classic' });
    assert.deepEqual(r.levels, ref.levels);
    close(r.tau2, ref.tau2, tol, 'residual tau2');
    r.moderator.coef.forEach((c, g) => { close(c.est, ref.beta[g], 10 * tol, 'mean of ' + c.name); close(c.se, ref.se[g], 10 * tol, 'SE of ' + c.name); });
    r.groups.forEach((x, g) => close(x.est, ref.beta[g], 10 * tol, 'subgroup estimate ' + x.name));
    close(t === 'knha' ? r.moderator.F : r.moderator.QM, ref.QM, 100 * tol, 'test of subgroup differences (coefficients 2..G of the intercept coding)');
    assert.equal(t === 'knha' ? r.moderator.df1 : r.moderator.df, ref.levels.length - 1);
    close(r.residual.QE, ref.QE, 1e-9, 'QE');
    assert.ok(r.groups.every((x) => Math.abs(x.est) > 0.05), 'no subgroup mean is pinned at 0');
    assert.match(S.rCode(studies(gk), { method, tau: 'common', ci: t === 'knha' ? 'HK' : 'classic' }), /mods = ~ factor\(g\) - 1, .*# subgroup means/);
  });
}

for (const gk of ['g2', 'g3']) for (const method of ['DL', 'PM']) {
  test(`F3 subgroup panel, ${gk}, separate tau2, ${method}: per-level pooled means and the between-subgroup Q`, () => {
    const ref = R[`separate|D${gk}`][method];
    const r = S.analyze(studies(gk), { method, tau: 'separate', ci: 'classic' });
    r.groups.forEach((x, g) => { const q = ref.groups[g]; assert.equal(x.name, q.level); assert.equal(x.k, q.k);
      close(x.tau2, q.tau2, 1e-8, 'tau2 ' + q.level); close(x.est, q.est, 1e-8, 'mean ' + q.level); close(x.se, q.se, 1e-8, 'SE ' + q.level); });
    close(r.between.Q, ref.Q_between, 1e-7, 'Q between'); assert.equal(r.between.df, ref.df);
  });
}

test('F3 cumulative-subgroup page subgroup view (PM, separate tau2): one pooled mean per group, df = G - 1', () => {
  const p = loadPage('cumulative-subgroup/index.html', { shared: ['shared/ma-core.js'], pick: (s) => /function subgroup\(/.test(s), globals: { MutationObserver: class { observe() {} } } });
  for (const gk of ['g2', 'g3']) {
    const ref = R[`separate|D${gk}`].PM;
    const out = p.ctx.__almSubgroup(D.D.y.map((y, i) => ({ label: 'S' + i, est: y, se: D.D.se[i], v: D.D.se[i] ** 2, group: D.D[gk][i] })));
    assert.deepEqual(Array.from(out.groups, (g) => g.name), ref.groups.map((g) => g.level));
    out.groups.forEach((g, i) => { close(g.mu, ref.groups[i].est, 1e-7, 'mean ' + g.name); close(g.se, ref.groups[i].se, 1e-7, 'SE ' + g.name); assert.equal(g.k, ref.groups[i].k); });
    close(out.Q_bw, ref.Q_between, 1e-6, 'Q between'); assert.equal(out.df_bw, ref.df);
  }
});

test('F3 subgroup labels: "0"/"1", "NA", number-like and case-different labels are levels as written; an empty label is refused', () => {
  const mk = (labs) => D.D.y.map((y, i) => ({ yi: y, vi: D.D.se[i] ** 2, group: labs[i] }));
  const lv = (labs) => { const r = S.analyze(mk(labs), { method: 'DL', tau: 'common', ci: 'classic' }); return [r.levels, r.groups.map((g) => g.k), r.between.df]; };
  assert.deepEqual(lv(['0', '0', '0', '0', '0', '1', '1', '1', '1']), [['0', '1'], [5, 4], 1]);
  assert.deepEqual(lv(['NA', 'NA', 'NA', 'NA', 'x', 'x', 'x', 'x', 'x']), [['NA', 'x'], [4, 5], 1]);
  assert.deepEqual(lv(['10', '10', '10', '9', '9', '9', '100', '100', '100']), [['10', '100', '9'], [3, 3, 3], 2]);   // code-point order, as R's radix sort
  assert.deepEqual(lv(['a', 'a', 'a', 'A', 'A', 'A', 'b', 'b', 'b']), [['A', 'a', 'b'], [3, 3, 3], 2]);                // case-different labels stay separate (as factor() in R)
  assert.throws(() => S.analyze(mk(['a', 'a', 'a', '', 'b', 'b', 'b', 'b', 'b']), { method: 'DL', tau: 'common', ci: 'classic' }), /no subgroup/);
  assert.throws(() => S.analyze(mk(Array(9).fill('a')), { method: 'DL', tau: 'common', ci: 'classic' }), /at least 2 subgroups/);
  // the R script carries the labels as strings, so "NA" and "0" stay labels there too
  assert.match(S.rCode(mk(['NA', 'NA', 'NA', 'NA', '0', '0', '0', '0', '0']), { method: 'DL', tau: 'common', ci: 'classic' }), /g {2}<- c\("NA", "NA", "NA", "NA", "0"/);
});

test('F3 cumulative-subgroup page parser: group labels on real rows (whitespace trimmed, 0/1 kept, number-like 4th field is a year, not a group)', () => {
  const p = loadPage('cumulative-subgroup/index.html', { shared: ['shared/ma-core.js'], pick: (s) => /function subgroup\(/.test(s), globals: { MutationObserver: class { observe() {} } } });
  const base = [[0.5, 0.1], [0.4, 0.12], [0.6, 0.15], [0.1, 0.1], [0.0, 0.13], [0.2, 0.11]];
  const run = (labs, year) => p.ctx.__almCumSubValidationRun(base.map((b, i) => `S${i}, ${b[0]}, ${b[1]}${year ? ', ' + (2000 + i) : ''}, ${labs[i]}`).join('\n'), 'subgroup', 't', null);
  const groups = (r) => Array.from(r.sub.groups, (g) => [g.name, g.k]);   // plain arrays of this realm
  assert.deepEqual(groups(run(['a', 'a ', '  a', 'b', 'b', 'b'], true)), [['a', 3], ['b', 3]]);
  assert.deepEqual(groups(run(['0', '0', '0', '1', '1', '1'], true)), [['0', 3], ['1', 3]]);
  assert.deepEqual(groups(run(['0', '0', '0', '1', '1', '1'], false)), [['0', 3], ['1', 3]]);
  assert.deepEqual(groups(run(['NA', 'NA', 'NA', 'x', 'x', 'x'], true)), [['NA', 3], ['x', 3]]);
  assert.deepEqual(groups(run(['a', 'a', 'A', 'A', 'b', 'b'], true)), [['A', 2], ['a', 2], ['b', 2]]);
  // a study without a label is shown as its own "(ungrouped)" row, never dropped and never merged into a level
  assert.deepEqual(groups(run(['a', 'a', '', 'b', 'b', 'b'], true)), [['(ungrouped)', 1], ['a', 2], ['b', 3]]);
  // 4-field rows whose 4th field is a 4-digit number are years (documented rule): no subgroup analysis is shown at all
  const y = run(['1000', '1000', '1000', '2000', '2000', '2000'], false);
  assert.equal(y.sub, null); assert.equal(y.summary, null); assert.ok(y.parsed.studies.every((s) => s.group === null && s.year >= 1000));
});

// Pairwiseai/app.js subgroupAnalysis(): the subgroup estimates only. Its test of subgroup differences is the
// fixed-effect partition Q_total - sum Q_within, shown beside random-effects subgroup estimates (g3: Q 6.56, p 0.038,
// against 1.30, p 0.52 for the Q of the estimates shown); that is recorded in LANE_A.md and not pinned here.
test('F3 Pairwiseai subgroupAnalysis (DL, separate tau2): one pooled mean per level; a one-study level keeps its own effect', async () => {
  const vm = await import('node:vm');
  const root = new URL('../../../../', import.meta.url), read = (p) => readFileSync(new URL(p, root), 'utf8');
  const sink = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : (typeof k === 'symbol' ? undefined : sink)), apply: () => sink, construct: () => sink });
  const c = { console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
    addEventListener() {}, removeEventListener() {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
    navigator: { userAgent: 'node', hardwareConcurrency: 1 }, location: { href: 'http://localhost/', search: '', hash: '' }, document: sink, Plotly: sink, performance: { now: () => 0 }, URL,
    Blob: function () {}, Worker: function () {}, alert() {}, matchMedia: () => ({ matches: false }) };
  c.window = c; c.self = c; c.globalThis = c;
  vm.createContext(c);
  for (const f of ['shared/upper-tail.js', 'shared/ma-core.js', 'Pairwiseai/app.js']) vm.runInContext(read(f), c, { filename: f });
  for (const gk of ['g2', 'g3']) {
    const ref = R[`separate|D${gk}`].DL, d = D.D;
    const r = c.subgroupAnalysis(d.y.map((_, i) => ({ subgroup: d[gk][i] })), d.y, d.se.map((s) => s * s), 'DL');
    assert.equal(r.subgroups.length, ref.groups.length);
    r.subgroups.forEach((s, i) => { const q = ref.groups[i]; assert.equal(s.name, q.level); assert.equal(s.k, q.k); close(s.theta, q.est, 1e-8, 'mean ' + q.level); close(s.tau2, q.tau2, 1e-8, 'tau2 ' + q.level); });
    assert.equal(r.test.df_between, ref.df);
  }
});
