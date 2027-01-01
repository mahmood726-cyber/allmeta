// R-bug bench, lane nm-comp: component NMA. Pins that the page does not show these specific fault classes
// on the tested inputs: results depending on row order, on which treatment is written first, on the order of
// components inside a label, on label sort order, or on the unit of the effect; combinations that are not the
// stated linear combination of the component estimates; a preset tau that is reported but not used; a level
// that changes the heading but not the interval; p-values that print as exactly 0.
// Register rows (netmeta_issue_register.csv): 7, 9, 10, 11, 12, 17, 18, 43, 51, 61, 69, 79, 80, 89, 101, 102, 106.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const html = readFileSync(path.join(ROOT, 'component-nma', 'index.html'), 'utf8');
const ctx = vm.createContext({ document: { getElementById: () => null } });
vm.runInContext(html.slice(html.indexOf('    // Cycle 7.1'), html.indexOf('    function run()')), ctx);
const stats = { isquared: ctx.isquared, chisqUpper: ctx.chisqUpper, normQuantile: ctx.normQuantile, pTwoSided: ctx.pTwoSided };
const M = require(path.join(ROOT, 'component-nma', 'cnma-multiarm.js'));

const BASE = [
  ['drug+exercise', 'control', -0.45, 0.12], ['drug', 'control', -0.30, 0.10], ['exercise', 'control', 0.20, 0.11],
  ['drug+education', 'control', -0.9, 0.15], ['education', 'control', -0.1, 0.2], ['drug+exercise', 'drug', -0.5, 0.13],
  ['exercise+education', 'control', -0.33, 0.14], ['drug', 'control', 0.1, 0.1],
];
const OPTS = { model: 'random', inactive: 'control', complex: ['drug+exercise+education'], compare: [['drug+exercise', 'education']] };
const mainText = (rows) => rows.map((r) => `${r[0]} | ${r[1]} | ${r[2]} | ${r[3]}`).join('\n');
const multiText = (rows) => 'study | treat1 | treat2 | TE | seTE\n' + rows.map((r, i) => `${r[4] || 's' + i} | ${r[0]} | ${r[1]} | ${r[2]} | ${r[3]}`).join('\n');
const fitMain = (rows, o) => ctx.cnmaResults(ctx.parse(mainText(rows), 'control'), Object.assign({}, OPTS, o));
const byName = (list, e, s) => Object.fromEntries(list.map((r) => [r.name, [r[e], r[s]]]));
function mainVec(res, rename) {
  const c = byName(res.compRows, 'e', 'se'); const out = [];
  for (const k of Object.keys(c).sort()) out.push(...c[k]);
  out.push(res.tau2, res.Q, res.Q_standard, res.Q_diff, res.complexRows[0].e, res.complexRows[0].se, res.compareRows[0].e, res.compareRows[0].se);
  return out;
}
function maxRel(a, b) { let m = 0; a.forEach((x, i) => { m = Math.max(m, Math.abs(x - b[i]) / Math.max(1e-9, Math.abs(x))); }); return m; }
function lcg(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function shuffle(a, r) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

test('main panel: row order, contrast direction and component order inside a label do not change any result', () => {
  const v0 = mainVec(fitMain(BASE));
  const r = lcg(3); let worst = 0;
  for (let k = 0; k < 25; k++) {
    const rows = shuffle(BASE, r).map((row) => {
      let [a, b, te, se] = row;
      a = shuffle(a.split('+'), r).join(' + ');
      return r() < 0.5 ? [a, b, te, se] : [b, a, -te, se];
    });
    worst = Math.max(worst, maxRel(v0, mainVec(fitMain(rows))));
  }
  assert.ok(worst < 1e-9, `max relative difference ${worst}`);
});

test('main panel: renaming components so that their sort order reverses moves each estimate with its name', () => {
  const map = { drug: 'zz (new)', exercise: 'm[1]', education: '10 mg', control: 'control' };
  const ren = (s) => s.split('+').map((c) => map[c]).join('+');
  const a = fitMain(BASE);
  const b = ctx.cnmaResults(ctx.parse(mainText(BASE.map((r) => [ren(r[0]), ren(r[1]), r[2], r[3]])), 'control'),
    { model: 'random', inactive: 'control', complex: [ren('drug+exercise+education')], compare: [[ren('drug+exercise'), ren('education')]] });
  const ca = byName(a.compRows, 'e', 'se'), cb = byName(b.compRows, 'e', 'se');
  for (const k of Object.keys(map)) if (k !== 'control') {
    assert.ok(cb[map[k]], `component ${map[k]} is reported`);
    assert.ok(Math.abs(ca[k][0] - cb[map[k]][0]) < 1e-10 && Math.abs(ca[k][1] - cb[map[k]][1]) < 1e-10, k);
  }
  assert.ok(Math.abs(a.complexRows[0].e - b.complexRows[0].e) < 1e-10);
  assert.ok(Math.abs(a.compareRows[0].e - b.compareRows[0].e) < 1e-10);
  assert.ok(Math.abs(a.Q - b.Q) < 1e-9 && Math.abs(a.tau2 - b.tau2) < 1e-10);
});

test('main panel: a combination and a comparison are the stated linear combinations of the component estimates', () => {
  for (const model of ['common', 'random']) {
    const res = fitMain(BASE, { model });
    const c = byName(res.compRows, 'e', 'se');
    assert.ok(Math.abs(res.complexRows[0].e - (c.drug[0] + c.exercise[0] + c.education[0])) < 1e-12, model);
    assert.ok(Math.abs(res.compareRows[0].e - (c.drug[0] + c.exercise[0] - c.education[0])) < 1e-12, model);
    // the SE of a sum uses the covariances, so it is not the root of the summed variances here
    const naive = Math.sqrt(c.drug[1] ** 2 + c.exercise[1] ** 2 + c.education[1] ** 2);
    assert.ok(Math.abs(res.complexRows[0].se - naive) > 1e-3, 'covariance terms are used');
    // interval and z follow from the estimate and SE
    const row = res.complexRows[0];
    assert.ok(Math.abs(row.lo - (row.e - res.zq * row.se)) < 1e-12 && Math.abs(row.hi - (row.e + res.zq * row.se)) < 1e-12);
  }
});

test('main panel: the preset tau is the one used for the weights, and the level sets the interval', () => {
  const est = fitMain(BASE);
  const pre = fitMain(BASE, { tauPreset: 0.5 });
  assert.equal(pre.tau, 0.5);
  assert.ok(pre.compRows[0].se > est.compRows[0].se, 'a larger preset tau widens the random-effects SE');
  const zero = fitMain(BASE, { tauPreset: 0 }), common = fitMain(BASE, { model: 'common' });
  assert.ok(maxRel(zero.compRows.map((r) => r.e), common.compRows.map((r) => r.e)) < 1e-10, 'tau = 0 gives the common-effect estimates');
  const l90 = fitMain(BASE, { level: 0.9 });
  assert.equal(l90.level, 0.9);
  assert.ok(Math.abs(l90.zq - 1.6448536269514722) < 1e-9);
  const r0 = l90.compRows[0];
  assert.ok(Math.abs((r0.hi - r0.lo) / (2 * r0.se) - 1.6448536269514722) < 1e-9);
  assert.equal(r0.e, est.compRows[0].e, 'the level does not move the estimate');
});

test('main panel: p-values come from the upper tail, so z beyond 8.3 gives a small positive p, not 1 - 1 = 0', () => {
  // 1 - pnorm / 1 - pchisq return exactly 0 from about 1e-16; the page keeps the value down to the double range.
  assert.ok(Math.abs(ctx.pTwoSided(10) / 1.5239706048320995e-23 - 1) < 1e-8);
  assert.ok(Math.abs(ctx.pTwoSided(-20) / 5.507248237212377e-89 - 1) < 1e-8);
  assert.ok(Math.abs(ctx.chisqUpper(100, 3) / 1.554159431389603e-21 - 1) < 1e-8);
  const rows = [['a', 'control', 2, 0.1], ['b', 'control', -1.5, 0.1], ['a+b', 'control', 0.55, 0.1], ['a+b', 'a', -1.5, 0.1]];
  const res = ctx.cnmaResults(ctx.parse(mainText(rows), 'control'), { model: 'common', inactive: 'control' });
  for (const r of res.compRows) { assert.ok(r.p > 0 && r.p < 1e-30, `${r.name} p = ${r.p}`); assert.ok(Number.isFinite(r.z)); }
  assert.ok(res.pval_Q >= 0 && res.pval_Q <= 1);
  assert.match(ctx.fmtP(1e-40), /^<\s*0?\.0*1$|e-/, 'a tiny p-value is shown as below a bound or in scientific form, not as 0');
});

test('main panel: a network whose components cannot be separated is refused by name, not reported with numbers', () => {
  const rows = [['a+b', 'control', -0.4, 0.1], ['a+b', 'control', -0.5, 0.12], ['c', 'control', -0.1, 0.1]];
  assert.throws(() => ctx.cnmaResults(ctx.parse(mainText(rows), 'control'), { model: 'common', inactive: 'control' }), /a|b/);
});

test('multi-arm panel: results are the same in any unit of the effect, from 1e-12 to 1e100', () => {
  const fit = (c) => M.fit(multiText(BASE.map((r) => [r[0], r[1], r[2] * c, r[3] * c])), { inactive: 'control', stats });
  const vec = (res, c) => [...res.random.components.flatMap((r) => [r.est / c, r.se / c]), ...res.common.components.flatMap((r) => [r.est / c, r.se / c]),
    res.tau2 / c / c, res.Q_additive, res.Q_standard, res.Q_diff];
  const v0 = vec(fit(1), 1); let worst = 0;
  for (const c of [1e-12, 1e-6, 1e-2, 100, 1e6, 1e8, 1e12, 1e50, 1e100]) worst = Math.max(worst, maxRel(v0, vec(fit(c), c)));
  assert.ok(worst < 1e-8, `max relative difference ${worst}`);
});

test('multi-arm panel: study order, row order inside a three-arm study and contrast direction do not change any result', () => {
  // one three-arm study (consistent contrasts) plus two-arm studies; study labels chosen so that sorting reorders them
  const rows = [
    ['drug', 'control', -0.30, 0.10, 'Zed 2001'], ['exercise', 'control', -0.20, 0.11, 'Zed 2001'], ['drug', 'exercise', -0.10, 0.12, 'Zed 2001'],
    ['drug+exercise', 'control', -0.45, 0.12, '10'], ['drug+exercise', 'drug', -0.12, 0.13, '9'], ['exercise', 'control', -0.25, 0.14, 'alpha'],
    ['drug', 'control', -0.2, 0.1, 'Alpha'], ['drug+exercise', 'exercise', -0.31, 0.15, '2'],
  ];
  const fit = (rr) => M.fit(multiText(rr), { inactive: 'control', stats });
  const vec = (res) => { const c = Object.fromEntries(res.random.components.map((r) => [r.name, r])); return [c.drug.est, c.drug.se, c.exercise.est, c.exercise.se, res.tau2, res.Q_additive, res.Q_standard]; };
  const v0 = vec(fit(rows)); const r = lcg(9); let worst = 0;
  for (let k = 0; k < 25; k++) {
    const rr = shuffle(rows, r).map((x) => (r() < 0.5 ? x : [x[1], x[0], -x[2], x[3], x[4]]));
    worst = Math.max(worst, maxRel(v0, vec(fit(rr))));
  }
  assert.ok(worst < 1e-9, `max relative difference ${worst}`);
});

test('multi-arm panel: with interaction terms, a combination includes them, and each of two interactions gets its own term', () => {
  const rows = [
    ['a', 'control', -0.30, 0.10], ['b', 'control', -0.20, 0.11], ['c', 'control', -0.10, 0.12], ['a+b', 'control', -0.75, 0.12],
    ['a+c', 'control', -0.20, 0.13], ['b+c', 'control', -0.32, 0.14], ['a+b', 'a', -0.40, 0.15], ['a+c', 'c', -0.15, 0.12],
    ['a+b+c', 'control', -0.70, 0.15], ['a', 'control', -0.25, 0.1], ['b', 'control', -0.26, 0.1], ['c', 'control', -0.05, 0.1],
  ];
  const res = M.fit(multiText(rows), { inactive: 'control', stats, interactions: [['a', 'b'], ['a', 'c']] });
  assert.deepEqual(res.interactions, ['a * b', 'a * c']);
  for (const model of ['common', 'random']) {
    const c = Object.fromEntries(res[model].components.map((r) => [r.name, r.est]));
    const k = Object.fromEntries(res[model].combinations.map((r) => [r.name, r.est]));
    assert.ok(Math.abs(c['a * b']) > 0.05 && Math.abs(c['a * c']) > 0.05 && Math.abs(c['a * b'] - c['a * c']) > 0.05, 'two distinct interaction estimates');
    assert.ok(Math.abs(k['a+b'] - (c.a + c.b + c['a * b'])) < 1e-12, `${model}: a+b includes its interaction`);
    assert.ok(Math.abs(k['a+c'] - (c.a + c.c + c['a * c'])) < 1e-12, `${model}: a+c includes its interaction`);
    assert.ok(Math.abs(k['b+c'] - (c.b + c.c)) < 1e-12, `${model}: b+c has none`);
    assert.ok(Math.abs(k['a+b+c'] - (c.a + c.b + c.c + c['a * b'] + c['a * c'])) < 1e-12, `${model}: a+b+c includes both`);
  }
});
