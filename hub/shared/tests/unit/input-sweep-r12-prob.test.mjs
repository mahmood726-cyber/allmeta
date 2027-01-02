// Input sweep r12: MAPriors decision threshold must be a probability.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
const h = readFileSync(resolve(ROOT, 'mapriors/index.html'), 'utf8');
function cut(name) { const i = h.indexOf('function ' + name + '('); assert.ok(i >= 0, name); let d = 0, j = h.indexOf('{', i); for (let k = j; k < h.length; k++) { if (h[k] === '{') d++; else if (h[k] === '}' && --d === 0) return h.slice(i, k + 1); } }
function run(value) {
  const els = { ocThreshold: { value }, ocStatus: { textContent: '' } };
  const ctx = vm.createContext({ document: { getElementById: (id) => els[id] } });
  vm.runInContext(cut('ocThreshold') + ';this.f=ocThreshold;', ctx);
  return { v: ctx.f(), status: els.ocStatus.textContent };
}
test('mapriors: 45, 45% and 0 are refused with a message; 0.45, 0.975 and an empty box read', () => {
  for (const bad of ['45', '45%', '0', '1', '-0.2', 'abc']) { const r = run(bad); assert.equal(r.v, null, bad); assert.match(r.status, /not a probability/, bad); }
  assert.equal(run('0.45').v, 0.45);
  assert.equal(run('0.975').v, 0.975);
  assert.equal(run('').v, 0.975);
});
test('mapriors: both simulation entry points use it', () => {
  assert.ok(!/parseFloat\(document\.getElementById\('ocThreshold'\)\.value\)/.test(h));
  assert.equal((h.match(/const threshold = ocThreshold\(\);\s*\n\s*if \(threshold === null\) return;/g) || []).length, 2);
});
