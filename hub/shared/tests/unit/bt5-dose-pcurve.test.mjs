// nma-dose-response-app, P-Curve button: tests and verdict. The page's own app.js in the app's Node test harness.
// R (pnorm, qnorm, pbinom; Simonsohn, Nelson & Simmons 2015, p-curve app 4): z = effect / se,
//   pp = p/.05 and p/.025 (half curve); flatness pp = 1 - S(z, ncp)/S(crit, ncp), S(x, m) = P(|N(m, 1)| > x),
//   ncp with S(1.96, ncp) = 1/3; p = pnorm(sum(qnorm(pp))/sqrt(k)).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const file = rel => fileURLToPath(new URL(`../../../../nma-dose-response-app/${rel}`, import.meta.url));
const { load } = createRequire(import.meta.url)(file('tests/limitations-helper.cjs'));
const page = await load(readFileSync(file('app.js'), 'utf8').replace(/\r\n/g, '\n'));
const api = page.ctx.__p61;
const el = id => page.document.getElementById(id);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8 * Math.max(1, b), `${a}, expected ${b}`);

function pcurve(z) {
  api.state.rawData = api.parseCSV('study,treatment,dose,effect,se\n' + z.map((v, i) => `S${i},DrugA,10,${v},1`).join('\n'));
  el('runPCurve').click();
  return { ...api.state.pcurveResult, text: el('pcurveResult').textContent };
}

test('every p just under .05: flatter than 33% power', () => {
  const r = pcurve([2.0, 2.03, 1.98, 2.1, 1.99, 2.05]);
  near(r.tests.rightSkew.p, 0.9977967130);
  near(r.tests.flatness33.p, 6.652609588e-05);
  assert.match(r.text, /INADEQUATE OR ABSENT/);
});

test('flat curve', () => {
  const r = pcurve([1.98, 2.03, 2.1, 2.2, 2.33, 2.6]);
  near(r.tests.rightSkew.p, 0.82226539491);
  near(r.tests.rightSkewHalf.p, 0.63552150553);
  near(r.tests.flatness33.p, 0.01459959422);
  near(r.tests.flatness33Half.p, 0.15051363020);
  near(r.tests.binomial.p, 0.890625);
  near(r.tests.binomial33.p, 0.05978737751);
  assert.match(r.text, /INADEQUATE OR ABSENT/);
});

test('right-skewed curve', () => {
  const r = pcurve([2.4, 2.9, 3.3, 2.1, 2.7, 0.4]);
  near(r.tests.rightSkew.p, 0.02268214035);
  near(r.tests.rightSkewHalf.p, 0.06709585841);
  assert.match(r.text, /^P-curve: EVIDENTIAL VALUE: P-curve is right-skewed \(n=5\/6 sig/);
});

test('undecided curve: not significant is not evidence of absence', () => {
  const r = pcurve([2.0, 2.05, 2.2, 3.0, 2.02, 2.3, 2.9]);
  near(r.tests.rightSkew.p, 0.53567733989);
  near(r.tests.flatness33.p, 0.05737269232);
  assert.match(r.text, /INCONCLUSIVE/);
});

test('no invented power estimate in the export', () => {
  assert.equal(pcurve([4, 5, 3.5, 4.2, 6]).powerEstimate, undefined);
});
