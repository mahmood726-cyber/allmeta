import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../mh-peto/index.html', import.meta.url), 'utf8');
const start = html.indexOf('// ---- engine (unchanged from pre-retrofit) ----');
const end = html.indexOf('// ---- module init ----', start);
assert.ok(start >= 0 && end > start, 'mh-peto engine and UI markers must exist');

// Execute the page's actual parser, pooling, rendering and export hooks without a
// browser. Only DOM storage/events and the shared lifecycle wrapper are stubbed.
function page() {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      const attributes = new Map();
      elements.set(id, {
        value: '', innerHTML: '', textContent: '', hidden: false, disabled: false,
        setAttribute(name, value) { attributes.set(name, String(value)); },
        getAttribute(name) { return attributes.get(name) ?? null; },
        removeAttribute(name) { attributes.delete(name); },
        addEventListener() {},
      });
    }
    return elements.get(id);
  }
  const window = { alm: { analysisLifecycle: run => run } };
  const context = vm.createContext({ window, document: { getElementById: element, querySelectorAll: () => [] } });
  vm.runInContext(html.slice(start, end), context, { filename: 'mh-peto/index.html' });
  element('measure').value = 'OR';
  return {
    window, element,
    parseInput: text => JSON.parse(JSON.stringify(window.__mhValidation.parseInput(text))),
    parse: text => JSON.parse(JSON.stringify(window.__mhValidation.parse(text))),
    run(text) { element('src').value = text; window.__mhValidation.run(); return window._almLastMhPeto(); },
  };
}

const good = '"1",10,20,100,200\nB,2,50,3,50';
// A canonical header makes the quoted "1" a study label, so n2 is certainly missing.
const missing = 'study,e1,n1,e2,n2\n"1",10,20,100,\nB,2,50,3,50';
const firstRow = { e1: 10, n1: 20, e2: 100, n2: 200, label: '1' };
const secondRow = { e1: 2, n1: 50, e2: 3, n2: 50, label: 'B' };

for (const [name, delimiter] of [['comma', ','], ['tab', '\t'], ['semicolon', ';']]) {
  test(`plant P10-R1: ${name} input under a canonical header refuses missing n2 after a quoted numeric label`, () => {
    const app = page();
    const raw = ['"1"', '10', '20', '100', ''].join(delimiter);
    const text = ['study', 'e1', 'n1', 'e2', 'n2'].join(delimiter) + '\n' + raw + '\nB,2,50,3,50';
    const parsed = app.parseInput(text);
    assert.deepEqual(parsed.errors, [{ line: 2, label: '1', text: raw, message: 'n2 is empty.' }]);
    assert.deepEqual(parsed.rows, [{ ...secondRow, line: 3 }]);
    assert.deepEqual(app.parse(text), [], 'one invalid row must prevent all pooling');
  });
}

test('plant P10-R1: whitespace and quoted-empty n2 retain the numeric study label', () => {
  const app = page();
  for (const last of ['   ', '""']) {
    const raw = '  "001" ,10,20,100,' + last;
    const text = 'study,e1,n1,e2,n2\r\n\r\n' + raw + '\r\nB,2,50,3,50';
    const parsed = app.parseInput(text);
    assert.deepEqual(parsed.errors, [{ line: 3, label: '001', text: raw, message: 'n2 is empty.' }]);
    assert.equal(parsed.notes.length, 1);
    assert.deepEqual(app.parse(text), []);
  }
});

test('plant P10-R1: rejected input clears prior results and blocks R export until repaired', () => {
  const app = page();
  assert.equal(app.run(good).k, 2);
  assert.ok(app.element('pooled-body').innerHTML.length > 0);
  app.window.__mhPetoLoo.restore({ stale: true });
  app.element('loo-body').innerHTML = '<tr>previous analysis</tr>';
  app.element('btn-loo-csv').disabled = false;

  const result = app.run(missing);
  assert.equal(result, null, 'missing n2 must not produce a different valid table: ' + JSON.stringify(result));
  assert.equal(app.element('input-errors').hidden, false);
  assert.match(app.element('input-errors').innerHTML, /No analysis was run/);
  assert.match(app.element('input-errors').innerHTML, /Line 2 \(1\): n2 is empty/);
  assert.equal(app.element('src').getAttribute('aria-invalid'), 'true');
  for (const id of ['pooled-body', 'per-body', 'forest', 'het-body', 'loo-body']) {
    assert.equal(app.element(id).innerHTML, '', id);
  }
  assert.equal(app.window.__mhPetoLoo.last(), null);
  assert.equal(app.element('btn-loo-csv').disabled, true);
  assert.equal(app.window.__mhPetoRScript(), null);

  assert.equal(app.run(good).k, 2);
  assert.equal(app.element('input-errors').hidden, true);
  assert.equal(app.element('src').getAttribute('aria-invalid'), null);
  assert.equal(typeof app.window.__mhPetoRScript(), 'string');
});

test('control: complete quoted and unquoted numeric labels preserve counts and pooling', () => {
  const app = page();
  assert.deepEqual(app.parse(good), [firstRow, secondRow]);
  const expected = JSON.parse(JSON.stringify(app.run(good)));
  assert.equal(expected.k, 2);
  assert.ok(Number.isFinite(expected.mh_est));
  assert.ok(Number.isFinite(expected.peto_est));
  for (const label of ['1', '"1"', '001', '"001"']) {
    const text = label + ',10,20,100,200\nB,2,50,3,50';
    assert.deepEqual(app.parse(text), [{ ...firstRow, label: label.replaceAll('"', '') }, secondRow]);
    assert.deepEqual(JSON.parse(JSON.stringify(app.run(text))), expected);
  }
});

test('control: legacy rows preserve optional labels and quotes outside the first field', () => {
  const app = page();
  for (const [raw, label] of [
    ['10,20,100,200', 'Study 1'],
    ['10,20,100,200,', 'Study 1'],
    ['10,20,100,200,""', 'Study 1'],
    ['10,20,100,200,Legacy', 'Legacy'],
    ['10,20,100,200,"Legacy, trial"', 'Legacy, trial'],
    ['10,"20",100,200,Legacy', 'Legacy'],
    ['"10",20,100,200', 'Study 1'],
  ]) {
    assert.deepEqual(app.parseInput(raw).errors, [], raw);
    assert.deepEqual(app.parse(raw), [{ ...firstRow, label }], raw);
    const text = raw + '\nB,2,50,3,50';
    assert.deepEqual(JSON.parse(JSON.stringify(app.run(text))), JSON.parse(JSON.stringify(app.run(good))), raw);
  }
});

test('control: missing n2 after a text label is refused and clears outputs', () => {
  const app = page();
  const raw = 'Trial,10,20,100,';
  const text = raw + '\nB,2,50,3,50';
  assert.deepEqual(app.parseInput(text).errors, [{ line: 1, label: 'Trial', text: raw, message: 'n2 is empty.' }]);
  assert.deepEqual(app.parse(text), []);
  assert.equal(app.run(good).k, 2);
  assert.equal(app.run(text), null);
  assert.match(app.element('input-errors').innerHTML, /Line 1 \(Trial\): n2 is empty/);
  assert.equal(app.element('pooled-body').innerHTML, '');
});

for (const [name, delimiter] of [['comma', ','], ['tab', '\t'], ['semicolon', ';']]) {
  test(`plant P10-R2: ${name} named legacy rows preserve a quoted first count`, () => {
    const app = page();
    const expected = JSON.parse(JSON.stringify(app.run(good)));
    for (const fields of [
      ['"10"', '20', '100', '200', 'Legacy'],
      ['"10"', '"20"', '"100"', '"200"', '"Legacy"'],
      ['"10"', '20', '100', '200', '"Legacy ""trial"""'],
    ]) {
      const raw = fields.join(delimiter);
      const label = fields[4].includes('trial') ? 'Legacy "trial"' : 'Legacy';
      for (const header of ['', ['e1', 'n1', 'e2', 'n2', 'label'].join(delimiter) + '\n']) {
        assert.deepEqual(app.parseInput(header + raw).errors, [], header + raw);
        assert.deepEqual(app.parse(header + raw), [{ ...firstRow, label }], header + raw);
      }
      assert.deepEqual(JSON.parse(JSON.stringify(app.run(raw + '\nB,2,50,3,50'))), expected, raw);
    }
  });

  test(`plant P10-R2: ${name} explicit legacy header determines column order`, () => {
    const app = page();
    for (const label of ['Legacy', '001', '']) {
      const header = ['e1', 'n1', 'e2', 'n2', 'label'].map(s => '"' + s + '"').join(delimiter);
      const raw = ['10', '20', '100', '200', label].map(s => '"' + s + '"').join(delimiter);
      const text = header + '\r\n' + raw;
      assert.deepEqual(app.parseInput(text).errors, [], text);
      assert.equal(app.parseInput(text).notes.length, 1);
      assert.deepEqual(app.parse(text), [{ ...firstRow, label: label || 'Study 1' }], text);
    }
  });

  test(`control P10-R2: ${name} canonical numeric labels still require n2`, () => {
    const app = page();
    for (const header of ['', ['study', 'e1', 'n1', 'e2', 'n2'].join(delimiter) + '\n']) {
      const complete = ['"001"', '"10"', '"20"', '"100"', '"200"'].join(delimiter);
      assert.deepEqual(app.parse(header + complete), [{ ...firstRow, label: '001' }]);
      for (const last of ['', '   ', '""']) {
        const raw = ['"001"', '10', '20', '100', last].join(delimiter);
        const parsed = app.parseInput(header + raw);
        if (header) {
          assert.deepEqual(parsed.errors, [{ line: 2, label: '001', text: raw, message: 'n2 is empty.' }]);
          assert.deepEqual(app.parse(header + raw), []);
        } else {
          // No header: ambiguous, so main's legacy reading is kept and line 1 is named.
          assert.deepEqual(parsed.errors, []);
          assert.deepEqual(app.parse(raw), [{ e1: 1, n1: 10, e2: 20, n2: 100, label: 'Study 1' }]);
          assert.match(parsed.notes.join(' '), /^Line 1 .*n2 is missing/);
        }
      }
    }
    const header = ['study', 'e1', 'n1', 'e2', 'n2'].join(delimiter);
    const raw = ['"001"', '10', '20', '100', 'invalid'].join(delimiter);
    assert.deepEqual(app.parseInput(header + '\n' + raw).errors, [
      { line: 2, label: '001', text: raw, message: 'n2 = "invalid" is not a whole number.' },
    ]);
  });
}

// Codex review of 80469af6: with no header, a quoted first count and an empty
// optional label (a common spreadsheet export) must keep main's legacy reading.
// The row is ambiguous, not unreadable, so it is read as main reads it and the
// line is named in a note instead of refusing the whole input.
test('regression: header-less quoted counts with an empty optional label keep main\'s reading and warn', () => {
  const app = page();
  for (const delimiter of [',', '\t', ';']) {
    const raw = ['"10"', '20', '100', '200', ''].join(delimiter);
    const text = raw + '\n' + ['2', '50', '3', '50', 'B'].join(delimiter);
    const parsed = app.parseInput(text);
    assert.deepEqual(parsed.errors, [], text);
    assert.deepEqual(app.parse(text), [{ ...firstRow, label: 'Study 1' }, secondRow], text);
    assert.equal(parsed.notes.length, 1, text);
    assert.match(parsed.notes[0], /^Line 1 /);
    assert.match(parsed.notes[0], /n2 is missing/);
  }
  // MH OR / Peto OR for these two tables (Codex, from the base parser).
  const res = app.run('"10",20,100,200,\n2,50,3,50,B');
  assert.equal(res.k, 2);
  assert.ok(Math.abs(Math.exp(res.mh_est) - 0.9164641555285541) < 1e-12 || Math.abs(res.mh_est - 0.9164641555285541) < 1e-12, JSON.stringify(res));
});
