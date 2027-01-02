// PooledSubgroup: parsing, refusals, the chi-square tail against R's pchisq, the subgroup-difference test in closed form for two subgroups,
// "a subgroup is the same model with only the effect replaced", and the hand-off. The base-R fixture comparison is in
// hta-pooled-subgroup-r-validation.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const { PooledSubgroup: G, PooledModel: M, PooledTree: T, PooledSurvival: S } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/decisionTree.js', 'engine/pooledTree.js', 'engine/partitioned_survival.js', 'engine/pooledSurvival.js', 'engine/pooledSubgroup.js'], ['PooledSubgroup', 'PooledModel', 'PooledTree', 'PooledSurvival']);
const mk = () => ({ effect: { measure: 'HR', logEst: Math.log(0.7), se: 0.1 }, baseline: { pEvent: 0.15, dBg: 0.02, dProg: 0.2 }, costs: { drugInt: 6000, drugComp: 500, well: 800, prog: 4000 }, utilities: { well: 0.85, prog: 0.6 },
  settings: { horizon: 10, counting: 'beginning', discountCosts: 0.035, discountQalys: 0.035 }, uncertainty: { pEvent: 0.03, uWell: 0.03, cProg: 800, drugInt: 500 } });
const near = (a, b, tol, m) => assert.ok(relDiff(a, b) <= tol || Math.abs(a - b) <= 1e-12, `${m}: ${a} vs ${b}`);
const W = [0, 20000, 30000, 100000];

test('chi-square upper tail equals R pchisq(lower.tail = FALSE) (values printed by R 4.6.0) to 1e-12 relative', () => {
  const R = [[1, 1, 0.317310507862914], [2, 1, 0.157299207050284], [3.84, 1, 0.0500435212487052], [5.99, 2, 0.0500366270865863], [10, 3, 0.0185661354630432], [0.5, 1, 0.479500122186953], [25, 4, 5.03098178230621e-05], [100, 5, 5.28514836094324e-20], [0.001, 2, 0.999500124979169], [7.815, 3, 0.0499939029748839]];
  R.forEach(([q, df, p]) => assert.ok(relDiff(G.chisqUpper(q, df), p) <= 1e-12, `q ${q} df ${df}: ${G.chisqUpper(q, df)} vs ${p}`));
  assert.equal(G.chisqUpper(0, 3), 1); assert.ok(Number.isNaN(G.chisqUpper(-1, 1))); assert.ok(Number.isNaN(G.chisqUpper(1, 0)));
  assert.ok(relDiff(G.chisqUpper(1.0001 * 100, 5), 5.28514836094324e-20) > 1e-3, 'the comparison can fail: a shifted q differs');
});

test('parsing: separators per line, quotes not needed, and every refusal names its line', () => {
  const ok = G.parseLines('Men; 0.6; 0.45; 0.8; 6\nWomen\t0.9\t0.7\t1.15\n\nOlder, frail; 0.75; 0.5; 1.1; 3\n'); assert.equal(ok.errors.length, 0); assert.equal(ok.rows.length, 3); assert.equal(ok.rows[0].k, 6); assert.equal(ok.rows[1].k, null); assert.equal(ok.rows[2].name, 'Older, frail'); assert.equal(ok.rows[1].ratio, 0.9);
  const bad = (t, re) => { const r = G.parseLines(t); assert.ok(r.errors.length && re.test(r.errors.join('|')) && r.rows.length === 0, t + ' -> ' + r.errors.join('|')); };
  bad('', /at least one/); bad('A,1,0.5,1,5', /not a separator/); bad('A; 1; 0,5; 1,5', /comma: write decimals with a point/); bad('A; 1; 0.5; 2; 1,5', /comma/); bad('   \n\n', /at least one/); bad('A; 1; 0.5', /give name/); bad('A; 1; 0.5; 2; 3; 4', /give name/); bad('A; x; 0.5; 2', /numbers/); bad('A; ; 0.5; 2', /numbers/); bad('A; 0.5; 0.6; 2', /0 < lower/); bad('A; 1; 0.5; 0.5', /0 < lower/); bad('A; 1; 0; 2', /0 < lower/); bad('A; -1; -2; 2', /0 < lower/);
  bad('A; 1; 0.5; 2; 0', /whole number/); bad('A; 1; 0.5; 2; 2.5', /whole number/); bad('; 1; 0.5; 2', /name/); bad('A; 1; 0.5; 2\na; 1; 0.5; 2', /used twice/); bad('A; NaN; 0.5; 2', /numbers/); bad('A; Infinity; 0.5; Infinity', /numbers/);
  bad('x; 1; 0.5; 2\nfine; 1; 0.5', /Line 2/); bad(Array.from({ length: 13 }, (_, i) => 'g' + i + '; 1; 0.5; 2').join('\n'), /At most 12/); bad('a'.repeat(61) + '; 1; 0.5; 2', /1 to 60/);
  const weird = G.parseLines('__proto__; 1; 0.5; 2\nconstructor; 1; 0.5; 2'); assert.equal(weird.errors.length, 0); assert.equal(weird.rows.length, 2);
});

test('a subgroup is the same model with ONLY the effect replaced; the overall model is untouched; standard errors come from the intervals', () => {
  const s = mk(), rows = G.parseLines('A; 0.5; 0.3; 0.83; 5\nB; 0.95; 0.7; 1.3; 4').rows, r = G.run(M, s, rows, { ci: 'z', wtps: W, n: 0 });
  assert.equal(r.errors.length, 0); assert.equal(r.rows.length, 2); assert.equal(JSON.stringify(s), JSON.stringify(mk()), 'the spec was not changed');
  rows.forEach((g, i) => { const se = (Math.log(g.hi) - Math.log(g.lo)) / (2 * 1.959963984540054), one = M.run(Object.assign({}, s, { effect: Object.assign({}, s.effect, { logEst: Math.log(g.ratio), se }) }), null, W), o = r.rows[i];
    near(o.se, se, 1e-12, 'se'); near(o.incrementalCost, one.incrementalCost, 1e-14, 'dC'); near(o.incrementalQaly, one.incrementalQaly, 1e-14, 'dQ'); assert.equal(o.quadrant, one.quadrant); W.forEach(w => near(o.nmb[w], one.nmb[w], 1e-14, 'nmb ' + w)); });
  assert.ok(r.rows[0].incrementalQaly > r.rows[1].incrementalQaly, 'the stronger effect gives more QALYs');
  const hk = G.run(M, s, rows, { ci: 'hk', wtps: W, n: 0 }); const q = M.qt(0.975, 4); near(hk.rows[0].se, (Math.log(0.83) - Math.log(0.3)) / (2 * q), 1e-12, 'hk se (k-1 = 4 df)');
  const noK = G.run(M, s, G.parseLines('A; 0.5; 0.3; 0.83').rows, { ci: 'hk', wtps: W, n: 0 }); assert.ok(noK.errors.length && /needs its number of studies/.test(noK.errors[0]));
});

test('the test for subgroup differences: two subgroups in closed form (z squared), several subgroups by hand, identical subgroups give Q = 0 and p = 1', () => {
  const s = mk(), g = (t, ci) => G.run(M, s, G.parseLines(t).rows, { ci: ci || 'z', wtps: W, n: 0 });
  const r = g('A; 0.5; 0.3; 0.83\nB; 0.95; 0.7; 1.3'), z = 1.959963984540054, se1 = (Math.log(0.83) - Math.log(0.3)) / (2 * z), se2 = (Math.log(1.3) - Math.log(0.7)) / (2 * z), zz = (Math.log(0.5) - Math.log(0.95)) / Math.sqrt(se1 * se1 + se2 * se2);
  near(r.test.q, zz * zz, 1e-12, 'Q = z^2'); assert.equal(r.test.df, 1); near(r.test.p, G.chisqUpper(zz * zz, 1), 1e-14, 'p'); const erfcP = 2 * (1 - 0.5 * (1 + (() => { const x = Math.abs(zz) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x); return 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); })())); assert.ok(Math.abs(r.test.p - erfcP) < 2e-7, 'p equals 2(1 - Phi(|z|)): ' + r.test.p + ' vs ' + erfcP);
  const three = g('A; 0.5; 0.3; 0.83\nB; 0.95; 0.7; 1.3\nC; 0.7; 0.55; 0.9'), se = ['0.3 0.83', '0.7 1.3', '0.55 0.9'].map(t => { const [lo, hi] = t.split(' ').map(Number); return (Math.log(hi) - Math.log(lo)) / (2 * z); }), l = [0.5, 0.95, 0.7].map(Math.log), w = se.map(x => 1 / (x * x)), lb = w.reduce((a, x, i) => a + x * l[i], 0) / w.reduce((a, x) => a + x, 0), Q = w.reduce((a, x, i) => a + x * (l[i] - lb) ** 2, 0);
  near(three.test.q, Q, 1e-12, 'Q of three'); assert.equal(three.test.df, 2);
  const same = g('A; 0.7; 0.5; 0.98\nB; 0.7; 0.4; 1.2'); assert.ok(same.test.q < 1e-20 && same.test.p === 1, 'identical ratios: ' + same.test.q + ' ' + same.test.p);
  assert.equal(g('A; 0.7; 0.5; 0.98').test, null);
});

test('all three model types: the subgroup rows equal that model run with the replaced effect, with and without the probabilistic run', () => {
  const tree = { effect: { measure: 'HR', logEst: Math.log(0.7), se: 0.1 }, tree: { pEvent: 0.2, timeFrame: 1, utility: 0.8, qalyLoss: 0.3, costs: { drugInt: 1500, drugComp: 200, event: 8000, noEvent: 100 } }, uncertainty: { pEvent: 0.03, utility: 0.05, qalyLoss: 0.05, drugInt: 150 } };
  const surv = { effect: { measure: 'HR', logEst: Math.log(0.7), se: 0.1 }, target: 'pfs', pfs: { dist: 'weibull', scale: 1.5, shape: 1.2 }, os: { dist: 'weibull', scale: 4, shape: 1.1 }, costs: { drugInt: 9000, drugComp: 2000, pfs: 6000, prog: 12000, death: 4000 }, utilities: { pfs: 0.78, prog: 0.55 }, settings: { horizon: 5, cycle: 1 / 12, counting: 'life-table', discountCosts: 0.035, discountQalys: 0.035 }, uncertainty: { drugInt: 6000, cPfs: 600 } };
  for (const [name, P, spec] of [['Markov', M, mk()], ['tree', T, tree], ['survival', S, surv]]) {
    const rows = G.parseLines('X; 0.55; 0.4; 0.76\nY; 0.9; 0.7; 1.16').rows, r = G.run(P, spec, rows, { ci: 'z', wtps: W, n: 200, seed: 5 });
    assert.equal(r.errors.length, 0, name + ' ' + r.errors.join('|')); assert.equal(r.rows[0].draws, 200, name);
    rows.forEach((g, i) => { const s2 = G.withEffect(spec, g, 'z'), d = P.run(s2, null, W), p = P.psa(s2, 200, 5, W, 'confidence'), o = r.rows[i]; near(o.icer, d.icer, 1e-14, name + ' icer'); near(o.incrementalCost, d.incrementalCost, 1e-14, name + ' dC');
      o.probCE.forEach((c, k) => near(c.prob, p.ceac[k].prob, 1e-14, name + ' pCE ' + c.wtp)); });
    assert.ok(r.rows[0].probCE.some(c => c.prob > 0 && c.prob < 1) || r.rows[1].probCE.some(c => c.prob > 0 && c.prob < 1), name + ' the probabilistic part is not vacuous');
  }
});

test('refusals of the run: no rows, too many, an invalid interval, a model error named by subgroup', () => {
  const s = mk(), bad = (r, re) => assert.ok(r.errors.length && re.test(r.errors.join('|')) && !r.rows, r.errors.join('|'));
  bad(G.run(M, s, [], {}), /at least one/); bad(G.run(M, s, Array.from({ length: 13 }, (_, i) => ({ name: 'g' + i, ratio: 1, lo: 0.5, hi: 2, k: null })), {}), /At most 12/);
  bad(G.run(M, s, [{ name: 'Q', ratio: 1, lo: 2, hi: 0.5, k: null }], {}), /Subgroup "Q"/);
  const OR = Object.assign(mk(), { baseline: { pEvent: 0, dBg: 0.02, dProg: 0.2 }, effect: { measure: 'OR', logEst: Math.log(0.7), se: 0.1 } }); bad(G.run(M, OR, G.parseLines('Z; 0.6; 0.4; 0.9').rows, {}), /Subgroup "Z".*baseline risk of 0/i);
});

test('hand-off: a new block, no existing field changes, the test and the 30,000 figures are carried, nothing is added for a refused run', () => {
  const s = mk(), r = G.run(M, s, G.parseLines('A; 0.5; 0.3; 0.83; 5\nB; 0.95; 0.7; 1.3; 4').rows, { ci: 'hk', wtps: W.concat([30000]), n: 200, seed: 3 }), h0 = { icer_per_qaly: 7, nice_reference_case_flags: ['x'] }, h = G.applyToHandoff(JSON.parse(JSON.stringify(h0)), r, { source: 'typed_by_user' });
  assert.equal(h.icer_per_qaly, 7); assert.equal(h.nice_reference_case_flags.join(), 'x'); const b = h.subgroups; assert.equal(b.rows.length, 2); assert.equal(b.source, 'typed_by_user'); assert.equal(b.effect_interval_method, 'hartung_knapp'); assert.equal(b.exploratory, true);
  assert.equal(b.difference_test.method, 'cochran_q_between_subgroups'); assert.equal(b.difference_test.df, 1); assert.equal(b.rows[0].studies, 5); near(b.rows[0].nmb_at_30k, r.rows[0].nmb[30000], 1e-15, 'nmb30'); assert.equal(typeof b.rows[0].prob_cost_effective_at_30k, 'number');
  assert.equal(Object.keys(G.applyToHandoff(JSON.parse(JSON.stringify(h0)), { errors: ['no'] })).join(), Object.keys(h0).join());
});

// ---- found by an independent review of this module ------------------------------------------------------------------------------------------------
test('an interval whose limits are distinct but give a zero (or absurdly small) standard error is refused by name, not turned into a missing test', () => {
  const s = Object.assign(mk(), { baseline: { pEvent: 0.15, dBg: 0, dProg: 0.2 } });
  const r = G.run(M, s, [{ name: 'A', ratio: 1e100, lo: 1e100, hi: 1.0000000000000002e100, k: null }, { name: 'B', ratio: 1, lo: 0.5, hi: 2, k: null }], { ci: 'z', wtps: W, n: 0 });
  assert.ok(r.errors.length && /Subgroup "A".*too narrow/.test(r.errors[0]) && !r.rows, JSON.stringify(r.errors));
  const ok = G.run(M, mk(), G.parseLines('A; 0.7; 0.699; 0.701\nB; 1; 0.5; 2').rows, { ci: 'z', wtps: W, n: 0 }); assert.equal(ok.errors.length, 0, ok.errors.join('|')); assert.ok(Number.isFinite(ok.test.q) && ok.test.q > 0);
});

test('probabilistic runs use the same kind of effect draws as the page (confidence or prediction) and report the draws used and refused', () => {
  const s = mk(); s.effect.tau2 = 0.5; const rows = G.parseLines('Same; 0.7; 0.55; 0.89').rows;
  const conf = G.run(M, s, rows, { ci: 'z', wtps: W, n: 300, seed: 9, kind: 'confidence' }), pred = G.run(M, s, rows, { ci: 'z', wtps: W, n: 300, seed: 9, kind: 'prediction' });
  const se = conf.rows[0].se, sp = G.withEffect(s, rows[0], 'z'); assert.equal(sp.effect.tau2, 0.5, 'tau2 is carried into every subgroup');
  const a = M.psa(sp, 300, 9, W, 'confidence'), b = M.psa(sp, 300, 9, W, 'prediction'); a.ceac.forEach((c, i) => near(conf.rows[0].probCE[i].prob, c.prob, 1e-14, 'confidence ' + c.wtp)); b.ceac.forEach((c, i) => near(pred.rows[0].probCE[i].prob, c.prob, 1e-14, 'prediction ' + c.wtp));
  assert.equal(pred.kind, 'prediction'); assert.equal(conf.kind, 'confidence'); assert.ok(se > 0);
  assert.ok(conf.rows[0].probCE.some((c, i) => Math.abs(c.prob - pred.rows[0].probCE[i].prob) > 0.01), 'prediction draws really differ from confidence draws here');
  const tight = Object.assign(mk(), { baseline: { pEvent: 0.4, dBg: 0.4, dProg: 0.2 }, uncertainty: { pEvent: 0.15, dBg: 0.15 } }), t = G.run(M, tight, G.parseLines('A; 0.7; 0.5; 0.98').rows, { ci: 'z', wtps: W, n: 1000, seed: 20261231 });
  assert.ok(t.rows[0].skipped > 0 && t.rows[0].draws + t.rows[0].skipped === 1000, `used ${t.rows[0].draws} refused ${t.rows[0].skipped}`);
  const h = G.applyToHandoff({}, t, {}).subgroups; assert.equal(h.rows[0].draws_used, t.rows[0].draws); assert.equal(h.rows[0].draws_refused, t.rows[0].skipped); assert.equal(h.probabilistic_draws_requested, 1000);
});
