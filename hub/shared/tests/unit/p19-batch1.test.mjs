// P19 parity batch 1: common-effect model, z and p for components and combinations, p-value of
// the additive Q, I2 with its interval, preset tau and confidence level, against netmeta::discomb.
// Expected values come only from p19-batch1-reference.json, written by p19-batch1-reference.R
// from typed inputs (never from this page). Tolerance: 1e-9 relative to max(1, |R|), the P19
// archive protocol. The page's own estimator code is executed (no copy).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../component-nma/index.html', import.meta.url), 'utf8');
const start = html.indexOf('    // Cycle 7.1');
const end = html.indexOf('    function run()');
const REF = JSON.parse(readFileSync(new URL('./p19-batch1-reference.json', import.meta.url), 'utf8'));

function engine(fields = {}) {
  assert.ok(start >= 0 && end > start, 'page engine extraction markers');
  const elements = {};
  for (const [id, value] of Object.entries(fields)) elements[id] = value;
  const document = { getElementById: id => elements[id] || null };
  const context = vm.createContext({ document });
  vm.runInContext(html.slice(start, end), context);
  return context;
}
function near(got, want, what) {
  if (want === null) return assert.equal(got, null, `${what}: R is NA, page ${got}`);
  assert.ok(typeof got === 'number' && Number.isFinite(got) &&
    Math.abs(got - want) / Math.max(1, Math.abs(want)) <= 1e-9, `${what}: page=${got} R=${want}`);
}

test('reference fixture covers every setting and input', () => {
  assert.equal(REF.cases.length, 20);
  assert.deepEqual([...new Set(REF.cases.map(c => c.setting))], ['S1', 'S2', 'S3', 'S4', 'S5']);
});

for (const c of REF.cases) {
  test(`${c.input} ${c.setting} (${c.model}, level ${c.level}, tau.preset ${c.tau_preset ?? 'none'}) matches discomb`, () => {
    const ctx = engine();
    assert.equal(typeof ctx.cnmaResults, 'function', 'cnmaResults(rows, options) exists');
    const r = JSON.parse(JSON.stringify(ctx.cnmaResults(ctx.parse(c.text),
      { model: c.model, level: c.level, tauPreset: c.tau_preset ?? null })));
    const ref = c.reference;
    assert.equal(ref.status, 'ok');
    assert.equal(r.df, ref.df, 'df');
    for (const q of ['Q', 'pval_Q', 'tau', 'tau2', 'I2', 'I2_lower', 'I2_upper']) near(r[q], ref[q] ?? null, q);
    for (const [group, rows] of [['components', r.compRows], ['combinations', r.intRows]]) {
      assert.deepEqual(rows.map(x => x.name).sort(), Object.keys(ref[group]).sort(), `${group} membership`);
      for (const row of rows) {
        const want = ref[group][row.name];
        for (const [q, k] of [['est', 'e'], ['se', 'se'], ['lo', 'lo'], ['hi', 'hi'], ['z', 'z'], ['p', 'p']]) {
          near(row[k], want[q] ?? null, `${group} ${row.name} ${q}`);
        }
      }
    }
  });
}

test('refusals: invalid confidence level and preset tau', () => {
  const field = (value, badInput = false) => ({ value, validity: { badInput } });
  for (const level of ['0', '1', '1.5', '-0.2', 'Infinity']) {
    const ctx = engine({ level: field(level) });
    assert.throws(() => ctx.readOptions(), /Confidence level/, `level ${level}`);
  }
  assert.throws(() => engine({ level: field('', true) }).readOptions(), /Confidence level/, 'unparseable level');
  for (const tau of ['-0.1', 'Infinity']) {
    assert.throws(() => engine({ 'tau-preset': field(tau) }).readOptions(), /Preset/, `tau ${tau}`);
  }
  assert.throws(() => engine({ 'tau-preset': field('', true) }).readOptions(), /Preset/, 'unparseable tau');
});

test('defaults: random model, level 0.95, estimated tau, tests hidden', () => {
  const opts = JSON.parse(JSON.stringify(engine().readOptions()));
  assert.deepEqual(opts, { model: 'random', level: 0.95, tauPreset: null, showTests: false });
  const opts2 = JSON.parse(JSON.stringify(engine({ model: { value: 'common' }, level: { value: '0.9' },
    'tau-preset': { value: '0' }, 'show-tests': { checked: true } }).readOptions()));
  assert.deepEqual(opts2, { model: 'common', level: 0.9, tauPreset: 0, showTests: true });
});
