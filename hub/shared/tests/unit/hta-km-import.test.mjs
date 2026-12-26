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

// A figure's risk table gives n at set times, after the drops since the previous row. Read as n just before each drop,
// 100 patients falling to 50 without any censoring came out as 40 events and 20 patients censored at time 0.
test('a risk table at set times: exact without censoring, close to the patient data with it', () => {
  const engine = new SurvivalAnalysisEngine();
  const rows = list => list.map(([time, survival, atRisk]) => ({ time, survival, atRisk }));
  const km = engine.importKaplanMeier(rows([[0, 1, 100], [6, 0.8, 80], [12, 0.65, 65], [18, 0.5, 50]]));
  assert.equal(JSON.stringify(km.events.map(e => [e.time, e.events, e.censored])), JSON.stringify([[6, 20, 0], [12, 15, 0], [18, 15, 50]]));
  assert.equal(km.totalPatients, 100);
  assert.equal(km.raw.fromRiskTable, true);

  let state = 1;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  for (let trial = 0; trial < 20; trial++) {
    // exponential events (mean 20) and uniform censoring (0 to 60), tabulated every 6 months to month 30
    const patients = Array.from({ length: 300 }, () => {
      const event = -20 * Math.log(random()), censor = 60 * random();
      return { time: Math.min(event, censor), died: event <= censor };
    }).sort((a, b) => a.time - b.time);
    let survival = 1, next = 0;
    const table = [];
    for (let t = 0; t <= 30; t += 6) {
      while (next < 300 && patients[next].time <= t) { if (patients[next].died) survival *= 1 - 1 / (300 - next); next++; }
      table.push([t, survival, 300 - next]);
    }
    const truth = patients.filter(p => p.died && p.time <= 30).length;
    const got = engine.importKaplanMeier(rows(table));
    assert.ok(Math.abs(got.totalEvents - truth) <= 3, `trial ${trial}: ${got.totalEvents} events, truth ${truth}`);
    assert.equal(got.events.reduce((sum, e) => sum + e.events + e.censored, 0), 300);
  }
});

// Second check: the table was recognised only when n fell in the very first interval. 100 patients, none lost by month 6,
// then 80, 65, 50 without censoring, came out as 40 events (and 101 patients in all) with no word on the page.
test('a risk table is recognised when nobody is lost in the first interval, and refused without its time 0 row', () => {
  const engine = new SurvivalAnalysisEngine();
  const rows = list => list.map(([time, survival, atRisk]) => ({ time, survival, atRisk }));
  const table = [[0, 1, 100], [6, 1, 100], [12, 0.8, 80], [18, 0.65, 65], [24, 0.5, 50]];
  const km = engine.importKaplanMeier(rows(table));
  assert.equal(km.raw.fromRiskTable, true);
  assert.equal(km.totalEvents, 50);
  assert.equal(km.events.reduce((sum, e) => sum + e.events + e.censored, 0), 100);
  assert.throws(() => engine.importKaplanMeier(rows(table.slice(2))), /Add a row for time 0/);
});

test('patient-level rows stay exact: an early censoring without its own row, and equally spaced times', () => {
  const engine = new SurvivalAnalysisEngine();
  const early = engine.importKaplanMeier([[0, 1, 100], [2, 0.989899, 99], [5, 0.979798, 98]].map(([time, survival, atRisk]) => ({ time, survival, atRisk })));
  assert.equal(early.raw.fromRiskTable, undefined);
  assert.equal(early.totalEvents, 2);
  const weekly = engine.importKaplanMeier([[1, 0.9, 20], [2, 0.75, 18], [3, 0.65, 15], [4, 0.45, 13]].map(([time, survival, atRisk]) => ({ time, survival, atRisk })));
  assert.equal(weekly.raw.fromRiskTable, undefined);
  assert.equal(weekly.totalEvents, 11);      // 2 + 3 + 2 + 4, nobody censored before week 4
});

test('survival rounded to two decimals does not create patients or add up its rounding', () => {
  const engine = new SurvivalAnalysisEngine();
  // 300 patients, one death a day for 60 days and nobody censored: S = 1 - day/300, printed with two decimals
  const days = Array.from({ length: 60 }, (_, i) => ({ time: i + 1, survival: +(1 - (i + 1) / 300).toFixed(2), atRisk: 300 - i }));
  const km = engine.importKaplanMeier([{ time: 0, survival: 1, atRisk: 300 }, ...days]);
  assert.equal(km.events.reduce((sum, e) => sum + e.events + e.censored, 0), 300);
  assert.ok(Math.abs(km.totalEvents - 60) <= 2, `${km.totalEvents} events, truth 60`);
});
