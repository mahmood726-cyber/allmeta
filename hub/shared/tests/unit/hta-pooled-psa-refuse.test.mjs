// A probabilistic draw value that is present but not a number must REFUSE the whole run, for all three model types, and name the input.
// It must never be read as the typed value (Markov did) or skipped (Markov did), because either reports a run the draws did not make.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE } from './_hta_load.mjs';

const { PooledModel: M, PooledTree: T, PooledSurvival: S } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/decisionTree.js', 'engine/pooledTree.js', 'engine/partitioned_survival.js', 'engine/pooledSurvival.js'], ['PooledModel', 'PooledTree', 'PooledSurvival']);
const mk = () => ({ effect: { measure: 'HR', logEst: Math.log(0.75), se: 0.2 }, baseline: { pEvent: 0.15, dBg: 0.02, dProg: 0.2 }, costs: { drugInt: 6000, drugComp: 500, well: 800, prog: 4000 }, utilities: { well: 0.85, prog: 0.6 },
  settings: { horizon: 10, counting: 'beginning', discountCosts: 0.035, discountQalys: 0.035 }, uncertainty: { pEvent: 0.03, uWell: 0.03, cProg: 800 } });
const tree = () => ({ effect: { measure: 'HR', logEst: Math.log(0.7), se: 0.1, tau2: 0.01 }, tree: { pEvent: 0.2, timeFrame: 1, utility: 0.8, qalyLoss: 0.3, costs: { drugInt: 1500, drugComp: 200, event: 8000, noEvent: 100 } }, uncertainty: { pEvent: 0.03, utility: 0.05, qalyLoss: 0.05, drugInt: 150, drugComp: 20, cEvent: 1500, cNoEvent: 20 } });
const surv = () => ({ effect: { measure: 'HR', logEst: Math.log(0.7), se: 0.1, tau2: 0.01 }, target: 'pfs', pfs: { dist: 'weibull', scale: 1.5, shape: 1.2 }, os: { dist: 'weibull', scale: 4, shape: 1.1 },
  costs: { drugInt: 60000, drugComp: 8000, pfs: 6000, prog: 12000, death: 4000 }, utilities: { pfs: 0.78, prog: 0.55 }, settings: { horizon: 5, cycle: 1 / 12, counting: 'life-table', discountCosts: 0.035, discountQalys: 0.035 }, uncertainty: { drugInt: 6000, cPfs: 600, uPfs: 0.04 } });
const W = [20000, 30000];
const types = [['Markov', M, mk, 'cProg'], ['tree', T, tree, 'cEvent'], ['survival', S, surv, 'drugInt']];

for (const [name, P, spec, key] of types) {
  test(name + ': a clean set of draws is unchanged by the stricter reading', () => {
    const s = spec(), d = P.sample(s, 300, 11, 'confidence'), a = P.psaDraws(s, d, W), b = P.psa(s, 300, 11, W, 'confidence');
    assert.equal(a.errors.length, 0, a.errors.join('|')); assert.equal(a.meanDeltaCost, b.meanDeltaCost); assert.equal(a.meanDeltaQaly, b.meanDeltaQaly); assert.equal(a.dC.length, 300);
  });
  for (const [label, bad] of [['NaN', NaN], ['Infinity', Infinity], ['-Infinity', -Infinity], ['null', null], ['undefined', undefined], ['a string', '12000']]) {
    test(name + ': a draw value of ' + label + ' refuses the whole run and names the input', () => {
      const s = spec(), d = P.sample(s, 300, 11, 'confidence'); assert.ok(Object.prototype.hasOwnProperty.call(d[41], key), 'the key is drawn: ' + key); d[41][key] = bad;
      const r = P.psaDraws(s, d, W); assert.ok(r.errors.length === 1, 'refused'); assert.match(r.errors[0], new RegExp('draw 42 of 300.*"' + key + '"')); assert.match(r.errors[0], /never replaced by the typed value or left out/);
      assert.ok(!r.dC && !r.meanDeltaCost, 'no numbers come back with the refusal'); assert.equal(r.nonNumber.index, 41); assert.equal(r.nonNumber.key, key);
    });
  }
}

test('Markov: the old behaviour is gone (NaN as typed value, or skipped) and a run that is refused never reports skipped draws', () => {
  const s = mk(), d = M.sample(s, 300, 11, 'confidence'), clean = M.psaDraws(s, d, W); d[3].uWell = NaN;
  const r = M.psaDraws(s, d, W); assert.ok(r.errors.length && !('skipped' in r && r.skipped > 0), 'not counted as skipped'); assert.notEqual(r.meanDeltaQaly, clean.meanDeltaQaly);
  // run() on its own: a present non-number value is not replaced by the typed value either
  const one = M.run(s, { uWell: NaN }, []); assert.ok(one.errors.length && one.reason === 'nonnumber', 'run refuses: ' + JSON.stringify(one.errors));
  const two = M.run(s, { logEffect: NaN }, []); assert.ok(two.errors.length, 'logEffect NaN refused'); assert.ok(M.run(s, {}, []).errors.length === 0 && M.run(s, null, []).errors.length === 0, 'missing keys still mean the typed value');
});

test('Markov: draws that the model structurally cannot take (comparator progression plus background death above 1) are still skipped and counted, not refused', () => {
  const s = mk(), d = M.sample(s, 300, 11, 'confidence'); d[5].pEvent = 0.999; d[5].dBg = 0.5;
  const r = M.psaDraws(s, d, W); assert.equal(r.errors.length, 0); assert.equal(r.skipped, 1); assert.equal(r.dC.length, 299);
});

test('an empty draw list and a draw with extra unknown keys behave as before', () => {
  assert.equal(M.firstNonNumber([]), null); assert.equal(M.firstNonNumber([{ a: 1, b: 2.5 }, {}]), null); const f = M.firstNonNumber([{ a: 1 }, { b: 1, c: NaN }]); assert.equal(f.index, 1); assert.equal(f.key, 'c');
  assert.ok(M.psaDraws(mk(), [], W).errors.length);
});

for (const [name, P, spec, key] of types) {
  test(name + ': run() on its own refuses a present non-number draw value by name (null, Infinity, NaN), and omitted keys still mean the typed value', () => {
    const s = spec();
    for (const bad of [null, Infinity, -Infinity, NaN, undefined, '5']) { const r = P.run(s, { [key]: bad }, []); assert.ok(r.errors.length === 1 && r.reason === 'nonnumber', name + ' ' + String(bad) + ': ' + JSON.stringify(r.errors)); assert.match(r.errors[0], new RegExp('"' + key + '"')); assert.equal(r.nonNumber.key, key); }
    assert.equal(P.run(s, {}, []).errors.length, 0); assert.equal(P.run(s, null, []).errors.length, 0);
    const hidden = {}; Object.defineProperty(hidden, key, { value: null, enumerable: false }); assert.ok(P.run(s, hidden, []).errors.length, 'a non-enumerable own property is still seen'); const p = P.psaDraws(s, [hidden], W); assert.ok(p.errors.length && p.nonNumber.key === key, 'and psaDraws names it');
  });
}

test('Markov: a pEvent of Infinity is a non-number draw, not a progression skip; an overflow is a refusal, not a skipped draw', () => {
  const s = mk(); const r = M.run(s, { pEvent: Infinity }, []); assert.equal(r.reason, 'nonnumber');
  const p = M.psaDraws(s, [{}, { drugInt: 1e308 }, { drugInt: 1e308 }].concat(M.sample(s, 200, 3, 'confidence')), W); assert.ok(p.errors.length, 'refused'); assert.ok(p.errors[0].length > 0 && !p.dC);
  const big = M.psaDraws(s, [{ drugInt: 1e308, cWell: 1e308 }, {}].concat(M.sample(s, 200, 3, 'confidence')), W); assert.ok(big.errors.length && /not a number/.test(big.errors[0]), 'overflow refuses: ' + big.errors.join('|'));
});
