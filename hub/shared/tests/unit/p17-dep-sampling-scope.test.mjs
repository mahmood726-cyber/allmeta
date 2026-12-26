import test from 'node:test';
import assert from 'node:assert/strict';
import { page } from './p17-review-harness.mjs';

test('diagonal sampling model discloses its restriction in the panel and both exports', () => {
  const p = page();
  const studies = Array.from({ length: 10 }, (_, i) => ({ label: `e${i}`, r: .2, n: 50, study: `S${Math.floor(i / 2)}` }));
  p.input('f-data', studies.map(s => `${s.label}, ${s.r}, ${s.n}`).join('\n'));
  p.input('alm-dep-ids', studies.map(s => `${s.label}, ${s.study}`).join('\n'));
  const fit = p.window._almCorrDep().result;
  // For identical effects the fitted heterogeneity is zero. This SE assumes diagonal V.
  assert.ok(Math.abs(fit.se - Math.sqrt(1 / (10 * 47))) < 1e-6);
  const script = p.window.AlmCorrDep.rScript(studies, fit);
  const methods = p.exports.get('correlation-ma-dependent').methods();
  for (const text of [p.node('alm-dep').innerHTML, methods, script]) {
    assert.match(text, /independent sampling errors/i);
    assert.match(text, /same participants.*not supported/i);
  }
});
