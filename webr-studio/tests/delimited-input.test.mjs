// Synthetic fixtures from PR #549, exercised through the current parser array API and run gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

function page() {
  return loadPage('webr-studio/index.html', { shared: ['hub/shared/tests/unit/helpers/webr-studio-preload.js'], pick: s => /const TEMPLATES/.test(s) });
}
const fixtures = [
  ['parseTESE', ['te', 'se'], ['0.2', '0.1']],
  ['parseTESELabel', ['te', 'se', 'label'], ['0.2', '0.1', 'A']],
  ['parseTESEmodLabel', ['te', 'se', 'mod', 'label'], ['0.2', '0.1', '1.5', 'A']],
  ['parse2x2', ['e1', 'n1', 'e2', 'n2', 'label'], ['12', '100', '20', '100', 'A']],
  ['parseMulti', ['study', 'te', 'se', 'label'], ['S1', '0.2', '0.1', 'A']],
  ['parseContrasts', ['A', 'B', 'te', 'se', 'study'], ['A', 'B', '0.2', '0.1', 'S1']],
  ['parseDTA', ['TP', 'FP', 'FN', 'TN', 'label'], ['80', '12', '20', '88', 'A']],
];
for (const [fn, head, row] of fixtures) {
  test(fn + ': draft delimiter, quote, BOM, CRLF, decimal-comma and line-number cases', () => {
    const p = page(), parse = text => p.ctx[fn](text);
    const plain = JSON.parse(JSON.stringify(parse(row.join(','))));
    for (const d of [',', ';', '\t']) {
      const input = '\uFEFF# synthetic\r\n' + head.join(d) + '\r\n' + row.map(v => d === ',' ? v : v.replace('.', ',')).join(d);
      const got = parse(input);
      assert.equal(got.errors.length, 0, got.errors.join(';'));
      assert.deepEqual(JSON.parse(JSON.stringify(got)), plain);
    }
    const numeric = row.findIndex(v => /^\d/.test(v));
    for (const v of ['', 'NA', 'N/A', '0.2junk', '1e999', '0,5']) {
      const bad = row.slice(); bad[numeric] = v;
      const got = parse('\n# synthetic\n' + bad.join(',') + '\n' + row.join(','));
      assert.ok(got.errors.some(e => /^Line 3:/.test(e)), v);
    }
    if (head.at(-1) === 'label' || head.at(-1) === 'study') {
      const quoted = row.slice(); quoted[quoted.length - 1] = '"Smith, J ""Jr"""';
      assert.equal(parse(quoted.join(','))[0][head.at(-1)], 'Smith, J "Jr"');
      quoted[quoted.length - 1] = '"open';
      assert.match(parse(quoted.join(',')).errors[0], /Line 1: malformed quoted/);
    }
  });
}

test('count ranges, positive SE and shifted numeric labels refuse the run', () => {
  const p = page();
  for (const [fn, input] of [['parseTESE', '0.2,0'], ['parse2x2', '101,100,1,100,A'], ['parse2x2', '3.7,100,1,100,A'], ['parseDTA', '0,12,0,88,A'], ['parseTESELabel', '0,5,14']]) {
    assert.ok(p.ctx[fn](input).errors.length, input);
  }
  assert.equal(p.ctx.parseTESELabel('0.2,0.1,"2010"')[0].label, '2010');
});

test('Run refuses before calling R, removes stale plots and reports the original line', async () => {
  const p = page();
  vm.runInContext('webR = { evalRVoid() { throw new Error("must not execute R"); } }; btnRun.disabled = false;', p.ctx);
  p.el('data').value = '0.2,0.1,A\n0.3oops,0.1,B\n0.4,0.2,C';
  vm.runInContext('plotHost.replaceChildren = () => { globalThis.plotWasCleared = true; };', p.ctx);
  p.fire('btn-run');
  await Promise.resolve();
  assert.match(vm.runInContext('outEl.textContent', p.ctx), /Input refused, nothing was computed\. Line 2:/);
  assert.equal(p.ctx.plotWasCleared, true);
  assert.equal(vm.runInContext('plotHost.dataset.plotCount', p.ctx), '0');
});
