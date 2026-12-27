// An expected effect so large that d*d overflows must be refused, not reported as power = the significance level.
// Run: node --test powerma/tests/huge-effect.test.cjs
const {test} = require('node:test'); const assert = require('node:assert/strict');
const M = require('../metapower.js');
const base = { esType: 'd', studySize: 40, k: 10, i2: 0.5, p: 0.05, testType: 'two-tailed' };

test('d = 1e155 is refused (it used to give 5.0% power, equal to alpha)', () => {
  assert.throws(() => M.mpower(Object.assign({}, base, { effectSize: 1e155 })), /too large/);
});
test('d = 1e150 and d = 10 still give full power', () => {
  [10, 1e150].forEach(d => { const r = M.mpower(Object.assign({}, base, { effectSize: d })); assert.ok(r.exact.fixed > 0.999, String(d)); });
});
test('the other effect-size tests refuse it too', () => {
  assert.throws(() => M.homogenPower(Object.assign({}, base, { effectSize: 1e155 })), /too large/);
});

test('subgroup and moderator power refuse effect sizes whose squares overflow (also gave 5.0%)', () => {
  const g = { esType: 'd', nGroups: 2, studySize: 40, k: 10, i2: 0.5, p: 0.05 };
  for (const f of ['subgroupPower', 'modPower']) {
    for (const es of [[0, 1e155], [1e200, -1e200]]) assert.throws(() => M[f](Object.assign({}, g, { effectSizes: es })), /too large/, f + ' ' + es);
    assert.ok(M[f](Object.assign({}, g, { effectSizes: [0, 40] })).exact.fixed > 0.999);
  }
});
