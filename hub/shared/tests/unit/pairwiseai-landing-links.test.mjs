import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../');
const html = readFileSync(path.join(root, 'Pairwiseai/index.html'), 'utf8');
const hrefs = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map(m => m[1]).filter(h => !/^(https?:|#|mailto:)/.test(h));

test('every local link on the Pairwiseai landing page points to a file that exists', () => {
  assert.ok(hrefs.length >= 2);
  for (const h of hrefs) {
    const f = path.resolve(root, 'Pairwiseai', decodeURIComponent(h.split('#')[0]));
    assert.ok(existsSync(f), `${h} does not exist in the repository`);
  }
});

test('the landing page does not link into e156-submission (that folder is not published on the site)', () => {
  assert.ok(!hrefs.some(h => /e156-submission/i.test(h)), hrefs.join(' '));
  assert.ok(hrefs.includes('main-screen.html'));
  assert.ok(hrefs.includes('TruthCert-PairwisePro-v1.0-bundle.html'));
});
