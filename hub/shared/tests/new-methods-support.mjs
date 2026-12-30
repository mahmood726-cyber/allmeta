import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { examples, limits } from './unit/new-methods-page-fixtures.mjs';

export function baseURL(testInfo) {
  return (testInfo.project.use.baseURL || process.env.ALM_BASE_URL || 'http://127.0.0.1:8088').replace(/\/+$/, '');
}
export async function openPage(page, testInfo) {
  const errors = [], external = [], origin = new URL(baseURL(testInfo)).origin;
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.context().route('**/*', route => {
    if (new URL(route.request().url()).origin !== origin) { external.push(route.request().url()); return route.abort(); }
    return route.continue();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(baseURL(testInfo) + '/new-methods/index.html');
  await expect(page.getByRole('tab')).toHaveCount(5);
  return { errors, external };
}
export async function exampleRun(page, id) {
  await page.locator('#tab-' + id).click();
  const panel = page.locator('#panel-' + id);
  await expect(panel.locator('.limits')).toBeVisible();
  await expect(panel.locator('.limits p')).toHaveText(limits[id]);
  await panel.getByRole('button', { name: 'Load example', exact: true }).click();
  await panel.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(panel.getByRole('status')).toContainText('Complete.', { timeout: 60000 });
  return panel;
}
export async function noOverflow(page) {
  const width = await page.evaluate(() => ({ screen: innerWidth, html: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  expect(width.html).toBeLessThanOrEqual(width.screen);
  expect(width.body).toBeLessThanOrEqual(width.screen);
}
export async function download(page, button) {
  const pending = page.waitForEvent('download'); await button.click();
  const file = await pending;
  return { name: file.suggestedFilename(), text: readFileSync(await file.path(), 'utf8') };
}
export function smoke(id) {
  test(id + ': example, reference numbers, visible limits, JSON/CSV, a11y, offline assets and 390px layout', async ({ page }, testInfo) => {
    test.setTimeout(90000);
    const tracked = await openPage(page, testInfo), panel = await exampleRun(page, id);
    for (const [key, value] of Object.entries(examples[id])) {
      const displayed = Number(await panel.locator('[data-key="' + key + '"] td').textContent());
      expect(Math.abs(displayed - value), key).toBeLessThanOrEqual(1e-6);
    }
    await expect(panel.locator('.limits')).toBeVisible();
    await expect(page.locator('#alm-mp-methods')).toContainText(limits[id]);
    const first = Object.keys(examples[id])[0];
    await expect(page.locator('#alm-mp-results')).toContainText((await panel.locator('[data-key="' + first + '"] td').textContent()).trim());
    const jsonFile = await download(page, panel.locator('[data-action="json"]'));
    expect(jsonFile.name).toBe('new-methods-' + id + '.json');
    const json = JSON.parse(jsonFile.text);
    expect(json.id).toBe(id); expect(json.limits).toBe(limits[id]); expect(json.input.length).toBeGreaterThan(0);
    expect(json.build.version).toBeTruthy(); expect(json.raw).toBeTruthy();
    for (const [key, value] of Object.entries(examples[id])) expect(Math.abs(json.rows.find(r => r.key === key).value - value)).toBeLessThanOrEqual(1e-6);
    const csv = await download(page, panel.locator('[data-action="csv"]'));
    expect(csv.name).toBe('new-methods-' + id + '.csv'); expect(csv.text).toMatch(/^key,value/);
    expect(csv.text).toContain(id); expect(csv.text).toContain('limits,');
    expect(csv.text).toContain(String(json.rows.find(r => r.key === first).value));
    const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
    expect(a11y.violations).toEqual([]);
    await noOverflow(page);
    await page.screenshot({ path: testInfo.outputPath(id + '-390.png'), fullPage: true });
    expect(tracked.errors).toEqual([]); expect(tracked.external).toEqual([]);
  });
}
