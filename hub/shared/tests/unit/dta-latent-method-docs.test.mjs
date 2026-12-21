import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('latent documentation identifies the default and scopes R fit comparisons to compatibility mode', () => {
  const readme = readFileSync(new URL('../../../../dta-glmm/README.md', import.meta.url), 'utf8');
  assert.match(readme, /default[^.]*all-studies[^.]*log-sum-exp/i);
  assert.match(readme, /R fit-comparison tests[^.]*\{\s*mode:\s*"r"\s*\}/i);
});
