import test from 'node:test';
import assert from 'node:assert/strict';

// Codex #311 (second review): the same boundary fit with 100*x added to yi. Both nested models
// contain x, so tau2, LRT and p are unchanged; main accepts this input. Reference: metafor ML
// (R 4.6.0, metafor 5.2-1, threshold 1e-14) gives beta -0.369090909090, 100.346363636364, 0;
// tau2 0 in both models; LRT 0.
await import(new URL('../../../../meta-regression/plus-engine.js', import.meta.url));
const pairs = [[902.79, 9], [400.51, 4], [401.01, 4], [200.28, 2], [702.11, 7], [301.13, 3]];
const rows = [...pairs.map(r => [...r, -1]), ...pairs.map(r => [...r, 1])];

test('boundary ML fit with a strong moderator and an irrelevant one is accepted with LRT 0', () => {
  const result = AlmMetaPlus.compute({ yi: rows.map(r => r[0]), vi: rows.map(() => 0.1),
    mods: rows.map(r => [r[1], r[2]]), names: ['x', 'z'], interaction: false });
  assert.equal(result.status, 'ok', result.reason);
  assert.ok(result.full.tau2 < 1e-8, `tau2 ${result.full.tau2}`);
  [-0.369090909090, 100.346363636364, 0].forEach((b, i) =>
    assert.ok(Math.abs(result.full.beta[i] - b) < 1e-6, `beta[${i}] ${result.full.beta[i]}`));
  assert.ok(result.comparison.LRT < 1e-6, `LRT ${result.comparison.LRT}`);
  assert.ok(result.comparison.pval > 0.999);
});
