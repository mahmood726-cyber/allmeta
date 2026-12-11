'use strict';
// B2: mvmeta's absolute eigenvalue floor sqrt(.Machine$double.eps) on the MM and VC between-study covariance G.
// The floor is kept exactly as mvmeta applies it (estimators.cjs P1-1; numbers pinned below, unchanged), but when it
// is active for a shown fit (any eigenvalue of G raised to the floor) the page says so, the panel JSON carries
// g_floor_active: true and the panel's generated R script states it. Berkey 1998 x 1e-6: both MM and VC floored;
// Berkey at its own scale: neither is floored, so no note and g_floor_active: false.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { parseHTML } = require('linkedom');
const app = path.resolve(__dirname, '..');
const engine = require('../../shared/multivariate-ma.js');
const est = require('../estimators.js');
function page() {
  const { window, document } = parseHTML(fs.readFileSync(path.join(app, 'index.html'), 'utf8'));
  window.matchMedia = () => ({ matches: false });
  window.setTimeout = setTimeout; window.clearTimeout = clearTimeout;
  const ctx = vm.createContext({ window, document, console, matchMedia: window.matchMedia,
    setTimeout, clearTimeout, URL, Blob, navigator: {}, performance: { now: () => Date.now() } });
  for (const s of document.querySelectorAll('script')) {
    const src = s.getAttribute('src');
    if (src && /alm-validate\.js$|a11y-landmarks\.js$/.test(src)) continue;
    vm.runInContext(src ? fs.readFileSync(path.join(app, src), 'utf8') : s.textContent, ctx);
  }
  return { window, document };
}
const pd = [.47, .20, .40, .26, .56], al = [-.32, -.60, -.12, -.31, -.39];
const vp = [.0075, .0057, .0021, .0029, .0148], va = [.0077, .0008, .0014, .0015, .0304], cv = [.0030, .0009, .0007, .0009, .0072];
const data = s => pd.map((_, i) => [`Trial ${i + 1}`, pd[i] * s, vp[i] * s * s, al[i] * s, va[i] * s * s, cv[i] * s * s].join(',')).join('\n');
const rowsAt = s => pd.map((_, i) => ({ y: [pd[i] * s, al[i] * s], v: [vp[i] * s * s, va[i] * s * s], cov: cv[i] * s * s }));
const fitOf = rs => engine.fit(rs.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]] })));
async function loaded(s) {
  const p = page(), files = {};
  p.window.AlmMvPage.download = (name, blob) => { files[name] = blob; };
  p.window.AlmMvPage.load(data(s), 'cov', 'PD', 'AL');
  p.document.getElementById('est-dl-json').dispatchEvent(new p.window.Event('click'));
  p.document.getElementById('est-dl-r').dispatchEvent(new p.window.Event('click'));
  const json = JSON.parse(await files['multivariate-ma-estimators.json'].text()), R = await files['multivariate-ma-estimators.R'].text();
  return { ...p, note: p.document.getElementById('est-floor-note'), json, R };
}
// Values computed before the note was added (HEAD 87a7f254): the floor itself must not change any number.
const BEFORE = {
  1: { MM: { G: [[0.014657348020921652, 0.02150456770505034], [0.02150456770505034, 0.05771334576143471]], mu: [0.35209596724021097, -0.3380344478150705], se: [0.06364464369400229, 0.11347952047673794] },
    VC: { G: [[0.015235425319770908, 0.008054957854567392], [0.008054957854567392, 0.022859802666603174]], mu: [0.359735514036675, -0.3413876076356034], se: [0.0648111760874714, 0.07532093265552935] } },
  1e-6: { MM: { G: [[1.4901161193847656e-8, 0], [0, 1.4901161193847656e-8]], mu: [3.779999755509186e-7, -3.480000060236783e-7], se: [0.0000545915154467173, 0.000054591518670648226] },
    VC: { G: [[1.4901161193847653e-8, 0], [0, 1.4901161193847653e-8]], mu: [3.779999755509185e-7, -3.4800000602367824e-7], se: [0.00005459151544671729, 0.00005459151867064822] } }
};
for (const s of [1, 1e-6]) test(`B2 G floor: MM and VC numbers unchanged at Berkey x${s}`, () => {
  const rs = rowsAt(s), r = est.compute(rs, fitOf(rs), 95);
  for (const m of ['MM', 'VC']) for (const k of ['G', 'mu', 'se']) assert.deepEqual(r.estimators[m][k], BEFORE[s][m][k], m + ' ' + k);
});
test('B2 G floor: Berkey x1e-6 shows the floor note, and the JSON and R script carry g_floor_active: true (MM and VC)', async () => {
  const p = await loaded(1e-6);
  assert.equal(p.note.hidden, false, 'note visible');
  const t = p.note.textContent;
  assert.match(t, /sqrt\(machine epsilon\)/); assert.match(t, /mvmeta/); assert.match(t, /absolute/);
  assert.match(t, /method of moments/i); assert.match(t, /variance components/i);
  assert.match(t, /rescal/i); assert.match(t, /REML/); assert.match(t, /\bML\b/);
  assert.equal(p.json.g_floor_active, true);
  assert.equal(p.json.estimators.MM.g_floor_active, true); assert.equal(p.json.estimators.VC.g_floor_active, true);
  assert.equal(p.json.estimators.REML.g_floor_active, undefined); assert.equal(p.json.estimators.ML.g_floor_active, undefined);
  assert.match(p.R, /^# g_floor_active: TRUE/m);
  assert.match(p.R, /sqrt\(machine epsilon\)/);
});
test('B2 G floor: Berkey at its own scale is not floored: no note, g_floor_active: false', async () => {
  const p = await loaded(1);
  assert.equal(p.json.estimators.MM.floored, 0); assert.equal(p.json.estimators.VC.floored, 0);
  assert.equal(p.note.hidden, true, 'note hidden'); assert.equal(p.note.textContent.trim(), '');
  assert.equal(p.json.g_floor_active, false);
  assert.equal(p.json.estimators.MM.g_floor_active, false); assert.equal(p.json.estimators.VC.g_floor_active, false);
  assert.match(p.R, /^# g_floor_active: FALSE/m); assert.doesNotMatch(p.R, /sqrt\(machine epsilon\)/);
});
test('B2 G floor: only the floored estimator is named (Berkey x1e-3: MM and VC each raise one eigenvalue)', () => {
  const rs = rowsAt(1e-3), r = est.compute(rs, fitOf(rs), 95);
  assert.equal(r.estimators.MM.floored, 1); assert.equal(r.estimators.VC.floored, 1);
  assert.equal(r.g_floor_active, true);
  const only = JSON.parse(JSON.stringify(r)); only.estimators.VC.floored = 0; only.estimators.VC.g_floor_active = false;
  const t = est.floorNote(only);
  assert.match(t, /method of moments/i); assert.doesNotMatch(t, /variance components/i);
  assert.equal(est.floorNote(est.compute(rowsAt(1), fitOf(rowsAt(1)), 95)), '');
});
