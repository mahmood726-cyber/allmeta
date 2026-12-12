// paper (Paper Studio bridge): the tau^2 / I^2 the bridge fills from the extracted studies are REML
// (as on main), and the Methods text must name the estimator that produced them. Paper Studio wrote
// "Between-study variance (tau^2) was estimated with the DerSimonian-Laird method" under a REML tau^2.
// The number is kept; the prose follows it.
// yi = 0.10, 0.55, 0.90, -0.20, sei = 0.10, 0.20, 0.30, 0.25 (no tau2 on the pooled record, which is
// what forest-plot, heterogeneity, workbench, grade-push and review-project send). R 4.6.0, metafor 5.2.1:
//   rma(method = "REML"): tau^2 0.1492481131, I^2 79.8724756394
//   rma(method = "DL"):   tau^2 0.1136675824, I^2 75.1384727141
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
function load(studies, pooled, files) {
  const ctx = { console, Math, JSON, Date, setTimeout, clearTimeout };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.addEventListener = () => {};
  ctx.localStorage = { getItem: () => null, setItem() {} };
  ctx.document = { readyState: 'loading', addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  ctx.MaStudies = { read: () => studies };
  ctx.MaPooled = { read: () => pooled };
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
  return ctx;
}
const BRIDGE = ['shared/ma-core.js', 'paper/assets/js/alm-paper-bridge.js'];
const Y = [0.10, 0.55, 0.90, -0.20], S = [0.10, 0.20, 0.30, 0.25];
const studies = Y.map((y, i) => ({ label: 'S' + (i + 1), est: y, se: S[i] }));
const pooled = [{ pointEstimate: 0.3, ciLo: 0, ciHi: 0.6, scale: 'linear', k: 4, model: 'random' }];

test('paper bridge: tau^2 and I^2 filled from the studies are REML (metafor) and say so', () => {
  const r = load(studies, pooled, BRIDGE).AlmPaperBridge.buildState().results;
  // AlmMaCore's REML iteration stops at 0.1492474504 (4e-6 relative to metafor), so the tolerance is
  // 1e-5 on tau^2 and 1e-3 points on I^2; the DL value (0.1137) is far outside it.
  assert.ok(Math.abs(r.tau2 - 0.1492481131) < 1e-5, 'tau2 ' + r.tau2);
  assert.ok(Math.abs(r.i2 - 79.8724756394) < 1e-3, 'I2 ' + r.i2);
  assert.equal(r.tau2Method, 'REML');
});

test('paper bridge: a tau^2 sent with the pooled result is kept verbatim, with no estimator claimed', () => {
  const r = load(studies, [{ ...pooled[0], tau2: 0.2 }], BRIDGE).AlmPaperBridge.buildState().results;
  assert.equal(r.tau2, 0.2);
  assert.equal(r.tau2Method, null);
});

test('paper: the Methods text names REML for a REML tau^2, and never DerSimonian-Laird', () => {
  const ctx = load(studies, pooled, [...BRIDGE, 'paper/assets/js/paper-studio.js']);
  ctx.PaperStudio.__softRefresh();
  assert.equal(ctx.PaperStudio.state.analysis.tau2, '0.149');
  const p2 = ctx.PaperStudio.state.studentText.methodsAutoPara2 || '';
  assert.match(p2, /restricted maximum likelihood \(REML\)/);
  assert.doesNotMatch(p2, /DerSimonian/);
});

// The record sends its own tau2 and I2 (with tau2 alone the I2 shown is the bridge's REML one, and the
// text says so: see paper-pooling-method-f4.test.mjs).
test('paper: with no known estimator the Methods text does not name one', () => {
  const ctx = load(studies, [{ ...pooled[0], tau2: 0.2, i2: 60 }], [...BRIDGE, 'paper/assets/js/paper-studio.js']);
  ctx.PaperStudio.__softRefresh();
  const p2 = ctx.PaperStudio.state.studentText.methodsAutoPara2 || '';
  assert.match(p2, /τ²/);
  assert.doesNotMatch(p2, /DerSimonian|REML/);
});

test('paper: the editable Methods prose does not hard-code DerSimonian-Laird either', () => {
  const src = readFileSync(new URL('paper/assets/js/paper-studio.js', root), 'utf8');
  assert.doesNotMatch(src, /estimated (?:with the DerSimonian|using a random-effects \(DerSimonian)/);
});
