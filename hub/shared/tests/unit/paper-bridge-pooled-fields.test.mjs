// paper (Paper Studio bridge): the pooled result on ma-pooled-v1 must reach Paper Studio in the field
// names Paper Studio reads (RapidMeta's results: or / lci / uci, isContinuous), not only estimate /
// ciLow / ciHigh, which nothing in paper-studio.js or paper-figures.js reads.
// Found 2026-12-11 in Chromium (paper/index.html after writing the buses):
//  - dat.bcg, pooled RR 0.49 (0.34 to 0.69): the Results said "The combined effect was - (- to -, 95% CI),
//    I2 = 92.2%" -- the pooled estimate and CI never filled in, and the forest plot had no pooled row;
//  - MD studies -2.4, -1.1, -3.0, -0.5 (scale "linear", measure MD): the forest and funnel plots drew
//    0.091, 0.333, 0.050, 0.607, i.e. exp(MD), because results did not say the analysis is continuous.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
function results(studies, pooled) {
  const ctx = { console, Math, JSON };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.localStorage = { getItem: () => null };
  ctx.MaStudies = { read: () => studies };
  ctx.MaPooled = { read: () => pooled };
  vm.createContext(ctx);
  for (const f of ['shared/ma-core.js', 'paper/assets/js/alm-paper-bridge.js'])
    vm.runInContext(readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
  return ctx.AlmPaperBridge.buildState().results;
}
const md = [-2.4, -1.1, -3.0, -0.5].map((y, i) => ({ label: 'T' + i, est: y, se: [0.8, 0.6, 1.2, 0.7][i] }));

test('paper bridge: a linear-scale (MD) pooled result is passed as continuous with its estimate and CI', () => {
  const r = results(md, [{ pointEstimate: -1.43, ciLo: -2.21, ciHi: -0.65, scale: 'linear', measure: 'MD', k: 4 }]);
  assert.equal(r.or, -1.43); assert.equal(r.lci, -2.21); assert.equal(r.uci, -0.65);
  assert.equal(r.isContinuous, true);
  assert.equal(r.measureType, 'MD');
});

test('paper bridge: a ratio pooled result (natural scale) is passed as not continuous', () => {
  const r = results(md, [{ pointEstimate: 0.49, ciLo: 0.34, ciHi: 0.69, scale: 'ratio', measure: 'RR', k: 4 }]);
  assert.equal(r.or, 0.49); assert.equal(r.lci, 0.34); assert.equal(r.uci, 0.69);
  assert.equal(r.isContinuous, false);
  assert.equal(r.estimate, 0.49);   // the bridge's own names are kept
});

// Follow-up: a linear scale is not always a mean difference. A risk difference (R metafor, RD studies
// -0.10/-0.06, SE 0.03/0.04: pooled -0.0856 (-0.1326 to -0.0386)) was written up as "The combined mean
// difference", and an SMD forest axis read "mean difference". The measure name must reach the text and the plot.
function studio(studies, pooled) {
  const ctx = { console, Math, JSON, Date, setTimeout, clearTimeout };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.addEventListener = () => {};
  ctx.localStorage = { getItem: () => null, setItem() {} };
  ctx.document = { readyState: 'loading', addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  ctx.MaStudies = { read: () => studies };
  ctx.MaPooled = { read: () => pooled };
  vm.createContext(ctx);
  for (const f of ['shared/ma-core.js', 'paper/assets/js/alm-paper-bridge.js', 'paper/assets/js/paper-studio.js'])
    vm.runInContext(readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
  ctx.PaperStudio.loadRapidMetaData();
  return { text: ctx.PaperStudio.state.analysis.effectMeasure, plot: ctx.RapidMeta.state.results.effectMeasure };
}
const two = [{ label: 'A', est: -0.10, se: 0.03 }, { label: 'B', est: -0.06, se: 0.04 }];

test('paper: a linear-scale RD or SMD is named as such, not as a mean difference', () => {
  assert.deepEqual({ ...studio(two, [{ pointEstimate: -0.0856, ciLo: -0.132639, ciHi: -0.038561, scale: 'linear', measure: 'RD', k: 2 }]) },
    { text: 'risk difference', plot: 'risk difference' });
  assert.deepEqual({ ...studio(two, [{ pointEstimate: -0.34, ciLo: -0.515305, ciHi: -0.164695, scale: 'linear', measure: 'SMD', k: 2 }]) },
    { text: 'standardised mean difference', plot: 'standardised mean difference' });
  // control: MD stays "mean difference"
  assert.equal(studio(md, [{ pointEstimate: -1.43, ciLo: -2.21, ciHi: -0.65, scale: 'linear', measure: 'MD', k: 4 }]).text, 'mean difference');
});
