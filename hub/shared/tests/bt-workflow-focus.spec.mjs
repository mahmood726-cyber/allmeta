/** focus-studio: what was saved is still there after a reload, and a block is logged at the length it ran. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('the active task survives a reload', async ({ page }) => {
  await page.goto(BASE + '/focus-studio/');
  await page.fill('#taskTitle', 'Write methods');
  await page.click('#taskForm button[type="submit"]');
  await expect(page.locator('#activeTaskLabel')).toHaveText('Write methods');
  await page.reload();
  await expect(page.locator('#activeTaskLabel')).toHaveText('Write methods');
});

test('a running timer keeps counting after a reload', async ({ page }) => {
  await page.clock.install();
  await page.goto(BASE + '/focus-studio/');
  await page.click('#toggleTimer');
  await page.clock.runFor(5_000);
  await expect(page.locator('#timerValue')).toHaveText('24:55');
  await page.reload();
  await page.clock.runFor(10_000);
  await expect(page.locator('#timerValue')).toHaveText(/^24:4\d$/);
});

test('changing the setting mid-block does not change the minutes logged for it', async ({ page }) => {
  await page.clock.install();
  await page.goto(BASE + '/focus-studio/');
  await page.click('#toggleTimer');
  await page.clock.runFor(60_000);
  await page.fill('#focusDuration', '90');
  await page.locator('#focusDuration').dispatchEvent('change');
  await page.clock.fastForward(25 * 60_000);   // one jump: 6000 rendered ticks ran past the test timeout
  await expect(page.locator('#minutesToday')).toHaveText('25');
});

test('a block that ran out while the page was closed is dated when it ran out', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-03-02T10:00:00') });
  await page.goto(BASE + '/focus-studio/');
  await page.click('#toggleTimer');
  await page.clock.setSystemTime(new Date('2026-03-03T09:00:00'));
  await page.reload();
  await page.clock.runFor(1_000);
  await expect(page.locator('#sessionsTotal')).toHaveText('1');
  await expect(page.locator('#sessionsToday')).toHaveText('0');
});
