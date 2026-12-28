// Offline Node coverage of PR #1297's five scenarios and existing importer behavior.
// Uses the actual page script, reader and bus, with linkedom for DOM operations.
// All data below are invented; tiny.rm5 is the repository's synthetic fixture.
// Run: node --test --test-isolation=none revman-importer/outcome-pick.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML, DOMParser } = require('linkedom');

const root = path.resolve(__dirname, '..');
const dich = (id, e = 5, n = 50) => `<DICH_DATA STUDY_ID="${id}" EVENTS_1="${e}" TOTAL_1="${n}" EVENTS_2="10" TOTAL_2="52"/>`;
const binary = `<DICH_OUTCOME NAME="Mortality" EFFECT_MEASURE="OR" GROUP_LABEL_1="Drug" GROUP_LABEL_2="Placebo">${['A', 'B', 'C'].map(id => dich(id)).join('')}</DICH_OUTCOME>`;
const continuous = `<CONTINUOUS_OUTCOME NAME="Symptom score" EFFECT_MEASURE="SMD">${['A', 'B'].map(id => `<CONTINUOUS_DATA STUDY_ID="${id}" N_1="20" MEAN_1="4.9" SD_1="1.7" N_2="22" MEAN_2="6.1" SD_2="2.3"/>`).join('')}</CONTINUOUS_OUTCOME>`;
const oe = '<O_E_AND_VARIANCE_OUTCOME NAME="Survival" EFFECT_MEASURE="HR"><O_E_AND_VARIANCE_DATA STUDY_ID="A" O_MINUS_E="-4.2" VARIANCE="11"/></O_E_AND_VARIANCE_OUTCOME>';
const iv = '<IV_OUTCOME NAME="Adjusted effect" EFFECT_MEASURE="OR"><IV_DATA STUDY_ID="A" EFFECT_SIZE="-0.2" SE="0.1"/></IV_OUTCOME>';
const empty = '<DICH_OUTCOME NAME="Empty" EFFECT_MEASURE="OR"/>';
const rm = outcomes => `<?xml version="1.0"?><COCHRANE_REVIEW><COVER_SHEET><TITLE>Synthetic review</TITLE></COVER_SHEET><ANALYSES_AND_DATA><COMPARISON NAME="Drug vs placebo">${outcomes}</COMPARISON></ANALYSES_AND_DATA></COCHRANE_REVIEW>`;

function page() {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const { document, Event } = parseHTML(html);
  // linkedom has no select.value setter or automatic first-option selection.
  // Supply those browser behaviors; all application event handlers remain unmodified.
  for (const select of document.querySelectorAll('select')) {
    Object.defineProperty(select, 'value', {
      get() {
        return (select.querySelector('option[selected]') || select.querySelector('option:not([disabled])'))?.getAttribute('value') || '';
      },
      set(value) {
        for (const option of select.querySelectorAll('option')) {
          option.toggleAttribute('selected', option.getAttribute('value') === String(value));
        }
      },
    });
  }
  const stored = new Map();
  const context = vm.createContext({ document, DOMParser, TextDecoder, Uint8Array, console,
    localStorage: { getItem: k => stored.get(k) || null, setItem: (k, v) => stored.set(k, v), removeItem: k => stored.delete(k) } });
  context.window = context;
  for (const file of ['shared/ma-comparisons-v1.js', 'shared/revman-reader.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
  }
  for (const script of document.querySelectorAll('script:not([src])')) {
    vm.runInContext(script.textContent, context, { filename: 'revman-importer/index.html' });
  }
  const el = id => document.getElementById(id);
  return {
    context, el, text: id => el(id).textContent,
    bus: () => JSON.parse(stored.get('ma-comparisons-v1') || 'null'),
    async load(xml) {
      const bytes = Buffer.from(xml);
      el('picker').files = [{ name: 'synthetic.rm5', size: bytes.length,
        arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }];
      el('picker').dispatchEvent(new Event('change'));
      await new Promise(resolve => setImmediate(resolve));
    },
    select(id, value) { el(id).value = String(value); el(id).dispatchEvent(new Event('change')); },
    push() { el('btn-push').dispatchEvent(new Event('click')); },
  };
}

test('draft: default outcome, preview counts and omission reason match the saved data', async () => {
  const p = page();
  await p.load(rm(binary + continuous));
  assert.match(p.text('status'), /Parsed/);
  assert.equal(p.el('outcome-pick').disabled, false);
  assert.match(p.text('outcome-summary'), /Will push: Mortality.*3 rows/);
  assert.match(p.text('outcome-summary'), /Not carried over: 1 outcome: Symptom score \(2 rows; different data type/);
  p.push();
  assert.match(p.text('push-status'), /Saved.*3 studies pushed.*Outcome sent: Mortality/);
  assert.match(p.text('push-status'), /Not sent.*Symptom score.*different data type/);
  assert.equal(p.bus().effectMeasure, 'OR');
  assert.equal(p.bus().studies.length, 3);
  assert.deepEqual(Object.keys(p.bus()).sort(), ['_savedAt', '_schema', 'effectMeasure', 'studies']);
});

test('draft: choosing continuous changes preview and push, without merging outcomes', async () => {
  const p = page();
  await p.load(rm(binary + continuous));
  p.push();
  p.select('outcome-pick', 1);
  assert.equal(p.el('push-status').style.display, 'none');
  assert.match(p.text('outcome-summary'), /Will push: Symptom score.*2 rows/);
  assert.match(p.text('outcome-summary'), /Mortality.*different data type/);
  assert.equal(p.el('preview-host').querySelectorAll('tbody tr').length, 2);
  assert.doesNotMatch(p.text('preview-host'), /Mortality/);
  p.push();
  assert.match(p.text('push-status'), /Outcome sent: Symptom score.*Not sent.*Mortality/);
  assert.equal(p.bus().effectMeasure, 'SMD');
  assert.equal(p.bus().studies.length, 2);
  assert.equal(p.bus().studies[0].arms[0].mean, 4.9);
});

test('draft: omitted O-E has its own reason; IV and empty outcomes are reported too', async () => {
  const p = page();
  await p.load(rm(binary + oe + iv + empty));
  assert.match(p.text('outcome-summary'), /Not carried over: 3 outcomes/);
  for (const id of ['outcome-summary', 'push-status']) {
    if (id === 'push-status') p.push();
    assert.match(p.text(id), /Survival.*O–E & variance.*summary effect/);
    assert.match(p.text(id), /Adjusted effect.*generic inverse-variance/);
    assert.match(p.text(id), /Empty \(0 rows; no complete data rows\)/);
  }
});

test('draft: a single outcome has no omission report', async () => {
  const p = page();
  await p.load(rm(binary));
  assert.match(p.text('outcome-summary'), /Will push: Mortality/);
  assert.doesNotMatch(p.text('outcome-summary'), /Not carried over/);
  p.push();
  assert.doesNotMatch(p.text('push-status'), /Not sent|Not carried over/);
});

test('draft adapted to main: carry note explains one outcome; child labels remain supported', async () => {
  const p = page();
  await p.load(rm(`<DICH_OUTCOME EFFECT_MEASURE="OR"><NAME>Child outcome</NAME><GROUP_LABEL_1>Active</GROUP_LABEL_1><GROUP_LABEL_2>Control</GROUP_LABEL_2>${dich('A')}</DICH_OUTCOME>`));
  assert.match(p.text('carry-note'), /one outcome.*per push/);
  assert.match(p.text('carry-note'), /replaces the current bus contents/);
  assert.match(p.text('outcome-summary'), /Will push: Child outcome/);
  assert.match(p.text('preview-host'), /Active: 5\/50 vs Control: 10\/52/);
});

test('same-type omissions say not selected, and file names are escaped', async () => {
  const p = page();
  // linkedom's XML parser leaves attribute entities encoded. Supply the decoded
  // name a browser DOMParser returns so the rendering check exercises real markup.
  const parsed = p.context.RevmanReader._parseXmlString(rm(binary + binary));
  parsed.comparisons[0].outcomes[1].name = '<img src=x onerror=alert(1)>';
  p.context.RevmanReader.parse = async () => parsed;
  await p.load(rm(binary + binary));
  assert.match(p.text('outcome-summary'), /<img src=x onerror=alert\(1\)>.*not selected/);
  p.push();
  for (const id of ['outcome-summary', 'push-status']) assert.equal(p.el(id).querySelectorAll('img').length, 0);
});

test('existing O-E/IV refusal: selecting an unsupported outcome never writes another outcome', async () => {
  const p = page();
  await p.load(rm(binary + oe + iv));
  p.push();
  const previous = p.bus();
  for (const [index, reason] of [[1, /O–E/], [2, /inverse-variance/]]) {
    p.select('outcome-pick', index);
    assert.match(p.text('outcome-summary'), /Cannot push:.*0 rows.*summary effect/);
    assert.equal(p.el('preview-host').querySelectorAll('tbody tr').length, 1);
    p.push();
    assert.match(p.text('push-status'), /Not pushed/);
    assert.match(p.text('push-status'), reason);
    assert.deepEqual(p.bus(), previous);
  }
  await p.load(rm(oe + iv));
  assert.match(p.text('outcome-summary'), /Cannot push: Survival/);
  assert.equal(p.el('preview-host').querySelectorAll('tbody tr').length, 1);
});

test('existing salvage: validated preview count agrees with push and dropped-row notice', async () => {
  const p = page();
  const outcome = `<DICH_OUTCOME NAME="Mixed validity" EFFECT_MEASURE="OR">${dich('GOOD')}${dich('BAD', 60)}</DICH_OUTCOME>`;
  await p.load(rm(outcome));
  assert.match(p.text('outcome-summary'), /Will push: Mixed validity.*1 row\)/);
  assert.match(p.text('outcome-summary'), /1 row will be skipped/);
  p.push();
  assert.match(p.text('push-status'), /1 row skipped/);
  assert.deepEqual(p.bus().studies.map(s => s.id), ['GOOD']);
  await p.load(rm(outcome.replace(dich('GOOD'), '')));
  assert.match(p.text('outcome-summary'), /Cannot push:.*0 rows.*No complete, valid data rows/);
  p.push();
  assert.match(p.text('push-status'), /Not pushed/);
  assert.deepEqual(p.bus().studies.map(s => s.id), ['GOOD']);
});

test('existing two-outcome and B8 sweeps: synthetic fixture and single-outcome comparison', async () => {
  const p = page();
  await p.load(fs.readFileSync(path.join(root, 'tests/fixtures/revman/tiny.rm5'), 'utf8'));
  assert.match(p.text('status'), /Parsed: 2 comparisons/);
  p.push();
  assert.match(p.text('push-status'), /3 studies pushed.*Outcome sent: 30-day mortality.*Not sent.*Bleeding score/);
  p.select('outcome-pick', 1);
  p.push();
  assert.equal(p.bus().effectMeasure, 'MD');
  assert.deepEqual(p.bus().studies.map(s => s.id), ['GUSTO-1', 'GISSI-2']);
  assert.equal(p.bus().studies[0].arms[0].mean, 2.3);
  assert.match(p.text('push-status'), /Not sent \(one outcome per push\): 30-day mortality/);
  p.select('comparison-pick', 1);
  assert.equal(p.el('push-status').style.display, 'none');
  p.push();
  assert.match(p.text('push-status'), /1 studies pushed/);
  assert.doesNotMatch(p.text('push-status'), /Not sent/);
});

test('parse failure and empty reload clear summaries and disable push', async () => {
  const p = page();
  await p.load(rm(binary + continuous));
  p.push();
  await p.load('not xml');
  assert.match(p.text('status'), /Parse failed/);
  assert.equal(p.el('outcome-summary').hidden, true);
  assert.equal(p.text('outcome-summary'), '');
  assert.equal(p.el('push-status').style.display, 'none');
  assert.equal(p.el('btn-push').disabled, true);
  await p.load(rm(binary));
  await p.load('<COCHRANE_REVIEW><ANALYSES_AND_DATA/></COCHRANE_REVIEW>');
  assert.equal(p.text('outcome-summary'), '');
  assert.equal(p.text('preview-host'), '');
  assert.equal(p.el('btn-push').disabled, true);
});

test('default skips empty outcomes; an entirely empty comparison cannot promise a push', async () => {
  const p = page();
  await p.load(rm(empty + binary));
  assert.match(p.text('outcome-summary'), /Will push: Mortality.*Empty.*no complete data rows/);
  await p.load(rm(empty));
  assert.doesNotMatch(p.text('outcome-summary'), /Will push/);
  assert.match(p.text('outcome-summary'), /Empty.*no complete data rows/);
  p.push();
  assert.equal(p.bus(), null);
});
