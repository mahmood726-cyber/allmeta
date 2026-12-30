import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../../../../shared/pcl-re.js');
const G = require('../../../../shared/rare-events-glmm.js');
const swap = (rows) => rows.map((r) => ({ e1: r.e0, n1: r.n0, e0: r.e1, n0: r.n1 }));
const A = [{ e1: 12, n1: 200, e0: 20, n0: 50 }, { e1: 8, n1: 240, e0: 14, n0: 60 }, { e1: 15, n1: 400, e0: 22, n0: 100 }, { e1: 5, n1: 120, e0: 9, n0: 30 }, { e1: 20, n1: 320, e0: 18, n0: 80 }];

test('always answers, with finite limits, when R-style methods would: zero events, separation, one study', () => {
  const cases = {
    allZero: [{ e1: 0, n1: 100, e0: 0, n0: 25 }, { e1: 0, n1: 200, e0: 0, n0: 50 }],
    separation: [{ e1: 0, n1: 100, e0: 5, n0: 25 }, { e1: 0, n1: 200, e0: 7, n0: 50 }],
    oneStudy: [{ e1: 3, n1: 100, e0: 1, n0: 25 }],
    allEvents: [{ e1: 100, n1: 100, e0: 25, n0: 25 }, { e1: 3, n1: 100, e0: 1, n0: 25 }],
  };
  for (const [name, rows] of Object.entries(cases)) {
    const r = P.fit(rows);
    assert.equal(r.ok, true, name);
    assert.ok([r.est, r.lo, r.hi].every(Number.isFinite) && r.lo <= r.est && r.est <= r.hi, name + ' ' + JSON.stringify(r));
  }
});

test('invalid counts and no studies give no answer, with the reason', () => {
  assert.deepEqual(P.fit([]), { ok: false, reason: 'no_studies' });
  assert.equal(P.fit([{ e1: 3, n1: 2, e0: 1, n0: 25 }]).reason, 'invalid_counts');
  assert.equal(P.fit([{ e1: 1.5, n1: 20, e0: 1, n0: 25 }]).reason, 'invalid_counts');
  assert.equal(P.fit([{ e1: -1, n1: 20, e0: 1, n0: 25 }]).reason, 'invalid_counts');
});

test('swapping the arms flips the sign of the estimate and the limits; study order does not matter', () => {
  const a = P.fit(A), b = P.fit(swap(A)), c = P.fit(A.slice().reverse());
  assert.ok(Math.abs(a.est + b.est) < 1e-3 && Math.abs(a.lo + b.hi) < 1e-3 && Math.abs(a.hi + b.lo) < 1e-3, JSON.stringify([a, b]));
  assert.ok(Math.abs(a.est - c.est) < 1e-6 && Math.abs(a.lo - c.lo) < 1e-6);
});

test('agrees with the exact conditional maximum likelihood of rare-events-glmm (CM.EL) apart from the ridge', () => {
  const r = P.fit(A), g = G.fitCMEL(A.map((x) => ({ events_T: x.e1, n_T: x.n1, events_C: x.e0, n_C: x.n0 })));
  assert.ok(Math.abs(r.est - g.theta) < 0.02, r.est + ' vs ' + g.theta); // -1.9653 vs -1.9680 when written
  assert.ok(r.lo < g.ci_lb && r.hi > g.ci_ub, 'profile limits are wider than the Wald limits here');
});
