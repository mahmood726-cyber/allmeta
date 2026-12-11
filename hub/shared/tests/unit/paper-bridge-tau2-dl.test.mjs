// paper (Paper Studio bridge): the tau^2 / I^2 it fills from the extracted studies must be the
// DerSimonian-Laird values, because the Methods text Paper Studio writes says "Between-study variance
// (tau^2) was estimated with the DerSimonian-Laird method". Until this test the bridge recomputed them
// with REML, so the paper printed a REML tau^2 under a DL sentence.
// Found 2026-12-11: yi = 0.10, 0.55, 0.90, -0.20, sei = 0.10, 0.20, 0.30, 0.25 (no tau2 on the pooled
// record, which is what forest-plot, heterogeneity, workbench, grade-push and review-project send):
// paper tau^2 0.149 / I^2 79.9% (REML); metafor rma(method = "DL") 0.1136675824 / 75.1384727141
// (R 4.6.0, metafor 5.2.1). The REML values (0.1492481131 / 79.8724756394) do match metafor REML.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
function bridge(studies, pooled) {
  const ctx = { console, Math, JSON };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.localStorage = { getItem: () => null };
  ctx.MaStudies = { read: () => studies };
  ctx.MaPooled = { read: () => pooled };
  vm.createContext(ctx);
  for (const f of ['shared/ma-core.js', 'paper/assets/js/alm-paper-bridge.js'])
    vm.runInContext(readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
  return ctx.AlmPaperBridge.buildState();
}
const Y = [0.10, 0.55, 0.90, -0.20], S = [0.10, 0.20, 0.30, 0.25];
const studies = Y.map((y, i) => ({ label: 'S' + (i + 1), est: y, se: S[i] }));

test('paper bridge: tau^2 and I^2 filled from the studies are DerSimonian-Laird, as the Methods text says', () => {
  const r = bridge(studies, [{ pointEstimate: 0.3, ciLo: 0, ciHi: 0.6, scale: 'linear', k: 4, model: 'random' }]).results;
  assert.ok(Math.abs(r.tau2 - 0.1136675824) < 1e-8, 'tau2 ' + r.tau2);
  assert.ok(Math.abs(r.i2 - 75.1384727141) < 1e-6, 'I2 ' + r.i2);
});

test('paper bridge: a tau^2 sent with the pooled result is kept verbatim', () => {
  const r = bridge(studies, [{ pointEstimate: 0.3, ciLo: 0, ciHi: 0.6, scale: 'linear', k: 4, tau2: 0.2 }]).results;
  assert.equal(r.tau2, 0.2);
});
