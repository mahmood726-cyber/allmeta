// IPD-Meta-Pro cure fraction (Beyond-R 27 and Cure Rate Models): maximum likelihood, checked against R.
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

// k + k patients at exponential quantiles (scale s; 1.4 s in the treated arm) and `cured` per arm who never have the event; follow-up stops at cap.
const trial = (study, k, s, cap, cured) => [0, 1].flatMap(arm => [
  ...Array.from({ length: k }, (_, i) => Number((-Math.log(1 - (i + 0.5) / k) * s * (arm ? 1.4 : 1)).toFixed(3))), ...Array(cured).fill(1e9)]
  .map(t => ({ study, treatment: arm, time: Math.min(t, cap), event: t <= cap ? 1 : 0 })));
const T1 = trial('T1', 30, 6, 25, 15), T2 = trial('T2', 40, 8, 30, 12);
// Hazard that rises with time: no cured group
const T3 = [0, 1].flatMap(arm => Array.from({ length: 40 }, (_, i) => ({ study: 'T3', treatment: arm, time: Math.min(Math.sqrt(i + 1) * 3, 15), event: Math.sqrt(i + 1) * 3 <= 15 ? 1 : 0 })));
const near = (a, b, what, tol = 1e-4) => assert.ok(typeof a === 'number' && Math.abs(a - b) < tol, `${what}: ${a}, R gives ${b}`);
const fit = rows => call('fitMixtureCureModel(__d, {})', rows);
const button = rows => call(`(b => b.error ? b : BeyondR40.cureFractionMA(b.studies))(buildValidatedSurvivalFeatureBundle(__d, { studyVar: 'study' }))`, rows);

test('cure fraction, interval and hazard agree with R', () => {
  // R: optim on the exponential mixture likelihood; interval from the profile likelihood (uniroot)
  for (const [rows, pi, lo, hi, lam, se] of [[T1, 0.335964, 0.233448, 0.442526, 0.140929, 0.053346], [T2, 0.239793, 0.146285, 0.336427, 0.108377, 0.047765]]) {
    const f = fit(rows);
    near(f.cureFraction, pi, 'cure fraction');
    near(f.cureFractionCI[0], lo, 'lower');
    near(f.cureFractionCI[1], hi, 'upper');
    near(f.hazardRate, lam, 'hazard');
    near(f.cureFractionSE, se, 'SE', 5e-4);
  }
});

test('no cured group: the estimate is 0, not the point where the search stopped', () => {
  const f = fit(T3);
  assert.equal(f.cureFraction, 0);
  assert.match(f.interpretation, /No sign of a cured group/);
});

test('pooled cure fraction agrees with R, and is withheld when a trial shows no cure', () => {
  const r = button([...T1, ...T2]);
  near(r.cureFraction.pooled, 0.287936, 'pooled', 5e-4); // metafor REML on the logit scale: 0.2879 (0.2030 to 0.3910)
  near(r.cureFraction.ci.lower, 0.202969, 'lower', 2e-3);
  near(r.cureFraction.ci.upper, 0.391022, 'upper', 2e-3);
  const z = button([...T1, ...T2, ...T3]);
  assert.equal(z.cureFraction, null);
  assert.match(z.interpretation, /1 of 3 trials/);
  assert.doesNotMatch(z.interpretation, /are cured/);
});

test('SE stays right when follow-up is long and nearly every uncured patient has had the event', () => {
  // The estimate is then almost the share without an event, 10/12 and 38/100. R: numDeriv::hessian of the same likelihood
  const few = [1, 2, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120].map((time, i) => ({ time, event: i < 2 ? 1 : 0 }));
  near(fit(few).cureFraction, 0.833333, 'cure fraction');
  near(fit(few).cureFractionSE, 0.107583, 'SE');
  const long = Array.from({ length: 100 }, (_, i) => i < 62 ? { time: -Math.log(1 - (i + 0.5) / 62) * 2, event: 1 } : { time: 24 + (i % 12), event: 0 });
  near(fit(long).cureFractionSE, Math.sqrt(0.38 * 0.62 / 100), 'SE, plain proportion when nobody is left at risk');
});
