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
