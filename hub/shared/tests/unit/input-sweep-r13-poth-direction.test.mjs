// poth/: the results say which way "best" points is not known to the page, and that POTH does not depend on it.
// Reversing every SUCRA (s -> 1 - s) gives the same POTH: checked here on the page's own code, not assumed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
function compute(text) {
  const elements = {};
  const document = { getElementById(id) { return elements[id] ||= { value: '', innerHTML: '', textContent: '', disabled: false, addEventListener() {}, setAttribute() {}, removeAttribute() {} }; } };
  const context = vm.createContext({ document, console, window: {}, TextEncoder, crypto: crypto.webcrypto });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'shared/poth.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'poth/transfer.js'), 'utf8'), context);
  const html = fs.readFileSync(path.join(ROOT, 'poth/index.html'), 'utf8');
  for (const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(script[1], context);
  elements.data.value = text;
  context.run();
  return { state: context.exportState, out: elements.out.innerHTML };
}
const SUCRA = [0.9, 0.7, 0.5, 0.3, 0.1];
const lines = (v) => v.map((x, i) => x + ', T' + (i + 1)).join('\n');
test('the results state that the direction of "best" is not known to the page', () => {
  const r = compute(lines(SUCRA));
  assert.ok(r.state && r.state.results, 'computed');
  assert.match(r.out, /data-direction-note/);
  assert.match(r.out, /cannot see that choice/);
  assert.match(r.out, /does not depend on it/);
});
test('the claim is true: reversing every score gives the same POTH', () => {
  const a = compute(lines(SUCRA)).state.results.poth, b = compute(lines(SUCRA.map((x) => 1 - x))).state.results.poth;
  assert.ok(Math.abs(a - b) < 1e-12, a + ' vs ' + b);
});
