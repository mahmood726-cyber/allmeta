import { test, expect } from '@playwright/test';

// F9: help modal had no dialog semantics, a transparent panel, a "?" close button,
// no focus move/trap/restore.
test('nma-pro-v8.0 help modal is an accessible, opaque, focus-managed dialog', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForSelector('#helpBtn');
  await page.waitForTimeout(500);
  await page.locator('#helpBtn').focus();
  await page.keyboard.press('Enter');
  const open = await page.evaluate(() => {
    const m = document.getElementById('helpModal');
    const cb = document.getElementById('closeHelpBtn');
    return {
      display: getComputedStyle(m).display,
      role: m.getAttribute('role'),
      modal: m.getAttribute('aria-modal'),
      bg: getComputedStyle(m.firstElementChild).backgroundColor,
      focusIn: m.contains(document.activeElement),
      closeLabel: cb.getAttribute('aria-label'),
      closeText: cb.textContent.trim(),
    };
  });
  expect(open.display).toBe('block');
  expect(open.role).toBe('dialog');
  expect(open.modal).toBe('true');
  expect(open.bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(open.focusIn).toBe(true);
  expect(open.closeLabel).toBe('Close');
  expect(open.closeText).not.toBe('?');

  // Tab many times: focus never leaves the modal
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.getElementById('helpModal').contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => document.getElementById('helpModal').contains(document.activeElement))).toBe(true);

  await page.keyboard.press('Escape');
  const after = await page.evaluate(() => ({
    display: getComputedStyle(document.getElementById('helpModal')).display,
    active: document.activeElement?.id,
  }));
  expect(after.display).toBe('none');
  expect(after.active).toBe('helpBtn');
});
