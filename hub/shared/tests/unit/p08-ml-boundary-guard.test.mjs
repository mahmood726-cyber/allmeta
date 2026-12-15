import test from 'node:test';
import assert from 'node:assert/strict';

// Codex #311: a full fit that stops a hair above tau2 = 0 must not be refused
// as non-converged. Reference: metafor ML (R 4.6.0, metafor 5.2-1) gives
// beta -0.369090909091, 0.346363636364, 0; tau2 ~ 0; LRT 0; p 1.
await import(new URL('../../../../meta-regression/plus-engine.js', import.meta.url));
const pairs = [[2.79, 9], [0.51, 4], [1.01, 4], [0.28, 2], [2.11, 7], [1.13, 3]];
const rows = [...pairs.map(r => [...r, -1]), ...pairs.map(r => [...r, 1])];

test('boundary ML fit with an irrelevant moderator is accepted with LRT 0', () => {
  const result = AlmMetaPlus.compute({ yi: rows.map(r => r[0]), vi: rows.map(() => 0.1),
    mods: rows.map(r => [r[1], r[2]]), names: ['x', 'z'], interaction: false });
  assert.equal(result.status, 'ok', result.reason);
  assert.ok(result.full.tau2 < 1e-9, `tau2 ${result.full.tau2}`);
  [-0.369090909091, 0.346363636364, 0].forEach((b, i) =>
    assert.ok(Math.abs(result.full.beta[i] - b) < 1e-6, `beta[${i}] ${result.full.beta[i]}`));
  assert.ok(result.comparison.LRT < 1e-8);
  assert.ok(result.comparison.pval > 0.9999);
});
