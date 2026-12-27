// IPD-Meta-Pro, Beyond-R 8 "Optimal Info Size": required information is RIS / (1 - D2), D2 = 1 - var(fixed) / var(random)
// (Wetterslev 2009), compared with the fixed-effect information.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();
const call = (code, data) => { p.sandbox.__d = data; return JSON.parse(p.run(`JSON.stringify(${code})`)); };
const near = (a, b, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) < 1e-3 * Math.abs(b), `${what}: ${a}, expected ${b}`);

test('diversity, required information and ratio', () => {
  const y = [-0.46550972436371857, 0.05423890755438808, 0.05633775703134831, -0.4515976572251937, -1.0670666363935681, -0.4578357684916906, 0.2025473239088799];
  const s = [0.27978399954644734, 0.30226580026225763, 0.3667371570745115, 0.2073265366407076, 0.42335169700971464, 0.23954305501573261, 0.34259931470838567];
  const r = call('BeyondR40.optimalInformationSize(__d, 0.3)', y.map((yi, i) => ({ yi, vi: s[i] ** 2 })));
  // R: r <- rma(y, sei = s); f <- rma(y, sei = s, method = "FE"); D2 = 1 - f$se^2 / r$se^2 = 0.2207232; 1 / f$se^2 = 85.94612;
  //    required = (qnorm(.975) + qnorm(.8))^2 / 0.3^2 / (1 - D2) = 111.9116
  near(r.heterogeneityAdjustment.D2, 22.07232, 'D2 (%)');
  near(r.currentInformation, 85.94612, 'information');
  near(r.requiredInformation, 111.9116, 'required information');
  near(r.informationRatio, 0.767982, 'ratio');
  assert.equal(r.additionalStudiesNeeded, 3);
  assert.equal(r.targetEffect, 0.3);
});
