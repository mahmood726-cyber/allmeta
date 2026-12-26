// dose-response-ma, fractional polynomial panel: with a blank shift and a lowest dose of 0 the shift is derived by
// dosresmeta's rule, which rounds up to a multiple of 0.1 in the unit entered. The same data in another dose unit then
// get a different curve family and different results, also for a fixed-effect fit, and the panel did not say so.
// Same class as the dose-unit rows of the dosresmeta 2.2.0 fault register (I015, I073); not itself a register row.
// dosresmeta 2.2.0 in webR, alcohol_cvd, FP2(0, 1), one-stage fixed effect, log RR at "30" against "5" in the entered unit:
// kg: shift 0.1, -0.1992425; g: shift 0.1, 0.01482947; mg: shift 30.1, 0.02865058.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dosePage } from './helpers/rbug-drm-dose-page.mjs';

const require = createRequire(import.meta.url);
globalThis.AlmDoseResponse = require('../../../../shared/dose-response.js');
const FP = require('../../../../dose-response-ma/fracpol.js');
const rows = dosePage().exampleRows;
const studies = f => { const by = new Map();
  for (const line of rows) { const p = line.split(',').map(s => s.trim()); if (!by.has(p[0])) by.set(p[0], { id: p[0], rows: [] });
    by.get(p[0]).rows.push({ dose: +p[1] * f, cases: +p[2], n: +p[3], logrr: +p[4], se: p[5] === '' ? null : +p[5], type: p[6] }); }
  return [...by.values()]; };
const at30 = (f, shift) => { const r = FP.fit(studies(f), [0, 1], { shift, method: 'fixed' }); assert.ok(r.ok, r.error); return { shift: r.shift, logRR: r.predict([30 * f], 5 * f)[0].logRR }; };

test('the fact: a blank shift gives a different curve in kg, g and mg (fixed effect, as dosresmeta)', () => {
  const kg = at30(1e-3), g = at30(1), mg = at30(1e3);
  assert.equal(kg.shift, 0.1); assert.equal(g.shift, 0.1); assert.equal(mg.shift, 30); // dosresmeta: 0.1, 0.1 and 30.1 (its doses carry single-precision noise, the page example is rounded)
  assert.ok(Math.abs(kg.logRR - -0.1992425) < 1e-5, `kg ${kg.logRR}`);
  assert.ok(Math.abs(g.logRR - 0.01482947) < 1e-5, `g ${g.logRR}`);
  assert.ok(Math.abs(mg.logRR - 0.0287) < 1e-4, `mg ${mg.logRR}`);
});

test('a typed shift that is converted with the unit gives the same curve in every unit', () => {
  const g = at30(1, 0.1);
  for (const f of [1e-3, 1e3]) assert.ok(Math.abs(at30(f, 0.1 * f).logRR - g.logRR) < 1e-9, `dose x ${f}`);
});

test('the search result says that the shift was derived, and the panel text warns when it is not 0', () => {
  const derived = FP.search(studies(1), { powers: [0, 1], degree: '2', rank: 'fixed' });
  assert.equal(derived.shiftDerived, true); assert.equal(derived.shift, 0.1);
  assert.match(FP.shiftNote(derived), /shift 0\.1 was derived from the doses as dosresmeta derives it.*rounded up to a multiple of 0\.1 in the unit entered.*another dose unit.*different curve.*type a shift/i);
  const typed = FP.search(studies(1), { powers: [0, 1], degree: '2', rank: 'fixed', shift: 0.1 });
  assert.equal(typed.shiftDerived, false); assert.equal(FP.shiftNote(typed), '');
  const positive = studies(1).map(s => ({ id: s.id, rows: s.rows.map(r => ({ ...r, dose: r.dose + 5 })) }));   // lowest dose 5: derived shift 0, unit-free
  const none = FP.search(positive, { powers: [0, 1], degree: '2', rank: 'fixed' });
  assert.equal(none.shift, 0); assert.equal(FP.shiftNote(none), '');
  const src = require('node:fs').readFileSync(new URL('../../../../dose-response-ma/fracpol-panel.js', import.meta.url), 'utf8');
  assert.match(src, /FP\.shiftNote\(s\)/, 'the panel shows the note');
});
