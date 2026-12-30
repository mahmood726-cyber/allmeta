// proportion-ma: the displayed I² is the Q-based form 100*(Q-df)/Q (as meta::metaprop). metafor::rma's
// default I² is tau2-based and differs for PM/REML/ML (B1 number check, 23 Dec 2026). The page must say so
// next to the number, and the number must stay the Q-based one.
//
// R reference (webR harness, R 4.5.1, metafor 4.8-0; proportion-ma/validate/i2-convention.R) on
// metadat::dat.pritz1997, PLO, test = "z":
//   method  rma default I2   Q-based I2
//   DL      56.3545          56.3545
//   PM      57.9473          56.3545
//   REML    56.5596          56.3545
//   ML      51.7765          56.3545
//   EE      56.3545          56.3545
import { test, expect } from '@playwright/test';

const PRITZ = `16, 17, Giannotta et al.
10, 12, Haraguchi and Ebina
4, 8, Swift and Solomon
43, 58, Kassell et al.
10, 10, Tanabe et al.
25, 42, Awad et al.
13, 14, Finn et al.
12, 12, Hadeishi et al.
22, 41, Otsubo et al.
4, 5, Muizelaar and Becker
5, 6, Rosenstein et al.
18, 23, Levy et al.
58, 68, Shimoda et al.
6, 10, Solomon et al.`;

test('I² is labelled Q-based and points out that metafor rma reports a different default', async ({ page }) => {
  await page.goto('/proportion-ma/index.html');
  await expect(page.locator('#res-body tr.pooled-row')).toHaveCount(1);
  await page.locator('#src').fill(PRITZ);
  await page.locator('#btn-run').click();
  await page.locator('#trans').selectOption('logit');
  for (const est of ['PM', 'REML', 'ML', 'DL']) {
    await page.locator('#tau-est').selectOption(est);
    // value unchanged: Q-based, identical for every tau2 estimator (R: 56.3545)
    await expect(page.locator('#het')).toContainText('I² = 56.4%');
    const note = page.locator('#i2-note');
    await expect(note).toBeVisible();
    await expect(note).toContainText('Q-based');
    await expect(note).toContainText('metafor');
    await expect(note).toContainText('τ²-based');
    await expect(note).toContainText('PM, REML and ML');
  }
});
