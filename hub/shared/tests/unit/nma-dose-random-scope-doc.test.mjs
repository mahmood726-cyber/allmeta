import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('README distinguishes newly positive heterogeneity from preliminary positive heterogeneity', () => {
  const readme = readFileSync(new URL('../../../../nma-dose-response-app/README.md', import.meta.url), 'utf8')
    .replace(/\s+/g, ' ');
  // PR #1170's blanket positive-tau² limitation omitted the conditional joint refit.
  // Keep its entry condition and the unchanged branch explicit alongside that refit.
  assert.match(readme, /joint-solve branch is entered only when all preliminary tau² estimates are zero/);
  assert.match(readme, /Random-effects runs with positive tau² after the three preliminary sweeps bypass this joint-solve branch/);
  assert.match(readme, /curve coefficients are jointly refitted using weights from those recomputed tau² estimates/);
});
