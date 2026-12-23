// nma-inconsistency: impact of single studies (netmeta::netimpact) and pairwise meta-analyses of the direct
// comparisons (netmeta::netpairwise). Expected values come only from nma-inconsistency/validate/netimpact-reference.json,
// written by validate/netimpact-reference.R (netmeta 3.4-0, meta 8.3-0: netmeta's own data sets and seeded
// simulated networks). The network refits are the page's own engine, run in node:vm (tests/numerics-harness.mjs).
// Tolerances, fixed before comparing: impact 1e-8 absolute (one SE is set to 1000 * max(SE) in both R and the page, which
// costs both about six digits in the refit); pairwise estimates, SEs, limits, Q, tau2 (DL) 1e-9
// relative to max(1, |R|); tau2 and the random-effects results under REML / ML 1e-7 (iterative in R); p 1e-9 absolute.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { harness } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const ref = JSON.parse(read('nma-inconsistency/validate/netimpact-reference.json'));
const html = read('nma-inconsistency/index.html');
let N = null;
try { N = require('../../../../nma-inconsistency/net-impact.js'); } catch (_) { /* missing before the change: tests below fail */ }

const { c: page } = harness();
const E = { fitNMA: page.fitNMA };
const csvOf = (inp) => inp.studlab.map((s, i) => [inp.treat1[i], inp.treat2[i], inp.TE[i], inp.seTE[i], s].map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\n');
const rowsOf = (c) => page.parse(csvOf(c.input));
const key = (a, b) => (a < b ? a + '\u0000' + b : b + '\u0000' + a);
const near = (a, b, tol, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b} (difference ${a - b})`);

test('the module exists and the page loads it', () => {
  assert.ok(N && typeof N.impact === 'function' && typeof N.pairwise === 'function', 'nma-inconsistency/net-impact.js');
  assert.match(html, /<script src="net-impact\.js" defer><\/script>/);
});

test('reference: netmeta 3.4 on at least 12 networks, with and without multi-arm studies', () => {
  assert.match(ref.provenance.netmeta, /^3\.4(\.0)?$/);
  assert.ok(ref.cases.length >= 12, `${ref.cases.length} networks`);
  assert.ok(ref.cases.filter((c) => c.impact !== null).length >= 12, 'netimpact reference on at least 12 networks');
  const multi = (c) => new Set(c.input.studlab).size < c.input.studlab.length;
  assert.ok(ref.cases.filter(multi).length >= 6 && ref.cases.some((c) => !multi(c)));
  for (const c of ref.cases) for (const m of ['DL', 'REML', 'ML']) assert.equal(c.pairwise[m].error, undefined, `${c.id} ${m}`);
});

for (const c of ref.cases) {
  test(`${c.id}: page accepts the network and its DL tau equals netmeta's`, () => {
    const rows = rowsOf(c);
    assert.equal(rows.length, c.input.studlab.length);
    assert.equal(page.inputIssue(rows), null, 'page gate');
    near(Math.sqrt(page.estimateTau2(rows, 'DL')), c.tau, 1e-9, 'tau');
  });
  // netimpact refits the network once per study (slow in webR): networks above 30 studies are in the netpairwise
  // check only, and the preset-tau setting covers networks up to 20 studies.
  for (const [name, R, tauOf] of [['DL tau', c.impact, (rows) => page.estimateTau2(rows, 'DL')], ['preset tau', c.impact_preset, () => c.tau_preset ** 2]].filter((x) => x[1] !== null)) {
    test(`${c.id}: netimpact, common and random (${name})`, () => {
      const rows = rowsOf(c);
      const col = new Map(R.comparisons.map((s, j) => { const [a, b] = s.split(c.sep_trts); return [key(a, b), j]; }));
      assert.equal(col.size, R.comparisons.length, 'comparison labels split cleanly');
      // netimpact's own numbers are wrong when a study has SE < 0.122 * max(SE) (MASS::ginv drops its variance once one
      // SE is set to 1000 * max(SE)); the reference then also holds netimpact's formula on netmeta's Lplus matrices.
      const ses = rows.map((x) => x.se), ginvSafe = Math.min(...ses.map((x) => x * x)) > Math.sqrt(Number.EPSILON) * (1000 * Math.max(...ses)) ** 2 * 4;
      for (const [model, t2, M] of [['common', 0, R.common_lplus], ['random', tauOf(rows), R.random_lplus], ...(ginvSafe && name === 'DL tau' ? [['common', 0, R.common]] : [])]) {
        const r = N.impact(E, rows, t2);
        assert.equal(r.studies.length, R.studies.length); assert.equal(r.comparisons.length, R.comparisons.length);
        near(r.seIgnore, R.seTE_ignore, 1e-12, 'seTE.ignore');
        r.studies.forEach((s, i) => {
          const ri = R.studies.indexOf(s);
          assert.ok(ri >= 0, `study ${s}`);
          r.comparisons.forEach(([a, b], j) => {
            const x = M[ri][col.get(key(a, b))];
            assert.ok(Math.abs(r.matrix[i][j] - x) <= 1e-8, `${model} impact of ${s} on ${a}:${b}: page ${r.matrix[i][j]} vs R ${x}`);
          });
        });
      }
    });
  }
  for (const method of ['DL', 'REML', 'ML']) {
    test(`${c.id}: netpairwise, method.tau = ${method}`, () => {
      const R = c.pairwise[method];
      const r = N.pairwise(rowsOf(c), { method, chiSqSF: page.chiSqSF });
      // netpairwise also lists a comparison whose only study netmeta left out (no estimable effect): k = 0, all NA.
      const live = R.comparisons.filter((_, j) => R.k[j] > 0);
      assert.equal(r.comparisons.length, live.length, 'number of direct comparisons');
      const tolR = method === 'DL' ? 1e-9 : 1e-7;
      R.comparisons.forEach((s, j) => {
        if (!(R.k[j] > 0)) return;
        const [a, b] = s.split(c.sep_trts);
        const g = r.comparisons.find((x) => key(x.a, x.b) === key(a, b));
        assert.ok(g, `comparison ${s}`);
        const sign = g.a === a ? 1 : -1, w = `${s} ${method}`;
        assert.equal(g.k, R.k[j], `${w} k`);
        near(sign * g.common.est, R.TE_common[j], 1e-9, `${w} common`); near(g.common.se, R.se_common[j], 1e-9, `${w} common SE`);
        near(sign > 0 ? g.common.lower : -g.common.upper, R.lower_common[j], 1e-9, `${w} common lower`);
        near(sign > 0 ? g.common.upper : -g.common.lower, R.upper_common[j], 1e-9, `${w} common upper`);
        assert.ok(Math.abs(g.common.p - R.p_common[j]) <= 1e-9, `${w} common p`);
        near(sign * g.random.est, R.TE_random[j], tolR, `${w} random`); near(g.random.se, R.se_random[j], tolR, `${w} random SE`);
        near(sign > 0 ? g.random.lower : -g.random.upper, R.lower_random[j], tolR, `${w} random lower`);
        near(sign > 0 ? g.random.upper : -g.random.lower, R.upper_random[j], tolR, `${w} random upper`);
        if (g.k === 1) { assert.equal(R.tau2[j], null, `${w}: R has no tau2 for one study`); assert.equal(g.tau2, null); return; }
        near(g.tau2, R.tau2[j], tolR, `${w} tau2`); near(g.Q, R.Q[j], 1e-9, `${w} Q`); assert.equal(g.df, g.k - 1);   // meta's df.Q.w is not one value per comparison, so it is not compared
        assert.ok(Math.abs(g.pQ - R.p_Q[j]) <= 1e-9, `${w} p of Q`);
        near(g.I2, R.I2[j], 1e-9, `${w} I2`);
        if (R.lower_I2[j] === null) assert.equal(g.lowerI2, null, `${w} I2 interval`);
        else { near(g.lowerI2, R.lower_I2[j], 1e-9, `${w} I2 lower`); near(g.upperI2, R.upper_I2[j], 1e-9, `${w} I2 upper`); }
      });
    });
  }
}

test('R fault on record: with a study SE below 0.122 x the largest SE, netimpact() itself is far from the values its own Lplus matrices give', () => {
  // netmeta 3.4 takes seTE.common through MASS::ginv(Cov0); with one SE at 1000 * max(SE) every variance below
  // sqrt(eps) * (1000 * max SE)^2 is dropped from the refit. The page agrees with the Lplus values (tests above).
  const hit = [];
  for (const c of ref.cases.filter((x) => x.impact !== null)) {
    const R = c.impact; let worst = 0;
    R.common.forEach((row, i) => row.forEach((x, j) => { worst = Math.max(worst, Math.abs(x - R.common_lplus[i][j])); }));
    const ratio = Math.min(...c.input.seTE) / Math.max(...c.input.seTE);
    if (worst > 1e-6) hit.push(c.id);
    assert.equal(worst > 1e-6, ratio < 0.122, `${c.id}: smallest / largest SE ${ratio}, netimpact off by ${worst}`);
  }
  assert.deepEqual(hit.sort(), ['dietaryfat', 'smokingcessation']);
  const d = ref.cases.find((x) => x.id === 'dietaryfat').impact, i = d.studies.indexOf('2 DART'), j = d.comparisons.indexOf('1:2');
  assert.ok(Math.abs(d.common[i][j] - 0.792) < 1e-3 && Math.abs(d.common_lplus[i][j] - 0.162) < 1e-3, `netimpact ${d.common[i][j]}, Lplus ${d.common_lplus[i][j]}`);
});

test('impact is the share of precision: 0 for a comparison a study cannot inform, below 1, and 1 - (SE/SE without)^2 with the study truly removed (to 1e-5)', () => {
  const c = ref.cases.find((x) => x.id === 'sim-5t-2arm');
  const rows = rowsOf(c);
  const r = N.impact(E, rows, 0);
  for (const row of r.matrix) for (const x of row) assert.ok(x >= 0 && x < 1);
  const se = (rs, a, b) => { const f = page.fitNMA(rs, a, 0); const i = f.idx[b] - 1; return Math.sqrt(f.cov[i][i]); };
  let checked = 0;
  r.studies.forEach((s, i) => {
    const rest = rows.filter((x) => x.study !== s);
    if (page.inputIssue(rest)) return;   // removing the study disconnects the network: no exact counterpart
    r.comparisons.forEach(([a, b], j) => { const exact = 1 - (se(rows, a, b) / se(rest, a, b)) ** 2; assert.ok(Math.abs(r.matrix[i][j] - exact) < 1e-5, `${s} ${a}:${b}`); checked++; });
  });
  assert.ok(checked > 50);
});

test('R code and CSV carry the analysis', () => {
  const c = ref.cases.find((x) => x.id === 'sim-3t');
  const rows = rowsOf(c), tau2 = page.estimateTau2(rows, 'DL');
  const state = { rows, model: 'DL', tau2, impact: N.impact(E, rows, tau2), pairwise: N.pairwise(rows, { method: 'DL', chiSqSF: page.chiSqSF }) };
  const code = N.rCode(state);
  assert.match(code, /netimpact\(net\)/); assert.match(code, /netpairwise\(net, method\.tau = "DL"/); assert.match(code, /tau\.preset = /);
  assert.doesNotMatch(N.rCode(Object.assign({}, state, { model: 'FE', tau2: 0 })), /tau\.preset/);
  const lines = N.csv(state).trim().split('\n');
  assert.equal(lines.length, 1 + state.impact.studies.length * state.impact.comparisons.length + state.pairwise.comparisons.length);
});
