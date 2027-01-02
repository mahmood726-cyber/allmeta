import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../../../../shared/ssr-promising.js');
const G = require('../../../../shared/gsdesign.js');

// One-sided alpha 0.025, power 0.9, two looks at information 0.5 and 1, Lan-DeMets O'Brien-Fleming bounds.
const d = G.design({ testType: 1, timing: [0.5, 1], alpha: 0.025, beta: 0.1, sfu: { family: 'LDOF' } });
const zEff = d.upper.bound, t = [0.5, 1];
const drift = Math.sqrt(d.nI[1]) * 0 + 3.24; // E[Z] at full information used for the "planned" effect
const cfgBase = { nSim: 400000, infoFracs: t, zEff, zFut: [], scenarios: [0, drift * 0.7, drift], isSSR: true, ssrLook: 0, maxN: 100, seed: 20261230 };

for (const method of ['cp', 'promising']) {
  test(`ssr-promising ${method}: Monte Carlo power agrees with exact integration (|z| < 3.5)`, () => {
    const res = S.simulateScenarios(Object.assign({ ssrMethod: method }, cfgBase));
    res.forEach((r) => {
      const ex = S.exactTwoLook(r.scenario, 0.5, zEff, { ssrMethod: method });
      const se = Math.sqrt(Math.max(ex * (1 - ex), 1e-6) / cfgBase.nSim);
      assert.ok(Math.abs(r.ssrPower - ex) < 3.5 * se, `${method} theta=${r.scenario}: MC ${r.ssrPower} vs exact ${ex}`);
    });
  });
}

test('ssr-promising: Cui-Hung-Wang keeps the type I error at the nominal 0.025 whatever the rule does', () => {
  const ex = S.exactTwoLook(0, 0.5, zEff, { ssrMethod: 'cp' });
  assert.ok(Math.abs(ex - 0.025) < 2e-5, `exact type I error ${ex}`);
  const noSSR = S.exactTwoLook(0, 0.5, zEff, { isSSR: false });
  assert.ok(Math.abs(noSSR - 0.025) < 2e-5, `no-SSR type I error ${noSSR}`);
});

test('ssr-promising: conventional statistic on this design has type I error 0.0243 (exact), not above nominal', () => {
  const ex = S.exactTwoLook(0, 0.5, zEff, { ssrMethod: 'promising' });
  assert.ok(Math.abs(ex - 0.024327) < 2e-5, `type I error ${ex}`);
});

test('ssr-promising: increase only inside the promising zone and never above the cap', () => {
  const o = { ssrMethod: 'cp', ssrMaxFold: 2 };
  assert.equal(S.ssrFactor(-0.5, 0.5, zEff[1], o), 1);   // unpromising
  assert.equal(S.ssrFactor(3.2, 0.5, zEff[1], o), 1);    // already favourable (cp above the zone)
  const s = S.ssrFactor(1.2, 0.5, zEff[1], o);
  assert.ok(s >= 1 && 0.5 + s * 0.5 <= 2 + 1e-12, `s=${s}`);
});

// Round 5 (2 Jan 2027). The page shows exactTwoLook() to 5 decimals as "exact integration". One Simpson rule across
// the jumps of the integrand (the edges of the promising zone) was off by up to 4e-4. Reference: a brute-force
// midpoint rule with 2 million panels (no knowledge of where the jumps are; error about 1e-6 at most).
test('exactTwoLook is right to the 5 decimals the page shows (jumps at the promising-zone edges)', () => {
  const Phi = (x) => {   // own normal CDF: series below 3, continued fraction above
    if (x < -8.5) return 0; if (x > 8.5) return 1;
    if (Math.abs(x) < 3) { let s = x, t = x; for (let i = 3; i < 300; i += 2) { t *= x * x / i; s += t; } return 0.5 + s * Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI); }
    let f = 0; for (let i = 80; i >= 1; i--) f = i / (Math.abs(x) + f);
    const tail = Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI) / (Math.abs(x) + f); return x > 0 ? 1 - tail : tail;
  };
  const reference = (theta, t1, zE, o) => {
    const s1 = Math.sqrt(t1), R = 1 - t1, cK = zE[1], m1 = theta * s1, chw = o.ssrMethod !== 'promising';
    const lo = Math.min(m1, 0) - 10, hi = zE[0], n = 2000000, h = (hi - lo) / n; let acc = 0;
    for (let i = 0; i < n; i++) {
      const z = lo + (i + 0.5) * h, s = S.ssrFactor(z, t1, cK, o);
      const pf = chw ? 1 - Phi((cK - z * s1 - theta * Math.sqrt(s) * R) / Math.sqrt(R)) : 1 - Phi((cK * Math.sqrt(t1 + s * R) - z * s1 - theta * s * R) / Math.sqrt(s * R));
      acc += Math.exp(-0.5 * (z - m1) * (z - m1)) / Math.sqrt(2 * Math.PI) * pf;
    }
    return 1 - Phi(zE[0] - m1) + acc * h;
  };
  const cases = [
    [2, 0.3, [3.9286, 1.96], { ssrMethod: 'cp', ssrCPLow: 0.1, ssrCPHigh: 0.95, ssrTargetCP: 0.9, ssrMaxFold: 5 }],      // was 0.67731, is 0.67688
    [2, 0.5, [2.962588, 1.968596], { ssrMethod: 'promising', ssrCPLow: 0.2, ssrCPHigh: 0.9, ssrTargetCP: 0.9, ssrMaxFold: 3 }],   // was 0.59542, is 0.59577
    [1.5, 0.7, [2.9, 1.98], { ssrMethod: 'cp', ssrCPLow: 0.36, ssrCPHigh: 0.8, ssrTargetCP: 0.8, ssrMaxFold: 2 }],       // was 0.35164, is 0.35144
  ];
  for (const [theta, t1, zE, o] of cases) {
    const got = S.exactTwoLook(theta, t1, zE, o), want = reference(theta, t1, zE, o);
    assert.ok(Math.abs(got - want) < 5e-6, `theta ${theta}, t1 ${t1}, ${o.ssrMethod}: ${got} vs ${want}`);
  }
});
