// The pet-peese exports (JSON, CSV, report "PET-PEESE + Trim-and-Fill") left out the trim-and-fill row, the PET / PEESE
// intervals and the conditional estimator that the page shows. Reference: metafor 4.8 on the 11 studies below,
//   f <- rma(yi, sei = sei, method = "FE"); trimfill(f, estimator = "L0" / "R0"); lm(yi ~ sei, weights = 1/sei^2).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const DATA = `0.3368, 0.23
0.3472, 0.23
0.874, 0.425
0.163, 0.101
0.3576, 0.355
0.166, 0.206
0.1006, 0.0539
0.358, 0.248
0.4602, 0.321
0.1344, 0.18
0.7337, 0.37`;
const R = {
  L0: { trimfill_k0: 6, trimfill_mu: 0.1261375446, trimfill_se: 0.03931836048, trimfill_ci_lb: 0.04907497415, trimfill_ci_ub: 0.2032001151, trimfill_p: 0.001336113398 },
  R0: { trimfill_k0: 9, trimfill_mu: 0.1033813486, trimfill_se: 0.03563808031, trimfill_ci_lb: 0.03353199476, trimfill_ci_ub: 0.1732307025, trimfill_p: 0.003721312032 },
  lm: { pet_ci_lb: -0.04985411961, pet_ci_ub: 0.08794232059, peese_ci_lb: 0.05363990772, peese_ci_ub: 0.1304720796, pet_onesided_p: 0.2736558 },
};

async function exported(page, label) {
  const [d] = await Promise.all([page.waitForEvent('download'),
    page.locator('#alm-export-mount button', { hasText: new RegExp('^' + label + '$') }).click()]);
  return readFileSync(await d.path(), 'utf8');
}

test('exports carry the trim-and-fill row, the intervals and the conditional estimator shown', async ({ page }) => {
  await page.goto('/pet-peese/index.html');
  await page.locator('#src').fill(DATA);
  for (const est of ['L0', 'R0']) {
    await page.locator('#tf-est').selectOption(est);
    await page.locator('#btn-run').click();
    const j = JSON.parse(await exported(page, 'JSON'));
    for (const [key, value] of Object.entries({ ...R.lm, ...R[est] })) expect(Math.abs(j[key] - value), `${est} ${key}: ${j[key]}`).toBeLessThan(2e-7);
    expect(j.trimfill_estimator).toBe(est);
    expect(j.trimfill_side).toBe('left');
    expect(j.conditional_estimator).toBe('PET');
    await expect(page.locator('#warn-slot')).toContainText('PET (PET intercept one-sided p');
    const csv = await exported(page, 'CSV');
    expect(csv).toContain(`trimfill_k0,${R[est].trimfill_k0}`);
  }
  await page.locator('#tf-est').selectOption('Q0');   // refused on the page for these studies
  const q = JSON.parse(await exported(page, 'JSON'));
  expect(q.trimfill_not_computed).toContain('Q₀ estimator is undefined');
  expect(q.trimfill_mu).toBeUndefined();
});

// R: p <- summary(lm(yi ~ sei, weights = 1/sei^2))$coef[1, 4] is 0.0816579858 with intercept +0.1297 against a negative
// pooled effect, so the one-sided p in the direction of the effect is 1 - p/2 = 0.9591710071. The export said 0.5.
test('the exported one-sided p is the real one when the PET intercept points away from the pooled effect', async ({ page }) => {
  await page.goto('/pet-peese/index.html');
  await page.locator('#src').fill('-0.82,0.35\n-0.41,0.18\n-0.55,0.26\n-0.12,0.07\n0.05,0.09\n-0.95,0.44\n-0.2,0.12\n-0.31,0.15\n-1.4,0.6');
  await page.locator('#btn-run').click();
  const j = JSON.parse(await exported(page, 'JSON'));
  expect(j.pet_onesided_p).toBeCloseTo(0.9591710071, 8);
  expect(j.conditional_estimator).toBe('PET');
});
