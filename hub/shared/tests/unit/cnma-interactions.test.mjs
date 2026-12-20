// component-nma: interaction terms in the component network meta-analysis, as netmeta 3.4
// createC(C, comb.ia =) + discomb(..., C.matrix =) / netcomb(net, C.matrix =).
// Expected values come only from component-nma/validate/interactions-reference.json, written by
// component-nma/validate/interactions-reference.R (netmeta's Linde2016 data and seeded simulated networks; R and
// package versions in its provenance block).
// Tolerance, fixed before comparing: 1e-9 relative to max(1, |R|) for estimates, SEs, limits, z, Q and tau; p-values
// 1e-9 absolute.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const html = read('component-nma/index.html');
const ref = JSON.parse(read('component-nma/validate/interactions-reference.json'));

const ctx = vm.createContext({ document: { getElementById: () => null } });
vm.runInContext(html.slice(html.indexOf('    // Cycle 7.1'), html.indexOf('    function run()')), ctx);
const stats = { isquared: ctx.isquared, chisqUpper: ctx.chisqUpper, normQuantile: ctx.normQuantile, pTwoSided: ctx.pTwoSided };
const M = require('../../../../component-nma/cnma-multiarm.js');
let P = null;
try { P = require('../../../../component-nma/cnma-interactions.js'); } catch (_) { /* missing before the change: tests below fail */ }

const nets = new Map(ref.networks.map((n) => [n.id, n]));
const textOf = (inp) => 'study | treat1 | treat2 | TE | seTE\n' + inp.studlab.map((s, i) => [s, inp.treat1[i], inp.treat2[i], inp.TE[i], inp.seTE[i]].join(' | ')).join('\n');
const opts = (c, withIa) => Object.assign({ inactive: c.inactive || '', level: c.level, tauPreset: c.tau_preset, stats }, withIa ? { interactions: c.interactions.map((x) => x.split('+')) } : {});
const fitCase = (c) => M.fit(textOf(nets.get(c.id)), opts(c, true));
const near = (a, b, what, abs) => {
  if (b === null) return assert.equal(a, null, `${what}: R is NA, page ${a}`);
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= 1e-9 * (abs ? 1 : Math.max(1, Math.abs(b))), `${what}: page ${a} vs R ${b}`);
};
const normComp = (x) => x.split(' * ').map((s) => s.trim().toLowerCase()).sort().join(' * ');
const normTrt = (t) => t.split('+').map((x) => x.trim().toLowerCase()).join('+');
const full = (c) => !c.error && c.added.length === c.interactions.length && !c.comps_unident.length;
const ok = ref.cases.filter(full);
const notOk = ref.cases.filter((c) => !c.error && !full(c));

test('the interaction panel exists and the page loads it', () => {
  assert.ok(P && typeof P.parseList === 'function' && typeof P.compare === 'function', 'component-nma/cnma-interactions.js');
  assert.match(html, /<script src="cnma-interactions\.js" defer><\/script>/);
});

test('reference: netmeta 3.4 on at least 12 networks, with multi-arm studies, a disconnected network and two interactions at once', () => {
  assert.match(ref.provenance.netmeta, /^3\.4(\.0)?$/);
  assert.ok(ref.networks.length >= 12, `${ref.networks.length} networks`);
  assert.deepEqual(ref.cases.filter((c) => c.error).map((c) => `${c.id} ${c.interactions}: ${c.error}`), []);
  assert.ok(ok.length >= 40, `${ok.length} identifiable fits`);
  assert.ok(ok.some((c) => c.network.s > 1), 'a disconnected network');
  assert.ok(ok.some((c) => c.interactions.length === 2), 'two interactions together');
  assert.ok(ok.some((c) => c.id === 'Linde2016'), 'netmeta\'s Linde2016');
  for (const c of ok) if (c.netcomb_maxdiff !== null) assert.ok(c.netcomb_maxdiff < 1e-9, `${c.id}: netcomb equals discomb (${c.netcomb_maxdiff})`);
});

for (const c of ok) {
  test(`${c.id} ${c.setting} + ${c.interactions.join(', ')} matches discomb with the interaction C matrix`, () => {
    const r = fitCase(c);
    assert.deepEqual(r.network, c.network, 'network counts k, m, n, d, c, s');
    assert.deepEqual(r.comps.map(normComp).sort(), c.comps.map(normComp).sort(), 'terms');
    assert.equal(r.interactions.length, c.interactions.length);
    for (const model of ['common', 'random']) {
      c.comps.forEach((name, i) => {
        const g = r[model].components.find((x) => normComp(x.name) === normComp(name));
        assert.ok(g, `term ${name}`);
        for (const k of ['est', 'se', 'lower', 'upper', 'z']) near(g[k], c[model].components[k][i], `${model} ${name} ${k}`);
        near(g.p, c[model].components.p[i], `${model} ${name} p`, true);
      });
      c.trts.forEach((t, i) => {
        const g = r[model].combinations.find((x) => x.name === normTrt(t));
        if (!g) return assert.ok(c[model].combinations.se[i] === 0 || c[model].combinations.se[i] === null, `${t}: only the inactive treatment is left out`);
        for (const k of ['est', 'se', 'lower', 'upper']) near(g[k], c[model].combinations[k][i], `${model} ${t} ${k}`);
        near(g.p, c[model].combinations.p[i], `${model} ${t} p`, true);
      });
    }
    for (const k of ['Q_additive', 'tau', 'I2', 'lower_I2', 'upper_I2', 'Q_standard', 'Q_diff']) near(r[k], c[k], k, c[k] !== null && Math.abs(c[k]) < 1e-6);
    for (const k of ['pval_Q_additive', 'pval_Q_diff']) near(r[k], c[k], k, true);
    for (const k of ['df_Q_additive', 'df_Q_standard', 'df_Q_diff']) assert.equal(r[k], c[k], k);
    // test of the interactions = difference of R's two Q statistics
    const cmp = P.compare(M.fit(textOf(nets.get(c.id)), opts(c, false)), r, stats);
    near(cmp.Q, c.base_Q_additive - c.Q_additive, 'Q of the interaction test', true);
    assert.equal(cmp.df, c.interactions.length);
    assert.equal(c.base_df_Q_additive - c.df_Q_additive, c.interactions.length, 'R loses one df per interaction');
  });
}

test('interactions R cannot identify (NA, or left out by createC with a warning) are refused by name', () => {
  for (const c of notOk) assert.throws(() => fitCase(c), /cannot be estimated|cannot be told apart|not identifiable/, `${c.id} ${c.interactions}`);
});

test('do no harm: without interactions the fit is the additive fit, bit for bit', () => {
  for (const c of ok.slice(0, 8)) {
    const a = M.fit(textOf(nets.get(c.id)), opts(c, false)), b = M.fit(textOf(nets.get(c.id)), Object.assign(opts(c, false), { interactions: [] }));
    assert.deepEqual(a.common, b.common); assert.equal(a.Q_additive, b.Q_additive); assert.deepEqual(b.interactions, []);
  }
});

test('input rules: bad interaction lines are refused with the line named', () => {
  assert.deepEqual(P.parseList('drug+exercise\n\n A + B +c '), [['drug', 'exercise'], ['a', 'b', 'c']]);
  assert.throws(() => P.parseList('drug'), /line 1.*at least two components/i);
  assert.throws(() => P.parseList('a+b\na*b'), /line 2.*separated by \+/i);
  const text = 'study | treat1 | treat2 | TE | seTE\n1 | a | p | 0.1 | 0.1\n2 | b | p | 0.2 | 0.1\n3 | a+b | p | 0.5 | 0.1\n4 | a+b | a | 0.3 | 0.1\n5 | c | p | 0.3 | 0.1';
  assert.throws(() => M.fit(text, { inactive: 'p', stats, interactions: [['a', 'x']] }), /"x" is not an active component/);
  assert.throws(() => M.fit(text, { inactive: 'p', stats, interactions: [['a', 'c']] }), /no treatment contains a and c together/);
  assert.throws(() => M.fit(text, { inactive: 'p', stats, interactions: [['a', 'b'], ['b', 'a']] }), /given twice/);
  assert.deepEqual(P.candidates(['a', 'a+b', 'p', 'a+b+c', 'p+c'], 'p'), ['a+b', 'a+c', 'b+c']);
  const r = M.fit(text, { inactive: 'p', stats, interactions: [['b', 'a']] });
  assert.deepEqual(r.interactions, ['a * b']);
  assert.match(P.rCode(M.parse(text, []), r), /createC\(C, comb\.ia = "a\+b"\)/);
  assert.match(P.csv(r, P.compare(M.fit(text, { inactive: 'p', stats }), r, stats)), /common,interaction,a \* b,/);
});
