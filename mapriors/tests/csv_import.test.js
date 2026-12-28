// node mapriors/tests/csv_import.test.js [page]
// Requirements for the CSV import (parseCSVAndLoad):
//  R1 a header is matched to a column role only by an exact name or a whole word of the header (words are split at
//     any character that is not a letter or digit), never by a substring: "trial" must not be read as the binary
//     events column "r" (defect: b38a65fc findCol partial match, which made trial,mean,sd,n load 0 studies unless
//     "Continuous" had been selected first);
//  R2 the endpoint type follows the headers: events + n -> binary, mean + sd + n -> continuous, whatever was selected;
//  R3 every data row that is not loaded is named in a visible notice (#csvImportNotice) with its line and reason,
//     instead of being dropped silently.
// Ported from PR #553. Main now has stricter cell/record validation and richer exclusion messages.
// Keep those messages and its quiet notice for a clean import; test the same exclusions and mapping intent.
// The page's inline scripts run in a vm with a minimal DOM; addRow/clearAll are recorded, not rendered.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));

function makeStub() {
  const fn = function () { return makeStub(); };
  return new Proxy(fn, { get(_t, p) {
    if (p === 'value') return ''; if (p === 'textContent' || p === 'innerHTML') return ''; if (p === 'checked') return false;
    if (p === 'length') return 0; if (p === 'style') return new Proxy({}, { get: () => '', set: () => true });
    if (p === 'classList') return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    if (p === 'dataset') return {}; if (p === Symbol.toPrimitive) return () => ''; if (p === 'then') return undefined;
    return makeStub(); }, set() { return true; }, apply() { return makeStub(); } });
}
function load(values) {
  const els = new Map();
  const el = id => { if (!els.has(id)) {
    const o = { value: values[id] ?? '', textContent: '', innerHTML: '', style: { display: id === 'csvImportNotice' ? 'none' : '' }, disabled: false,
      dispatchEvent() { return true; } };
    els.set(id, new Proxy(o, { get(t, p) { return p in t ? t[p] : makeStub()[p]; }, set(t, p, v) { t[p] = v; return true; } })); } return els.get(id); };
  const alerts = [];
  const sandbox = { document: { getElementById: el, querySelector: () => makeStub(), querySelectorAll: () => [], createElement: () => makeStub(),
      createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
    alert: m => alerts.push(m), console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean,
    Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, URL, TextEncoder, crypto: require('crypto').webcrypto, Blob: function () {},
    Event: function (type) { this.type = type; } };
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
  vm.createContext(sandbox);
  const html = fs.readFileSync(page, 'utf8');
  assert.ok(/<div\b[^>]*id="csvImportNotice"[^>]*role="status"/.test(html), 'visible import notice must exist in the page markup');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox);
  }
  vm.runInContext('globalThis.__rows = []; addRow = function (d) { __rows.push(d); }; __realClearAll = clearAll; clearAll = function () { __rows.length = 0; }; renderHeader();', sandbox);
  return { el, alerts, run: s => vm.runInContext(s, sandbox) };
}
function importCSV(text, selected) {
  const app = load({ endpointType: selected });
  app.run('parseCSVAndLoad(' + JSON.stringify(text) + ', "t.csv")');
  return { app, rows: JSON.parse(app.run('JSON.stringify(__rows)')), type: app.el('endpointType').value,
    notice: app.el('csvImportNotice'), status: app.el('liveStatus').textContent };
}
let passed = 0, total = 0;
function test(name, f) { total++; try { f(); passed++; console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + e.message); } }

const CONT = 'trial,mean,sd,n\nA,1.5,2,50\nB,0.8,1.9,40\nC,1.1,2.2,60\n';
test('I1 trial,mean,sd,n with Binary selected (the default) loads 3 continuous studies', () => {
  const r = importCSV(CONT, 'binary');
  assert.strictEqual(r.type, 'continuous', 'endpoint type');
  assert.ok(/>Mean<.*>SD<.*>N</.test(r.app.el('dataHead').innerHTML), 'table headings follow continuous data');
  assert.deepStrictEqual(r.rows, [{ trial: 'A', mean: 1.5, sd: 2, n: 50 }, { trial: 'B', mean: 0.8, sd: 1.9, n: 40 }, { trial: 'C', mean: 1.1, sd: 2.2, n: 60 }]);
});
test('I2 control: trial,mean,sd,n with Continuous selected loads the same 3 studies', () => {
  const r = importCSV(CONT, 'continuous');
  assert.strictEqual(r.type, 'continuous'); assert.strictEqual(r.rows.length, 3);
});
test('I3 trial,events,n with Continuous selected switches to binary and loads 2 studies', () => {
  const r = importCSV('trial,events,n\nA,12,40\nB,9,35\n', 'continuous');
  assert.strictEqual(r.type, 'binary');
  assert.ok(/>Events<.*>N<.*>Rate</.test(r.app.el('dataHead').innerHTML), 'table headings follow binary data');
  assert.deepStrictEqual(r.rows, [{ trial: 'A', events: 12, n: 40 }, { trial: 'B', events: 9, n: 35 }]);
});
test('I4 whole-word headers are matched ("Study ID", "Events (control)", "N total")', () => {
  const r = importCSV('Study ID,Events (control),N total\nA,12,40\nB,9,35\n', 'continuous');
  assert.strictEqual(r.type, 'binary');
  assert.deepStrictEqual(r.rows, [{ trial: 'A', events: 12, n: 40 }, { trial: 'B', events: 9, n: 35 }]);
});
test('I5 substrings are not matched: "trial" is not "r", "mean" is not "n"', () => {
  // trial, mean, variance: no events, n or sd column, so nothing may be detected (old code: events = "trial", n = "mean").
  const r = importCSV('trial,mean,variance\nA,1,2\n', 'binary');
  assert.strictEqual(r.rows.length, 0);
  assert.strictEqual(r.app.alerts.length, 1, 'the "could not auto-detect" alert');
});
test('I6 rows not loaded are named in a visible notice with their line and reason', () => {
  const r = importCSV('trial,events,n\nA,12,40\nBad1,abc,30\nB,9,35\nBad2,5,0\n', 'binary');
  assert.strictEqual(r.rows.length, 2);
  assert.notStrictEqual(r.notice.style.display, 'none', 'notice visible');
  const t = r.notice.textContent;
  assert.ok(/2 of 4/.test(t) || /excluded 2/i.test(t) || /2 rows? (were )?not loaded/i.test(t), 'count of excluded rows in: ' + t);
  assert.ok(t.includes('line 3 (Bad1): events "abc" is not a number'), 'line, name and reason for Bad1: ' + t);
  assert.ok(t.includes('line 5 (Bad2): n is not positive'), 'line, name and reason for Bad2: ' + t);
  assert.ok(!t.includes('line 2') && !t.includes('line 4'), 'loaded rows not named: ' + t);
});
test('I7 control: an all-valid import shows no excluded-row text', () => {
  const r = importCSV(CONT, 'binary');
  assert.ok(!/line \d/.test(r.notice.textContent), 'no row named: ' + r.notice.textContent);
});

test('I8 optional trial label cannot consume a required continuous column', () => {
  const r = importCSV('Study mean,sd,n\n1.5,2,50\n', 'binary');
  assert.strictEqual(r.type, 'continuous');
  assert.deepStrictEqual(r.rows, [{ trial: 'Study 1', mean: 1.5, sd: 2, n: 50 }]);
});
test('I9 optional trial label cannot consume a required events column', () => {
  const r = importCSV('Study events,n\n12,40\n', 'continuous');
  assert.strictEqual(r.type, 'binary');
  assert.deepStrictEqual(r.rows, [{ trial: 'Study 1', events: 12, n: 40 }]);
});
test('I10 import exclusions agree with analysis event bounds and retain zero', () => {
  const r = importCSV('trial,events,n\nGood,3,10\nTooMany,12,10\nNegative,-1,10\nZero,0,10', 'binary');
  assert.deepStrictEqual(r.rows, [{ trial: 'Good', events: 3, n: 10 }, { trial: 'Zero', events: 0, n: 10 }]);
  assert.ok(r.notice.textContent.includes('Imported 2 studies') && r.notice.textContent.includes('2 rows were not loaded'));
  assert.ok(r.notice.textContent.includes('line 3 (TooMany): events (12) is greater than n (10)'));
  assert.ok(r.notice.textContent.includes('line 4 (Negative): events "-1" is negative'));
});
test('I11 excluded rows use original file lines across comments and blanks', () => {
  const r = importCSV('# comment\ntrial,events,n\n\nGood,0,10\n# ignored\nBad,abc,20\nShort\nBadN,5,0', 'binary');
  assert.strictEqual(r.rows.length, 1);
  assert.ok(r.notice.textContent.includes('Imported 1 studies') && r.notice.textContent.includes('3 rows were not loaded'));
  assert.ok(r.notice.textContent.includes('line 6 (Bad): events "abc" is not a number'));
  assert.ok(r.notice.textContent.includes('line 7 (Short): 1 field, header has 3'));
  assert.ok(r.notice.textContent.includes('line 8 (BadN): n is not positive'));
});
test('I12 continuous exclusions name the rejected field and preserve mean zero', () => {
  const r = importCSV('trial,mean,sd,n\nGood,0,1,10\nBadMean,abc,1,10\nBadSD,1,0,10\nBadN,1,1,0', 'binary');
  assert.deepStrictEqual(r.rows, [{ trial: 'Good', mean: 0, sd: 1, n: 10 }]);
  assert.ok(r.notice.textContent.includes('line 3 (BadMean): mean "abc" is not a number'));
  assert.ok(r.notice.textContent.includes('line 4 (BadSD): sd is not positive'));
  assert.ok(r.notice.textContent.includes('line 5 (BadN): n is not positive'));
});
test('I13 a usable label-first mapping is retained when a label contains an events alias', () => {
  const r = importCSV('Author X,mean,sd,n\nA,1.5,2,50', 'binary');
  assert.strictEqual(r.type, 'continuous');
  assert.deepStrictEqual(r.rows, [{ trial: 'A', mean: 1.5, sd: 2, n: 50 }]);
});
test('I14 a multi-word alias matches as a whole-word phrase ("control_standard_deviation", "Standard Deviation")', () => {
  for (const h of ['control_standard_deviation', 'Standard Deviation']) {
    const r = importCSV('trial,mean,' + h + ',n\nA,1.5,2,50', 'binary');
    assert.strictEqual(r.type, 'continuous', h);
    assert.deepStrictEqual(r.rows, [{ trial: 'A', mean: 1.5, sd: 2, n: 50 }], h);
  }
});
test('I15 the import notice does not outlive the table it describes (cleared by clearAll, e.g. JSON import or a preset)', () => {
  const r = importCSV('trial,events,n\nBad,abc,10', 'binary');
  assert.notStrictEqual(r.notice.style.display, 'none', 'shown after import');
  r.app.run('__realClearAll()');
  assert.strictEqual(r.notice.style.display, 'none', 'hidden after the table is cleared');
  assert.strictEqual(r.notice.textContent, '', 'text removed');
});
test('I16 a header both roles can read ("Mean events") does not turn a continuous import into binary', () => {
  // Codex review of 5594be06: "Mean events" was given to events first, so mean was missing, the type switched to
  // binary and parseInt cut 2.6 to 2. main keeps the selected Continuous type and loads the means; so must this page.
  const r = importCSV('trial,Mean events,SD,N\nA,2.6,1.5,100\nB,3.4,2,80\n', 'continuous');
  assert.strictEqual(r.type, 'continuous');
  assert.deepStrictEqual(r.rows, [{ trial: 'A', mean: 2.6, sd: 1.5, n: 100 }, { trial: 'B', mean: 3.4, sd: 2, n: 80 }]);
});
test('I17 a label-like header holding one endpoint\'s numbers does not switch away from the selected type', () => {
  // Codex review of c877b7f1: with both outcome sets present, "Study mean" was kept as the label, so the continuous
  // mapping lacked a mean while the binary one was complete; the import switched to binary. main kept the selected
  // type. Each endpoint now releases the label for its own missing roles before the type is decided.
  const strip = rows => rows.map(r => { const o = Object.assign({}, r); delete o.trial; return o; });
  const c = importCSV('Study mean,SD,events,N\n2.6,1.5,26,100\n3.4,2,24,80\n', 'continuous');
  assert.strictEqual(c.type, 'continuous');
  assert.deepStrictEqual(strip(c.rows), [{ mean: 2.6, sd: 1.5, n: 100 }, { mean: 3.4, sd: 2, n: 80 }]);
  const b = importCSV('Study events,mean,SD,N\n26,2.6,1.5,100\n24,3.4,2,80\n', 'binary');
  assert.strictEqual(b.type, 'binary');
  assert.deepStrictEqual(strip(b.rows), [{ events: 26, n: 100 }, { events: 24, n: 80 }]);
});
test('I18 a missing value in a label-like numeric column does not switch away from the selected type', () => {
  // Codex review of 0c84593b: numericCol needed a number in every row, so one NA kept "Study mean" as the label and
  // the import switched to binary (26/100, 24/80). main keeps Continuous, loads row 1 and names the row without a mean.
  const strip = rows => rows.map(r => { const o = Object.assign({}, r); delete o.trial; return o; });
  for (const miss of ['NA', '', 'NR', '.']) {
    const c = importCSV('Study mean,SD,events,N\n2.6,1.5,26,100\n' + miss + ',2,24,80\n', 'continuous');
    assert.strictEqual(c.type, 'continuous', miss);
    assert.deepStrictEqual(strip(c.rows), [{ mean: 2.6, sd: 1.5, n: 100 }], miss);
    assert.ok(/Imported 1 studies/.test(c.notice.textContent) && /line 3[^;]*mean (?:"[^"]*" is not a number|is empty)/.test(c.notice.textContent), c.notice.textContent);
    const b = importCSV('Study events,mean,SD,N\n26,2.6,1.5,100\n' + miss + ',3.4,2,80\n', 'binary');
    assert.strictEqual(b.type, 'binary', miss);
    assert.deepStrictEqual(strip(b.rows), [{ events: 26, n: 100 }], miss);
    assert.ok(/line 3[^;]*events (?:"[^"]*" is not a number|is empty)/.test(b.notice.textContent), b.notice.textContent);
  }
});
test('I19 free text for a missing value in a label-like number column does not switch away from the selected type', () => {
  // Review of 5021521a: "Not reported" or a dash under "Study mean" made it a text column, it stayed the label and the
  // import switched to binary (26/100, 24/80). main keeps the selected type, loads row 1 and drops the row without a value.
  const strip = rows => rows.map(r => { const o = Object.assign({}, r); delete o.trial; return o; });
  for (const miss of ['Not reported', '\u2014', 'n/r', 'missing']) {
    const c = importCSV('Study mean,SD,events,N\n2.6,1.5,26,100\n' + miss + ',2,24,80\n' + miss + ',2,20,70\n', 'continuous');
    assert.strictEqual(c.type, 'continuous', miss);
    assert.deepStrictEqual(strip(c.rows), [{ mean: 2.6, sd: 1.5, n: 100 }], miss);
    assert.ok(/Imported 1 studies/.test(c.notice.textContent) && /line 3[^;]*mean (?:"[^"]*" is not a number|is empty)/.test(c.notice.textContent), c.notice.textContent);
    const b = importCSV('Study events,mean,SD,N\n26,2.6,1.5,100\n' + miss + ',3.4,2,80\n', 'binary');
    assert.strictEqual(b.type, 'binary', miss);
    assert.deepStrictEqual(strip(b.rows), [{ events: 26, n: 100 }], miss);
    assert.ok(/line 3[^;]*events (?:"[^"]*" is not a number|is empty)/.test(b.notice.textContent), b.notice.textContent);
  }
});
test('I20 a label-like column with no value in any row keeps the selected type and names every row', () => {
  // Review of 5021521a: with every "Study mean" cell NA the column was kept as the label and the counts were imported
  // as binary. main keeps Continuous and loads nothing; the rows are now named.
  const c = importCSV('Study mean,SD,events,N\nNA,1.5,26,100\nNA,2,24,80\n', 'continuous');
  assert.strictEqual(c.type, 'continuous');
  assert.deepStrictEqual(c.rows, []);
  assert.ok(/Imported 0 studies/.test(c.notice.textContent) && /line 2[^;]*mean (?:"[^"]*" is not a number|is empty)/.test(c.notice.textContent), c.notice.textContent);
});
test('I21 a text label column is still the label when one endpoint is incomplete', () => {
  const r = importCSV('Author X,mean,sd,n\nSmith 2020,1.5,2,50\nJones,0.8,1.9,40\n', 'binary');
  assert.strictEqual(r.type, 'continuous');
  assert.deepStrictEqual(r.rows, [{ trial: 'Smith 2020', mean: 1.5, sd: 2, n: 50 }, { trial: 'Jones', mean: 0.8, sd: 1.9, n: 40 }]);
});
test('I22 numeric trial IDs remain labels and never become event counts', () => {
  const r = importCSV('trial,mean,sd,n\n1,1.5,2,50\n2,0.8,1.9,40\n', 'binary');
  assert.strictEqual(r.type, 'continuous');
  assert.deepStrictEqual(r.rows, [{ trial: '1', mean: 1.5, sd: 2, n: 50 }, { trial: '2', mean: 0.8, sd: 1.9, n: 40 }]);
  const bad = importCSV('trial,n\n1,50\n2,40', 'binary');
  assert.strictEqual(bad.rows.length, 0);
  assert.strictEqual(bad.app.alerts.length, 1);
});
test('I23 one column cannot supply both events and n', () => {
  const r = importCSV('trial,Events N\nA,10', 'binary');
  assert.strictEqual(r.rows.length, 0);
  assert.strictEqual(r.app.alerts.length, 1);
});
test('I24 both complete endpoints keep the selection and explain it', () => {
  for (const type of ['binary', 'continuous']) {
    const r = importCSV('trial,events,mean,sd,n\nA,12,1.5,2,50', type);
    assert.strictEqual(r.type, type);
    assert.strictEqual(r.rows.length, 1);
    assert.notStrictEqual(r.notice.style.display, 'none');
    assert.ok(r.notice.textContent.includes('Both binary and continuous columns found; the selected type, ' + type));
  }
});
test('I25 whole-word mapping preserves SE conversion and exact SD precedence', () => {
  const r = importCSV('Study ID,Mean (control),Standard Error,N total\n1,1.5,0.2,100\n2,0.8,0.3,100', 'binary');
  assert.strictEqual(r.type, 'continuous');
  assert.deepStrictEqual(r.rows, [{ trial: '1', mean: 1.5, sd: 2, n: 100 }, { trial: '2', mean: 0.8, sd: 3, n: 100 }]);
  assert.ok(r.notice.textContent.includes('standard error'));
  const exact = importCSV('trial,Mean SD,sd,n\n1,1.5,2,100', 'binary');
  assert.strictEqual(exact.type, 'continuous');
  assert.deepStrictEqual(exact.rows, [{ trial: '1', mean: 1.5, sd: 2, n: 100 }]);
});

// Optional hand-off of actual page values to the base-R oracle, without launching child processes from Node.
// CSV_IMPORT_R_OUTPUT=<file> node mapriors/tests/csv_import.test.js
// Rscript --vanilla mapriors/tests/csv_import.R <file>
if (process.env.CSV_IMPORT_R_OUTPUT) {
  const cases = [
    ['numeric_ids', 'binary', 'trial,mean,sd,n\n1,1.5,2,50\n2,0.8,1.9,40'],
    ['word_headers', 'continuous', 'Study ID,Events (control),N total\n1,12,40\n2,9,35'],
    ['se_headers', 'binary', 'Study ID,Mean (control),Standard Error,N total\n1,1.5,0.2,100\n2,0.8,0.3,100'],
    ['missing_mean', 'continuous', 'Study mean,SD,events,N\n2.6,1.5,26,100\nNA,2,24,80']
  ];
  const out = ['case,type,trial,events,mean,sd,n,loaded'];
  for (const [name, selected, text] of cases) {
    const r = importCSV(text, selected);
    for (const d of r.rows) out.push([name, r.type, d.trial, d.events ?? '', d.mean ?? '', d.sd ?? '', d.n, r.rows.length].join(','));
  }
  fs.writeFileSync(process.env.CSV_IMPORT_R_OUTPUT, out.join('\n') + '\n');
}
console.log(passed + '/' + total + ' passed');
process.exitCode = passed === total ? 0 : 1;
