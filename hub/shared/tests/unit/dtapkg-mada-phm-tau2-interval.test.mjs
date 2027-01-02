// DTA package audit register (24 Dec 2026), mada row M30: the phm() interval for the between-study variance is a Wald
// interval that goes below zero (-0.0013 on AuditC). The Lehmann panel of dta-sroc prints the same interval
// ("-0.0013 to 0.0087"). R's interval is kept (the panel is checked against phm-reference.json); the test asks for
// the limit cut at 0 beside it and for a visible note, as the panel already does for theta and the AUC.
// Expected values: tau2 -/+ z * SE from the panel's own estimate and SE (the Wald rule), and 0 as the floor of a variance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { examples } from './helpers/dta-sroc-app.mjs';
import { runPanel } from './helpers/dta-sroc-panel.mjs';

const require = createRequire(import.meta.url);
const P = require('../../../../dta-sroc/phm-panel.js');
const Z = 1.959963984540054, near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const EX = examples(), AUDITC = EX.AuditC.rows, DEMENTIA = EX.Dementia.rows;   // mada's own example datasets (14 and 33 studies)
const panelRows = (d) => d.map((s) => ({ study: s.label, TP: s.TP, FP: s.FP, FN: s.FN, TN: s.TN }));

test('M30: the engine gives the lower limit of tau2 cut at 0 beside the Wald limit R prints', () => {
  const f = P.phm(AUDITC, { hetero: true });
  assert.ok(near(f.tau2Lower, f.tau2 - Z * f.seTau2, 1e-10) && near(f.tau2Upper, f.tau2 + Z * f.seTau2, 1e-10));
  assert.equal(f.tau2Lower.toFixed(4), '-0.0013');                                     // the register's figure, as R
  assert.equal(f.tau2LowerCut, 0); assert.equal(f.tau2Cut, true);
  const g = P.phm(DEMENTIA, { hetero: true });
  assert.ok(g.tau2Lower > 0 && near(g.tau2Lower, g.tau2 - Z * g.seTau2, 1e-10), `Wald lower limit ${g.tau2Lower}`);
  assert.equal(g.tau2LowerCut, g.tau2Lower); assert.equal(g.tau2Cut, false);
  assert.equal(P.phm(AUDITC, { hetero: false }).tau2Cut, undefined, 'no tau2 in the homogeneity model');
  // four of mada's six example datasets have a Wald limit below 0
  const below = Object.entries(EX).filter(([, d]) => P.phm(d.rows, { hetero: true }).tau2Lower < 0).map(([n]) => n);
  assert.deepEqual(below, ['AuditC', 'IAQ', 'SAQ', 'skin_tests']);
  for (const n of below) { const f2 = P.phm(EX[n].rows, { hetero: true }); assert.ok(f2.tau2 > 0 && f2.tau2LowerCut === 0 && f2.tau2Cut === true, n); }
});

test('M30: the panel says so under the table when the interval for tau2 reaches below 0, and only then', () => {
  const r = runPanel('dta-sroc/phm-panel.js', 'alm-phmpanel', 'dtaphm-run', panelRows(AUDITC));
  assert.match(r.text, /τ² \(between-study variance of θ\) 0\.0037 -0\.0013 to 0\.0087/);   // R's interval stays in the table
  assert.match(r.html, /id="dtaphm-tau2cut"/);
  assert.match(r.text, /interval for τ² reaches below 0 \(-0\.0013\)/);
  assert.match(r.text, /a variance cannot be negative/i);
  assert.match(r.text, /0 to 0\.0087/);
  const ok = runPanel('dta-sroc/phm-panel.js', 'alm-phmpanel', 'dtaphm-run', panelRows(DEMENTIA));
  assert.doesNotMatch(ok.html, /dtaphm-tau2cut/);
  const hom = runPanel('dta-sroc/phm-panel.js', 'alm-phmpanel', 'dtaphm-run', panelRows(AUDITC), { 'dtaphm-hetero': 'false' });
  assert.doesNotMatch(hom.html, /dtaphm-tau2cut/);
});

test('M30: the CSV row for tau2 carries the same note', () => {
  const r = runPanel('dta-sroc/phm-panel.js', 'alm-phmpanel', 'dtaphm-run', panelRows(AUDITC));
  const line = P.toCSV(r.current).split('\n').find((l) => l.startsWith('model,tau2,'));
  assert.match(line, /^model,tau2,0\.0037\d*,-0\.0012\d*,0\.0086\d*,/);                 // R's limits, unrounded
  assert.match(line, /below 0.*lower limit 0/);
});
