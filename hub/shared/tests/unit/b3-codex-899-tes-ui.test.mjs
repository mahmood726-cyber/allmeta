// pubbias-tests #alm-tes panel (tes-ui.js) wording, run through a minimal DOM stub.
// (1) metafor's two-sided theta.lim is not ordered by value (for negative effects it is c(-0.215, -0.678));
//     the panel labels the pair "(lower, upper)", so it must order them.
// (2) the interpretation sentence must follow tes.alternative: "less" tests for FEWER significant studies.
// R 4.6.0, metafor 5.2-1:
//   tes(c(-0.3,-0.5,-0.4,-0.6,-0.2), sei = rep(0.2,5), test = "exact", tes.alternative = "two.sided")$theta.lim
//     -0.2149672 -0.6778798
//   tes(rep(0.1,5), sei = rep(0.2,5), theta = 0.5, test = "exact", tes.alternative = "less")
//     O = 0, E = 3.5271, p = 0.0022
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

class El {
  constructor(id, tag) { this.id = id; this.tagName = tag; this.children = []; this.dataset = {}; this.textContent = ''; this.value = ''; this.checked = false; this.disabled = false; this.hidden = false; this.listeners = {}; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  append(...c) { this.children.push(...c); }
  replaceChildren() { this.children = []; }
  remove() {}
  click() {}
}

function panel(rows, values) {
  const els = new Map();
  const get = (id) => { if (!els.has(id)) els.set(id, new El(id, 'div')); return els.get(id); };
  const defaults = { 'tes-src': 'FE', 'tes-reltol': 'default', 'tes-test': '', 'tes-tesalt': 'greater', 'tes-tesalpha': '0.1', 'tes-alt': 'two.sided', 'tes-alpha': '0.05', 'tes-h0': '0', 'tes-theta': '0', format: 'generic', src: 'x' };
  for (const [k, v] of Object.entries(Object.assign(defaults, values))) get(k).value = v;
  for (const id of ['alm-tes', 'tes-theta-wrap', 'tes-correct', 'tes-body', 'tes-rcall', 'tes-csv', 'tes-status', 'tes-note', 'tes-run']) get(id);
  const blobs = [];
  const window = {
    AlmMaCore: require('../../../../shared/ma-core.js'),
    __almPubBiasEngine: { analysisSet: () => ({ rows, excluded: [] }) },
  };
  window.AlmTes = require('../../../../pubbias-tests/tes.js');
  const document = { getElementById: (id) => (els.has(id) ? els.get(id) : null), createElement: (t) => new El(null, t), body: new El('body', 'body') };
  const ctx = { window, document, Blob: class { constructor(p) { blobs.push(p.join('')); } }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, setTimeout: () => 0, Number, Math, Array, Object, String, Error };
  vm.runInNewContext(read('pubbias-tests/tes-ui.js'), ctx);
  const ui = window.AlmTesUI;
  ui.run();
  const cell = (key) => { for (const tr of get('tes-body').children) { const [th, td] = tr.children; if (td.dataset.tesKey === key) return { label: th.textContent, text: td.textContent, value: td.dataset.tesValue }; } return null; };
  ui.csv();
  const csv = Object.fromEntries((blobs[0] || '').trim().split('\n').slice(1).map((l) => [l.slice(0, l.indexOf(',')), l.slice(l.indexOf(',') + 1)]));
  return { cell, note: get('tes-note').textContent, status: get('tes-status').textContent, csv };
}

test('two-sided theta_lim for negative effects: "(lower, upper)" is in numerical order on screen and in the CSV', () => {
  const rows = [-0.3, -0.5, -0.4, -0.6, -0.2].map((te) => ({ te, se: 0.2 }));
  const p = panel(rows, { 'tes-test': 'exact', 'tes-tesalt': 'two.sided' });
  const c = p.cell('theta_lim');
  assert.ok(c, p.status);
  assert.match(c.label, /\(lower, upper\)/);
  assert.match(c.text, /^-0\.6779, -0\.2150 /);
  assert.ok(Math.abs(Number(p.csv.theta_lim_lower) - -0.6778798) < 1e-6, 'CSV lower ' + p.csv.theta_lim_lower);
  assert.ok(Math.abs(Number(p.csv.theta_lim_upper) - -0.2149672) < 1e-6, 'CSV upper ' + p.csv.theta_lim_upper);
});

test('two-sided theta_lim for positive effects stays (lower, upper) = (0.2150, 0.6779)', () => {
  const rows = [0.3, 0.5, 0.4, 0.6, 0.2].map((te) => ({ te, se: 0.2 }));
  const p = panel(rows, { 'tes-test': 'exact', 'tes-tesalt': 'two.sided' });
  assert.match(p.cell('theta_lim').text, /^0\.2150, 0\.6779 /);
  assert.ok(Number(p.csv.theta_lim_lower) < Number(p.csv.theta_lim_upper));
});

test('interpretation follows tes.alternative: "less" is about fewer significant studies than expected', () => {
  const rows = [0.1, 0.1, 0.1, 0.1, 0.1].map((te) => ({ te, se: 0.2 }));
  const less = panel(rows, { 'tes-src': 'value', 'tes-theta': '0.5', 'tes-test': 'exact', 'tes-tesalt': 'less' });
  assert.equal(less.cell('O').value, '0');
  assert.ok(Math.abs(Number(less.cell('pval').value) - 0.0022183548819184) < 1e-9);
  assert.match(less.note, /fewer significant studies than/);
  assert.doesNotMatch(less.note, /more significant studies than/);
  const greater = panel(rows, { 'tes-src': 'value', 'tes-theta': '0.5', 'tes-test': 'exact', 'tes-tesalt': 'greater' });
  assert.match(greater.note, /more significant studies than/);
  const two = panel(rows, { 'tes-src': 'value', 'tes-theta': '0.5', 'tes-test': 'exact', 'tes-tesalt': 'two.sided' });
  assert.match(two.note, /more or fewer significant studies than/);
});
