// Deeks' funnel test against R meta::metabias(method.bias = "Deeks"), including studies with a zero cell.
// The effective sample size counts the patients studied; the 0.5 continuity correction belongs in ln(DOR) only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const root = new URL('../../../../', import.meta.url);
const B = createRequire(import.meta.url)(new URL('shared/dta-bivariate.js', root).pathname.replace(/^\/(?=[A-Za-z]:)/, ''));
const ref = JSON.parse(readFileSync(new URL('hub/shared/tests/fixtures/dta-deeks-meta-reference.json', root), 'utf8'));
for (const [id, c] of Object.entries(ref.cases)) test(`Deeks test = meta::metabias: ${id}`, () => {
  const r = B.deeksTest(c.rows);
  assert.equal(r.df, c.df);
  for (const key of ['t', 'p']) assert.ok(Math.abs(r[key] - c[key]) < 1e-9, `${key}: ${r[key]} vs R ${c[key]}`);
});
