// Pins for the IPDfromKM 0.1.10 / survival / flexsurv register (r-package-bug-registers/
// ipdfromkm_survival_flexsurv_register.md; results in ALLMETA_VS_SURVIVAL_PACKAGES.md). Tests only: every test
// passes on main. "avoided" = the page or engine does not show that fault on the tested inputs; "copied" = the
// Kaplan-Meier reconstructor's default method is a line-by-line port of IPDfromKM and gives IPDfromKM's number,
// which is pinned here so that a change to it is deliberate. R numbers: native R, IPDfromKM 0.1.10
// (survival-evidence/pc2-native). Fixture: one simulated arm with known truth, 200 patients and 106 events.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..', '..');
const FX = JSON.parse(fs.readFileSync(path.join(HERE, 'rbug-surv-arm.fixture.json'), 'utf8'));
require(path.join(ROOT, 'shared', 'km-guyot-v1.js'));
require(path.join(ROOT, 'km-reconstructor', 'km-compare.js'));
const G = globalThis.AlmKmGuyot, CMP = globalThis.AlmKmCompare;
const { GuyotIPDEngine } = require(path.join(ROOT, 'HTA', 'src', 'engine', 'guyotIPD.js'));
const RIPD = require(path.join(ROOT, 'shared', 'vendor', 'registry-ipd', 'engine.js'));

const PTS = FX.curve_time.map((t, i) => ({ t, s: FX.curve_surv[i] }));
const narN = (tt) => tt.map(t => FX.truth_time.filter(v => v >= t).length);
const tab = (tt) => tt.map((t, i) => ({ t, n: narN(tt)[i] }));
const EVEN = [0, 6, 12, 18, 24, 30, 36];
const count = (ipd, key = 'event') => [ipd.length, ipd.filter(r => r[key] === 1).length];
const M1 = [1, .98, .95, .94, .91, .90, .87, .86, .83, .82, .40];

// ------------------------------------------------------------------ the page, driven through its own run()
const PAGE = path.join(ROOT, 'km-reconstructor', 'index.html');
function loadPage() {
  const html = fs.readFileSync(PAGE, 'utf8');
  const ids = new Set([...html.matchAll(/\bid\s*=\s*"([^"]+)"/g)].map(m => m[1]));
  const els = new Map();
  const el = (id) => ({ id, value: '', innerHTML: '', textContent: '', style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, closest() { return null; }, nextElementSibling: null, querySelector() { return null; }, querySelectorAll() { return []; } });
  const document = { readyState: 'complete', body: el('body'), addEventListener() {}, createElement: el,
    querySelector() { return null; }, querySelectorAll() { return []; },
    getElementById(id) { if (!ids.has(id)) return null; if (!els.has(id)) els.set(id, el(id)); return els.get(id); } };
  const sb = { document, console, Math, JSON, Number, String, Array, Object, Set, Map, isFinite, parseFloat, parseInt,
    setTimeout() { return 0; }, navigator: {}, localStorage: { getItem() { return null; }, setItem() {} } };
  sb.window = sb; sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(html))) {
    const src = (m[1].match(/\bsrc\s*=\s*"([^"]+)"/i) || [])[1];
    if (src && src.startsWith('../hub/')) continue;
    vm.runInContext(src ? fs.readFileSync(path.resolve(path.dirname(PAGE), src), 'utf8') : m[2], ctx);
  }
  return { ctx, document, html };
}
function page(o) {
  const { ctx, document } = loadPage();
  document.getElementById('curve').value = o.curve;
  document.getElementById('risk').value = o.risk;
  document.getElementById('tot-events').value = o.te == null ? '' : String(o.te);
  if (o.scale) document.getElementById('surv-scale').value = o.scale;
  vm.runInContext('run()', ctx);
  const ipd = vm.runInContext('IPD', ctx);
  return { n: ipd.length, events: ipd.filter(r => r.event === 1).length, err: String(document.getElementById('km-error').textContent) };
}
const CURVE = PTS.map(p => p.t + ', ' + p.s).join('\n');
const RISK = (tt) => tab(tt).map(r => r.t + ', ' + r.n).join('\n');

test('copied from IPDfromKM (K1): the reported total of events is not enforced; R gives the same counts', () => {
  for (const te of [105, 106, 135, NaN]) assert.deepStrictEqual(count(G.reconstruct(PTS, tab(EVEN), te, 1).ipd), [200, 106]);
  assert.deepStrictEqual([105, 106, 135].map(te => count(G.reconstruct(PTS, [{ t: 0, n: 200 }], te, 1).ipd)[1]), [100, 100, 113]);
});

test('copied from IPDfromKM (K2): events after the last at-risk time depend on the width of the last table interval', () => {
  const ev = (tt) => count(G.reconstruct(PTS, tab(tt), NaN, 1).ipd)[1];
  assert.deepStrictEqual([ev([0, 3, 6]), ev([0, 2, 4, 6]), ev([0, 5, 6])], [92, 92, 78]);   // truth 106; original Guyot rule 91, 91, 91
  assert.deepStrictEqual(count(G.reconstruct(PTS, tab([0, 3, 6, 36]), NaN, 1).ipd), [200, 112]);
});

test('copied from IPDfromKM (K3, M1, M2): no time-0 row, a discarded final fall, a drop moved one click later', () => {
  assert.deepStrictEqual(count(G.reconstruct(PTS, tab(EVEN.slice(1)), NaN, 1).ipd), [156, 99]);
  const m1 = G.reconstruct(M1.map((s, i) => ({ t: 2 * i, s })), [{ t: 0, n: 100 }], NaN, 1).ipd;
  assert.deepStrictEqual([...count(m1), Math.max(...m1.map(r => r.time))], [100, 18, 18]);
  const S2 = [1, .99, .97, .96, .94, .93, .78, .63, .62, .60, .59, .57, .56];
  const m2 = G.reconstruct(S2.map((s, i) => ({ t: i, s })), [{ t: 0, n: 100 }], NaN, 1).ipd;
  assert.deepStrictEqual([m2.filter(r => r.event === 1 && r.time === 6).length, m2.filter(r => r.event === 1 && r.time === 7).length], [0, 30]);
});

test('avoided (K13a): a curve in proportions is not divided by 100 (IPDfromKM default maxy: 199 events)', () => {
  assert.deepStrictEqual(count(G.reconstruct(PTS, tab(EVEN), NaN, 100).ipd)[1], 199);          // what the R default does
  const r = page({ curve: CURVE, risk: RISK(EVEN) });                                           // page: scale "auto"
  assert.deepStrictEqual([r.n, r.events], [200, 106]);
  const pc = page({ curve: PTS.map(p => p.t + ', ' + (100 * p.s)).join('\n'), risk: RISK(EVEN) });
  assert.deepStrictEqual([pc.n, pc.events], [200, 106]);
});

test('avoided (K13b): an at-risk table entered out of time order is sorted (IPDfromKM uses it as entered)', () => {
  const o = [0, 3, 1, 5, 2, 4, 6], rows = tab(EVEN);
  const r = page({ curve: CURVE, risk: o.map(i => rows[i].t + ', ' + rows[i].n).join('\n') });
  assert.deepStrictEqual([r.n, r.events], [200, 106]);
});

test('avoided (K13c, M4, M5): impossible tables and totals are refused with a message, not reconstructed', () => {
  const zero = page({ curve: CURVE, risk: EVEN.map(t => t + ', 0').join('\n') });
  assert.ok(zero.n === 0 && /no cohort to reconstruct/.test(zero.err), zero.err);
  assert.match(page({ curve: CURVE, risk: '0, 100\n36, -5' }).err, /must be 0 or more/);
  assert.match(page({ curve: CURVE, risk: '0, 200', te: 500 }).err, /between 0 and the cohort/);
  // IPDfromKM returns 47 patients from a cohort of 45 on this steep curve
  const steep = [[0, 1], [1.1, .95], [5.3, .81], [6.6, .68], [14.3, .56], [27.5, .51], [28.1, .1]];
  assert.strictEqual(G.reconstruct(steep.map(p => ({ t: p[0], s: p[1] })), [{ t: 0, n: 45 }, { t: 10, n: 24 }, { t: 20, n: 0 }], NaN, 1).ipd.length, 47);
  assert.match(page({ curve: steep.map(p => p.join(', ')).join('\n'), risk: '0, 45\n10, 24\n20, 0' }).err, /47 subjects from a cohort of 45/);
});

test('avoided (K9, K12): the two-arm comparison codes the arms itself and names the score test and the log-rank test separately', () => {
  const a = G.reconstruct(PTS, tab(EVEN), NaN, 1).ipd;
  const b = a.map(r => ({ time: r.time * 1.3, event: r.event }));
  const r = CMP.compare(a, b);
  assert.ok(r.cox.estimable && Number.isFinite(r.cox.beta) && r.cox.beta < 0);                 // never "logHR = NA"
  assert.ok(Number.isFinite(r.cox.scoreP) && Number.isFinite(r.logrank.p));
  const { html } = loadPage();
  assert.match(html, /Score test \(survreport's \\"Logrank test p-value\\"\)/);
  assert.match(html, /Log-rank \(survdiff\)/);
});

test('avoided (K6): the plot legend names the entered curve "digitized" and the reconstruction "reconstructed"', () => {
  const { html } = loadPage();
  assert.match(html, /stroke="var\(--orig\)" stroke-width="2"/);                               // entered curve
  assert.match(html, /fill="var\(--orig\)"\/><text[^>]*>digitized<\/text>/);
  assert.match(html, /fill="var\(--recon\)"\/><text[^>]*>reconstructed<\/text>/);
});

test('HTA Guyot engine: avoided K3, K4, K5 and M1; copies K2', () => {
  const H = new GuyotIPDEngine();
  const km = PTS.map(p => ({ time: p.t, survival: p.s }));
  const nr = (tt) => tab(tt).map(r => ({ time: r.t, nRisk: r.n }));
  const noZero = H.reconstruct(km, nr(EVEN.slice(1)), 200);                                    // K3: total N supplies the time-0 row
  assert.deepStrictEqual([noZero.nPatients, noZero.nEvents], [200, 106]);
  assert.strictEqual(H.reconstruct(km, nr(EVEN), 200, { arm: 'A' }).ipd[0].arm, 'A');          // K4: a text arm label
  const fall = H.reconstruct(M1.map((s, i) => ({ time: 2 * i, survival: s })), [], 100);       // M1: no outlier filter
  assert.strictEqual(fall.nEvents, 60);
  // K5: the largest deviation is of absolute differences (IPDfromKM reports the largest signed one, 0.016 for 0.040 here)
  const S5 = [1, .957, .913, .871, .826, .783, .741, .697, .652, .611, .567];
  const small = H.reconstruct(S5.map((s, i) => ({ time: i, survival: s })), [], 12);
  const steps = H._kaplanMeierFromIPD(small.ipd);
  const devs = S5.map((s, i) => H._interpolateKM(i, steps) - s);
  assert.ok(Math.abs(small.validation.maxDeviation - Math.max(...devs.map(Math.abs))) < 1e-12);
  assert.ok(small.validation.maxDeviation > Math.max(...devs) + 0.01);
  // K2 (copied): same dependence on the last table interval as IPDfromKM
  assert.deepStrictEqual([[0, 3, 6], [0, 2, 4, 6], [0, 5, 6]].map(tt => H.reconstruct(km, nr(tt), 200).nEvents), [92, 92, 78]);
});

test('registry survival engine: K1 honoured by its Guyot path, K2 spacing-free, K3 refused without N, M1 kept', () => {
  const KM = PTS.map(p => ({ t: p.t, S: p.s }));
  const arm = (o) => Object.assign({ arm_id: 'a', role: 'experimental', N: 200, km_points: KM, nar_points: tab(EVEN) }, o);
  const ev = (a, opts) => { const r = RIPD.reconstruct({ arms: [a] }, opts || { method: 'guyot' }); return r.arms ? count(r.arms[0].ipd, 'status') : r.tier; };
  for (const te of [105, 106, 135]) assert.deepStrictEqual(ev(arm({ total_events: te })), [200, te]);
  assert.deepStrictEqual([ev(arm({ nar_points: tab([0, 3, 6]) })), ev(arm({ nar_points: tab([0, 5, 6]) }))], [[200, 128], [200, 128]]);
  assert.deepStrictEqual(ev(arm({ nar_points: tab(EVEN.slice(1)) })), [200, 106]);
  assert.strictEqual(ev(arm({ nar_points: tab(EVEN.slice(1)), N: null })), 'C');
  assert.deepStrictEqual(ev(arm({ km_points: M1.map((s, i) => ({ t: 2 * i, S: s })), nar_points: [{ t: 0, n: 100 }], N: 100 })), [100, 60]);
});
