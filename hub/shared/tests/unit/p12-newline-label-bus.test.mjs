import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// A label holding raw newlines must not become extra studies once it reaches the
// shared bus / WebR validator, whose consumers join studies one per line
// (shared/ma-studies-v1.js textareaFromStudies, webr-validator f-data).
const html = readFileSync(new URL('../../../../limit-ma/index.html', import.meta.url), 'utf8');
const plain = v => JSON.parse(JSON.stringify(v));
const BAD = 'x\nInj, 9, 0.2\nend';
const rows = [
  ['0.1, 0.1, "' + BAD + '"'], ['0.2, 0.2, B'], ['-0.1, 0.15, C'], ['0.3, 0.25, D'],
].map(r => r[0]);

function load() {
  const nodes = {};
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
    nodes[m[1]] = { value: '', innerHTML: '', textContent: '', parentNode: {},
      addEventListener(e, fn) { this[e] = fn; }, setAttribute() {}, dispatchEvent() {} };
  }
  nodes.src.value = rows.join('\n');
  const noop = () => {};
  const written = [];
  const window = { alm: { analysisLifecycle: r => r, plotExport: noop, axisControls: noop,
    resultsExport: noop, resetUndo: noop, tooltips: noop, csvUpload: noop,
    urlState: Object.assign(noop, { read: () => null }) },
    MaStudies: { write: s => { written.push(plain(s)); return true; }, read: () => [] } };
  const document = { getElementById: id => nodes[id], querySelectorAll: () => [] };
  const context = vm.createContext({ window, document, structuredClone, Event: function () {},
    MaStudies: window.MaStudies });
  vm.runInContext(html.match(/<script>\s*([\s\S]*?)<\/script>/)[1], context);
  return { window, nodes, written };
}

// Consumer-side join: one study per line, exactly as the bus consumers do.
const consumerLines = studies => studies.map(s => [s.label, s.est, s.se].join(', ')).join('\n')
  .split('\n').filter(l => l.trim());

test('P12 Save to bus: multiline label round-trips to exactly k studies', () => {
  const h = load();
  h.nodes['btn-bus-save'].click();
  assert.equal(h.written.length, 1, 'save handler wrote to the bus');
  assert.equal(h.written[0].length, 4);
  assert.ok(h.written[0].every(s => !/[\r\n]/.test(s.label)), 'no raw newline in bus labels');
  assert.equal(consumerLines(h.written[0]).length, 4);
});

test('P12 Verify in R: __almValidatorStudies multiline label round-trips to exactly k studies', () => {
  const h = load();
  const studies = plain(h.window.__almValidatorStudies());
  assert.equal(studies.length, 4);
  assert.ok(studies.every(s => !/[\r\n]/.test(s.label)), 'no raw newline in validator labels');
  assert.equal(consumerLines(studies).length, 4);
  assert.equal(studies[0].label, 'x Inj, 9, 0.2 end');
});
