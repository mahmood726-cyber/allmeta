// H015: constructed edge inputs, not patient observations. Exact numeric times are
// distinct unless equal; no rounding/timefix is requested by this engine's API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const later = 1.0000000000005;
const close = (actual, expected) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= 1e-12,
  `${actual} != ${expected}`);

for (const file of ['shared/survival-reconstruction.js', 'shared/vendor/registry-ipd/engine.js']) {
  const E = require(`../../../../${file}`)._;
  const checkKM = (rows, expected) => {
    const original = JSON.stringify(rows);
    const km = E.kmFromIPD(rows);
    assert.equal(JSON.stringify(rows), original, 'input is unchanged');
    assert.deepEqual(km.map(s => [s.t, s.nRisk, s.d, s.c]), expected.map(s => s.slice(0, 4)));
    km.forEach((s, i) => {
      close(s.S, expected[i][4]);
      assert.ok(s.S >= 0 && s.S <= 1 && s.nRisk >= s.d + s.c);
    });
    assert.equal(km.reduce((n, s) => n + s.d + s.c, 0), rows.length, 'each row exits once');
    return km;
  };
  test(`${file}: H015 minimal two-event KM`, () => {
    const km = checkKM([{time:1,status:1},{time:later,status:1}],
      [[1,2,1,0,1/2],[later,1,1,0,0]]);
    close(E.rmst(km, 2), (1 + later) / 2);
    assert.equal(E.medianFromKM(km), (1 + later) / 2);
  });
  test(`${file}: H015 three-event KM, RMST and median`, () => {
    const km = checkKM([1,later,2].map(time => ({time,status:1})),
      [[1,3,1,0,2/3],[later,2,1,0,1/3],[2,1,1,0,0]]);
    // Integral: 1*1 + (2/3)*(later-1) + (1/3)*(2-later).
    close(E.rmst(km, 2), (1 + later + 2) / 3);
    assert.equal(E.medianFromKM(km), later);
  });
  test(`${file}: exact event/censor ties and near censor times stay disjoint`, () => {
    for (const unit of [1, 1e6]) {
      checkKM([{time:2*unit,status:1},{time:later*unit,status:0},
        {time:unit,status:0},{time:unit,status:1}],
      [[unit,4,1,1,3/4],[later*unit,2,0,1,3/4],[2*unit,1,1,0,0]]);
      checkKM([{time:unit,status:0},{time:later*unit,status:1}],
        [[unit,2,0,1,1],[later*unit,1,1,0,0]]);
    }
  });
  test(`${file}: empty, single and all-censored KM boundaries`, () => {
    checkKM([], []);
    checkKM([{time:0,status:1}], [[0,1,1,0,0]]);
    checkKM([{time:later,status:0},{time:1,status:0}], [[1,2,0,1,1],[later,1,0,1,1]]);
  });
  test(`${file}: KM evaluation does not apply a future near event`, () => {
    const km = E.kmFromIPD([1,later,2].map(time => ({time,status:1})));
    close(E.evalKM(km, 1 - Number.EPSILON), 1);
    close(E.evalKM(km, 1), 2/3);
    close(E.evalKM(km, later), 1/3);
  });
  test(`${file}: near competing events each enter Aalen-Johansen once`, () => {
    const rows = [{time:1,cause:1},{time:later,cause:2},{time:2,cause:1}];
    const cif = E.cifAalenJohansen(rows);
    assert.deepEqual(cif.map(s=>s.t), [1,later,2]);
    const expected = [[1/3,0,2/3],[1/3,1/3,1/3],[2/3,1/3,0]];
    cif.forEach((s,i) => {
      [s.cif1,s.cif2,s.S].forEach((v,j)=>close(v,expected[i][j]));
      close(s.cif1+s.cif2+s.S,1);
    });
    E.cifNaive1(rows).forEach((s,i)=>close(s.cif1,[1/3,1/3,1][i]));
  });
  test(`${file}: exact competing-event/censor ties retain the common risk set`, () => {
    const cif = E.cifAalenJohansen([{time:1,cause:1},{time:1,cause:2},
      {time:1,cause:0},{time:later,cause:1}]);
    assert.deepEqual(cif, [{t:1,cif1:1/4,cif2:1/4,S:1/2},{t:later,cif1:3/4,cif2:1/4,S:0}]);
  });
  test(`${file}: Cox uses the same disjoint event times and exact risk sets`, () => {
    // For x=[1,0,0,1] at four distinct times, h=exp(beta) solves
    // (1-h)/(1+h) - h/(2+h) = 0, hence h=(sqrt(5)-1)/2.
    for (const times of [[1,later,2,3],[1,2,3,4]]) {
      const fit = E.coxLogHR(times.map((time,i)=>({time,status:1,x:[1,0,0,1][i]})));
      assert.equal(fit.converged,true);
      assert.equal(fit.penalized,false);
      close(fit.hr,(Math.sqrt(5)-1)/2);
    }
    // With the first two events truly tied, Breslow's score is 1-3h/(1+h).
    const tied = E.coxLogHR([1,1,2,3].map((time,i)=>({time,status:1,x:[1,0,0,1][i]})));
    close(tied.hr,1/2);
  });
}
