import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadNmaPro } from './helpers/nma-pro-vm.mjs';
import { base, badArms, badName, armCsv, pairRows, wideCsv } from '../fixtures/rr-boundary/second-check.mjs';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');
const P = require('../../../../shared/analysis-plan.js');
const N = require('../../../../shared/analysis-plan-network.js');
const NM = require('../../../../shared/nma-multiarm-v1.js');
const get = loadNmaPro(), F = get('FrequentistNMA');
const opts = { reference: 'A', effectMeasure: 'RR', estimator: 'REML', smallStudyCorrection: 'none', zeroCellCorrection: 'haldane' };
function front(arms) {
  const table = A.parseTable(armCsv(arms)), det = A.detect(table), plan = P.propose(P.design(table, det));
  for (const [k, v] of Object.entries({ measure: 'RR', reference: 'A', model: 'random', estimator: 'REML' })) P.setOption(plan, 'main', k, v);
  return { out: P.run(plan, table, det), plan };
}

test('analyse-my-data omits the entire invalid RR study, names why, and fits the remaining network', () => {
  const { out } = front([...badArms, ...base]), expected = front(base).out;
  const main = out.results.find(r => r.id === 'main');
  assert.equal(main.error, undefined, main.error);
  assert.equal(out.k, 3);
  assert.deepEqual(main.est, expected.results.find(r => r.id === 'main').est);
  assert.ok(out.ctx.R.notes.some(s => s.includes(badName) && /negative variance/.test(s)), JSON.stringify(out.ctx.R.notes));
  assert.ok(out.ctx.rows().every(r => r.study !== badName));
  assert.equal(out.ctx.G.multi, 0);
  const { plan } = front([...badArms, ...base]);
  assert.ok(!P.rScript(plan, out).includes('61'), 'excluded counts must not return through the R export');
});

test('NMA Pro omits all comparisons of the invalid RR study and returns the same fit as its removal', () => {
  const input = pairRows([...badArms, ...base]), snapshot = JSON.stringify(input);
  const fit = F.analyze(input, opts), expected = F.analyze(pairRows(base), opts);
  assert.deepEqual(fit.effects, expected.effects);
  assert.equal(fit.heterogeneity.Q, expected.heterogeneity.Q);
  assert.equal(fit.processed.length, 3);
  assert.ok(fit.processed.every(r => r.name !== badName));
  assert.equal(fit.excludedStudies.length, 1);
  assert.equal(fit.excludedStudies[0].study, badName);
  assert.match(fit.excludedStudies[0].reason, /negative.*variance|variance.*negative/);
  assert.equal(JSON.stringify(input), snapshot, 'entered counts must remain intact');
});

test('NMA Pro exclusion notice names the study and reason, escapes labels, and clears on rerun', () => {
  const box = { innerHTML: '' }, document = get('document');
  document.getElementById = id => id === 'droppedRowsNotice' ? box : null;
  const render = get('renderDroppedRowsNotice');
  render({ excludedStudies: [{ study: badName, reason: 'negative arm variance' }] });
  assert.match(box.innerHTML, /left out/);
  assert.match(box.innerHTML, /negative arm variance/);
  assert.match(box.innerHTML, /Boundary &lt;trial&gt; &amp;/);
  assert.doesNotMatch(box.innerHTML, /<trial>/);
  render({ excludedStudies: [] });
  assert.equal(box.innerHTML, '');
});

test('NMA Pro CSV import preserves the exact study name for the exclusion notice', () => {
  const imported = get('importCSV')(wideCsv([...badArms, ...base]));
  assert.equal(imported.valid, true, JSON.stringify(imported.errors));
  assert.equal(imported.studies[0].name, badName);
  assert.equal(F.analyze(imported.studies, opts).excludedStudies[0].study, badName);
});

test('NMA Pro exported R uses the retained studies and discloses the exclusion', () => {
  const state = get('AppState');
  Object.assign(state, opts, { studies: pairRows([...badArms, ...base]) });
  const exported = get('RScriptBuilder').build(state.studies, get('rScriptOptions')());
  const control = get('RScriptBuilder').build(pairRows(base), opts);
  assert.ok(exported.notes.some(n => n.includes(badName) && /negative/.test(n)));
  assert.equal(exported.code.slice(exported.code.indexOf('library(netmeta)')), control.code.slice(control.code.indexOf('library(netmeta)')));
});

test('RR exclusion is independent of arm order and does not remove valid all-event multi-arm studies', () => {
  for (const arms of [badArms, [...badArms].reverse(), [badArms[1], badArms[2], badArms[0]]]) {
    assert.equal(front([...arms, ...base]).out.k, 3);
    assert.equal(F.analyze(pairRows([...arms, ...base]), opts).processed.length, 3);
  }
  const valid = badArms.map((a, i) => ({ ...a, n: 10, events: [10, 10, 6][i] }));
  assert.equal(front([...valid, ...base]).out.k, 4);
  assert.equal(F.analyze(pairRows([...valid, ...base]), opts).processed.length, 6);
});

test('invalid supplied contrasts still fail: exclusion is only for count-derived RR studies', () => {
  const direct = F.calcEffects(pairRows(badArms), 'RR', 'haldane');
  assert.throws(() => F.analyze([...direct, ...pairRows(base)], opts), /negative/);
  const result = NM.analyse(direct.map(r => ({ study: r.name, t1: r.treatment2, t2: r.treatment1, est: r.yi, se: r.se })), { ref: 'A' });
  assert.equal(result.ok, false);
  assert.match(result.error, /negative variance/);
});

test('plants: bypassing either exclusion restores the negative-variance failure', () => {
  const check = NM.checkStudies;
  try {
    NM.checkStudies = () => [];
    assert.match(front([...badArms, ...base]).out.results.find(r => r.id === 'main').error, /negative variance/);
  } finally { NM.checkStudies = check; }
  const exclude = F.rrCountExclusions;
  try {
    F.rrCountExclusions = () => [];
    assert.throws(() => F.analyze(pairRows([...badArms, ...base]), opts), /negative/);
  } finally { F.rrCountExclusions = exclude; }
});

test('removing a boundary study cannot invent an empty or disconnected pooled fit', () => {
  assert.throws(() => F.analyze(pairRows(badArms), opts), /left out.*negative|negative.*left out/s);
  const disconnected = [
    { study: 'AB', treatment: 'A', events: 3, n: 20 }, { study: 'AB', treatment: 'B', events: 4, n: 20 },
    { study: 'CD', treatment: 'C', events: 4, n: 20 }, { study: 'CD', treatment: 'D', events: 5, n: 20 },
  ];
  assert.throws(() => F.analyze(pairRows([...badArms, ...disconnected]), opts), /disconnected/i);
  const out = front([...badArms, ...disconnected]).out;
  assert.ok(out.results.find(r => r.id === 'main').error);
});
