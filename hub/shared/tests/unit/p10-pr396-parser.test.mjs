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
const missing = '"1",10,20,100,\nB,2,50,3,50';
const firstRow = { e1: 10, n1: 20, e2: 100, n2: 200, label: '1' };
const secondRow = { e1: 2, n1: 50, e2: 3, n2: 50, label: 'B' };

for (const [name, delimiter] of [['comma', ','], ['tab', '\t'], ['semicolon', ';']]) {
  test(`plant P10-R1: ${name} input refuses missing n2 after a quoted numeric label`, () => {
    const app = page();
    const raw = ['"1"', '10', '20', '100', ''].join(delimiter);
    const text = raw + '\nB,2,50,3,50';
    const parsed = app.parseInput(text);
    assert.deepEqual(parsed.errors, [{ line: 1, label: '1', text: raw, message: 'n2 is empty.' }]);
    assert.deepEqual(parsed.rows, [{ ...secondRow, line: 2 }]);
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
  assert.match(app.element('input-errors').innerHTML, /Line 1 \(1\): n2 is empty/);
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
        assert.deepEqual(parsed.errors, [{ line: header ? 2 : 1, label: '001', text: raw, message: 'n2 is empty.' }]);
        assert.deepEqual(app.parse(header + raw), []);
      }
    }
    const header = ['study', 'e1', 'n1', 'e2', 'n2'].join(delimiter);
    const raw = ['"001"', '10', '20', '100', 'invalid'].join(delimiter);
    assert.deepEqual(app.parseInput(header + '\n' + raw).errors, [
      { line: 2, label: '001', text: raw, message: 'n2 = "invalid" is not a whole number.' },
    ]);
  });
}
test('Codex #832: a quoted fifth field after unquoted counts is a label whatever it says, as on main', () => {
  const app = page();
  for (const label of ['None', 'NA', '1,000', 'n/a']) {
    const parsed = app.parseInput(`1,10,2,20,"${label}"\nB,2,50,3,50`);
    assert.deepEqual(parsed.errors, [], label);
    assert.deepEqual(app.parse(`1,10,2,20,"${label}"`), [{ label, e1: 1, n1: 10, e2: 2, n2: 20 }].map(r => ({ ...app.parse(`1,10,2,20,"x"`)[0], label: r.label })));
  }
  assert.equal(app.parseInput('"1",10,20,100,"1,000"').errors.length, 1, 'control: a quoted first field is the label, so n2 is bad');
});

// Codex review of #766 (10819e6c): main read a 5-field row with a numeric first field and a non-numeric fifth field
// counts-first, so year-range labels such as 2019-2020 worked; requiring a letter in the label refused them.
// R (metafor 5.2.1): rma.mh(ai=c(1,2), n1i=c(10,20), ci=c(2,3), n2i=c(20,20)) OR 0.7435897436; rma.peto 0.7505518118.
test('legacy rows with a year-range label (no letter) keep main\'s reading, with a note naming the line', () => {
  const app = page();
  const text = '1,10,2,20,2019-2020\n2,20,3,20,2021-2022';
  const p = app.parseInput(text);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.rows.map(r => [r.label, r.e1, r.n1, r.e2, r.n2]), [['2019-2020', 1, 10, 2, 20], ['2021-2022', 2, 20, 3, 20]]);
  assert.ok(p.notes.some(n => /Line 1\b/.test(n) && /2019-2020/.test(n)), JSON.stringify(p.notes));
  const r = JSON.parse(JSON.stringify(app.run(text)));
  assert.equal(r.k, 2);
  assert.ok(Math.abs(Math.exp(r.mh_est) - 0.7435897436) < 1e-9 || Math.abs(r.mh_est - 0.7435897436) < 1e-9, String(r.mh_est));
  assert.ok(Math.abs(Math.exp(r.peto_est) - 0.7505518118) < 1e-9 || Math.abs(r.peto_est - 0.7505518118) < 1e-9, String(r.peto_est));
  // the refusals this PR added stay: a missing-value word or a number-like fifth field is a bad n2
  assert.equal(app.parseInput('"1",10,20,100,NA').errors.length, 1);
  assert.equal(app.parseInput('1;10;20;100;1,000').errors.length, 1);
});

// Codex review of #766 (2e87fd34): main read '1,10,2,20,#1' counts-first with label "#1"; excluding every "#" prefix
// (meant for spreadsheet error codes such as #N/A) refused numbered study IDs. Same R reference as above.
test('legacy rows with a "#1" study ID keep main\'s reading; spreadsheet error codes are still refused', () => {
  const app = page();
  const text = '1,10,2,20,#1\n2,20,3,20,#2';
  const p = app.parseInput(text);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.rows.map(r => [r.label, r.e1, r.n1, r.e2, r.n2]), [['#1', 1, 10, 2, 20], ['#2', 2, 20, 3, 20]]);
  const r = JSON.parse(JSON.stringify(app.run(text)));
  assert.equal(r.k, 2);
  assert.ok(Math.abs(Math.exp(r.mh_est) - 0.7435897436) < 1e-9 || Math.abs(r.mh_est - 0.7435897436) < 1e-9, String(r.mh_est));
  assert.ok(Math.abs(Math.exp(r.peto_est) - 0.7505518118) < 1e-9 || Math.abs(r.peto_est - 0.7505518118) < 1e-9, String(r.peto_est));
  assert.equal(app.parseInput('1,10,2,20,#A1').errors.length, 0, 'a "#" ID with a letter is a label too');
  for (const bad of ['1,10,20,100,#N/A', '1,10,20,100,#VALUE!', '1,10,20,100,#DIV/0!', '1,10,20,100,#REF!']) {
    assert.equal(app.parseInput(bad).errors.length, 1, bad);
  }
});
