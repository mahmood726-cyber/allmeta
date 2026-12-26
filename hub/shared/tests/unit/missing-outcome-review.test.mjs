import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/missing-outcome.js');
const K = require('../../../../missing-outcome-ma/page-kit.js');
const trials = [
  { label: 'A', ee: 0, ne: 20, me: 3, ec: 0, nc: 20, mc: 3 },
  { label: 'B', ee: 4, ne: 20, me: 2, ec: 6, nc: 20, mc: 2 },
  { label: 'C', ee: 7, ne: 30, me: 4, ec: 9, nc: 30, mc: 4 }
];
for (const sm of ['OR', 'RR']) test(`${sm}: double-zero trials are excluded from available cases and Gamble-Hollis`, () => {
  const opts = { sm, method: 'GH', tau2Method: 'DL' };
  for (const analyse of [M.availableCase, M.analyse]) {
    const result = analyse(trials, opts), withoutZero = analyse(trials.slice(1), opts);
    assert.equal(result.k, 2);
    assert.equal(result.kExcluded, 1);
    assert.equal(result.rows[0].estimable, false);
    assert.equal(result.common.te, withoutZero.common.te);
    assert.equal(result.random.te, withoutZero.random.te);
  }
  // Local meta 8.5.0 / metasens 1.5.3: metabin + metagen (AC), metamiss(method.miss='GH').
  const reference = sm === 'OR' ? [-0.41807153535580843, -0.42999350251874585] : [-0.30860507464190284, -0.31760430072542117];
  assert.ok(Math.abs(M.availableCase(trials, opts).common.te - reference[0]) < 1e-12);
  assert.ok(Math.abs(M.analyse(trials, opts).common.te - reference[1]) < 1e-12);
});

test('CSV download preserves strategies with no estimable trials', () => {
  const html = readFileSync(new URL('../../../../missing-outcome-ma/index.html', import.meta.url), 'utf8');
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { value: '', innerHTML: '', disabled: true, checked: false,
      handlers: {}, addEventListener(type, fn) { this.handlers[type] = fn; } });
    return elements.get(id);
  };
  const values = { 'f-data': 'A,5,5,1,2,6,2\nB,10,10,2,4,12,4', 'f-sm': 'OR', 'f-method': 'GH',
    'f-tau': 'DL', 'f-incr': 'metasens', 'f-small': 'desirable', 'f-level': '0.95', 'f-imor-e': '2', 'f-imor-c': '2' };
  for (const [id, value] of Object.entries(values)) get(id).value = value;
  let download;
  const window = { AlmMissingOutcome: M, AlmPageKit: { ...K, download: (...args) => { download = args; } },
    alm: { analysisLifecycle: fn => fn } };
  const context = vm.createContext({ window, document: { getElementById: get, addEventListener() {} } });
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (!/\bsrc=/.test(match[1])) vm.runInContext(match[2], context);
  }
  assert.equal(get('btn-run').handlers.click(), true);
  assert.equal(get('btn-csv').disabled, false);
  assert.ok(window.__almMissingOutcome.list.some(r => r.k === 0));
  get('btn-csv').handlers.click();
  assert.equal(download[0], 'missing-outcome-results.csv');
  const rows = download[1].trim().split('\r\n').map(line => K.splitLine(line, ','));
  for (const r of window.__almMissingOutcome.list) {
    const common = rows.find(row => row[0] === 'pooled' && row[1] === r.methodLabel && row[2] === 'common effect');
    assert.ok(common, r.methodLabel);
    assert.equal(Number(common[11]), r.k);
    if (!r.k) {
      assert.equal(common[3], 'not estimable');
      assert.deepEqual(common.slice(4, 11), Array(7).fill(''));
    } else assert.equal(Number(common[3]), r.common.te);
  }
});

test('characters after a closing quote are refused with the source line', () => {
  const spec = { columns: ['study', 'ee', 'ne', 'me', 'ec', 'nc', 'mc'].map(key => ({ key, type: key === 'study' ? 'label' : 'number' })) };
  const t = K.parseTable('A,"1"0,20,1,5,20,2', spec);
  assert.deepEqual(t.issues, ['line 1: unexpected character after closing quote']);
  assert.equal(t.rows.length, 0);
  const later = K.parseTable('study,ee,ne,me,ec,nc,mc\nB,2,20,1,5,20,2\n\nA,"1"x,20,1,5,20,2', spec);
  assert.deepEqual(later.issues, ['line 4: unexpected character after closing quote']);
  assert.equal(later.rows.length, 1);
});


test('OR excludes trials with only events in both arms; RD retains double-zero trials', () => {
  const allEvents = trials.map((s, i) => i ? s : { ...s, ee: s.ne, ec: s.nc });
  for (const analyse of [M.availableCase, M.analyse]) {
    const result = analyse(allEvents, { sm: 'OR', method: 'GH', tau2Method: 'DL' });
    assert.equal(result.k, 2);
    assert.equal(result.rows[0].estimable, false);
    const rd = analyse(trials, { sm: 'RD', method: 'GH', tau2Method: 'DL' });
    assert.equal(rd.k, 3);
    assert.equal(rd.rows[0].estimable, true);
  }
});

test('quoted fields accept surrounding whitespace and escaped quotes, but cannot reopen', () => {
  assert.deepEqual(K.splitLine('A, "1"  ,20', ','), ['A', '1', '20']);
  assert.deepEqual(K.splitLine('"A ""quoted"" label";"1";20', ';'), ['A "quoted" label', '1', '20']);
  assert.equal(K.splitLine('A,""""x,20', ','), null);
  assert.equal(K.splitLine('A,"" "1",20', ','), null);
});
