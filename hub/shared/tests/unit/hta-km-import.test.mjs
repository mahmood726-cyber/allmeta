// Kaplan-Meier points with their numbers at risk give back the events and censorings they came from.
// Reference values: hta-km-import-reference.R (survival::aml, Maintained; AICs by maximum likelihood in base R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';
const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const { SurvivalAnalysisEngine } = loadHTA([...CORE, 'engine/survival.js'], ['SurvivalAnalysisEngine'], { AlmTail });

const aml = [[9, 0.909091, 11], [13, 0.818182, 10], [18, 0.715909, 8], [23, 0.613636, 7], [28, 0.613636, 6], [31, 0.490909, 5],
  [34, 0.368182, 4], [45, 0.368182, 3], [48, 0.184091, 2], [161, 0.184091, 1]].map(([time, survival, atRisk]) => ({ time, survival, atRisk }));

test('numbers at risk: events, censorings and AICs equal the patient data (aml, R)', () => {
  const engine = new SurvivalAnalysisEngine(), km = engine.importKaplanMeier(aml);
  assert.equal(km.totalPatients, 11);
  assert.equal(km.totalEvents, 7);
  assert.equal(JSON.stringify(km.events.map(e => [e.time, e.events, e.censored])),
    JSON.stringify([[9, 1, 0], [13, 1, 1], [18, 1, 0], [23, 1, 0], [28, 0, 1], [31, 1, 0], [34, 1, 0], [45, 0, 1], [48, 1, 0], [161, 0, 1]]));
  const { fits } = engine.fitAllDistributions(km);
  for (const [name, aic] of [['exponential', 73.42046842], ['weibull', 75.40791263], ['lognormal', 72.35852321]]) {
    assert.ok(Math.abs(fits[name].aic - aic) < 1e-5, `${name}: ${fits[name].aic}, R ${aic}`);
  }
});

test('without a full, falling column of numbers at risk the import is what it was', () => {
  const engine = new SurvivalAnalysisEngine();
  const plain = aml.map(({ time, survival }) => ({ time, survival }));
  const km = engine.importKaplanMeier(plain);
  assert.equal(km.totalPatients, 100);
  const partial = plain.map((p, i) => (i === 0 ? { ...p, atRisk: 11 } : p));
  assert.equal(JSON.stringify(engine.importKaplanMeier(partial).events), JSON.stringify(km.events));
});
