import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const html = readFileSync(new URL('multilevel-ma/index.html', root), 'utf8');
const appCode = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
  .map(match => match[1]).find(code => code.includes('function parse(text)'));
assert.ok(appCode, 'test must execute the real app script');
const parserCode = appCode.slice(appCode.indexOf('    function parse(text)'), appCode.indexOf('    function fmt('));
const parser = vm.createContext({});
vm.runInContext(parserCode, parser);
const parse = text => JSON.parse(JSON.stringify(parser.parse(text)));

// Synthetic parser inputs only; no research results or source identifiers.
const valid = 'study-a, 0.35, 0.12, first\nstudy-a, 0.28, 0.11\nstudy-b, -0.18, 0.09';

for (const [field, index] of [['effect', 1], ['SE', 2]]) {
  for (const token of ['0.0O', '0.1junk', '1e', '1e+', '0x10', 'NaN', 'Infinity', '1e309', '']) {
    test(`P0-8: reject the entire input for ${field} token ${JSON.stringify(token)}`, () => {
      const row = ['study-c', '0.2', '0.1'];
      row[index] = token;
      assert.throws(() => parse(valid + '\n' + row.join(', ')), new RegExp(`Line 4:.*${field}`, 'i'));
    });
  }
}

test('P0-8: missing SE is a line error, never a silently dropped row', () => {
  assert.throws(() => parse(valid + '\nstudy-c, 0.2'), /Line 4:.*SE/i);
});

test('P0-8: missing study, nonpositive SE, and excess columns are refused', () => {
  for (const row of [', 0.2, 0.1', 'study-c, 0.2, 0', 'study-c, 0.2, -0.1', 'study-c, 0.2, 0.1, label, extra']) {
    assert.throws(() => parse(valid + '\n' + row), /Line 4:/);
  }
});

test('P0-8: errors retain physical line numbers across blank lines and CRLF', () => {
  assert.throws(() => parse('\r\n  \r\n' + valid.replaceAll('\n', '\r\n') + '\r\n\r\nstudy-c, 0.0O, 0.1'), /Line 7:.*effect/i);
});

test('control: signed decimals, zero, exponent notation, whitespace and optional labels', () => {
  assert.deepEqual(parse('\n study-a, +.35, 1.2e-1, first \r\n\n study-a, 0, +0.11\r\nstudy-b, -2., 9E-2, \n'), [
    { study: 'study-a', te: 0.35, se: 0.12, label: 'first' },
    { study: 'study-a', te: 0, se: 0.11, label: '' },
    { study: 'study-b', te: -2, se: 0.09, label: '' },
  ]);
  assert.deepEqual(parse(' \r\n\t'), []);
});

// Execute the entire app and real lifecycle/estimators; stub only the DOM and
// unrelated widget mounts. This exercises the actual Run click and load paths.
function app() {
  const elements = new Map([...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(match => {
    const id = match[1];
    return [id, { id, hidden: /\bhidden\b/.test(match[0]), value: '', innerHTML: '', textContent: '',
      handlers: {}, addEventListener(type, fn) { this.handlers[type] = fn; },
      setAttribute(name, value) { this[name] = value; }, matches(selector) { return selector === '#' + id; } }];
  }));
  const src = elements.get('src');
  src.value = html.match(/<textarea[^>]+id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  const document = {
    getElementById: id => elements.get(id) || null,
    querySelectorAll: selector => selector === '#src' ? [src] : [],
    addEventListener() {},
  };
  const noop = () => {};
  const context = vm.createContext({ document, console });
  context.window = context;
  context.alm = { csvUpload: noop, plotExport: noop, axisControls: noop, resultsExport: noop,
    urlState: Object.assign(noop, { read: () => ({}), write: noop }),
    resetUndo: Object.assign(noop, { snapshot: noop }), tooltips: noop };
  vm.runInContext(readFileSync(new URL('hub/shared/csv-upload.js', root), 'utf8'), context);
  const csvParse = context.alm.csvUpload.parse;
  let csvOptions;
  context.alm.csvUpload = Object.assign(options => { csvOptions = options; }, { parse: csvParse });
  for (const file of ['shared/stats-qt.js', 'shared/ma-core.js', 'shared/multilevel-reml.js', 'hub/shared/analysis-lifecycle.js']) {
    vm.runInContext(readFileSync(new URL(file, root), 'utf8'), context, { filename: file });
  }
  vm.runInContext(appCode, context, { filename: 'multilevel-ma/index.html' });
  return { elements, context, run(text) { src.value = text; elements.get('btn-run').handlers.click(); },
    importCsv(text) {
      csvOptions.onParse((csvOptions.parse || csvParse)(text, csvOptions.columns));
    } };
}

for (const row of ['study-c, 0.0O, 0.1', 'study-c, 0.2']) {
  test(`P0-8 Run: visible line error and no partial analysis for ${row}`, () => {
    const h = app();
    assert.ok(h.context._almLastMlma());
    let fits = 0;
    const fit = h.context.AlmMultilevelREML.fit;
    h.context.AlmMultilevelREML.fit = (...args) => { fits++; return fit(...args); };
    assert.doesNotThrow(() => h.run(valid + '\n' + row));
    assert.equal(fits, 0, 'malformed input must never reach REML');
    assert.equal(h.context._almLastMlma(), null);
    assert.equal(h.context.__almReml(), null);
    const error = h.elements.get('input-error');
    assert.ok(error, 'the input needs a visible error element');
    assert.equal(error.hidden, false);
    assert.match(error.textContent, /Line 4:/);
    assert.equal(h.elements.get('analysis-status').hidden, true);
    for (const id of ['summary', 'body', 'forest']) assert.equal(h.elements.get(id).innerHTML, '');

    h.run(valid);
    assert.equal(h.context._almLastMlma().k, 3);
    assert.equal(fits, 1);
    assert.equal(error.hidden, true);
    assert.equal(error.textContent, '');
    assert.equal(h.elements.get('analysis-status').hidden, false);
    assert.match(h.elements.get('forest').innerHTML, /polygon/);
  });
}

test('control: existing fixture stays numerically identical through Run', () => {
  const fixture = readFileSync(new URL('multilevel-ma/tests/fixtures/mlma-tiny.csv', root), 'utf8');
  const h = app();
  h.run(fixture.split(/\r?\n/).slice(1).join('\n'));
  const result = h.context._almLastMlma();
  // Existing MoM R reference: multilevel-ma/tests/test_against_metafor.py.
  assert.equal(result.k, 6);
  assert.equal(result.J, 3);
  assert.ok(Math.abs(result.mu - 0.3130836394161561) < 1e-6);
  assert.ok(Math.abs(result.seMu - 0.06607061847114695) < 1e-6);
  assert.ok(Math.abs(result.tau2_study - 0.01266049129297928) < 1e-6);
  assert.equal(result.tau2_within, 0);
});

test('P0-8 load control: numeric zero effect and study survive CSV serialization', () => {
  const h = app();
  h.context.__almLoad([
    { study: 0, effect: 0, SE: 0.12 },
    { study: 0, effect: 0.28, SE: 0.11 },
    { study: 'study-b', te: -0.18, se: 0.09 },
  ]);
  assert.equal(h.context._almLastMlma()?.k, 3);
  assert.equal(h.context.__almMlmaParse(h.elements.get('src').value)[0].te, 0);
  assert.equal(h.context.__almMlmaParse(h.elements.get('src').value)[0].study, '0');
});

test('P0-8 load: missing SE remains invalid instead of falling back to a different column', () => {
  const h = app();
  h.context.__almLoad([
    { study: 'study-a', effect: 0.35, SE: 0.12 },
    { study: 'study-a', effect: 0.28, SE: 0.11 },
    { study: 'study-b', effect: -0.18, SE: 0.09 },
    { study: 'study-c', effect: 0.2, SE: '', se: 0.15 },
  ]);
  assert.equal(h.context._almLastMlma(), null);
  assert.match(h.elements.get('input-error').textContent, /Line 4:.*SE/i);
});

for (const count of [0, 1, 2]) {
  test('review: insufficient input clears prior output (' + count + ' rows)', () => {
    const h = app();
    assert.ok(h.context._almLastMlma());
    assert.match(h.elements.get('forest').innerHTML, /polygon/);
    h.run(valid.split('\n').slice(0, count).join('\n'));
    assert.equal(h.context._almLastMlma(), null);
    assert.equal(h.context.__almReml(), null);
    for (const id of ['summary', 'body', 'forest']) assert.equal(h.elements.get(id).innerHTML, '', id);
    assert.equal(h.elements.get('input-error').hidden, false);
    assert.match(h.elements.get('input-error').textContent, /at least 3/i);
    assert.equal(h.elements.get('analysis-status').hidden, true);
    h.run(valid);
    assert.equal(h.context._almLastMlma().k, 3);
    assert.equal(h.elements.get('input-error').hidden, true);
    assert.equal(h.elements.get('analysis-status').hidden, false);
    assert.match(h.elements.get('forest').innerHTML, /polygon/);
  });
}

for (const [field, index] of [['effect', 1], ['SE', 2]]) {
  for (const token of ['0x10', '0b10', '0o10']) {
    test(`review CSV: ${field} token ${token} must reach strict validation unchanged`, () => {
      const h = app();
      const row = ['study-c', '0.2', '0.1'];
      row[index] = token;
      let fits = 0;
      const fit = h.context.AlmMultilevelREML.fit;
      h.context.AlmMultilevelREML.fit = (...args) => { fits++; return fit(...args); };
      h.importCsv('study,effect,SE,label\n' + valid + '\n' + row.join(','));
      assert.equal(fits, 0, 'CSV coercion must not turn an invalid token into a valid decimal');
      assert.equal(h.context._almLastMlma(), null);
      assert.equal(h.context.__almReml(), null);
      assert.equal(h.elements.get('input-error').hidden, false);
      assert.match(h.elements.get('input-error').textContent, new RegExp(`Line 4:.*${field}`, 'i'));
      assert.equal(h.elements.get('analysis-status').hidden, true);
      for (const id of ['summary', 'body', 'forest']) assert.equal(h.elements.get(id).innerHTML, '');
      h.importCsv('study,effect,SE,label\n' + valid);
      assert.equal(h.context._almLastMlma().k, 3);
      assert.equal(fits, 1);
      assert.equal(h.elements.get('input-error').hidden, true);
    });
  }
}

for (const [field, alias, index] of [['effect', 'te', 1], ['SE', 'se', 2]]) {
  test(`review CSV: malformed ${field} must not fall back to ${alias}`, () => {
    const h = app();
    const row = ['study-c', '0.2', '0.1', '', '0.15'];
    row[index] = '0.0O';
    h.importCsv(`study,effect,SE,label,${alias}\n` + valid + '\n' + row.join(','));
    assert.equal(h.context._almLastMlma(), null);
    assert.match(h.elements.get('input-error').textContent, new RegExp(`Line 4:.*${field}`, 'i'));
  });
}

test('review CSV control: quoted decimal fields, exponents, zero and optional labels preserve results', () => {
  const h = app();
  h.run('0, 0, 0.12, first\n0, 0.28, 0.11\nstudy-b, -0.18, 0.09');
  const expected = JSON.stringify(h.context._almLastMlma());
  const expectedReml = JSON.stringify(h.context.__almReml());
  h.importCsv('study,effect,SE,label\r\n0,"0","1.2e-1",first\r\n0,+.28,+0.11\r\nstudy-b,-.18,9E-2');
  assert.equal(JSON.stringify(h.context._almLastMlma()), expected);
  assert.equal(JSON.stringify(h.context.__almReml()), expectedReml);
  assert.equal(h.elements.get('input-error').hidden, true);
  assert.equal(h.elements.get('analysis-status').hidden, false);
  assert.match(h.elements.get('forest').innerHTML, /polygon/);
});

// Replay the failing browser case's own assertions against the real app script.
// Only Playwright registration and the three DOM operations it uses are adapted;
// no browser, installed Playwright package, or copied assertion is needed.
function refusalUsabilityCase(h) {
  const specUrl = new URL('../multilevel-ma-usability.spec.mjs', import.meta.url);
  const cases = new Map();
  let expectedStatus = 'passed';
  const register = (name, body) => cases.set(name, body);
  register.describe = Object.assign((_name, body) => body(), { configure() {} });
  register.fail = condition => { if (condition) expectedStatus = 'failed'; };
  register.skip = register.fixme = () => assert.fail('the refusal regression must run');
  const expect = element => ({
    toContainText(text) {
      assert.ok(element.innerHTML.includes(text), `expected summary to contain ${text}`);
    },
    not: { toContainText(text) {
      assert.ok(!element.innerHTML.includes(text), `previous result ${text} remains visible`);
    } },
  });
  const code = readFileSync(specUrl, 'utf8')
    .replace(/^import .*;\r?$/gm, '')
    .replaceAll('import.meta.url', JSON.stringify(specUrl.href));
  vm.runInNewContext(code, { test: register, expect, URL }, { filename: specUrl.pathname });
  const body = cases.get('4 refusal does not leave the previous result on screen');
  assert.equal(typeof body, 'function', 'the original browser regression must remain registered');
  const page = {
    async goto(path) { assert.equal(path, '/multilevel-ma/index.html'); },
    locator(selector) {
      const element = h.elements.get(selector.slice(1));
      assert.ok(element, `missing app element ${selector}`);
      return {
        get innerHTML() { return element.innerHTML; },
        async fill(text) { element.value = text; },
        async click() { element.handlers.click(); },
      };
    },
  };
  return { run: () => body({ page }), get expectedStatus() { return expectedStatus; } };
}

test('CI #259: refusal usability case passes as an ordinary test on the real app', async () => {
  const h = app();
  const regression = refusalUsabilityCase(h);
  await regression.run();
  assert.equal(regression.expectedStatus, 'passed',
    'the repaired refusal must not be marked test.fail (Playwright treats its pass as a failure)');
  for (const id of ['summary', 'body', 'forest']) assert.equal(h.elements.get(id).innerHTML, '');
  assert.equal(h.context._almLastMlma(), null);
});

test('CI #259 control: refusal usability assertion rejects a retained previous summary', async () => {
  const h = app();
  const summary = h.elements.get('summary');
  let previous = summary.innerHTML;
  // Plant the original stale-display defect without modifying production code.
  Object.defineProperty(summary, 'innerHTML', {
    get: () => previous,
    set(value) { if (value !== '') previous = value; },
  });
  await assert.rejects(refusalUsabilityCase(h).run(), /previous result .* remains visible/);
  assert.equal(h.context._almLastMlma(), null, 'the plant affects display, not export invalidation');
});

// Codex review of #282/#284: a valid CSV label containing a comma (or a line break)
// must keep its field boundaries through __almLoad; main analysed this file.
// R 4.6.0, metafor 5.2.1: rma.mv(y, se^2, random = ~1 | study/es, method = "REML")
// gives mu = 0.0675309518204, SE = 0.245976249649.
test('review CSV: quoted labels with commas or line breaks are analysed and kept', () => {
  const h = app();
  h.importCsv('study,effect,SE,label\nA,0.35,0.12,"Depression, 6 months"\nA,0.28,0.11,"follow\nup"\n"B, trial",-0.18,0.09,primary');
  assert.equal(h.elements.get('input-error').hidden, true, h.elements.get('input-error').textContent);
  assert.equal(h.context._almLastMlma()?.k, 3);
  const rows = h.context.__almMlmaParse(h.elements.get('src').value);
  assert.deepEqual(JSON.parse(JSON.stringify(rows.map(r => [r.study, r.te, r.se, r.label]))), [
    ['A', 0.35, 0.12, 'Depression, 6 months'],
    ['A', 0.28, 0.11, 'follow up'],
    ['B, trial', -0.18, 0.09, 'primary'],
  ]);
  const reml = h.context.__almReml();
  assert.ok(Math.abs(reml.mu - 0.0675309518204) < 1e-6, String(reml.mu));
  assert.ok(Math.abs(reml.se - 0.245976249649) < 1e-5, String(reml.se));
});

// Codex second review of #282/#284: a blank separator line in an imported CSV is skipped,
// as on main and as in the textarea, instead of becoming ", , , " and refusing the file.
// R 4.6.0, metafor 5.2.1: rma.mv(y, se^2, random = ~1 | study/es, method = "REML")
// gives mu = 0.0675309518204, SE = 0.245976249649 (same three effects as above).
test('review CSV: a blank line in an imported CSV is skipped, not refused', () => {
  for (const csv of ['study,effect,SE,label\nA,0.35,0.12,primary\n\nA,0.28,0.11,followup\nB,-0.18,0.09,primary',
    'study,effect,SE,label\nA,0.35,0.12,first\nA,0.28,0.11,follow-up\n\nB,-0.18,0.09,primary']) {
    const h = app();
    h.importCsv(csv);
    assert.equal(h.elements.get('input-error').hidden, true, h.elements.get('input-error').textContent);
    assert.equal(h.context._almLastMlma()?.k, 3);
    const reml = h.context.__almReml();
    assert.ok(Math.abs(reml.mu - 0.0675309518204) < 1e-6, String(reml.mu));
    assert.ok(Math.abs(reml.se - 0.245976249649) < 1e-5, String(reml.se));
  }
});

test('review CSV control: a partly filled row is still refused', () => {
  const h = app();
  h.importCsv('study,effect,SE,label\nA,0.35,0.12,primary\n,,,orphan label\nA,0.28,0.11,followup\nB,-0.18,0.09,primary');
  assert.equal(h.elements.get('input-error').hidden, false);
  assert.match(h.elements.get('input-error').textContent, /Line 2:.*study/);
  assert.equal(h.context._almLastMlma(), null);
});
