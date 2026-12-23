// component-nma: additive CNMA with multi-arm studies (study-labelled contrasts), as netmeta::discomb / netcomb 3.4.
// Expected values come only from fixtures/cnma-multiarm-reference.json, written by ../_cnma_multiarm_gen.mjs from
// netmeta's own Linde2016 / Linde2015 data and the page fixtures (R and package versions in its provenance block).
// Tolerance, fixed before comparing: 1e-9 relative to max(1, |R|) for estimates, SEs, limits, Q and tau; p-values
// 1e-9 absolute (netmeta's 1 - pchisq() loses relative precision in the tail, the page uses the upper tail).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const html = read('component-nma/index.html');
const fixture = JSON.parse(read('hub/shared/tests/fixtures/cnma-multiarm-reference.json'));

// The page's own engine (distribution helpers and the main two-arm fit).
const ctx = vm.createContext({ document: { getElementById: () => null } });
vm.runInContext(html.slice(html.indexOf('    // Cycle 7.1'), html.indexOf('    function run()')), ctx);
const stats = { isquared: ctx.isquared, chisqUpper: ctx.chisqUpper, normQuantile: ctx.normQuantile, pTwoSided: ctx.pTwoSided };
let M = null;
try { M = require('../../../../component-nma/cnma-multiarm.js'); } catch (_) { /* missing on main: tests below fail */ }

const textOf = (inp) => 'study | treat1 | treat2 | TE | seTE\n' + inp.studlab.map((s, i) => [s, inp.treat1[i], inp.treat2[i], inp.TE[i], inp.seTE[i]].join(' | ')).join('\n');
const fitCase = (c) => M.fit(textOf(c.input), { inactive: c.inactive || '', level: c.level, tauPreset: c.tau_preset, stats });
const near = (a, b, what, abs) => {
  if (b === null) return assert.equal(a, null, `${what}: R is NA, page ${a}`);
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= 1e-9 * (abs ? 1 : Math.max(1, Math.abs(b))), `${what}: page ${a} vs R ${b}`);
};
const ok = fixture.cases.filter((c) => !c.error && !c.comps_unident.length);
const unident = fixture.cases.filter((c) => !c.error && c.comps_unident.length);
const multi = (c) => new Set(c.input.studlab).size < c.input.studlab.length;

test('the multi-arm module exists and the page loads it in a panel', () => {
  assert.ok(M && typeof M.fit === 'function', 'component-nma/cnma-multiarm.js with fit()');
  assert.match(html, /<script src="cnma-multiarm\.js"><\/script>/);
  for (const id of ['cma-src', 'cma-inactive', 'cma-run', 'cma-csv', 'cma-rcall', 'cma-comp-body', 'cma-comb-body']) assert.match(html, new RegExp(`id="${id}"`));
});

test('fixture: netmeta 3.4 on Linde2016, Linde2015 and the page fixtures, with multi-arm and disconnected networks', () => {
  assert.match(fixture.provenance.netmeta, /^3\.4(\.0)?$/);
  assert.ok(ok.length >= 30, `${ok.length} identifiable cases`);
  assert.ok(ok.filter(multi).length >= 20, 'most cases have multi-arm studies');
  assert.ok(ok.some((c) => c.id === 'Linde2016' && c.network.k === 93));
  assert.ok(ok.some((c) => multi(c) && c.network.s > 1), 'a disconnected network with a multi-arm study');
  for (const c of ok) if (c.netcomb_maxdiff !== null) assert.ok(c.netcomb_maxdiff < 1e-10, `${c.id}: netcomb equals discomb`);
});

for (const c of ok) {
  test(`${c.id} ${c.setting} matches discomb (common and random components, combinations, Q, tau, I2, Q.diff, counts)`, () => {
    const r = fitCase(c);
    assert.deepEqual(r.network, c.network, 'network counts k, m, n, d, c, s');
    const comps = c.comps.map((x) => x.toLowerCase());
    assert.deepEqual(r.comps, [...comps].sort(), 'components');
    for (const model of ['common', 'random']) {
      comps.forEach((name, i) => {
        const g = r[model].components.find((x) => x.name === name);
        for (const k of ['est', 'se', 'lower', 'upper', 'z']) near(g[k], c[model].components[k][i], `${model} ${name} ${k}`);
        near(g.p, c[model].components.p[i], `${model} ${name} p`, true);
      });
      c.trts.forEach((t, i) => {
        const name = t.split('+').map((x) => x.trim().toLowerCase()).join('+');
        const g = r[model].combinations.find((x) => x.name === name);
        if (!g) return assert.equal(c[model].combinations.se[i], 0, `${t}: only the inactive treatment is left out`);
        for (const k of ['est', 'se', 'lower', 'upper']) near(g[k], c[model].combinations[k][i], `${model} ${t} ${k}`);
        near(g.p, c[model].combinations.p[i], `${model} ${t} p`, true);
      });
    }
    for (const k of ['Q_additive', 'tau', 'I2', 'lower_I2', 'upper_I2', 'Q_standard', 'Q_diff']) near(r[k], c[k], k, c[k] !== null && Math.abs(c[k]) < 1e-6);
    for (const k of ['pval_Q_additive', 'pval_Q_standard', 'pval_Q_diff']) near(r[k], c[k], k, true);
    for (const k of ['df_Q_additive', 'df_Q_standard', 'df_Q_diff']) assert.equal(r[k], c[k], k);
  });
}

test('unidentifiable components (R gives NA) are refused, not estimated', () => {
  for (const c of unident) assert.throws(() => fitCase(c), /not identifiable/, c.id);
});

test('with one study per row the panel equals the main two-arm engine (do no harm)', () => {
  for (const c of ok.filter((x) => x.id.startsWith('page-'))) {
    const rows = c.input.studlab.map((_, i) => `${c.input.treat1[i]} | ${c.input.treat2[i]} | ${c.input.TE[i]} | ${c.input.seTE[i]}`).join('\n');
    const main = ctx.cnmaResults(ctx.parse(rows), { model: 'random', level: c.level, tauPreset: c.tau_preset, inactive: 'control' });
    const r = fitCase(c);
    // Main's own text (no header, four fields) is read as main reads it, with a warning, and gives the same fit.
    const plain = M.fit(rows, { inactive: 'control', level: c.level, tauPreset: c.tau_preset, stats });
    assert.equal(plain.warnings.length, 1, 'headerless input warns');
    assert.match(plain.warnings[0], /No header with a study column/);
    assert.equal(r.warnings.length, 0, 'the header gives no warning');
    plain.random.components.forEach((x, i) => assert.equal(x.est, r.random.components[i].est));
    main.compRows.forEach((x, i) => { near(r.random.components[i].est, x.e, `${c.id} est`); near(r.random.components[i].se, x.se, `${c.id} se`); });
  }
});

test('parser rule: the study column is read only under an explicit header; otherwise main\'s reading with a warning', () => {
  const body = 'A | b | a | 0.2 | 0.1\nA | c | a | 0.5 | 0.1\nA | c | b | 0.3 | 0.1\nB | b | a | 0.1 | 0.2\nC | c | a | 0.4 | 0.2';
  assert.equal(M.fit('study | treat1 | treat2 | TE | seTE\n' + body, { inactive: 'a', stats }).multiarm.length, 1);
  assert.equal(M.fit('studlab|treat1|treat2|TE|seTE\n' + body, { inactive: 'a', stats }).multiarm.length, 1);
  // Five fields without the header: ambiguous; the main panel refuses such rows, and so does this one.
  assert.throws(() => M.fit(body, { inactive: 'a', stats }), /five fields but no header line/);
  // A study header with the wrong columns is refused rather than guessed.
  assert.throws(() => M.fit('study | TE | seTE | treat1 | treat2\n' + body, { inactive: 'a', stats }), /header with a study column must read/);
  // Four fields without a header: main's reading, every row its own study, and a warning.
  const four = body.split('\n').map((l) => l.split('|').slice(1).join('|')).join('\n');
  const r = M.fit(four, { inactive: 'a', stats });
  assert.equal(r.network.k, 5); assert.equal(r.multiarm.length, 0);
  assert.match(r.warnings[0], /each row is read as its own two-arm study/);
  // A header-shaped first line without a study column is not a header: it is a malformed main-format row.
  assert.throws(() => M.fit('treat1 | treat2 | TE | seTE\n' + four, { inactive: 'a', stats }), /Line 1: effect must be a number/);
});

test('a multi-arm study entered as independent rows differs: the correction matters', () => {
  const c = ok.find((x) => x.id === 'Linde2016' && x.setting === 'S1');
  const indep = { ...c, input: { ...c.input, studlab: c.input.studlab.map((_, i) => 'row' + i) } };
  const r = fitCase(indep);
  const i = c.comps.findIndex((x) => x === 'SSRI');
  assert.ok(Math.abs(r.random.components.find((x) => x.name === 'ssri').se - c.random.components.se[i]) > 1e-4);
});

test('malformed multi-arm studies are refused with a reason', () => {
  const base = 'study | treat1 | treat2 | TE | seTE\nA | b | a | 0.2 | 0.1\nA | c | a | 0.5 | 0.1\nA | c | b | 0.3 | 0.1\nB | b | a | 0.1 | 0.2\nC | c | a | 0.4 | 0.2';
  assert.doesNotThrow(() => M.fit(base, { inactive: 'a', stats }));
  assert.throws(() => M.fit(base.replace('A | c | b | 0.3', 'A | c | b | 0.9'), { inactive: 'a', stats }), /inconsistent multi-arm effects/);
  assert.throws(() => M.fit(base.replace('\nA | c | b | 0.3 | 0.1', ''), { inactive: 'a', stats }), /need 3 contrasts/);
  assert.throws(() => M.fit(base.replace('A | c | b | 0.3 | 0.1', 'A | b | a | 0.2 | 0.1'), { inactive: 'a', stats }), /need 3 contrasts|duplicate/);
  assert.throws(() => M.fit(base.replace('A | c | b | 0.3 | 0.1', 'A | c | b | 0.3 | 0.5'), { inactive: 'a', stats }), /negative arm variance/);
  assert.throws(() => M.fit(base + '\nD | b+c | a | 0.6 | 0.2\nD | c+b | a | 0.6 | 0.2', { inactive: 'a', stats }), /same components/);
});

test('CSV carries both models with full precision and the R call names discomb', () => {
  const c = ok.find((x) => x.id === 'panel-example' && x.setting === 'S2');
  const r = fitCase(c);
  const lines = M.csv(r).trim().split('\n');
  assert.equal(lines[0], 'model,type,name,estimate,se,lower,upper,z,p');
  assert.ok(lines.some((l) => l.startsWith('random,component,drug,' + r.random.components[0].est)));
  assert.match(M.rCall(r), /netmeta::discomb\(TE, seTE, treat1, treat2, studlab, inactive = "placebo", level\.ma = 0\.9, tau\.preset = 0\.15\)/);
});

test('CSV distinguishes an inactive component named none from no inactive component', () => {
  const example = html.match(/<textarea id="cma-src"[^>]*>([\s\S]*?)<\/textarea>/)[1].replace(/placebo/g, 'none');
  const inactive = M.fit(example, { inactive: 'none', stats });
  const active = M.fit(example, { inactive: '', stats });
  assert.equal(inactive.comps.length, 3);
  assert.equal(active.comps.length, 4);
  assert.ok(!inactive.comps.includes('none'));
  assert.ok(active.comps.includes('none'));
  const setting = (r) => M.csv(r).split('\n').find((line) => line.startsWith(',setting,inactive,'));
  assert.equal(setting(inactive), ',setting,inactive,none,,,,,');
  assert.equal(setting(active), ',setting,inactive,,,,,,');
});
