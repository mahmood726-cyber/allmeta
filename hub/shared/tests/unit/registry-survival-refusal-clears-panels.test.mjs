// registry-survival: a trial refused by input-checks.js must not leave the previous trial's RMST table or
// cumulative-incidence panel on screen. Runs the page's own inline script on a minimal document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('a refused trial clears the summary and cumulative-incidence panels of the previous one', () => {
  const nodes = {};
  const node = (id) => (nodes[id] ||= { value: '', innerHTML: '', style: {}, on: {}, addEventListener(k, f) { this.on[k] = f; } });
  const ctx = { console, document: { getElementById: node } };
  ctx.window = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ['shared/vendor/registry-ipd/engine.js', 'shared/vendor/registry-ipd/examples.js', 'registry-survival/input-checks.js']) vm.runInContext(read(f), ctx);
  vm.runInContext(read('registry-survival/index.html').match(/<script>([\s\S]*?)<\/script>/)[1], ctx);

  nodes['btn-ex-cr'].on.click();
  assert.match(nodes['surv-summary'].innerHTML, /RMST/);
  assert.match(nodes.cif.innerHTML, /Aalen-Johansen/);
  assert.notEqual(nodes['cif-panel'].style.display, 'none');

  const t = JSON.parse(nodes['f-trial'].value);
  t.arms[0].follow_up_max = 1;
  nodes['f-trial'].value = JSON.stringify(t);
  nodes['btn-run'].on.click();
  assert.match(nodes['verdict-box'].innerHTML, /Refused: inconsistent input/);
  assert.equal(nodes['surv-summary'].innerHTML, '');
  assert.equal(nodes.cif.innerHTML, '');
  assert.equal(nodes['cif-panel'].style.display, 'none');
});
