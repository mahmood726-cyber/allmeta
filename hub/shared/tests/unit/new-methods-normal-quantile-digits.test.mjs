// The new-methods page prints every value to 9 decimals. Its cost-effectiveness and Poisson time-to-event limits used a normal
// quantile from a 1.5e-7 erf polynomial (1.9599628 for 1.9599640), so the printed limits differed from R from the 6th or 7th
// decimal of a log ratio and from the 4th decimal of a cost. References: R 4.5 (glm poisson with glm.control(epsilon = 1e-14): at the default 1e-8 R's own SE is 7e-7 off;
// metafor 4.8-0 rma, method DL / FE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../../../../shared/poisson-tte.js'), C = require('../../../../shared/ce-meta.js'), B = require('../../../../shared/bb-randomisation.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, msg + ': ' + a + ' vs R ' + b + ' (off by ' + Math.abs(a - b).toExponential(2) + ')');
const T1 = [{ d1: 10, d0: 40, b: Math.log(10 / 40), se: Math.sqrt(1 / 10 + 1 / 40) }, { d1: 60, d0: 60, b: 0, se: Math.sqrt(1 / 60 + 1 / 60) }];

test('Poisson time-to-event limits equal R glm to 9 decimals at 90, 95, 99 and 99.9%', () => {
  const R = { 0.9: [-0.613006868028, -0.100343019850], 0.95: [-0.662113270529, -0.051236617348], 0.99: [-0.758088948617, 0.044739060739], 0.999: [-0.869466498475, 0.156116610598] };
  for (const L of Object.keys(R)) {
    const r = P.poissonTTE(T1, { level: +L });
    near(r.est, -0.356674943939, 5e-10, 'estimate'); near(r.lo, R[L][0], 5e-10, 'lower, level ' + L); near(r.hi, R[L][1], 5e-10, 'upper, level ' + L);
  }
});
test('normal-approximation comparator limits equal metafor (common effect) to 9 decimals', () => {
  const n = P.normalCommon(T1);
  near(n.lo, -0.609799587383, 5e-10, 'lower'); near(n.hi, 0.026096698491, 5e-10, 'upper');
});
test('cost-effectiveness scenario 2: pooled cost and effect limits equal metafor DL to the printed decimals', () => {
  const s = [[-100, 10, 0.1, 0.01], [-110, 12, 0.11, 0.01], [-95, 9, 0.09, 0.01], [-105, 11, 0.1, 0.012], [240, 60, 0.02, 0.03]].map((x) => ({ dC: x[0], seC: x[1], dE: x[2], seE: x[3] }));
  const R = { 0.95: [-114.6575441610, -50.0711889889, 0.079216094636, 0.110969987841], 0.99: [-124.8047959843, -39.9239371655, 0.074227196441, 0.115958886035] };
  for (const L of Object.keys(R)) {
    const r = C.ceMeta(s, { scenario: 2, level: +L });
    near(r.cost.est, -82.3643665749, 5e-9, 'cost'); near(r.cost.lo, R[L][0], 5e-9, 'cost lower, level ' + L); near(r.cost.hi, R[L][1], 5e-9, 'cost upper, level ' + L);
    near(r.effectiveness.lo, R[L][2], 5e-10, 'effect lower, level ' + L); near(r.effectiveness.hi, R[L][3], 5e-10, 'effect upper, level ' + L);
  }
});
test('the three files carry no 7-digit erf polynomial any more', async () => {
  const fs = await import('node:fs');
  for (const f of ['poisson-tte', 'ce-meta', 'bb-randomisation']) {
    const src = fs.readFileSync(new URL('../../../../shared/' + f + '.js', import.meta.url), 'utf8');
    assert.ok(!src.includes('0.3275911'), f + '.js still holds the Abramowitz-Stegun 7.1.26 polynomial');
  }
  assert.equal(typeof B.bbRandomisation, 'function');
});
