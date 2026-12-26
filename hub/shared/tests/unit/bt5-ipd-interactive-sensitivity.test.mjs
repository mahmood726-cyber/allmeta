// IPD-Meta-Pro Interactive Sensitivity: starts from the main result, every control works, verdict follows the interval.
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

// Seven trials (log hazard ratio, SE). R: metafor 4.8, rma(y, sei = s, method, test).
const y = [-0.46550972, 0.05423891, 0.05633776, -0.45159766, -1.06706664, -0.45783577, 0.20254732];
const s = [0.279784, 0.3022658, 0.3667372, 0.2073265, 0.4233517, 0.2395431, 0.3425993];
call(`(() => {
  const st = __d.y.map((e, i) => ({ study: 'T' + i, effect: e, se: __d.s[i], variance: __d.s[i] ** 2, lower: e - 1.96 * __d.s[i], upper: e + 1.96 * __d.s[i] }));
  const e = st.map(x => x.effect), v = st.map(x => x.variance);
  APP.config = { ...APP.config, outcomeType: 'survival', effectMeasure: 'HR', confLevel: 0.95, useHKSJ: true, reMethod: 'REML' };
  APP.analysisSettings = null;
  APP.results = { studies: st, pooled: MetaAnalysis.applyHKSJ(MetaAnalysis.randomEffectsREML(e, v), e, v) };
  drawSensitivityForest = drawImpactPlot = () => {};
  return 1;
})()`, { y, s });
// The panel's own elements (the simulated page does not build pop-ups)
const made = {};
const start = { outlierSlider: '2.5', tauPriorSlider: '0.1', rhoSlider: '0.5', weightCapSlider: '100' };
p.document.getElementById = id => made[id] ||= { value: start[id] ?? '', textContent: '', innerHTML: '', style: {} };
const text = id => { const e = p.document.getElementById(id); return String(e.textContent || '') + String(e.innerHTML || ''); };
const show = (set = {}) => {
  p.timers.length = 0;
  p.run('resetSensitivityDefaults()');
  for (const [id, v] of Object.entries(set)) p.document.getElementById(id).value = v;
  p.run('performSensitivityUpdate()');
  return Object.fromEntries(['sensPooled', 'sensCI', 'sensPval', 'sensitivityInterpretation'].map(i => [i, text(i)]));
};

test('before anything is changed the panel repeats the main result', () => {
  const r = show();
  assert.match(r.sensPooled, /0\.732/); // R: 0.7315
  assert.match(r.sensCI, /0\.52 - 1\.03/); // R knha: 0.5212 to 1.0268
  assert.match(r.sensPval, /0\.065/); // R knha: 0.0649
  assert.match(r.sensitivityInterpretation, /conclusion is the same/i);
  assert.doesNotMatch(r.sensitivityInterpretation, /ROBUST/);
});

test('an interval that moves off no effect is reported as a changed conclusion', () => {
  const r = show({ sensMethod: 'DL', sensInterval: 'z' });
  assert.match(r.sensCI, /0\.56 - 0\.96/); // R DL z: 0.5631 to 0.9610, p 0.0243
  assert.match(r.sensPval, /0\.024/);
  assert.match(r.sensitivityInterpretation, /conclusion changes/i);
});

test('every slider and list in the panel is used by the calculation', () => {
  const html = p.run('createInteractiveSensitivityPanel.toString()');
  const code = p.run('performSensitivityUpdate.toString()');
  const ids = [...html.matchAll(/<(?:input|select)[^>]*id="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(ids, ['sensMethod', 'sensInterval', 'outlierSlider']);
  for (const id of ids) assert.ok(code.includes(`'${id}'`), id);
});
