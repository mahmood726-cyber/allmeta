// Text moderators, the estimate for each level and leave-one-out. Data: the 13 effects of
// crossed-ma-second-maximum.test.mjs with a cell type per row. Reference: metafor 4.8-0 rma.mv and predict().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../../../../shared/crossed-ma.js');

const d = {
  study: ["R008","R018","R018","R020","R023","R049","R064","R000","R000","R037","R044","R066","R066"],
  cid: ["R008","R018_Healthy","R018_CFS","R020","R023","R049","R064","R000_C2C12","R000_Human","R037","R044","R066_COL","R066_LM"],
  cell: ["human","human","human","human","human","human","human","C2C12","human","human","human","human","human"],
  yi: [1.99771456830058,2.49053311876606,1.85962165642923,4.16527702473106,0.689485401247485,2.59701989056335,4.27815855881582,16.0409955796173,1.06506931486662,1.07131218571151,1.52956780282891,0.217361467206998,1.27963610642479],
  vi: [0.749428968525022,0.710137760783529,0.286454817626515,1.05623052886468,0.353141254938892,1.2287093593318,1.09594336059871,22.1094615987751,0.76119772045587,0.190577287484458,0.861631471954238,0.670603833952198,0.803122380405499],
  log2dur: [2.0,4.58496250072116,4.58496250072116,4.58496250072116,4.58496250072116,4.58496250072116,3.0,4.0,4.0,4.58496250072116,4.58496250072116,0.0,0.0],
};
const fc = C.factorColumns('cell', d.cell);
const input = { yi: d.yi, vi: d.vi, columns: { study: d.study, cid: d.cid }, terms: ['study/cid'],
  mods: { ...fc.columns, log2dur: d.log2dur }, factors: [fc.factor], profile: false };
const near = (a, b, tol = 1e-4) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('text moderator: treatment coding and one estimate per level', () => {
  assert.deepEqual(Object.keys(fc.columns), ['cell: human']);
  const f = C.fit(input);
  near(f.beta[1], -14.6106);
  const [cell] = C.levelEstimates(input, f);
  assert.deepEqual(cell.levels.map((l) => [l.level, l.rows]), [['C2C12', 1], ['human', 12]]);
  near(cell.levels[0].estimate, 16.412874823);
  near(cell.levels[0].se, 4.7516645206);
  near(cell.levels[1].lower, 1.033716332);
  near(cell.levels[1].upper, 2.570733774);
  near(cell.test.p, 0.0021, 5e-5);
});

test('leave one study out: the refit equals metafor on the remaining rows', () => {
  const r = C.leaveOut(input, d.study, 'R066');
  assert.equal(r.rows, 2);
  near(r.fit.beta[0], 17.9920269346);
  near(r.fit.beta[2], -0.3663555978);
  near(r.fit.sigma2[0], 0.8081727882);
});

test('leaving out the only study with a level is said, not fitted as another model', () => {
  const r = C.leaveOut(input, d.study, 'R000');
  assert.equal(r.fit, undefined);
  assert.match(r.error, /no row has "cell: C2C12"/);
});

test('a moderator with one value is refused', () => {
  assert.throws(() => C.factorColumns('x', ['a', 'a']), /one value only/);
});

test('a category typed in two Unicode forms is one level', () => {
  assert.deepEqual(C.factorColumns('site', ['Caf\u00e9', 'Cafe\u0301', 'Bar']).factor.levels, ['Bar', 'Caf\u00e9']);
});

test('the multilevel page tells users a column name the crossed page accepts', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (p) => readFileSync(new URL('../../../../' + p, import.meta.url), 'utf8');
  assert.match(read('multilevel-ma/index.html'), /<code>study\/esid<\/code>/);
  assert.doesNotMatch(read('multilevel-ma/index.html'), /<code>study\/effect<\/code>/);
});
