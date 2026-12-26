import { test, expect } from '@playwright/test';
// With phi < 1 and tau2 = 0 the multiplicative model leads in AIC only because its variances can shrink and tau2 cannot
// be negative. The verdict must say so, and must not say it for a network with real heterogeneity.
const agree = 'A,B,0.30,0.30,S1\nA,B,0.31,0.30,S2\nB,C,0.20,0.30,S3\nB,C,0.21,0.30,S4\nA,C,0.50,0.30,S5\nA,C,0.52,0.30,S6\nA,B,0.30,0.25,S7\nB,C,0.20,0.25,S8';
const scattered = 'A,B,0.3,0.03\nA,B,0.36,0.03\nB,C,0.2,0.03\nB,C,0.14,0.03\nA,C,0.52,0.03\nA,C,1.7,0.5\nA,B,-0.9,0.5\nB,C,1.5,0.5\nA,C,-0.7,0.5';
test('the verdict explains a multiplicative lead that comes only from phi below 1', async ({ page }) => {
  await page.goto('/multiplicative-nma/index.html');
  const v = page.locator('#verdict');
  await page.fill('#data', scattered);        // phi 4.1, multiplicative ahead by 9.4
  await expect(v).toContainText('Multiplicative preferred');
  await expect(v).not.toContainText('not evidence of multiplicative heterogeneity');
  await page.fill('#data', agree);
  await expect(v).toContainText('Multiplicative preferred');
  await expect(v).toContainText('τ² cannot be negative');
  await expect(v).toContainText('not evidence of multiplicative heterogeneity');
});
