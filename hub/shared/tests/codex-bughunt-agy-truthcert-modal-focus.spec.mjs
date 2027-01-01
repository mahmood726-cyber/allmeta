import { test, expect } from '@playwright/test';

// The TruthCert signing-key dialog is aria-modal but let Tab leave it and dropped focus on close.
const PAGES = ['forest-plot', 'pubbias-tests', 'funnel-plot', 'heterogeneity', 'influence', 'meta-regression',
  'proportion-ma', 'mh-peto', 'cumulative-subgroup', 'limit-ma', 'pet-peese'];

for (const slug of PAGES) {
  test(`${slug}: TruthCert key modal traps Tab and restores focus on close`, async ({ page }) => {
    await page.goto(`/${slug}/index.html`);
    const trigger = page.locator('#btn-truthcert-key');
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#truthcert-overlay')).toBeVisible();
    const inModal = () => page.evaluate(() => !!document.activeElement.closest('#truthcert-overlay'));
    // forward past the last control (Close) and back: focus must stay inside
    for (let i = 0; i < 7; i++) { await page.keyboard.press('Tab'); expect(await inModal(), `Tab #${i + 1}`).toBe(true); }
    for (let i = 0; i < 7; i++) { await page.keyboard.press('Shift+Tab'); expect(await inModal(), `Shift+Tab #${i + 1}`).toBe(true); }
    await page.keyboard.press('Escape');
    await expect(page.locator('#truthcert-overlay')).toHaveCount(0);
    await expect(trigger).toBeFocused();
    // Close button also restores focus
    await page.keyboard.press('Enter');
    await page.locator('#truthcert-close').click();
    await expect(trigger).toBeFocused();
  });
}
