// paper (Paper Studio): the Methods text must not call the analysis REML when it was not.
// The bridge re-estimates tau^2 / I^2 by REML from the ma-studies-v1 rows when the pooled record has
// none, and the Methods text then said "Between-study variance (tau^2) was estimated with the
// restricted maximum likelihood (REML) method". But the pooled estimate beside it comes from the
// analysis app, and those pool differently: forest-plot and workbench with Paule-Mandel (+ HKSJ in
// forest-plot), heterogeneity with Paule-Mandel by default, review-project with DerSimonian-Laird.
// So the paper printed a PM estimate, a REML tau^2 / I^2, and named REML as the method of the analysis.
//
// yi = 0.10, 0.55, 0.90, -0.20, sei = 0.10, 0.20, 0.30, 0.25. R 4.6.0, metafor 5.2.1,
// control = list(threshold = 1e-12, tol = 1e-12):
//   rma(yi, sei = sei, method = "PM", test = "adhoc"):
//     0.3126105055 [-0.4248072454, 1.0500282564], tau^2 0.1681705965, I^2 81.7232961506
//   rma(yi, sei = sei, method = "REML"): 0.3103427565, tau^2 0.1492474504, I^2 79.8724042540
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadPage } from './helpers/page-vm.mjs';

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
const PAPER = [...BRIDGE, 'paper/assets/js/paper-studio.js'];
const Y = [0.10, 0.55, 0.90, -0.20], S = [0.10, 0.20, 0.30, 0.25];
const studies = Y.map((y, i) => ({ label: 'S' + (i + 1), est: y, se: S[i] }));
// What workbench, heterogeneity, grade-push and review-project put on the bus: no tau2, no method.
const bare = { pointEstimate: 0.3126105055, ciLo: -0.4248072454, ciHi: 1.0500282564, scale: 'linear', k: 4, model: 'random' };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) < tol, `${what}: ${a} vs ${b}`);
function para2(pooledRecord) {
  const ctx = load(studies, [pooledRecord], PAPER);
  ctx.PaperStudio.__softRefresh();
  return { p2: ctx.PaperStudio.state.studentText.methodsAutoPara2 || '', a: ctx.PaperStudio.state.analysis };
}
// The ma-pooled-v1 bus as the browser has it: the real helper over a localStorage shim.
function bus() {
  const store = {};
  const ctx = { console, Math, JSON, Date, Number };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.localStorage = { getItem: k => (k in store ? store[k] : null), setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('shared/ma-pooled-v1.js', root), 'utf8'), ctx);
  return ctx.MaPooled;
}
function forestPush(text) {
  const p = loadPage('forest-plot/index.html', { shared: ['shared/toast.js', 'shared/ma-core.js', 'shared/heterogeneity-ci.js',
    'shared/ma-pooled-v1.js', 'shared/canonical-datasets.js', 'shared/hero-examples.js'] });
  p.el('f-measure').value = '';
  p.el('f-data').value = text; p.fire('f-data', 'input');
  p.fire('btn-push-grade');
  const env = JSON.parse(p.ctx.localStorage.getItem('ma-pooled-v1') || '{"results":[]}');
  return env.results[env.results.length - 1];
}
const FOREST_ROWS = Y.map((y, i) => `S${i + 1}, ${y}, ${S[i]}`).join('\n');

test('paper: a tau^2 the bridge re-estimated is not presented as the method of the analysis', () => {
  const { p2, a } = para2(bare);
  // main's numbers stay: REML from the study rows.
  assert.equal(a.tau2, '0.149');
  assert.equal(a.i2, '79.9');
  // The text may not say tau^2 "was estimated with the REML method" as if the analysis had used it ...
  assert.doesNotMatch(p2, /\(τ²\) was estimated with the restricted maximum likelihood/);
  // ... it says what the numbers are: re-estimated by REML from the study data, apart from the pooling.
  assert.match(p2, /τ² and I² shown[^.]*re-estimated[^.]*study data[^.]*restricted maximum likelihood \(REML\)/);
  assert.match(p2, /pooled estimate[^.]*analysis app[^.]*own method/);
});

test('paper bridge: a re-estimated tau^2 / I^2 is marked as re-estimated', () => {
  const r = load(studies, [bare], BRIDGE).AlmPaperBridge.buildState().results;
  near(r.tau2, 0.1492474504, 1e-8, 'tau2');
  near(r.i2, 79.8724042540, 1e-6, 'I2');
  assert.equal(r.tau2Method, 'REML');
  assert.equal(r.tau2Recomputed, true);
  assert.equal(r.i2Recomputed, true);
});

test('paper: a record that carries tau2, i2 and tau2Method has that method named, and its numbers shown', () => {
  const rec = { ...bare, tau2: 0.1681705965, i2: 81.7232961506, tau2Method: 'PM' };
  const r = load(studies, [rec], BRIDGE).AlmPaperBridge.buildState().results;
  assert.equal(r.tau2, 0.1681705965);
  assert.equal(r.i2, 81.7232961506);
  assert.equal(r.tau2Method, 'PM');
  assert.equal(r.tau2Recomputed, false);
  assert.equal(r.i2Recomputed, false);
  const { p2, a } = para2(rec);
  assert.equal(a.tau2, '0.168');
  assert.equal(a.i2, '81.7');
  assert.match(p2, /Between-study variance \(τ²\) was estimated with the Paule–Mandel method/);
  assert.doesNotMatch(p2, /REML|re-estimated/);
});

test('paper: a record that names its method but sends no tau2 has the method named for the pooling only', () => {
  const { p2, a } = para2({ ...bare, tau2Method: 'PM' });
  assert.equal(a.tau2, '0.149');
  assert.match(p2, /pooled estimate[^.]*analysis app[^.]*Paule–Mandel/);
  assert.match(p2, /τ² and I² shown[^.]*re-estimated[^.]*restricted maximum likelihood \(REML\)/);
  assert.doesNotMatch(p2, /\(τ²\) was estimated with the/);
});

test('paper: a record with its own tau2 but no i2 says the I² shown was re-estimated', () => {
  const { p2, a } = para2({ ...bare, tau2: 0.1681705965, tau2Method: 'PM' });
  assert.equal(a.tau2, '0.168');
  assert.equal(a.i2, '79.9');
  assert.match(p2, /estimated with the Paule–Mandel method/);
  assert.match(p2, /I² shown[^.]*re-estimated[^.]*restricted maximum likelihood \(REML\)/);
});

test('ma-pooled-v1: tau2, i2 and tau2Method travel on the bus; bad values are dropped, the record kept', () => {
  const B = bus();
  assert.equal(B.add({ ...bare, tau2: 0.1681705965, i2: 81.7232961506, tau2Method: 'PM', label: 'a' }), 1);
  assert.equal(B.add({ ...bare, tau2: -1, i2: 140, tau2Method: 7, label: 'b' }), 2);
  assert.equal(B.add({ ...bare, tau2: 0, i2: 0, tau2Method: 'DL', label: 'c' }), 3);
  const [a, b, c] = B.read();
  assert.equal(a.tau2, 0.1681705965); assert.equal(a.i2, 81.7232961506); assert.equal(a.tau2Method, 'PM');
  assert.ok(!('tau2' in b) && !('i2' in b) && !('tau2Method' in b), JSON.stringify(b));
  assert.equal(b.pointEstimate, bare.pointEstimate);
  assert.equal(c.tau2, 0); assert.equal(c.i2, 0); assert.equal(c.tau2Method, 'DL');
  // A record with none of them is stored exactly as before.
  const B2 = bus(); B2.add(bare);
  assert.deepEqual(Object.keys(B2.read()[0]).sort(), ['ciHi', 'ciLo', 'k', 'model', 'pointEstimate', 'scale']);
});

test('forest-plot: -> GRADE sends the Paule-Mandel tau2 and I2 it pooled with, and says PM', () => {
  const r = forestPush(FOREST_ROWS);
  near(r.pointEstimate, 0.3126105055, 1e-8, 'mu');
  near(r.ciLo, -0.4248072454, 1e-7, 'lo');
  near(r.ciHi, 1.0500282564, 1e-7, 'hi');
  near(r.tau2, 0.1681705965, 1e-8, 'tau2');
  near(r.i2, 81.7232961506, 1e-6, 'I2');
  assert.equal(r.tau2Method, 'PM');
});

test('forest-plot: a single study (fixed-effect only) sends no tau2 and no method', () => {
  const r = forestPush('S1, 0.10, 0.10');
  assert.equal(r.model, 'fixed');
  assert.ok(!('tau2' in r) && !('i2' in r) && !('tau2Method' in r), JSON.stringify(r));
});

test('forest-plot -> paper: the manuscript shows forest-plot\'s own tau2 / I2 and names Paule-Mandel, not REML', () => {
  const { p2, a } = para2(forestPush(FOREST_ROWS));
  assert.equal(a.tau2, '0.168');
  assert.equal(a.i2, '81.7');
  assert.match(p2, /estimated with the Paule–Mandel method/);
  assert.doesNotMatch(p2, /REML/);
});

test('paper: the journal-format Methods prose uses the same wording as the editable paragraph', () => {
  const src = readFileSync(new URL('paper/assets/js/paper-studio.js', root), 'utf8');
  assert.doesNotMatch(src, /was estimated " \+ \(/, 'no inline "was estimated <method>" sentence left');
  assert.ok((src.match(/tau2Sentence\(/g) || []).length >= 3, 'both Methods builders call tau2Sentence()');
});
