// RoBMA 5.0.0 register, class F5 (last line: "posterior probabilities printed as exactly 1.000 or 0.000").
// bma-tau-priors: the per-prior table prints each posterior model weight with toFixed(3), so a weight of 1.9e-17 (or one
// that underflowed, true value about e^-2819) reads "0.000". Every prior in the panel is proper and every marginal
// likelihood is positive, so no weight is exactly 0 or 1.
// Reference (python/numpy, flat mu integrated exactly, tau by Gauss-Legendre on the tau scale with a cut at 5 for the
// uniform prior, log-sum-exp), six studies -20, 20, -15, 18, 25, -22 with variance 1:
//   weights halfNormal(0.5) 1.505e-37, halfNormal(1) 1.916e-17, halfCauchy(0.5) 0.105951, halfCauchy(1) 0.211513,
//           invGamma(0.1, 0.1) 0.682535, uniform(5) 6.6e-18
// and the page's own example (5 trials): all six weights between 0.005 and 0.5, so none is near a bound.
// Run: node --test hub/shared/tests/unit/robma-bench-c-fix-bma-tau-weight-display.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function page() {
  const html = read('bma-tau-priors/index.html'), nodes = new Map();
  const el = (id) => { if (!nodes.has(id)) nodes.set(id, { id, value: '', textContent: '', innerHTML: '', style: {}, addEventListener(t, f) { this['on' + t] = f; } }); return nodes.get(id); };
  const c = { console, Math, Number, JSON, isFinite, parseFloat, String, Array, Object, setTimeout, clearTimeout, alert() {},
    document: { readyState: 'complete', getElementById: el, querySelector: () => null, addEventListener() {}, createElement: () => el('_x') } };
  c.window = c; vm.createContext(c);
  for (const f of ['shared/stats-qt.js', 'shared/bma-tau.js']) vm.runInContext(read(f), c);
  vm.runInContext([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('function parse(text)')), c);
  return { c, el, run(text) { el('src').value = text; el('btn-run').onclick(); } };
}
const weights = (h) => [...h.el('per-model').innerHTML.matchAll(/<tr><td><code>([^<]*)<\/code><\/td><td>([^<]*?) <span/g)].map((m) => m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>'));

test('a posterior model weight of 1e-17 is not printed as 0.000', () => {
  const h = page(); h.run('A, -20, 1\nB, 20, 1\nC, -15, 1\nD, 18, 1\nE, 25, 1\nF, -22, 1');
  const w = Array.from(h.c.__almLastBMA().perModel, (m) => m.weight);
  [[0, 1.5049575e-37], [1, 1.9157190e-17], [2, 0.1059512668], [3, 0.2115132443], [4, 0.6825354890]].forEach(([j, ref]) => assert.ok(Math.abs(w[j] / ref - 1) < 1e-6, `${j}: ${w[j]} vs ${ref}`));
  assert.deepEqual(weights(h), ['< 0.001', '< 0.001', '0.106', '0.212', '0.683', '< 0.001']);
});
test('a weight that underflowed to 0 is not printed as 0.000 either (y = -1000, 1000)', () => {
  const h = page(); h.run('A, -1000, 1\nB, 1000, 1');
  // reference: 0 (e^-2819), 0 (e^-1407), 0.005020, 0.010041, 0.984939, 0 (e^-38464)
  assert.deepEqual(weights(h), ['< 0.001', '< 0.001', '0.005', '0.010', '0.985', '< 0.001']);
});
test('ordinary weights keep 3 decimals (the page example)', () => {
  const h = page(); h.run('Trial 1, -0.42, 0.012\nTrial 2, -0.25, 0.018\nTrial 3, -0.55, 0.025\nTrial 4, -0.18, 0.030\nTrial 5, -0.38, 0.022');
  const w = Array.from(h.c.__almLastBMA().perModel, (m) => m.weight);
  assert.deepEqual(weights(h), Array.from(w, (x) => x.toFixed(3)));
  assert.ok(w.every((x) => x > 0.005 && x < 0.5), w.join(' '));
});
