// nma-dose-response-app keyboard faults: Quick Start choices and worked-example cards were bare <div onclick>
// (no Tab stop, no Enter/Space); the startup guide kept the focus behind it and survived Escape;
// closed off-screen drawers still took Tab stops.
import { test, expect } from '@playwright/test';

const open = async (page) => {
  await page.goto('/nma-dose-response-app/index.html');
  // both startup dialogs appear on timers; wait for them so a slow machine cannot reorder the steps
  await expect(page.locator('#quickstart-overlay')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#wizardOverlay.active')).toBeVisible({ timeout: 15_000 });
};
const dismiss = async (page) => { await page.keyboard.press('Escape'); await page.waitForTimeout(100); };

test('startup guide takes focus, keeps Tab inside, and Escape closes it as well as the wizard', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => document.getElementById('quickstart-overlay')?.contains(document.activeElement)), 'focus in guide').toBe(true);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.getElementById('quickstart-overlay').contains(document.activeElement)), 'Tab ' + i).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#quickstart-overlay')).toHaveCount(0);
  await expect(page.locator('#wizardOverlay.active')).toHaveCount(0);
});

test('Quick Start choices can be reached and chosen from the keyboard', async ({ page }) => {
  await open(page);
  await dismiss(page);
  await page.evaluate(() => openWizard());
  const opts = page.locator('#wizardOverlay .wizard-step.active .wizard-option');
  expect(await opts.count()).toBeGreaterThan(1);
  for (let i = 0; i < await opts.count(); i++) {
    expect(await opts.nth(i).getAttribute('tabindex'), 'option ' + i).toBe('0');
    expect(await opts.nth(i).getAttribute('role'), 'option ' + i).toBe('button');
  }
  expect(await page.evaluate(() => document.getElementById('wizardOverlay').contains(document.activeElement)), 'focus moved into wizard').toBe(true);
  await opts.nth(1).focus();
  await page.keyboard.press('Enter');
  await expect(opts.nth(1)).toHaveClass(/selected/);
  await opts.nth(0).focus();
  await page.keyboard.press('Space');
  await expect(opts.nth(0)).toHaveClass(/selected/);
});

test('worked-example cards can be opened from the keyboard', async ({ page }) => {
  await open(page);
  await dismiss(page);
  await page.evaluate(() => { window.__loaded = []; window.loadExample = (n) => window.__loaded.push(n); toggleExamplesPanel(); });
  await page.waitForTimeout(400);
  const cards = page.locator('#examplesPanel .example-card[onclick]');
  expect(await cards.count()).toBe(7);
  for (let i = 0; i < 7; i++) expect(await cards.nth(i).getAttribute('tabindex'), 'card ' + i).toBe('0');
  await cards.nth(0).focus();
  await page.keyboard.press('Enter');
  await cards.nth(1).focus();
  await page.keyboard.press('Space');
  expect(await page.evaluate(() => window.__loaded)).toEqual(['antidepressants', 'diabetes']);
});

test('closed examples and results drawers are not in the Tab order', async ({ page }) => {
  await open(page);
  await dismiss(page);
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  const hits = [];
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => {
      const a = document.activeElement;
      return a && (a.closest('#examplesPanel') || a.closest('#resultsPanel')) ? (a.textContent || a.id || a.tagName).trim().slice(0, 20) : null;
    });
    if (inside) hits.push(inside);
  }
  expect(hits, 'Tab stops inside closed drawers').toEqual([]);
  // an open drawer is still usable
  await page.evaluate(() => toggleExamplesPanel());
  await page.waitForTimeout(500);
  expect(await page.locator('#examplesPanel .wizard-close').isVisible()).toBe(true);
  await page.locator('#examplesPanel .wizard-close').focus();
  expect(await page.evaluate(() => document.activeElement.closest('#examplesPanel') !== null)).toBe(true);
});
