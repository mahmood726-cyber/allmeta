// Neighbour of the related-package register's metapower rows (a required size computed from a variance of the wrong
// kind). Pairwise Pro (Pairwiseai), TruthCert gate "optimal information size", calcOIS():
//   OIS = ceil(4 (z_a + z_b)^2 * mean(vi) / delta^2 * 1 / (1 - I2))
// The textbook size is 4 (z_a + z_b)^2 sigma^2 / delta^2 participants, sigma^2 the variance of the OUTCOME per
// participant. mean(vi) is the variance of a study's ESTIMATE (about 4 sigma^2 / n), so the page's OIS is about
// n / 4 times too small per study and falls as the studies get larger; the gate "OIS met" then nearly always passes.
// RED on main: test only, decision needed (the gate feeds the TruthCert verdict).
// A consistent size: vi * N_i = 4 sigma^2 for a two-arm study with equal arms, so
//   OIS = (z_a + z_b)^2 * mean(vi * N_i) / delta^2 * 1 / (1 - I2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..', '..', '..');
const src = readFileSync(join(root, 'Pairwiseai', 'app.js'), 'utf8');
const at = src.indexOf('function calcOIS('); let i = src.indexOf('{', at), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; }
const ctx = { Math, Number, logDecision: () => {}, TruthCertConfig: { delta: 0.2 }, estimateTau2_DL: () => ({ tau2: 0 }), calculatePooledEstimate: () => ({ I2: 0 }),
  qnorm: (p) => ({ 0.975: 1.959963984540054, 0.8: 0.8416212335729143 })[p] };
vm.createContext(ctx); vm.runInContext(src.slice(at, i + 1), ctx);
const ois = (k, nArm, sd) => { ctx.S = Array.from({ length: k }, () => ({ yi: 0.2 * sd, sei: Math.sqrt(2 * sd * sd / nArm), n_t: nArm, n_c: nArm })); return vm.runInContext('calcOIS(S, { delta: ' + 0.2 * sd + ' })', ctx); };
const WANT = Math.ceil(4 * (1.959963984540054 + 0.8416212335729143) ** 2 / 0.04);      // 785 participants for delta = 0.2 SD

test('difference of 0.2 SD, 80% power: about 785 participants are needed, whatever the size of the studies', () => {
  assert.equal(WANT, 785);
  for (const nArm of [50, 500, 5000]) { const r = ois(4, nArm, 1); assert.ok(Math.abs(r.oisRequired - WANT) <= 1, `studies of ${2 * nArm}: OIS ${r.oisRequired}`); }
});
test('four studies of 100 (400 participants) do not meet a size of 785', () => {
  const r = ois(4, 50, 1); assert.equal(r.totalN, 400); assert.equal(r.metOIS, false, `OIS ${r.oisRequired}, ${r.percentOIS}% reached`);
});
test('the size does not change with the unit of the outcome (already true on main)', () => {
  assert.equal(ois(4, 50, 15).oisRequired, ois(4, 50, 1).oisRequired); assert.equal(ois(4, 50, 0.001).oisRequired, ois(4, 50, 1).oisRequired);
});
