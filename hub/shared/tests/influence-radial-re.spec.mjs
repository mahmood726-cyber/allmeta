import { test, expect } from '@playwright/test';
// The "Radial and Baujat plots for any model" panel: what a user sees equals the R-validated module
// (unit/b1-influence-radial.test.mjs checks the module against metafor 4.8-0 radial() and baujat()), the fixed-effect
// choice reproduces the page's existing radial plot, and the existing plots and table never change.
test.beforeEach(async ({ page }) => {
  await page.goto('/influence/index.html');
  await expect(page.locator('#body tr').first()).toBeVisible();
});

const snapshot = (page) => page.evaluate(() => ['body', 'radial-plot', 'radial-summary', 'baujat-plot'].map((id) => document.getElementById(id).innerHTML));

test('keyboard user draws the REML radial and Baujat plots; they match the module; existing plots unchanged', async ({ page }) => {
  const before = await snapshot(page);
  await expect(page.locator('#radre-radial')).toBeHidden();
  await expect(page.locator('#radre-csv')).toBeDisabled();
  await page.locator('#radre-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#radre-radial')).toBeVisible();
  await expect(page.locator('#radre-baujat')).toBeVisible();
  const k = await page.locator('#radre-radial g[data-i]').count();
  expect(k).toBe(await page.locator('#body tr').count() - 1);
  await expect(page.locator('#radre-baujat g[data-i]')).toHaveCount(k);
  const [labels, expected] = await page.evaluate(() => {
    const rows = __almInfluenceParse(document.getElementById('src').value).rows;
    return [[...document.querySelectorAll('#radre-radial [data-role="axis-label"]')].map((t) => t.textContent),
      AlmRadialRE.radial(rows, { model: 'REML', level: 95 }).labels.filter((t) => t.valid).map((t) => t.label)];
  });
  expect(labels).toEqual(expected);
  expect(labels.length).toBeGreaterThan(0);
  await expect(page.locator('#radre-radial [data-role="axis-arc"]')).toHaveCount(1);
  await expect(page.locator('#radre-r')).toContainText('method = "REML", level = 95');
  await expect(page.locator('#radre-r')).toContainText('rad <- radial(res)');
  await expect(page.locator('#radre-fit')).toContainText('REML');
  expect(await snapshot(page)).toEqual(before);
  await expect(page.locator('#radre-csv')).toBeEnabled();
});

test('FE at 95% gives exactly the points of the existing radial plot; the estimate is its slope', async ({ page }) => {
  await page.selectOption('#radre-model', 'FE');
  await page.getByRole('button', { name: 'Draw radial and Baujat plots for this model' }).click();
  await expect(page.locator('#radre-radial')).toBeVisible();
  const [mine, old] = await page.evaluate(() => [AlmRadialRE.last().rad, window.__almRadial]);
  expect(mine.x).toEqual(old.x);
  expect(mine.y).toEqual(old.z);
  expect(Math.abs(mine.beta - old.slope)).toBeLessThan(1e-12);
  expect(mine.zcrit).toBeCloseTo(1.959963984540054, 14);
});

test('changing the input, the model or the level clears the panel; a bad level is refused', async ({ page }) => {
  await page.getByRole('button', { name: 'Draw radial and Baujat plots for this model' }).click();
  await expect(page.locator('#radre-csv')).toBeEnabled();
  await page.selectOption('#radre-model', 'DL');
  await expect(page.locator('#radre-radial')).toBeHidden();
  await expect(page.locator('#radre-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#radre-csv')).toBeDisabled();
  await page.getByRole('button', { name: 'Draw radial and Baujat plots for this model' }).click();
  await expect(page.locator('#radre-csv')).toBeEnabled();
  await page.fill('#radre-level', '90');
  await expect(page.locator('#radre-csv')).toBeDisabled();
  await page.getByRole('button', { name: 'Draw radial and Baujat plots for this model' }).click();
  await expect(page.locator('#radre-r')).toContainText('level = 90');
  await page.locator('#src').press('End'); await page.locator('#src').type('\n0.4, 0.2, New');
  await expect(page.locator('#radre-radial')).toBeHidden();
  await expect(page.locator('#radre-csv')).toBeDisabled();
  // A restore sets the input without an input event; the re-rendered main table clears the panel too.
  await page.getByRole('button', { name: 'Draw radial and Baujat plots for this model' }).click();
  await expect(page.locator('#radre-csv')).toBeEnabled();
  await page.evaluate(() => window.__almRestore({ data: '0.1, 0.2, A\n0.3, 0.25, B\n-0.2, 0.3, C' }));
  await expect(page.locator('#radre-radial')).toBeHidden();
  await expect(page.locator('#radre-csv')).toBeDisabled();
  await page.fill('#radre-level', '100');
  await page.getByRole('button', { name: 'Draw radial and Baujat plots for this model' }).click();
  await expect(page.locator('#radre-status')).toContainText('Not calculated: The level must be a percentage');
  await expect(page.locator('#radre-radial')).toBeHidden();
});

test('CSV carries radial x/y, Baujat x/y and the arc ticks at full precision', async ({ page }) => {
  await page.selectOption('#radre-model', 'SJ');
  await page.getByRole('button', { name: 'Draw radial and Baujat plots for this model' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#radre-csv').click()]);
  expect(download.suggestedFilename()).toBe('radial-baujat-SJ.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('part,model,level,ids,slab,x,y,value,label');
  const r = await page.evaluate(() => AlmRadialRE.last());
  const radial = lines.filter((l) => l.startsWith('radial,')), baujat = lines.filter((l) => l.startsWith('baujat,'));
  expect(radial.length).toBe(r.rad.k);
  expect(baujat.length).toBe(r.bj.k);
  expect(Number(radial[0].split(',').at(-4))).toBe(r.rad.x[0]);
  expect(Number(baujat[0].split(',').at(-3))).toBe(r.bj.y[0]);
  expect(lines.filter((l) => l.startsWith('radial_axis_label,')).length).toBe(r.rad.labels.filter((t) => t.valid).length);
  expect(lines.filter((l) => l.startsWith('radial_ci_tick,')).length).toBe(3);
});
