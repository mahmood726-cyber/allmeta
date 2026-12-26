// pet-peese (lane B3 page-fault): the "Verify in R" button sends method "FE" (see
// window.__almValidatorModel), so R re-fits only the fixed-effect row. The button title
// must say so; before, it promised only "independent R verification" of the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../../../../pet-peese/index.html', import.meta.url)), 'utf8');
const title = (html.match(/id="btn-verify-in-r"\s+title="([^"]*)"/) || [])[1] || '';

test('pet-peese: Verify in R title says only the fixed-effect row is re-fitted', () => {
  assert.match(title, /fixed-effect/i);
  assert.match(title, /only/i);
  assert.match(title, /PET/);
});

test('pet-peese: validator model is still FE (label stays true)', () => {
  assert.match(html, /__almValidatorModel = function \(\) \{ return \{ method: "FE", test: "z" \}; \}/);
});
