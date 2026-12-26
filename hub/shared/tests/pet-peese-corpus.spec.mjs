// pet-peese: the page against R lm() on the 169 real data sets of limit-ma/validate/corpus (re-run owed since the 5 Dec fixes).
// Reference: pet-peese/validate/petpeese-corpus-reference.json, written by petpeese-corpus-reference.R in webR (R 4.5.1):
// PET = lm(te ~ se, weights = 1/se^2), PEESE = lm(te ~ I(se^2), weights = 1/se^2), fixed-effect mean and its SE.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../../../pet-peese/validate/petpeese-corpus-reference.json', import.meta.url), 'utf8'));
const corpus = JSON.parse(readFileSync(new URL('../../../limit-ma/validate/corpus/corpus.json', import.meta.url), 'utf8'));

test('PET and PEESE (intercept, SE, slope, p) and the fixed-effect mean equal R lm() on 169 real data sets', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/pet-peese/index.html');
  await page.waitForFunction(() => typeof window.__almLoad === 'function');
  const fields = ['fe_mu', 'fe_se', 'pet_b0', 'pet_se_b0', 'pet_b1', 'pet_p', 'peese_b0', 'peese_se_b0', 'peese_b1', 'peese_p'];
  const bad = [];
  for (const r of ref) {
    const c = corpus.find(x => x.id === r.id);
    const got = await page.evaluate(rows => { window.__almLoad(rows); return window.__almResults(); }, c.te.map((t, i) => ({ yi: t, sei: c.se[i] })));
    for (const f of fields) { const d = Math.abs(got[f] - r[f]) / Math.max(1, Math.abs(r[f])); if (!(d <= 1e-9)) bad.push(`${r.id} ${f}: page ${got[f]}, R ${r[f]}`); }
  }
  expect(ref.length).toBe(169);
  expect(bad).toEqual([]);
});
