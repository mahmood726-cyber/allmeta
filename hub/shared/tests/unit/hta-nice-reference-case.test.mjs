// HTA niceReferenceCase.js: each departure from the reference case is named, nothing blocks, met items are not flagged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE } from './_hta_load.mjs';
const { NiceReferenceCase: N } = loadHTA([...CORE, 'engine/niceReferenceCase.js'], ['NiceReferenceCase']);
const spec = (o = {}) => ({ settings: Object.assign({ horizon: 40, discountCosts: 0.035, discountQalys: 0.035 }, o) });
const good = { perspective: 'nhs_pss', utilitySource: 'eq5d_5l_uk', aliveAtHorizon: 0.004, scenariosRun: true, psaRun: true, systematicReview: true, dQaly: 0.5 };
const by = (items, id) => items.find((i) => i.id === id);

test('everything in line: all met, no flags', () => {
  const r = N.check(spec(), good); r.forEach((i) => assert.equal(i.status, 'met', i.id)); assert.equal(JSON.stringify(N.flags(r)), '[]');
});
test('discount rates other than 3.5% depart; the text gives the rates typed', () => {
  const r = N.check(spec({ discountCosts: 0.06, discountQalys: 0.015 }), good);
  assert.equal(by(r, 'discount').status, 'departs'); assert.match(by(r, 'discount').text, /6% for costs and 1\.5% for QALYs/);
  assert.match(by(N.check(spec({ discountCosts: 0.07 }), good), 'discount').text, / 7% for costs/);   // not 7.000000000000001%
  assert.equal(by(N.check(spec({ discountCosts: 0.035, discountQalys: 0.03 }), good), 'discount').status, 'departs');
});
test('horizon: departs while 1% or more of the cohort is alive, met below', () => {
  assert.equal(by(N.check(spec({ horizon: 10 }), Object.assign({}, good, { aliveAtHorizon: 0.31 })), 'horizon').status, 'departs');
  assert.equal(by(N.check(spec(), Object.assign({}, good, { aliveAtHorizon: 0.01 })), 'horizon').status, 'departs');
  assert.equal(by(N.check(spec(), Object.assign({}, good, { aliveAtHorizon: 0.0099 })), 'horizon').status, 'met');
  assert.equal(by(N.check(spec(), Object.assign({}, good, { aliveAtHorizon: undefined })), 'horizon').status, 'not_checked');
});
test('perspective, utilities, scenarios, PSA: stated, other, or not stated', () => {
  assert.equal(by(N.check(spec(), Object.assign({}, good, { perspective: 'societal' })), 'perspective').status, 'departs');
  assert.equal(by(N.check(spec(), Object.assign({}, good, { perspective: 'not_stated' })), 'perspective').status, 'not_checked');
  assert.equal(by(N.check(spec(), Object.assign({}, good, { utilitySource: 'mapped' })), 'utilities').status, 'departs');
  assert.equal(by(N.check(spec(), Object.assign({}, good, { utilitySource: undefined })), 'utilities').status, 'not_checked');
  assert.equal(by(N.check(spec(), Object.assign({}, good, { scenariosRun: false })), 'scenarios').status, 'departs');
  assert.equal(by(N.check(spec(), Object.assign({}, good, { psaRun: false })), 'psa').status, 'departs');
});
test('a QALY difference about zero points to the cost-comparison route', () => {
  assert.equal(by(N.check(spec(), Object.assign({}, good, { dQaly: 0.001 })), 'cost_comparison').status, 'not_checked')   /* a pointer, not a departure */;
  assert.equal(by(N.check(spec(), good), 'cost_comparison'), undefined);
});
test('flags list only what is not met, in the hand-off wording', () => {
  const f = N.flags(N.check(spec({ discountCosts: 0.06 }), Object.assign({}, good, { perspective: 'not_stated' })));
  assert.deepEqual(Array.from(f).sort(), ['reference_case_discount_departs', 'reference_case_perspective_not_checked']);
});
test('the 2026 rules: EQ-5D-5L is the reference case, 3L depends on the date, the text gives 25,000 and 35,000', () => {
  const u = (x) => by(N.check(spec(), Object.assign({}, good, { utilitySource: x })), 'utilities');
  assert.equal(u('eq5d_5l_uk').status, 'met'); assert.equal(u('eq5d_3l_uk').status, 'not_checked'); assert.match(u('eq5d_3l_uk').text, /27 August 2026/);
  assert.equal(u('other_measure').status, 'departs');
  assert.match(by(N.check(spec(), good), 'psa').text, /25,000 and 35,000/);
});
test('a pooled effect alone is not taken as a systematic review', () => {
  assert.equal(by(N.check(spec(), Object.assign({}, good, { systematicReview: undefined })), 'evidence').status, 'not_checked');
});

test('a decision tree: no cohort trace, discounting not needed up to a year and a departure above it', () => {
  const tree = (tf) => N.check({ settings: { horizon: tf, discountCosts: 0, discountQalys: 0 } }, Object.assign({}, good, { tree: true, timeFrame: tf, aliveAtHorizon: null }));
  assert.equal(by(tree(1), 'discount').status, 'met'); assert.equal(by(tree(2), 'discount').status, 'departs'); assert.match(by(tree(2), 'discount').text, /2 years/);
  assert.equal(by(tree(1), 'horizon').status, 'not_checked');
});

test('decision tree: discounting by time frame, later losses, no cohort trace, wording about one event', () => {
  const t = (o) => N.check({ settings: {} }, Object.assign({}, good, { tree: true, timeFrame: 1, scenariosRun: false }, o));
  assert.equal(by(t(), 'discount').status, 'met'); assert.equal(by(t({ timeFrame: 2 }), 'discount').status, 'departs'); assert.equal(by(t({ laterLosses: true }), 'discount').status, 'not_checked');
  assert.equal(by(t(), 'horizon').status, 'not_checked'); assert.match(by(t(), 'scenarios').text, /one event/); assert.doesNotMatch(by(t(), 'scenarios').text, /progression/);
});
