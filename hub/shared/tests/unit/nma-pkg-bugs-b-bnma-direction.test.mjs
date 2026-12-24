// bayesian-nma: a ranking direction the code does not recognise must be refused, not read as "higher is better".
// Class: ranking direction silently ignored (23 Dec audit of NMA packages, gemtc G03: an integer direction gave the
// ranking for the opposite direction). The page's two panels name the direction differently (quick analysis:
// "negative"/"positive"; MCMC panel: "low"/"high"); before the fix each read the other's word, -1, "-1", "LOW" or a
// typing slip as "higher is better" and returned the mirror-image ranking with no message.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
const P = require('../../../../bayesian-nma/mcmc-panel.js');
const E = require('../../../../bayesian-nma/mcmc-engine.js');

const LOW = ['low', 'lower', 'negative', -1, '-1', 'LOW', ' Low '], HIGH = ['high', 'higher', 'positive', 1, '1', 'High'];
const BAD = ['lowest', 'down', 0, 2, 'yes', true, {}, NaN, ''];

const TEXT = 'A, B, -0.3, 0.1\nA, C, -0.5, 0.12\nB, C, -0.15, 0.1\nA, D, -0.7, 0.2\nC, D, -0.1, 0.15\nB, D, -0.5, 0.2';
const page = () => loadPage('bayesian-nma/index.html', { shared: ['shared/upper-tail.js'], pick: s => s.includes('function fitNMA(') });

test('quick analysis: every spelling of "lower is better" gives the same ranking, and it is the mirror of "higher"', () => {
  const p = page(), low = p.ctx.__almBNMA(TEXT, 'A', 'negative'), high = p.ctx.__almBNMA(TEXT, 'A', 'positive');
  assert.ok(low.sucra.A > 0.99 && high.sucra.A < 0.01, 'A has the smallest values: best when lower is better');
  for (const d of LOW) assert.deepEqual({ ...p.ctx.__almBNMA(TEXT, 'A', d).sucra }, { ...low.sucra }, `direction ${JSON.stringify(d)}`);
  for (const d of HIGH) assert.deepEqual({ ...p.ctx.__almBNMA(TEXT, 'A', d).sucra }, { ...high.sucra }, `direction ${JSON.stringify(d)}`);
  for (const t of low.trts) assert.ok(Math.abs(low.sucra[t] + high.sucra[t] - 1) < 1e-12);
});

test('quick analysis: an unrecognised direction is refused', () => {
  const p = page();
  for (const d of BAD.filter(d => d !== '')) assert.throws(() => p.ctx.__almBNMA(TEXT, 'A', d), /direction/i, `direction ${JSON.stringify(d)}`);
});

test('MCMC panel: every spelling of "lower is better" gives the same ranking; unrecognised ones are refused', () => {
  const parsed = P.parse(P.EXAMPLES.smoking.text, 'binom');
  const res = E.run(P.buildModel(parsed, {}), { nChain: 2, nAdapt: 500, nIter: 2000, seed: 1 });
  const low = P.report(parsed, res, 'low'), high = P.report(parsed, res, 'high');
  assert.equal(low.direction, 'low'); assert.equal(high.direction, 'high');
  assert.ok(low.ranking[0].pBest > 0.5 && high.ranking[0].pBest < 0.01, 'A (no contact) has the lowest quit rate');
  for (const d of LOW) { const r = P.report(parsed, res, d); assert.equal(r.direction, 'low', JSON.stringify(d)); assert.deepEqual(r.ranking.map(x => x.pBest), low.ranking.map(x => x.pBest)); assert.deepEqual(E.ranking(res, d).map(x => x.sucra), low.ranking.map(x => x.sucra)); }
  for (const d of HIGH) { const r = P.report(parsed, res, d); assert.equal(r.direction, 'high', JSON.stringify(d)); assert.deepEqual(r.ranking.map(x => x.pBest), high.ranking.map(x => x.pBest)); }
  for (const d of BAD) { assert.throws(() => P.report(parsed, res, d), /direction/i, `report ${JSON.stringify(d)}`); assert.throws(() => E.ranking(res, d), /direction/i, `ranking ${JSON.stringify(d)}`); }
  // not given at all: gemtc's default, higher is better
  assert.equal(P.report(parsed, res).direction, 'high'); assert.equal(P.report(parsed, res, null).direction, 'high');
  // the R script and the CSV carry the direction that was used
  assert.match(P.rScript(parsed, { direction: -1 }), /preferredDirection = -1\)/);
  assert.match(P.rScript(parsed, { direction: 'negative' }), /preferredDirection = -1\)/);
  assert.match(P.toCSV(P.report(parsed, res, 'negative')), /ranking \(lower is better\)/);
  assert.throws(() => P.rScript(parsed, { direction: 'down' }), /direction/i);
});

test('rank probabilities: each treatment and each rank adds up to 1, and the two directions mirror each other', () => {
  const parsed = P.parse(P.EXAMPLES.parkinson.text, 'normal');
  const res = E.run(P.buildModel(parsed, {}), { nChain: 2, nAdapt: 500, nIter: 2000, seed: 2 });
  const lo = E.ranking(res, 'low'), hi = E.ranking(res, 'high'), T = lo.length;
  for (const r of [lo, hi]) {
    r.forEach(x => assert.ok(Math.abs(x.probs.reduce((a, b) => a + b, 0) - 1) < 1e-12));
    for (let k = 0; k < T; k++) assert.ok(Math.abs(r.reduce((a, x) => a + x.probs[k], 0) - 1) < 1e-12);
  }
  lo.forEach((x, i) => { assert.deepEqual(x.probs, hi[i].probs.slice().reverse()); assert.ok(Math.abs(x.sucra + hi[i].sucra - 1) < 1e-12); });
});
