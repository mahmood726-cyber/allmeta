// A second look from other starting values: the page keeps mada's fit and says so when a higher
// likelihood exists (row N-1 of AUDIT_DTA_PACKAGES.csv, 24 Dec 2026).
// R reference (pc2, mada 0.5.12, refs set sim01): mada::reitsma(method = "ml") logLik 2.55457459321047, converged;
// direct maximisation from 20 starts 11.1391015350921. REML: 0.323106325587887 and 11.6187199736.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');

const mk = (TP, FN, FP, TN) => TP.map((_, i) => ({ tp: TP[i], fn: FN[i], fp: FP[i], tn: TN[i] }));
const SIM01 = mk([33, 83, 55, 0], [5, 21, 14, 116], [17, 85, 31, 0], [59, 274, 73, 392]);
const AUDITC = mk([47, 126, 19, 36, 130, 84, 68, 752, 59, 142, 137, 57, 34, 152], [9, 51, 10, 3, 19, 2, 0, 0, 5, 50, 24, 3, 1, 51],
  [101, 272, 12, 78, 211, 68, 112, 3226, 55, 571, 107, 103, 21, 88], [738, 1543, 192, 276, 959, 89, 423, 2977, 136, 2788, 358, 437, 56, 264]);

test('the fit itself is unchanged (mada values)', () => {
  assert.ok(Math.abs(B.fit(SIM01, { method: 'ml' }).logLik - 2.55457459321047) < 1e-8);
  assert.ok(Math.abs(B.fit(SIM01, { method: 'reml' }).logLik - 0.323106325587887) < 1e-8);
});

test('startCheck finds the higher maximum on sim01 (ML and REML)', () => {
  const ml = B.startCheck(SIM01, { method: 'ml' });
  assert.equal(ml.higher, true);
  assert.ok(Math.abs(ml.logLik - 11.1391015350921) < 1e-3, 'ML ' + ml.logLik);
  assert.ok(Math.abs(ml.sens - 0.4663) < 0.005 && Math.abs(ml.spec - 0.9070) < 0.005);
  const re = B.startCheck(SIM01, { method: 'reml' });
  assert.equal(re.higher, true);
  assert.ok(Math.abs(re.logLik - 11.6187199736) < 1e-3, 'REML ' + re.logLik);
});

test('startCheck is silent where mada is at the maximum (AuditC), and for methods without a likelihood search', () => {
  for (const method of ['ml', 'reml']) { const c = B.startCheck(AUDITC, { method }); assert.equal(c.higher, false); assert.ok(c.gap < 1e-4); }
  assert.equal(B.startCheck(AUDITC, { method: 'mm' }), null);
  assert.equal(B.startCheck(AUDITC, { method: 'fixed' }), null);
});

// The page: same numbers as before, plus a note when the second search finds a higher likelihood.
test('dta-sroc shows the note on sim01 and not on a set where the fit is the maximum', async () => {
  const { loadDtaSroc } = await import('./helpers/dta-sroc-app.mjs');
  const row = (l, s) => [l, s.tp, s.fp, s.fn, s.tn].join(', ');
  const app = loadDtaSroc({ data: SIM01.map((s, i) => row('S' + (i + 1), s)).join('\n'), method: 'ml' });
  assert.ok(Math.abs(app.fit().logLik - 2.55457459321047) < 1e-8, 'the fit shown is still mada\'s');
  assert.match(app.notes(), /found a higher likelihood than the fit shown \(log-likelihood 11\.139 against 2\.555\)/);
  assert.match(app.notes(), /pooled sensitivity is 0\.466 and the specificity 0\.907, against 0\.788 and 0\.756 shown/);
  const calm = loadDtaSroc({ data: AUDITC.map((s, i) => row('S' + (i + 1), s)).join('\n'), method: 'ml' });
  assert.doesNotMatch(calm.notes(), /higher likelihood/);
});
