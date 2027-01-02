// A change between the largest and smallest doubles showed "Infinity%": b - a overflowed. Run: node --test <this file>
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const D = createRequire(import.meta.url)('../../../../shared/snapshot-diff.js');

test('1e308 against -1e308 has a finite percentage', () => {
  const r = D._relDelta(1e308, -1e308);
  assert.ok(Number.isFinite(r.rel), 'rel ' + r.rel);
  assert.equal(r.relPct, -200);
  const html = D.renderHtml(D.diffJson({ x: 1e308 }, { x: -1e308 }));
  assert.ok(!/Infinity/.test(html), html.slice(0, 400));
});
test('ordinary changes are unchanged', () => {
  assert.equal(D._relDelta(0.1, 0.2).relPct.toFixed(6), '100.000000');
  assert.equal(D._relDelta(-2, -1).relPct, 50);
  assert.equal(D._relDelta(0, 3).fromZero, true);
});
