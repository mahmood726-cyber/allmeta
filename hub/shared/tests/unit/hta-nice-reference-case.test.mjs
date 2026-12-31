// HTA niceReferenceCase.js: each departure from the reference case is named, nothing blocks, met items are not flagged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE } from './_hta_load.mjs';
const { NiceReferenceCase: N } = loadHTA([...CORE, 'engine/niceReferenceCase.js'], ['NiceReferenceCase']);
const spec = (o = {}) => ({ settings: Object.assign({ horizon: 40, discountCosts: 0.035, discountQalys: 0.035 }, o) });
const good = { perspective: 'nhs_pss', utilitySource: 'eq5d_uk_tariff', aliveAtHorizon: 0.004, scenariosRun: true, psaRun: true, pooledEffect: true, dQaly: 0.5 };
const by = (items, id) => items.find((i) => i.id === id);

test('everything in line: all met, no flags', () => {
  const r = N.check(spec(), good); r.forEach((i) => assert.equal(i.status, 'met', i.id)); assert.equal(JSON.stringify(N.flags(r)), '[]');
});
test('discount rates other than 3.5% depart; the text gives the rates typed', () => {
  const r = N.check(spec({ discountCosts: 0.06, discountQalys: 0.015 }), good);
  assert.equal(by(r, 'discount').status, 'departs'); assert.match(by(r, 'discount').text, /6% for costs and 1\.5% for QALYs/);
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
  assert.equal(by(N.check(spec(), Object.assign({}, good, { dQaly: 0.001 })), 'cost_comparison').status, 'departs');
  assert.equal(by(N.check(spec(), good), 'cost_comparison'), undefined);
});
test('flags list only what is not met, in the hand-off wording', () => {
  const f = N.flags(N.check(spec({ discountCosts: 0.06 }), Object.assign({}, good, { perspective: 'not_stated' })));
  assert.deepEqual(Array.from(f).sort(), ['reference_case_discount_departs', 'reference_case_perspective_not_checked']);
});
