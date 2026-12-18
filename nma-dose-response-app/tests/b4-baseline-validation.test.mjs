import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('PR 1112 validation distinguishes statistical regressions from the browser-specific export failure', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(readme, /base.*7 failures, 1 pass/i);
  assert.match(readme, /three statistical tests failed in both Chromium and WebKit/i);
  assert.match(readme, /export test passed in Chromium and failed in WebKit/i);
});
