// dose-response-ma: two rows of one study at the same dose were accepted and fitted
// (study A with a reference row and a second row at dose 0 moved the slope from 0.0429 to 0.0360,
// no message). The parser now names the row and asks for each dose level once per study.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../dose-response-ma/index.html', import.meta.url), 'utf8');
function parse(text) {
  const ctx = vm.createContext({ window: {}, $: () => ({ value: 'gl' }) });
  vm.runInContext(html.slice(html.indexOf('    function inputError('), html.indexOf('    function syncControls(')), ctx);
  return ctx.parse(text, false);
}
const ok = 'A,0,10,100,0,,cc\nA,5,20,100,0.2,0.1,cc\nA,10,30,100,0.4,0.12,cc\nB,0,12,150,0,,cc\nB,5,22,150,0.18,0.09,cc';

test('dose-response-ma: distinct doses still parse', () => {
  assert.equal(parse(ok).length, 2);
});
test('dose-response-ma: a second non-reference row at the reference dose is refused with its row named', () => {
  assert.throws(() => parse(ok.replace('A,5,', 'A,0,')), /Row 2 \(study A\), dose.*dose 0/);
});
test('dose-response-ma: a repeated non-reference dose is refused', () => {
  assert.throws(() => parse(ok.replace('A,10,', 'A,5,')), /Row 3 \(study A\), dose.*dose 5/);
});
test('dose-response-ma: the same dose in different studies is fine', () => {
  assert.doesNotThrow(() => parse(ok));
});
