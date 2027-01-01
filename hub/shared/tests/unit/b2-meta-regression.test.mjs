// [B2] meta-regression: KNOWN_BUGS B5 (decimal commas / extra columns silently misread),
// C13 (TruthCert receipt signs input the page refused) and C16 (axis limits ignored; bubble plot
// loop does not terminate for large moderator offsets; BCG example). Each test states the requirement.
// R reference: hub/shared/tests/unit/p08-bcg-reference.{R,json} (metafor 5.2.1 rma PM, test="adhoc").
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const html = read('meta-regression/index.html');
const blocks = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const main = blocks.find(s => s.includes('function parseStudies('));
const receiptBlock = blocks.find(s => s.includes('attachReceiptButton'));
const heroBlock = blocks.find(s => s.includes('#alm-hero-mount'));
const REF = JSON.parse(read('hub/shared/tests/unit/p08-bcg-reference.json'));
const BCG = REF.rows.map(r => ({ label: `${r.author} ${r.year}`, yi: r.yi, se: Math.sqrt(r.vi), x: r.ablat }));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));

class El {
  constructor(id) { this.id = id; this.value = ''; this.checked = false; this.hidden = false; this.markup = ''; this.style = {}; this.dataset = {};
    this.listeners = {}; this.classList = { add() {}, remove() {}, contains() { return false; } }; }
  set innerHTML(m) { this.markup = String(m); } get innerHTML() { return this.markup; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  dispatchEvent(e) { (this.listeners[e.type] || []).forEach(f => f(e)); return true; }
  setAttribute() {} removeAttribute() {} appendChild() {} querySelector() { return null; } querySelectorAll() { return []; } click() {}
}
function harness(data) {
  const els = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, new El(id)]));
  const document = { readyState: 'complete', addEventListener() {}, createElement: () => new El(), body: new El(),
    getElementById: id => els.get(id) ?? null,
    querySelector: s => s === '#svg-host svg' ? { outerHTML: els.get('svg-host').markup } : (s.startsWith('#') ? els.get(s.slice(1)) ?? null : null),
    querySelectorAll: () => [] };
  const noop = () => {}; const cap = {};
  const store = new Map();
  const ctx = vm.createContext({ document, console, Math, Number, JSON, Date, Event: class { constructor(t) { this.type = t; } },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    Toast: { show: noop }, confirm: () => true, setTimeout, clearTimeout,
    alm: { analysisLifecycle: fn => fn, plotExport: c => { cap.plot = c; }, axisControls: noop, csvUpload: noop, resultsExport: noop,
      urlState: Object.assign(noop, { read: () => ({}), write: noop }), resetUndo: Object.assign(noop, { snapshot: noop }), tooltips: noop },
    TruthCertUI: { attachSettingsButton: noop, attachReceiptButton: c => { cap.receipt = c; } },
    MaStudies: { attachVerifyInRButton: noop } });
  ctx.window = ctx; ctx.globalThis = ctx;
  for (const f of ['shared/ma-core.js', 'shared/permutest.js', 'shared/location-scale.js', 'shared/canonical-datasets.js', 'shared/hero-examples.js'])
    vm.runInContext(read(f), ctx, { filename: f });
  if (data != null) store.set('meta-regression-v1', JSON.stringify({ data, title: 't', modlabel: 'x', effectlabel: 'y', scale: false }));
  vm.runInContext(main, ctx, { filename: 'meta-regression/index.html#main', timeout: 20000 });
  vm.runInContext(receiptBlock, ctx, { filename: 'meta-regression/index.html#receipt' });
  return {
    els, cap, ctx,
    run(text, axis) {
      els.get('f-data').value = text; ctx.__almAxis = axis;
      vm.runInContext('document.getElementById("btn-run").listeners.click[0]()', ctx, { timeout: 20000 });
    },
    get studies() { return JSON.parse(JSON.stringify(ctx._almLastStudies())); },
    get fitted() { const f = ctx._almLastFitted(); return f && JSON.parse(JSON.stringify(f)); },
    get warnings() { return els.get('warn-banner').markup; },
    get svg() { return els.get('svg-host').markup; },
  };
}
const bcgText = (sep, dec) => BCG.map(s => [s.label, String(s.yi).replace('.', dec), String(s.se).replace('.', dec), s.x].join(sep)).join('\n');

// ---------------- B5 ----------------
test('B5: a decimal-comma line is refused with a note, never read as other numbers', () => {
  const h = harness();
  h.run('S1, 0,25, 0,10, 5\nA, 0.1, 0.1, 1\nB, 0.2, 0.1, 2\nC, 0.3, 0.12, 3\nD, 0.25, 0.11, 4');
  assert.equal(h.studies.length, 0, 'nothing is analysed until the row is put right');
  assert.match(h.warnings, /Analysis blocked/);
  assert.match(h.warnings, /Line 1/);
});

test('B5: an extra numeric column is refused, not shifted into estimate/SE/moderator', () => {
  const h = harness();
  h.run('S1, 0.3, 0.1, 5, 2020\nA, 0.1, 0.1, 1\nB, 0.2, 0.1, 2\nC, 0.3, 0.12, 3');
  assert.equal(h.studies.length, 0, 'nothing is analysed until the row is put right');
  assert.match(h.warnings, /Analysis blocked/);
  assert.match(h.warnings, /Line 1/);
});

test('B5: text in the label may contain commas; a quoted label may contain a number', () => {
  const h = harness();
  h.run('Smith et al, Lancet, 0.1, 0.1, 1\n"Jones, 2001", 0.2, 0.1, 2\nB, 0.3, 0.12, 3\nC, 0.25, 0.11, 4');
  assert.equal(h.studies.length, 4);
  assert.equal(h.studies[0].label, 'Smith et al, Lancet');
  assert.equal(h.studies[1].label, 'Jones, 2001');
  assert.equal(h.studies[1].est, 0.2);
});

test('B5: ";"-separated BCG with decimal commas gives the metafor PM/adhoc fit (R reference)', () => {
  const h = harness();
  h.run(bcgText('; ', ','));
  assert.equal(h.studies.length, 13);
  const f = h.fitted.fit;
  assert.ok(rel(f.b1, REF.PM.beta[1]) < 1e-9, `slope ${f.b1} vs R ${REF.PM.beta[1]}`);
  assert.ok(rel(f.b0, REF.PM.beta[0]) < 1e-9, `intercept ${f.b0} vs R ${REF.PM.beta[0]}`);
  assert.ok(rel(h.fitted.tau2, REF.PM.tau2) < 1e-9, `tau2 ${h.fitted.tau2} vs R ${REF.PM.tau2}`);
});

test('B5 (regression guard): a malformed first row is reported, not silently dropped', () => {
  const h = harness();
  h.run('label, estimate, SE\nA, 0.1, 0.1, 1\nB, 0.2, 0.1, 2\nC, 0.3, 0.12, 3');
  assert.equal(h.studies.length, 0, 'nothing is analysed until the row is put right');
  assert.match(h.warnings, /Analysis blocked/);
  assert.match(h.warnings, /Line 1/);
});

// ---------------- C13 ----------------
test('C13: the TruthCert receipt signs the studies the page analysed, and nothing when the page refused', () => {
  const h = harness();
  assert.equal(typeof h.cap.receipt.getStudies, 'function', 'receipt bound to the analysed studies, not a re-read of the textarea');
  assert.equal(h.cap.receipt.textarea, undefined);
  h.run('A, 0.1, 0.1, 1\nB, 0.2, 0.1, 2');            // refused: k < 3
  assert.deepEqual(JSON.parse(JSON.stringify(h.cap.receipt.getStudies())), []);
  h.run('"Smith, 2001", 0.1, 0.1, 1\nB, 0.2, 0.1, 2\nC, 0.3, 0.12, 3\nD, 0.25, 0.11, 4');
  const s = h.cap.receipt.getStudies();
  assert.equal(s.length, 4);
  assert.equal(s[0].label, 'Smith, 2001', 'comma labels are not cut');
});

// ---------------- C16 ----------------
test('C16: user axis limits drive the bubble-plot domain', () => {
  const h = harness();
  h.run('A, 0.1, 0.1, 50\nB, 0.2, 0.1, 60\nC, 0.3, 0.12, 70\nD, 0.25, 0.11, 80', { x: [0, 100], y: [null, null] });
  const cx = [...h.svg.matchAll(/<circle cx="([^"]+)"/g)].map(m => Number(m[1]));
  // x(v) = L + (v - 0)/(100 - 0) * plotW with L = 70, plotW = 720 - 70 - 30 = 620
  assert.ok(Math.abs(cx[0] - (70 + 0.5 * 620)) < 1e-6, `study at x=50 drawn at ${cx[0]}`);
});

test('C16: a large moderator offset does not hang the bubble plot', () => {
  const h = harness();
  const t0 = Date.now();
  assert.doesNotThrow(() => h.run('A, 0.1, 0.1, 1e15\nB, 0.2, 0.1, 1000000000000001\nC, 0.3, 0.12, 1000000000000002\nD, 0.25, 0.11, 1000000000000003'),
    'render finishes within the 20 s vm limit');
  assert.ok(Date.now() - t0 < 20000);
  assert.match(h.svg, /<polyline|<path/);
});

test('C16 (regression guard, already fixed on main by a3e635fd): the BCG example reproduces the paper worked example', () => {
  const h = harness();
  const ds = h.ctx.AlmDatasets.get('bcg');
  h.run(h.ctx.AlmDatasets.toMetaRegressionText(ds));
  assert.equal(h.studies.length, 13);
  const f = h.fitted.fit;
  // P08 worked example (printed precision): slope -0.0286 per degree, tau2 = 0.142.
  assert.equal(f.b1.toFixed(4), REF.PM.beta[1].toFixed(4));
  assert.equal(h.fitted.tau2.toFixed(3), REF.PM.tau2.toFixed(3));
});
