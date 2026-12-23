// node mapriors/tests/strict_cells.test.js [page]
// [B6] Requirement: a number in the data table (typed, or loaded from a CSV file) is used only if the WHOLE cell is a
// decimal number, and events and n only if they are whole numbers; a row that is not used is named, not dropped or
// truncated in silence. Defect on main (KNOWN_BUGS_FOR_ALLMETA_LANE "Added 3 Dec", mapriors/index.html:808-848):
// parseInt/parseFloat read the numeric PREFIX, so events "23.7" was used as 23, n "1e2" as 1, "5abc" as 5.
// The expected reading of each cell is R's: strict_cells.R decides every cell (as.numeric of the whole cell; for counts,
// exact wholeness from the written digits and exponent, and a safe integer) and writes strict_cells.json, which the R1/R2
// checks below replay through the typed table and the CSV import.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));

// ---- a minimal DOM: enough for addRow / sync / parseCSVAndLoad --------------------------------------------------
function el(tag) {
  const o = { tagName: tag.toUpperCase(), value: '', textContent: '', className: '', style: {}, attrs: {}, children: [], _inputs: [], _rate: null,
    setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; }, getAttribute(k) { return this.attrs[k] ?? null; },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, appendChild(c) { this.children.push(c); return c; },
    querySelector(sel) { const m = /\[data-f="([^"]+)"\]/.exec(sel); if (!m) return null;
      return this._inputs.find(i => i.attrs['data-f'] === m[1]) || (m[1] === 'rate' ? this._rate : null); },
    querySelectorAll(sel) { if (sel === 'tr') return this.children; if (/input/.test(sel)) return this._inputs; return []; },
    closest() { return null; }, focus() {}, click() {} };
  Object.defineProperty(o, 'innerHTML', { get() { return this._h || ''; }, set(v) {
    this._h = String(v); if (v === '') { this.children = []; }
    this._inputs = []; this._rate = null;
    for (const m of this._h.matchAll(/<input\b([^>]*)>/g)) { const i = el('input');
      const val = /\bvalue="([^"]*)"/.exec(m[1]), f = /\bdata-f="([^"]+)"/.exec(m[1]);
      i.value = val ? val[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&') : ''; if (f) i.attrs['data-f'] = f[1]; this._inputs.push(i); }
    if (/data-f="rate"/.test(this._h)) { this._rate = el('td'); this._rate.attrs['data-f'] = 'rate'; } } });
  return o;
}
const byId = new Map();
const getById = id => { if (!byId.has(id)) byId.set(id, el('div')); return byId.get(id); };
function makeStub() { const fn = function () { return makeStub(); }; return new Proxy(fn, { get(_t, p) {
  if (p === 'value' || p === 'textContent' || p === 'innerHTML') return ''; if (p === 'length') return 0;
  if (p === 'style') return new Proxy({}, { get: () => '', set: () => true }); if (p === 'classList') return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  if (p === Symbol.toPrimitive) return () => ''; if (p === 'then') return undefined; return makeStub(); }, set() { return true; }, apply() { return makeStub(); } }); }
const sandbox = { document: { getElementById: getById, querySelector: () => makeStub(), querySelectorAll: () => [], createElement: el,
    createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
  alert(m) { sandbox.__alerts.push(m); }, __alerts: [], console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean,
  Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, URL, TextEncoder, crypto: require('crypto').webcrypto, Blob: function () {},
  Event: function (type) { this.type = type; } };
sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
vm.createContext(sandbox);
for (const m of fs.readFileSync(page, 'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
  if (/\bsrc\s*=/i.test(m[1])) continue;
  vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox);
}
const run = s => vm.runInContext(s, sandbox);
const studies = () => JSON.parse(run('JSON.stringify(studies.map(s => ({ trial: s.trial, events: s.events, n: s.n, mean: s.mean, sd: s.sd })))'));
function typed(type, rows) {
  getById('endpointType').value = type;
  run('clearAll();');
  for (const r of rows) run('addRow(' + JSON.stringify(r) + ');');
  run('sync();');
  return { studies: studies(), notice: getById('tableNotice').textContent };
}
function csv(type, text) { getById('endpointType').value = type; getById('liveStatus').textContent = '';
  run('parseCSVAndLoad(' + JSON.stringify(text) + ', "t.csv");'); run('sync();');
  return { studies: studies(), status: getById('liveStatus').textContent }; }

// ---- the requirement ---------------------------------------------------------------------------------------------
const checks = [];
const ok = (name, cond, info) => { checks.push(cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + JSON.stringify(info))); };
let r = typed('binary', [{ trial: 'A', events: '23.7', n: '100' }, { trial: 'B', events: '12', n: '100' }]);
ok('S1 typed events "23.7" is not used (R: not a whole number); B is used', r.studies.length === 1 && r.studies[0].trial === 'B', r);
ok('S2 the unused row is named, with the reason', /row 1 \(A\)/.test(r.notice) && /23\.7/.test(r.notice) && /whole number/.test(r.notice), r);
r = typed('binary', [{ trial: 'C', events: '1', n: '1e2' }]);
ok('S3 typed n "1e2" is 100, as R reads it (main: 1)', r.studies.length === 1 && r.studies[0].n === 100, r);
r = typed('binary', [{ trial: 'D', events: '5abc', n: '50' }]);
ok('S4 typed events "5abc" is not used (main: 5)', r.studies.length === 0 && /5abc/.test(r.notice), r);
r = typed('continuous', [{ trial: 'E', mean: '-1.25', sd: '.5', n: '40' }, { trial: 'F', mean: '0.5x', sd: '1', n: '40' }, { trial: 'G', mean: '2', sd: '1', n: '50.5' }]);
ok('S5 continuous: E used with mean -1.25 and sd 0.5; F (mean "0.5x") and G (n "50.5") are not', r.studies.length === 1 && r.studies[0].trial === 'E' && r.studies[0].mean === -1.25 && r.studies[0].sd === 0.5, r);
r = typed('binary', [{ trial: '', events: '', n: '' }, { trial: 'H', events: '3', n: '30' }]);
ok('S6 control: a blank row is ignored without a notice; a valid row is used', r.studies.length === 1 && r.notice === '', r);
r = csv('binary', 'trial;events;n\nA;23.7;100\nB;12;100\nC;1;1e2\nD;5;2,5\n');
ok('S7 CSV: B and C (n = 100) load; A (23.7) and D (n "2,5") do not', JSON.stringify(r.studies.map(s => [s.trial, s.n])) === JSON.stringify([['B', 100], ['C', 100]]), r);
ok('S8 CSV: the status names the two rows not loaded', /2 rows were not loaded/.test(r.status) && /\(A\)/.test(r.status) && /\(D\)/.test(r.status), r);

// ---- [B6 review 2] R is the oracle: every cell in strict_cells.json (written by strict_cells.R) is put into the typed
// table AND a CSV file, alone in a row whose other cells are valid, and the page must accept exactly the cells R
// accepts, with R's value. Regenerate the JSON with: Rscript mapriors/tests/strict_cells.R
const oracle = JSON.parse(fs.readFileSync(path.join(__dirname, 'strict_cells.json'), 'utf8'));
const MAXS = '9007199254740991';
const ctx = {   // the row each field is tested in: the other cells valid and never the reason for a refusal
  events: raw => ({ type: 'binary', row: { trial: 'X', events: raw, n: MAXS }, csv: 'trial;events;n\nX;' + raw + ';' + MAXS + '\n' }),
  n: raw => ({ type: 'binary', row: { trial: 'X', events: '0', n: raw }, csv: 'trial;events;n\nX;0;' + raw + '\n' }),
  mean: raw => ({ type: 'continuous', row: { trial: 'X', mean: raw, sd: '1', n: '10' }, csv: 'trial;mean;sd;n\nX;' + raw + ';1;10\n' }),
  sd: raw => ({ type: 'continuous', row: { trial: 'X', mean: '0', sd: raw, n: '10' }, csv: 'trial;mean;sd;n\nX;0;' + raw + ';10\n' }) };
let agreeTyped = 0, agreeCsv = 0;
const disagree = [];
for (const c of oracle.cells) {
  const k = ctx[c.field](c.raw);
  for (const [how, res] of [['typed', typed(k.type, [k.row])], ['csv', csv(k.type, k.csv)]]) {
    const accepted = res.studies.length === 1;
    const value = accepted ? res.studies[0][c.field] : null;
    const same = accepted === c.accept && (!accepted || value === c.value);
    if (same) { if (how === 'typed') agreeTyped++; else agreeCsv++; }
    else disagree.push({ how, field: c.field, raw: c.raw, R: [c.accept, c.value], page: [accepted, value] });
  }
}
ok('R1 typed table: the page accepts/refuses every oracle cell as R does, with R\'s value (' + agreeTyped + '/' + oracle.cells.length + ')',
  agreeTyped === oracle.cells.length && oracle.cells.length >= 18, disagree.filter(d => d.how === 'typed'));
ok('R2 CSV import: the page accepts/refuses every oracle cell as R does, with R\'s value (' + agreeCsv + '/' + oracle.cells.length + ')',
  agreeCsv === oracle.cells.length && oracle.cells.length >= 18, disagree.filter(d => d.how === 'csv'));
const need = ['23.7', '12', '1e2', '5abc', '-1.25', '.5', '0.5x', '50.5', '2,5', '9007199254740993', '1e-400', '1e400', '-3', '', ' 7 ', '+5', '1.0', '1e309'];
ok('R3 the oracle covers every cell the review listed', need.every(x => oracle.cells.some(c => c.raw === x)), need.filter(x => !oracle.cells.some(c => c.raw === x)));

// the review's counter-examples, as whole rows
r = typed('binary', [{ trial: 'P', events: '9007199254740993', n: '9007199254740992' }]);
ok('B1 typed events 9007199254740993 / n 9007199254740992 (equal after rounding) is not used, and is named', r.studies.length === 0 && /row 1 \(P\)/.test(r.notice), r);
r = csv('binary', 'trial;events;n\nP;9007199254740993;9007199254740992\n');
ok('B2 CSV events 9007199254740993 / n 9007199254740992 is not loaded', r.studies.length === 0 && /\(P\)/.test(r.status), r);
r = typed('binary', [{ trial: 'U', events: '1e-400', n: '10' }]);
ok('B3 typed events "1e-400" (Number() reads 0) is not used', r.studies.length === 0 && /1e-400/.test(r.notice), r);
r = typed('binary', [{ trial: 'G1', events: '11', n: '10' }, { trial: 'G2', events: '-3', n: '10' }]);
ok('B4 typed events > n and negative events are not used, each named', r.studies.length === 0 && /row 1 \(G1\)/.test(r.notice) && /greater than n/.test(r.notice) && /row 2 \(G2\)/.test(r.notice), r);
r = csv('binary', 'trial;events;n\nG1;11;10\nG2;-3;10\nOK;3;10\n');
ok('B5 CSV events > n and negative events are not loaded, each named; the valid row loads', r.studies.length === 1 && r.studies[0].trial === 'OK' && /\(G1\)/.test(r.status) && /greater than n/.test(r.status) && /\(G2\)/.test(r.status), r);
r = csv('continuous', 'trial;mean;sd;n\nE;-1.25;.5;40\nF;0.5x;1;40\nG;2;1;50.5\nH;1;-1;10\nI;1e400;1;10\n');
ok('B6 CSV continuous: E loads (mean -1.25, sd 0.5); F, G, H, I are not loaded and are named', r.studies.length === 1 && r.studies[0].mean === -1.25 && r.studies[0].sd === 0.5
  && ['F', 'G', 'H', 'I'].every(t => r.status.includes('(' + t + ')')), r);

// Codex review of #767: a header in single quotes ('n') is that header, as on main; without it the alias "total" was used as n
r = csv('binary', "'n',events,total,trial\n100,10,999,A\n");
ok("B7 CSV header 'n' in single quotes is the n column, not total", r.studies.length === 1 && r.studies[0].n === 100 && r.studies[0].events === 10, r);

// the CSV notice survives sync() (it used to be written to #tableNotice, which sync() rewrites from the table)
r = csv('binary', 'trial;events;n\nA;23.7;100\nB;12;100\n');
run('sync();');
const csvNotice = getById('csvImportNotice');
ok('N1 after import and a further sync(), #csvImportNotice still names the row not loaded and is shown',
  /\(A\)/.test(csvNotice.textContent) && /23\.7/.test(csvNotice.textContent) && csvNotice.style.display !== 'none', { text: csvNotice.textContent, display: csvNotice.style.display });
csv('binary', 'trial;events;n\nB;12;100\n');
ok('N2 the next (clean) import clears #csvImportNotice', csvNotice.textContent === '' && csvNotice.style.display === 'none', { text: csvNotice.textContent });
csv('binary', 'trial;events;n\nA;23.7;100\n'); run('clearAll();');
ok('N3 clearAll() clears #csvImportNotice', csvNotice.textContent === '' && csvNotice.style.display === 'none', { text: csvNotice.textContent });

// ---- [B6 review 3] a CSV line splits into fields as R's read.csv splits it (RFC 4180 quotes): a quoted field may hold
// the delimiter or doubled quotes; split(delim) shifted the columns ('"A;1";2;10' loaded as trial A, events 1, n 2).
// strict_cells.R records R's fields for each text in strict_cells.json (csv_cases).
// [B6 review 4] records, not lines: the whole text is tokenised, so a quoted newline stays inside its field; a record
// with the wrong number of fields, or a field holding a newline, is refused and named; an unclosed quote refuses the
// import. R's expected loads per text are in csv_cases (count.fields + read.csv).
for (const cc of oracle.csv_cases || []) {
  run('clearAll();');                       // a refused import leaves the table as it was
  const res = csv('binary', cc.text);
  const page = res.studies.map(s => [s.trial, s.events, s.n]);
  const same = JSON.stringify(page) === JSON.stringify(cc.rows) && (!cc.refused || /not closed/.test(res.status));
  ok('Q ' + cc.name + ': the page loads R\'s records ' + JSON.stringify(cc.rows) + (cc.refused ? ' and refuses the import' : ''), same, { page, status: res.status });
}
ok('Q0 the oracle has the quoted-field and record cases', (oracle.csv_cases || []).length >= 12 && (oracle.csv_cases || []).filter(c => c.refused).length >= 2,
  (oracle.csv_cases || []).length);

// explicit expectations next to the oracle, so the oracle is not the only check
r = csv('binary', 'trial,events,n\n"Start\nFake,2,10\nEnd",3,40\nC,1,9\n');
ok('M1 a quoted newline never becomes a study: no "Fake" row; the multi-line record is named from line 2; C loads',
  JSON.stringify(r.studies.map(s => s.trial)) === '["C"]' && /line 2: .*spans lines/.test(r.status), r);
r = csv('binary', 'trial,events,n\nA,2,5,100\nB,3,30\n');
ok('M2 a row with more fields than the header is refused and named (was: events 2, n 5)',
  JSON.stringify(r.studies.map(s => s.trial)) === '["B"]' && /line 2 \(A\): 4 fields, header has 3/.test(r.status), r);
r = csv('binary', 'trial,events,n\nA,2\nB,3,30\n');
ok('M3 a row with fewer fields than the header is refused and named', JSON.stringify(r.studies.map(s => s.trial)) === '["B"]' && /line 2 \(A\): 2 fields, header has 3/.test(r.status), r);
r = csv('binary', 'trial,events,n\nlonely\nB,3,30\n');
ok('M4 a non-empty single-field row is named, not skipped in silence', /line 2 \(lonely\): 1 field, header has 3/.test(r.status), r);
typed('binary', [{ trial: 'KEEP', events: '1', n: '10' }]);
r = csv('binary', 'trial;events;n\nA;1;10\n"B;2;20\nC;3;30\n');
ok('M5 an unclosed quote refuses the whole import, names where it opened, and leaves the table as it was',
  JSON.stringify(r.studies.map(s => s.trial)) === '["KEEP"]' && /line 3/.test(r.status) && /not closed/.test(r.status)
  && /not closed/.test(getById('csvImportNotice').textContent), { r, notice: getById('csvImportNotice').textContent });
r = csv('binary', 'trial,events,n\r\n"X\r\nY",1,5\r\nC,2,20\r\n\r\n# a comment\r\nD,3,30\r\n');
ok('M6 CRLF file: a quoted CRLF stays in its field (record refused); blank and # lines skipped; C and D load',
  JSON.stringify(r.studies.map(s => s.trial)) === '["C","D"]' && /line 2: .*spans lines/.test(r.status), r);

// explicit count boundaries (the R oracle decides the same cells; these pin them independently of the JSON)
const one = (events, n) => typed('binary', [{ trial: 'E', events, n }]).studies;
ok('E1 events = n = 9007199254740991 (MAX_SAFE_INTEGER) is used', one('9007199254740991', '9007199254740991').length === 1);
ok('E2 n 9007199254740992 is refused', one('1', '9007199254740992').length === 0);
ok('E3 events 1e-400 is refused', one('1e-400', '10').length === 0);
ok('E4 events 1.2e1 is used as 12', JSON.stringify(one('1.2e1', '100').map(s => s.events)) === '[12]');
ok('E5 events 120e-2 (1.2) is refused', one('120e-2', '100').length === 0);

// a row whose numeric cells are all cleared must not keep its old rate
typed('binary', [{ trial: 'Z', events: '12', n: '100' }]);
const rate0 = run('document.getElementById("dataBody").children[0].querySelector(\'[data-f="rate"]\').textContent');
run('(() => { const tr = document.getElementById("dataBody").children[0]; tr.querySelector(\'[data-f="events"]\').value = ""; tr.querySelector(\'[data-f="n"]\').value = ""; sync(); })()');
const rate1 = run('document.getElementById("dataBody").children[0].querySelector(\'[data-f="rate"]\').textContent');
ok('Z1 a row whose events and n are cleared shows no rate ("—"), not the stale ' + rate0, rate0 === '12.0%' && rate1 === '—', { rate0, rate1 });
// Codex review of #767: a UTF-8 byte-order mark before a quoted first header ("\uFEFF\"n\",events,total,trial") must not stop
// the quote being recognised; otherwise the header stays '"n"' and column matching took n from "total" (999, not 100).
{ const r = csv('binary', '\uFEFF"n",events,total,trial\n100,10,999,A\n');
  ok('BOM1 a BOM before a quoted header is removed: n is the "n" column (100), not "total"',
    r.studies.length === 1 && r.studies[0].n === 100 && r.studies[0].events === 10 && r.studies[0].trial === 'A', r);
  const r2 = csv('binary', '\uFEFFtrial,events,n\nB,3,30\n');
  ok('BOM2 a BOM before an unquoted header is removed', r2.studies.length === 1 && r2.studies[0].trial === 'B' && r2.studies[0].n === 30, r2); }
// Codex review of #767 @8baa590b: a non-breaking space before a quoted header ('\u00a0"n"') left the quotes on, so n was
// taken from "total" (999, not 100) with no warning. Main read n = 100.
{ const r = csv('binary', '\u00a0"n",events,total,trial\n100,10,999,A\n');
  ok('NBSP1 a non-breaking space before a quoted header is padding: n is the "n" column (100), not "total"',
    r.studies.length === 1 && r.studies[0].n === 100 && r.studies[0].events === 10 && r.studies[0].trial === 'A', r);
  const r2 = csv('binary', 'trial,events,n\nB,\u00a0"3",30\n');
  ok('NBSP2 a non-breaking space before a quoted count is padding', r2.studies.length === 1 && r2.studies[0].events === 3 && r2.studies[0].n === 30, r2); }
// Codex review of #767 @6733f1b6: a header cell spanning lines ('"n\nanalysed"') was not checked (only data records were),
// so n was taken from "total" (120, not the analysed 100) with no warning. Main refused the import; it is refused again,
// and the table is left as it was.
{ csv('binary', 'trial,events,n\nKeep,5,50\n');
  const r = csv('binary', '"n\nanalysed",events,total,trial\n100,10,120,A\n');
  ok('MLH1 a header cell spanning lines refuses the import and keeps the table',
    r.studies.length === 1 && r.studies[0].trial === 'Keep' && /refused/i.test(r.status) && /header/i.test(r.status), r); }
const passed = checks.filter(Boolean).length;
console.log(passed + '/' + checks.length + ' passed');
process.exit(passed === checks.length ? 0 : 1);
