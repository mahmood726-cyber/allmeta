'use strict';
// PR #1183: check both scores at constrained maxima, including tau2 = 0.
// Use only the simulated sets identified in validate/puni-star-reference.R.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../puni-star.js');
const ref = require('../validate/puni-star-reference.json');
const sets = new Map(ref.sets.filter(s => /^sim\d+$/.test(s.set)).map(s => [s.set, s]));
const tolerance = 5e-6;

function assertStationary(r, unit, id) {
  // The effect is unconstrained even at tau2 = 0. At that boundary the
  // variance score may be negative, but must not point into tau2 > 0.
  const effect = Math.abs(r.score[0]) * unit;
  const variance = (r.tau2 > 0 ? Math.abs(r.score[1]) : Math.max(r.score[1], 0)) * unit * unit;
  assert.ok(effect < tolerance, `${id}: effect score ${effect}`);
  assert.ok(variance < tolerance, `${id}: variance score ${variance}`);
}

test('simulated R reference fits satisfy stationarity in the interior and at the boundary', t => {
  let boundary = 0, interior = 0;
  for (const x of ref.exact.filter(x => sets.has(x.set) && !x.nomax)) {
    const s = sets.get(x.set), unit = Math.sqrt(Math.max(...s.vi));
    const id = `${x.set}/${x.side}/${x.alpha}`;
    const r = P.fit(s.yi, s.vi, { side: x.side, alpha: x.alpha });
    assert.equal(r.tau2 === 0, x.tau2 === 0, id);
    assertStationary(r, unit, id);
    if (r.tau2 === 0) boundary++; else interior++;
  }
  assert.equal(sets.size, 16);
  assert.equal(boundary + interior, 64);
  assert.ok(boundary > 0 && interior > 0);
  t.diagnostic(`${boundary} boundary fits and ${interior} interior fits`);
});

test('the check rejects nonstationary scores instead of replacing them with zero', () => {
  for (const unit of [0.001, 1, 1000]) {
    const score = (effect, variance) => [effect / unit, variance / (unit * unit)];
    assertStationary({ tau2: 0, score: score(0, -100) }, unit, 'valid boundary');
    assertStationary({ tau2: 1, score: score(0, 0) }, unit, 'valid interior');
    for (const effect of [-1e-3, 1e-3]) {
      assert.throws(() => assertStationary({ tau2: 0, score: score(effect, -1) }, unit, 'bad boundary'), /effect score/);
    }
    assert.throws(() => assertStationary({ tau2: 0, score: score(0, 1e-3) }, unit, 'inward score'), /variance score/);
    for (const variance of [-1e-3, 1e-3]) {
      assert.throws(() => assertStationary({ tau2: 1, score: score(0, variance) }, unit, 'bad interior'), /variance score/);
    }
  }
});
