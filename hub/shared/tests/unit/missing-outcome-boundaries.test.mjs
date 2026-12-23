import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const M = require('../../../../shared/missing-outcome.js');
const K = require('../../../../missing-outcome-ma/page-kit.js');
const trials = [
  { label: 'A', ee: 20, ne: 20, me: 0, ec: 20, nc: 20, mc: 0 },
  { label: 'B', ee: 4, ne: 20, me: 2, ec: 6, nc: 20, mc: 2 },
  { label: 'C', ee: 7, ne: 30, me: 4, ec: 9, nc: 30, mc: 4 }
];
const opts = { sm: 'RR', method: 'GH', tau2Method: 'DL', incr: 'metasens' };
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} vs ${expected}`);

// Synthetic boundary inputs; reference values verified with local meta 8.5.0 / metasens 1.5.3:
// m <- metabin(ee, ne, ec, nc, data=d, sm='RR', method.tau='DL')
// AC: metagen(m$TE, m$seTE, sm='RR', method.tau='DL'); GH: metamiss(m, d$me, d$mc, method.miss='GH').
test('RR all-event variance matches metabin for equal and unequal arm sizes', () => {
  for (const [ne, nc, se] of [[20, 20, 0.049386479832479499], [10, 30, 0.072858443912400872]]) {
    const row = M.binaryEffect(ne, ne, nc, nc, 'RR');
    assert.equal(row.te, 0);
    close(row.se, se);
  }
  // The special variance rule requires BOTH arms to contain only events.
  const single = M.binaryEffect(20, 20, 6, 20, 'RR');
  close(single.te, 1.148622709242771);
  close(single.se, 0.32413834398490377);
});

for (const [name, analyse, expected] of [
  ['available cases', M.availableCase, -0.006265708881162407],
  ['Gamble-Hollis', M.analyse, -0.0037442839145696003]
]) test(`RR ${name} retains the all-event trial and matches R pooling`, () => {
  const result = analyse(trials, opts);
  assert.equal(result.k, 3);
  assert.equal(result.kExcluded, 0);
  assert.equal(result.rows[0].estimable, true);
  close(result.rows[0].se, 0.049386479832479499);
  close(result.common.te, expected);
  close(result.random.te, expected);
});

function runPage(rows) {
  const html = readFileSync(new URL('../../../../missing-outcome-ma/index.html', import.meta.url), 'utf8');
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { value: '', innerHTML: '', disabled: true, checked: false,
      handlers: {}, addEventListener(type, fn) { this.handlers[type] = fn; } });
    return elements.get(id);
  };
  const values = { 'f-data': rows.map(s => [s.label, s.ee, s.ne, s.me, s.ec, s.nc, s.mc].join(',')).join('\n'),
    'f-sm': 'RR', 'f-method': 'GH', 'f-tau': 'DL', 'f-incr': 'metasens', 'f-small': 'desirable',
    'f-level': '0.95', 'f-imor-e': '2', 'f-imor-c': '2' };
  for (const [id, value] of Object.entries(values)) get(id).value = value;
  const downloads = [];
  const window = { AlmMissingOutcome: M, AlmPageKit: { ...K, download: (...args) => downloads.push(args) },
    alm: { analysisLifecycle: fn => fn } };
  const context = vm.createContext({ window, document: { getElementById: get, addEventListener() {} } });
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (!/\bsrc=/.test(match[1])) vm.runInContext(match[2], context);
  }
  assert.equal(get('btn-run').handlers.click(), true);
  return { get, downloads, state: window.__almMissingOutcome };
}

test('page displays the retained all-event Gamble-Hollis RR', () => {
  const { get, state } = runPage(trials);
  assert.match(get('result').innerHTML, /0\.9963/);
  assert.equal(state.main.k, 3);
});

const identical = ['A', 'B', 'C'].map(label => ({ label, ee: 10, ne: 20, me: 5, ec: 10, nc: 20, mc: 5 }));
test('Q exactly zero has I2 zero for multiple studies, but remains undefined for one study', () => {
  for (const analyse of [M.availableCase, M.analyse]) {
    const result = analyse(identical, opts);
    assert.equal(result.Q, 0);
    assert.equal(result.I2, 0);
    assert.equal(analyse(identical.slice(0, 1), opts).I2, null);
  }
});

test('zero-Q sensitivity results and CSV/JSON exports preserve numeric I2 zero', () => {
  const { get, downloads, state } = runPage(identical);
  for (const result of state.list) assert.equal(result.I2, 0, result.method);
  get('btn-csv').handlers.click();
  const csv = downloads.at(-1)[1].trim().split('\r\n').map(line => K.splitLine(line, ','));
  for (const row of csv.filter(row => row[0] === 'pooled')) assert.equal(row[10], '0');
  get('btn-json').handlers.click();
  assert.equal(JSON.parse(downloads.at(-1)[1]).detailed.I2, 0);
});
