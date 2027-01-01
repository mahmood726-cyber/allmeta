import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../');
const PAGES = ['Pairwiseai', 'IPD-Meta-Pro', 'Truthcert1', 'dosehtml'];
const hrefsOf = d => [...readFileSync(path.join(root, d, 'index.html'), 'utf8').matchAll(/<a [^>]*href="([^"]+)"/g)]
  .map(m => m[1]).filter(h => !/^(https?:|#|mailto:)/.test(h));

for (const d of PAGES) {
  test(`${d}: every local landing-page link points to a file that exists, none into e156-submission (not published on the site)`, () => {
    const hrefs = hrefsOf(d);
    assert.ok(hrefs.length >= 1, d);
    for (const h of hrefs) {
      const f = path.resolve(root, d, decodeURIComponent(h.split('#')[0]));
      assert.ok(/\/$/.test(h) ? existsSync(f) : existsSync(f), `${d}: ${h} does not exist in the repository`);
    }
    assert.ok(!hrefs.some(h => /e156-submission/i.test(h)), `${d}: ${hrefs.join(' ')}`);
  });
}

test('Pairwiseai landing page has one card for the app (Main Screen only redirects to the bundle)', () => {
  const hrefs = hrefsOf('Pairwiseai');
  assert.equal(hrefs.filter(h => /main-screen|bundle/.test(h)).length, 1);
  assert.ok(hrefs.includes('main-screen.html'));
});
