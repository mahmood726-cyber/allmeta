// analyse-my-data plain-language output against the effectsize register's rows on labels, percentages and zero cells:
//   D05 (documentation) RR 3.18 described as a "318% increase" instead of 218%; C097 threshold label at a boundary;
//   C030 a zero cell handled with no warning; C047 null value of a log ratio (1 on the ratio scale, 0 on the log scale).
// Reference: exact arithmetic. Result on the tested inputs: the page does not show these specific faults.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');
const fxOf = (text, opts) => { const t = A.parseTable(text), d = A.detect(t); return { t, d, fx: A.toEffects(t, d, opts || {}) }; };

test('D05: a ratio is worded as (ratio - 1) x 100 percent higher, or (1 - ratio) x 100 percent lower', () => {
  const up = fxOf('study,rr,lower,upper\nA,3.18,2.0,5.06\nB,3.18,2.5,4.04').fx, anU = A.analyse(up);
  const sU = A.interpret(up, anU).join(' ');
  assert.match(sU, /about 218% higher risk/);
  assert.doesNotMatch(sU, /31[89]% /);
  const dn = fxOf('study,or,lower,upper\nA,0.11,0.065,0.19\nB,0.12,0.07,0.2').fx, anD = A.analyse(dn);
  const sD = A.interpret(dn, anD).join(' ');
  assert.match(sD, /about 89% lower odds/);
});

test('C047: the null is 1 for a ratio shown on the ratio scale and 0 for a difference', () => {
  const r = fxOf('study,or,lower,upper\nA,0.95,0.7,1.29\nB,1.1,0.8,1.51').fx;
  assert.match(A.interpret(r, A.analyse(r)).join(' '), /The interval includes 1 \(no effect\)/);
  const d = fxOf('study,yi,sei\nA,0.05,0.2\nB,-0.1,0.25').fx;
  assert.match(A.interpret(d, A.analyse(d)).join(' '), /The interval includes 0 \(no effect\)/);
});

test('C097: heterogeneity bands change exactly at 30, 60 and 75 percent', () => {
  const fx = fxOf('study,yi,sei\nA,0.05,0.2\nB,-0.1,0.25').fx, an = A.analyse(fx);
  const band = (i2) => A.interpret(fx, { ...an, I2: i2 }).join(' ').match(/heterogeneity is (\w+)/)[1];
  assert.deepEqual([0, 29.999, 30, 59.999, 60, 74.999, 75, 100].map(band), ['low', 'low', 'moderate', 'moderate', 'substantial', 'substantial', 'considerable', 'considerable']);
});

test('C030: zero cells are counted, corrected by 0.5 in that study only, and reported', () => {
  const { t, d, fx } = fxOf('study,events_t,n_t,events_c,n_c\nA,9,10,1,10\nB,10,10,0,10\nC,3,30,5,30', { measure: 'OR' });
  const notes = A.validate(t, d).map((x) => x.message || x.text || JSON.stringify(x)).join(' ');
  assert.match(notes, /zero events/);
  assert.ok(fx.studies.every((s) => Number.isFinite(s.yi) && s.vi > 0));
  // study B: (10.5 x 10.5) / (0.5 x 0.5) with variance 2/10.5 + 2/0.5; study A is not corrected
  assert.ok(Math.abs(fx.studies[1].yi - Math.log(441)) < 1e-12 && Math.abs(fx.studies[1].vi - (2 / 10.5 + 2 / 0.5)) < 1e-12);
  assert.ok(Math.abs(fx.studies[0].yi - Math.log(81)) < 1e-12);
  assert.match(A.methodsText(fx, A.analyse(fx), {}), /continuity correction of 0\.5/);
});
