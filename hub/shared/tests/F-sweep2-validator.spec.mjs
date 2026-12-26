/**
 * F-sweep2-validator.spec.mjs — webr-validator names the WebR version it ships (0.5.5, checked by
 * shared/webr-runner.js), not the 0.5.4 it once shipped.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('webr-validator hint names WebR 0.5.5', async ({ page }) => {
  await page.goto(BASE + '/webr-validator/index.html');
  const t = await page.innerText('body');
  expect(t).toMatch(/self-hosted WebR v0\.5\.5/);
  expect(t).not.toMatch(/0\.5\.4/);
});
