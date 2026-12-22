import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const html = read('proportion-ma/index.html');
const engine = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
  .map(match => match[1]).find(code => code.includes('function parseTable(text)'));
assert.ok(engine, 'exercise the complete application script');
const plainCSV = 'events,total,label\n10,100,A\n20,100,B';
const copy = value => JSON.parse(JSON.stringify(value));

// Run the real parser, import callback, engine and renderer without a browser.
// Only module mounts and the DOM surface are substitutes.
function app(restored = null) {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      id, value: '', innerHTML: '', textContent: '', style: {}, hidden: false,
      listeners: {}, setAttribute(name, value) { this[name] = value; },
      addEventListener(type, fn) { this.listeners[type] = fn; },
    });
    return elements.get(id);
  }
  element('src').value = '10,100,A\n20,100,B';
  element('trans').value = 'logit';
  element('tau-est').value = 'PM';
  const context = vm.createContext({ console, document: {
    getElementById: element, addEventListener() {},
    querySelectorAll: () => ['src', 'trans', 'tau-est'].map(element),
  } });
  context.window = context;
  context.MaStudies = {};
  for (const path of ['hub/shared/csv-upload.js', 'shared/ma-core.js',
    'hub/shared/analysis-lifecycle.js', 'proportion-ma/plus-core.js']) {
    vm.runInContext(read(path), context, { filename: path });
  }
  let csvOptions, undoOptions, written;
  const csvUpload = context.alm.csvUpload;
  context.alm.csvUpload = Object.assign(options => { csvOptions = options; }, csvUpload);
  context.alm.urlState = Object.assign(() => {}, {
    read: () => restored, write: state => { written = copy(state); },
  });
  context.alm.resetUndo = Object.assign(options => { undoOptions = options; }, { snapshot() {} });
  for (const name of ['plotExport', 'axisControls', 'resultsExport', 'tooltips']) context.alm[name] = () => {};
  vm.runInContext(engine, context, { filename: 'proportion-ma/index.html' });
  return {
    context, element, get written() { return written; },
    result: () => copy(context._almLastPropMA()),
    details: () => copy(context.__almPropValidation.snapshot()),
    parse: text => copy(context.__almPropValidation.parse(text)),
    bus: () => copy(context.__propMaBusStudies()),
    plusRows: () => copy(context.AlmPropPlusCore.parse(element('src').value)),
    run: () => element('btn-run').listeners.click(),
    snapshot: () => copy(undoOptions.snapshot()),
    restore: state => undoOptions.restore(state),
    upload(text) {
      const result = (csvOptions.parse || csvUpload.parse)(text, csvOptions.columns);
      csvOptions.onParse(result);
      return copy(result);
    },
    importCSV(text) {
      const parsed = (csvOptions.parse || csvUpload.parse)(text, csvOptions.columns);
      assert.deepEqual(copy(parsed.warnings), []);
      assert.equal(parsed.rows.length, 2, 'CSV input contains exactly two records');
      csvOptions.onParse(parsed);
      return copy(parsed.rows);
    },
  };
}

for (const [name, newline] of [['LF', '\n'], ['CRLF', '\r\n']]) {
  test(`P09-R3 plant: quoted ${name} label cannot inject a pooled study`, t => {
    const control = app();
    control.importCSV(plainCSV);
    const actual = app();
    const label = 'A' + newline + '90,100,Injected';
    actual.importCSV('events,total,label' + newline + '10,100,"' + label + '"' + newline + '20,100,B');
    t.diagnostic(JSON.stringify({ control: control.result(), imported: actual.result() }));
    assert.equal(actual.result().k, 2, 'label text must not become a third study');
    assert.deepEqual(actual.result(), control.result(), 'labels cannot alter any pooled result');
    assert.deepEqual(actual.details().studies.map(({ x, n, label }) => ({ x, n, label })),
      [{ x: 10, n: 100, label }, { x: 20, n: 100, label: 'B' }]);
    assert.deepEqual(actual.bus().map(({ est, se }) => ({ est, se })),
      control.bus().map(({ est, se }) => ({ est, se })));
    assert.equal(actual.bus()[0].label, label);
    assert.equal((actual.element('res-body').innerHTML.match(/<tr/g) || []).length, 3);
  });
}

test('P09-R3 plant: commas and escaped quotes survive the import round trip', () => {
  const h = app();
  h.importCSV('events,total,label\n10,100,"A, ""quoted"""\n20,100,B');
  assert.equal(h.details().studies[0].label, 'A, "quoted"');
  assert.equal(h.bus()[0].label, 'A, "quoted"');
  assert.match(h.element('res-body').innerHTML, /A, &quot;quoted&quot;/);
  assert.match(h.element('forest').innerHTML, /A, &quot;quoted&quot;/);
});

test('P09-R3 plant: rerun, restore and manual edits preserve CSV record boundaries', () => {
  const control = app();
  control.importCSV(plainCSV);
  const h = app();
  h.importCSV('events,total,label\n10,100,"A\n90,100,Injected"\n20,100,B');
  const snapshot = h.snapshot();
  h.run();
  assert.deepEqual(h.result(), control.result());
  assert.deepEqual(app(h.written).result(), control.result(), 'URL restoration');
  h.element('src').value = '30,100,Edited\n40,100,B';
  h.run();
  assert.deepEqual(h.details().studies.map(row => row.x), [30, 40]);
  h.restore(snapshot);
  assert.deepEqual(h.result(), control.result(), 'undo restoration');
  assert.equal(h.details().studies[0].label, 'A\n90,100,Injected');
});

test('P09-R3 plant: pasted CSV study syntax preserves a quoted multiline label', () => {
  const h = app();
  assert.deepEqual(h.parse('10,100,"A\n90,100,Injected"\n20,100,B'),
    [{ x: 10, n: 100, label: 'A\n90,100,Injected' }, { x: 20, n: 100, label: 'B' }]);
});

test('P09-R3 plant: GLMM input uses the same imported record boundaries', () => {
  const h = app();
  h.importCSV('events,total,label\n10,100,"A\n90,100,Injected"\n20,100,B');
  assert.deepEqual(h.plusRows(),
    [{ x: 10, n: 100, label: 'A\n90,100,Injected' }, { x: 20, n: 100, label: 'B' }]);
});

test('P09-R3 control: plain CSV equals manual input for every transform and estimator', () => {
  for (const trans of ['logit', 'ft', 'raw']) for (const tau of ['PM', 'DL', 'FE']) {
    const manual = app();
    manual.element('trans').value = trans;
    manual.element('tau-est').value = tau;
    manual.run();
    const imported = app();
    imported.element('trans').value = trans;
    imported.element('tau-est').value = tau;
    imported.importCSV(plainCSV);
    assert.equal(imported.result().k, 2);
    assert.deepEqual(imported.details(), manual.details());
    assert.deepEqual(imported.plusRows(), [{ x: 10, n: 100, label: 'A' }, { x: 20, n: 100, label: 'B' }]);
  }
});

test('P09-R3 control: optional labels, aliases and count validation stay intact', () => {
  const h = app();
  h.context.__almLoad([{ x: 10, n: 100, study: 'A' }, { x: 20, n: 100 }]);
  assert.deepEqual(h.parse(h.element('src').value),
    [{ x: 10, n: 100, label: 'A' }, { x: 20, n: 100, label: 'Study 2' }]);
  assert.deepEqual(h.parse(''), []);
  // Requirement: invalid count rows refuse the whole dataset (never a silent drop).
  // The #316 original asserted [] here, i.e. it encoded the B7 silent-drop defect.
  for (const bad of ['-1,10,A', '11,10,B', '1,0,C', 'no,100,D']) {
    assert.throws(() => h.parse(bad + '\n10,100,E'), /Row 1: counts must be/);
  }
  assert.deepEqual(h.parse(' 10, 100, A\n20,100,B '),
    [{ x: 10, n: 100, label: 'A' }, { x: 20, n: 100, label: 'B' }]);
  for (const text of ['1.5,100,A', '-1,100,A', '101,100,A', '1,0,A', 'bad,100,A']) {
    h.element('src').value = text;
    assert.throws(h.plusRows, /Invalid/);
  }
});

const malformedCSV = [
  ['unfinished LF label', '10,100,A\n20,100,"B\n90,100,C'],
  ['unfinished CRLF label', '10,100,A\r\n20,100,"B\r\n90,100,C'],
  ['digits after closing quote', '"1"2,100,A\n20,100,B'],
  ['text after closing quote', '10,100,"A"junk\n20,100,B'],
  ['quote reopened after whitespace', '10,100,"" "A"\n20,100,B'],
];

function mountPlus(h) {
  let calls = 0;
  h.context.structuredClone = structuredClone;
  h.context.MutationObserver = class { observe() {} };
  h.context.AlmWebR = { runR: async () => {
    calls++;
    return { ok: false, error: 'control runtime unavailable' };
  } };
  h.element('plus-result').replaceChildren = function () { this.innerHTML = ''; };
  vm.runInContext(read('proportion-ma/plus-ui.js'), h.context);
  return { run: () => h.context.AlmPropPlus.run(), calls: () => calls };
}

for (const [name, text] of malformedCSV) {
  test(`P09-R1 plant: ${name} is rejected by both parsers`, () => {
    const h = app();
    h.element('src').value = text;
    assert.throws(() => h.context.AlmPropPlusCore.csvRecords(text), /Invalid CSV/);
    assert.throws(() => h.parse(text), /Invalid CSV/);
    assert.throws(h.plusRows, /Invalid CSV/);
  });

  test(`P09-R1 plant: ${name} refuses pooling and clears the previous result`, () => {
    const h = app();
    assert.equal(h.result().k, 2, 'begin with a successful result');
    h.element('src').value = text;
    assert.doesNotThrow(h.run, 'the run button must display the refusal');
    assert.equal(h.result(), null, 'no stale result may remain exportable');
    assert.equal(h.details(), null);
    assert.match(h.element('res-body').innerHTML, /Invalid CSV/);
    assert.equal(h.element('forest').innerHTML, '');
    assert.equal(h.element('het').innerHTML, '');
    assert.equal(h.element('analysis-status').hidden, true);
    // main's bus producer returns [] on any parse refusal (an empty export, not a shortened one).
    assert.deepEqual(h.bus(), [], 'no shortened or altered dataset reaches the bus');
    h.element('src').value = '10,100,A\n20,100,B';
    h.run();
    assert.equal(h.result().k, 2, 'valid edits recover after refusal');
    assert.equal(h.element('analysis-status').hidden, false);
  });

  test(`P09-R1 plant: ${name} never invokes the GLMM runtime`, async () => {
    const h = app();
    const plus = mountPlus(h);
    h.element('src').value = text;
    await plus.run();
    assert.equal(plus.calls(), 0);
    assert.match(h.element('plus-status').textContent, /GLMM unavailable: Invalid CSV/);
    assert.equal(h.element('plus-export').disabled, true);
    assert.throws(() => h.context.AlmPropPlus.exported(), /Run the GLMM/);
  });
}

test('P09-R1 control: valid quoted counts, multiline labels and escaped quotes still analyse', async () => {
  for (const newline of ['\n', '\r\n']) {
    const h = app();
    const original = h.result();
    const label = 'A, "quoted"' + newline + '90,100,C';
    h.element('src').value = ' "10" \t, "100", "A, ""quoted""' + newline + '90,100,C" \t' + newline + '20,100,"B"';
    const expected = [{ x: 10, n: 100, label }, { x: 20, n: 100, label: 'B' }];
    assert.deepEqual(h.plusRows(), expected);
    assert.deepEqual(h.parse(h.element('src').value), expected);
    h.run();
    assert.deepEqual(h.result(), original);
    assert.equal(h.element('analysis-status').hidden, false);
    const plus = mountPlus(h);
    await plus.run();
    assert.equal(plus.calls(), 1, 'valid syntax reaches the runtime');
    assert.match(h.element('plus-status').textContent, /control runtime unavailable/);
  }
});

test('P09-R1 control: archived corpus records and GLMM scripts are unchanged', t => {
  const h = app();
  const C = h.context.AlmPropPlusCore;
  const oldReader = vm.runInNewContext(read('hub/shared/tests/fixtures/p09-pr316-csv-records.js') + '\ncsvRecords;');
  const corpus = JSON.parse(read('proportion-ma/validate/corpus/corpus.json'));
  let studies = 0;
  for (const { id, rows } of corpus) {
    const expected = rows.map(({ x, n, label }) => ({ x, n, label }));
    const text = C.csvText(rows.map(({ x, n, label }) => [x, n, label]));
    h.element('src').value = text;
    assert.deepEqual(copy(C.csvRecords(text)), copy(oldReader(text)), id);
    assert.deepEqual(h.parse(text), expected, id);
    assert.deepEqual(h.plusRows(), expected, id);
    assert.equal(C.buildScript(h.plusRows()), C.buildScript(rows), id);
    studies += rows.length;
  }
  t.diagnostic(`Replayed ${corpus.length} archived input configurations, ${studies} study rows; no R fits executed.`);
});

// Codex second opinion on ddd54c5b: the shared upload parser repaired malformed CSV before the strict parser saw it.
for (const [name, text] of [['a quoted empty record', 'events,total,label\n10,100,A\n20,100,B\n""\n'],
  ['a stray carriage return inside a count', 'events,total,label\n1\r0,100,A\n20,100,B'],
  ['text after a closing quote', 'events,total,label\n"1"2,100,A\n20,100,B'],
  ['an unclosed quote', 'events,total,label\n10,100,"A\n20,100,B'],
  ['a thousands comma read as a column break', 'events,total,label\n1,234,10000,A\n20,100,B']]) {
  test(`an uploaded CSV with ${name} is refused, not repaired`, () => {
    const h = app();
    h.run();
    assert.ok(h.result(), 'a fit is on screen before the upload');
    const previous = { result: h.result(), bus: h.bus(), src: h.element('src').value,
      table: h.element('res-body').innerHTML, forest: h.element('forest').innerHTML };
    const rejected = h.upload(text);
    assert.ok(rejected.rejected, 'malformed upload must be explicitly rejected');
    assert.match(rejected.warnings.join('\n'), /CSV rejected/);
    assert.deepEqual({ result: h.result(), bus: h.bus(), src: h.element('src').value,
      table: h.element('res-body').innerHTML, forest: h.element('forest').innerHTML }, previous);
  });
}
for (const text of ['﻿label,events,total\r\nA,10,100\r\n\r\n"B, two",20,100\r\n', 'events,total,label\n10,100,"A\rB"\n20,100,B']) {
  test(`control: a well-formed upload still fits ${JSON.stringify(text.slice(0, 24))}`, () => {
    const h = app();
    h.upload(text.replace('\r\n\r\n', '\r\n'));
    assert.equal(h.result().k, 2);
  });
}
test('a refused one-study run clears the previous forest and heterogeneity', () => {
  const h = app();
  h.run();
  h.element('src').value = '10,100,A';
  h.run();
  assert.equal(h.element('forest').innerHTML, '');
  assert.equal(h.element('het').innerHTML, '');
});

test('the GLMM reads blank lines and a leading + as the main table does, but not a quoted empty record', () => {
  const a = app();
  a.element('src').value = '5, 50, A\n\n8, 60, B\n+4, 40, C';
  assert.deepEqual(a.plusRows().map(r => [r.x, r.n]), [[5, 50], [8, 60], [4, 40]]);
  a.element('src').value = '5, 50\n""\n8, 60';
  assert.throws(() => a.plusRows(), /Invalid counts/);
});

// Codex review of c3a2c1c9: the upload was validated as records, then re-read by the shared parser, which does not
// treat a space before an opening quote the same way, so a quoted multi-line label became an extra 90/100 study.
test('an uploaded label quoted after a space stays one label (k = 2, metafor PLO/PM 0.1465667)', () => {
  const h = app();
  h.upload('events,total,label\n10,100, "A\n90,100,Injected"\n20,100,B\n');
  const r = h.result();
  assert.equal(r.k, 2);
  // R 4.6.0, metafor 5.2.1: transf.ilogit(coef(rma(measure="PLO", xi=c(10,20), ni=c(100,100), method="PM"))) = 0.1465666764
  assert.ok(Math.abs(r.poolP - 0.1465666764) < 1e-6, String(r.poolP));
});
test('a rejected upload preserves the previous analysis status and reports rejection separately', () => {
  const h = app();
  h.run();
  h.element('analysis-status').hidden = false;
  const rejected = h.upload('events,total,label\n10,100,A\n20,100,B\n""');
  assert.ok(rejected.rejected);
  assert.match(rejected.warnings.join('\n'), /CSV rejected/);
  assert.equal(h.element('analysis-status').hidden, false);
});
