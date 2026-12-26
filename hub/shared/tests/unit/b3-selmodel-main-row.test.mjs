// The main results table's selection-model row (shared/selmodel.js, steps = 0.025) against the
// metafor-validated selection-model panel on the whole limit-ma corpus, and its on-page label.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.window = globalThis;
const Panel = require('../../../../pubbias-tests/selmodel-panel.js');
require('../../../../shared/selmodel.js');
const Main = globalThis.AlmSelModel;
const corpus = JSON.parse(read('limit-ma/validate/corpus/corpus.json'));
const cfg = JSON.parse(read('hub/shared/tests/fixtures/selmodel-panel-reference.json')).provenance.configs.step1;

test('main-table selection row agrees with the metafor-validated selmodel engine on every corpus set', () => {
  let n = 0, worstMu = 0, worstP = 0;
  for (const d of corpus) {
    if (d.te.length < 4) continue;
    const vi = d.se.map((s) => s * s);
    const a = Main.fit(d.te, vi, { steps: [0.025], method: 'REML' }), b = Panel.fit(d.te, vi, cfg);
    if (!isFinite(a.mu) || !isFinite(b.mu)) continue;
    n++;
    worstMu = Math.max(worstMu, Math.abs(a.mu - b.mu));
    if (isFinite(a.delta[1]) && isFinite(b.delta[1])) assert.ok(Math.abs(a.delta[1] - b.delta[1]) < 1e-3, d.id);
    if (isFinite(a.LRTp) && isFinite(b.LRTp)) worstP = Math.max(worstP, Math.abs(a.LRTp - b.LRTp));
  }
  assert.equal(n, 169);
  assert.ok(worstMu < 1e-3, 'mu ' + worstMu);
  assert.ok(worstP < 1e-4, 'LRT p ' + worstP);
});

test('page label no longer says "not validated against metafor" for the selection row', () => {
  assert.doesNotMatch(read('pubbias-tests/index.html'), /not validated against metafor/);
  assert.doesNotMatch(read('shared/selmodel.js'), /not validated against metafor/);
  assert.match(read('pubbias-tests/index.html'), /agrees with metafor <code>selmodel<\/code>/);
});
