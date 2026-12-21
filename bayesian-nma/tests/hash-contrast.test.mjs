import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function load() {
  const nodes = new Map();
  const el = id => {
    if (!nodes.has(id)) nodes.set(id, { value: '', textContent: '', innerHTML: '', style: {},
      setAttribute() {}, addEventListener(t, f) { this['on' + t] = f; } });
    return nodes.get(id);
  };
  const ctx = vm.createContext({ console,
    document: { getElementById: el, querySelector: () => null, addEventListener() {} } });
  ctx.window = ctx;
  el('src').value = html.match(/<textarea id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  el('ref').value = 'A'; el('direction').value = 'negative';
  vm.runInContext(readFileSync(new URL('../../shared/upper-tail.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]).find(s => s.includes('function fitNMA')), ctx);
  return { ctx, el, run(text) { el('src').value = text; el('btn-run').onclick(); } };
}
// Parser fixtures only: the two valid contrasts must never hide the invalid third one.
const valid = 'A, B, -0.3, 0.1\nA, B, -0.4, 0.1';
for (const fields of ['-0.9, NA', '-0.9, NaN', '-0.9, Inf', '-0.9,', '-0.9',
  'NA, NA', ', 0.1', '\u22120.9, 0.1']) {
  test(`a unique hash treatment with invalid values (${fields}) refuses the entire run`, () => {
    const h = load();
    h.run(valid);
    assert.ok(h.ctx.__almLastBNMA(), 'control produces a result');
    h.run(`#Drug, A, ${fields}\n${valid}`);
    assert.equal(h.ctx.__almLastBNMA(), null, 'malformed contrast must not disappear');
    assert.match(h.el('eff-body').innerHTML, /line 1/);
    for (const id of ['sucra', 'sucra-plot', 'network', 'fit-summary'])
      assert.equal(h.el(id).innerHTML, '', `${id} must clear its previous result`);
  });
}
test('prose comments remain comments and valid hash treatments remain contrasts', () => {
  const h = load();
  h.run('# contrasts, from the review, extracted 2010, by MM\n' + valid);
  assert.equal(h.ctx.__almLastBNMA().n_contrasts, 2);
  assert.equal(h.el('parse-warn').textContent, '');
  h.run('#Drug, A, -0.9, 0.1\n' + valid);
  assert.equal(h.ctx.__almLastBNMA().n_contrasts, 3);
  assert.match(h.el('parse-warn').textContent, /line 1/);
});
