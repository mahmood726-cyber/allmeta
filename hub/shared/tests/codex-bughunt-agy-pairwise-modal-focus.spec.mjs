// agy bug hunt F13: PairwisePro modals did not take focus, did not trap Tab, and Escape closed only Quick Start.
// The Help modal also had a transparent panel (undefined var(--surface-primary)).
import { test, expect } from '@playwright/test';
const PAGE = '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
// validationDetailsModal is dead markup (showValidationDetails is redefined later to build a different, removable #validationModal), so it is not exercised.
const OPENERS = [
  ['helpSystemModal', 'openHelpSystem()'],
  ['methodsModal', "document.getElementById('aboutBtn').click()"],
  ['effectSizeCalculatorModal', 'openEffectSizeCalculator()'],
];
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
  await page.goto(PAGE);
});
for (const [id, open] of OPENERS) {
  test(`${id}: focus moves in, Tab is trapped, Escape closes and restores focus`, async ({ page }) => {
    await page.focus('#aboutBtn');
    await page.evaluate(open);
    await expect(page.locator('#' + id)).toBeVisible();
    const inside = () => page.evaluate(i => document.getElementById(i).contains(document.activeElement), id);
    expect(await inside()).toBe(true);
    for (let n = 0; n < 40; n++) {
      await page.keyboard.press('Tab');
      expect(await inside()).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(await inside()).toBe(true);
    const bg = await page.evaluate(i => getComputedStyle(document.querySelector('#' + i + ' .modal-content') || document.getElementById(i)).backgroundColor, id);
    if (id !== 'methodsModal') expect(bg).not.toBe('rgba(0, 0, 0, 0)');
    await page.keyboard.press('Escape');
    await expect(page.locator('#' + id)).toBeHidden();
    expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('aboutBtn');
  });
}
