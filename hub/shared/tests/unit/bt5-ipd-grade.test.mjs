// IPD-Meta-Pro GRADE Assessment: no certainty rating before every domain is judged, and none that depends on the unit.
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

const y = [-1.2, 0.4, -0.9, -2.1, -0.3], v = [0.5, 0.6, 0.7, 0.4, 0.8];
const open = scale => call(`(() => {
  const e = __d.y.map(x => x * __d.k), v = __d.v.map(x => x * __d.k * __d.k);
  APP.config = { ...APP.config, outcomeType: 'continuous', effectMeasure: 'MD', confLevel: 0.95, useHKSJ: true, reMethod: 'REML' };
  APP.analysisSettings = null;
  APP.results = { studies: e.map((x, i) => ({ study: 'T' + i, effect: x, variance: v[i], se: Math.sqrt(v[i]) })), pooled: MetaAnalysis.applyHKSJ(MetaAnalysis.randomEffectsREML(e, v), e, v) };
  const made = [], els = {}, append = document.body.appendChild, get = document.getElementById;
  document.body.appendChild = m => { made.push(m); return m; };
  document.getElementById = id => id === 'gradeModal' ? null : els[id] ||= { value: '', innerHTML: '' };
  try { displayGRADEAssessment(APP.results); } finally { document.body.appendChild = append; document.getElementById = get; }
  return made.map(m => m.innerHTML).join('') + Object.values(els).map(x => x.innerHTML).join('');
})()`, { y, v, k: scale });

test('opening the window gives no certainty, whatever the unit of the outcome', () => {
  for (const k of [1, 0.01, 100]) {
    const html = open(k);
    assert.doesNotMatch(html, /⊕|HIGH|MODERATE|LOW/, `unit x ${k}`);
    assert.match(html, /Not rated yet/);
    assert.match(html, /includes no effect/);
  }
});

test('the certainty follows the five judgements of the user', () => {
  const g = x => call('calculateGRADEQuality(__d)', x);
  const none = { riskOfBias: 0, inconsistency: 0, indirectness: 0, imprecision: 0, publicationBias: 0 };
  assert.equal(g(none).label, 'HIGH');
  assert.equal(g({ ...none, riskOfBias: 1, imprecision: 1 }).label, 'LOW');
  assert.equal(g({ ...none, riskOfBias: 2, imprecision: 2 }).label, 'VERY LOW');
  assert.deepEqual(g({ ...none, indirectness: null }).missing, ['Indirectness']);
});
