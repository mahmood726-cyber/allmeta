// r-shiny/mean-single-group, run for real (Shiny in the vendored webR) on an uploaded file.
//  1. The forest and funnel x-axis sliders stopped at 20: a plot of blood pressures was empty.
//  2. Only the main model used the chosen output level; every other interval stayed at 95%.
//  3. The cumulative plot is sorted by effect but its rows were numbered 1, +2, ..., not named.
//  4. A CSV with other column names gave "Error: [object Object]".
import { test, expect } from '@playwright/test';
import { shinyReady } from './_shiny_ready.mjs';
import fs from 'node:fs';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const CSV = 'study,mean,lower,upper,group,covariate\nZeta,128.4,125.1,131.7,A,1\nAlpha,121.2,118.0,124.4,A,2\nMike,135.9,131.2,140.6,B,3\nEcho,118.3,116.9,119.7,B,4\nKilo,125.5,120.2,130.8,B,5\n';

test('mean-single-group: plots reach the uploaded data and every interval uses the chosen level', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto(BASE + '/r-shiny/mean-single-group/', { waitUntil: 'domcontentloaded' });
  const app = page.frameLocator('iframe');
  await expect(app.locator('#data_table table').first()).toBeVisible({ timeout: 150_000 });
  await shinyReady(app);
  await app.locator('#file').setInputFiles({ name: 'bp.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await expect(app.locator('#data_table')).toContainText('Zeta', { timeout: 30_000 });
  await app.locator('#conf_level').evaluate(s => s.selectize.setValue('99'));

  await app.locator('[data-value="tab_extra"]').first().click();
  // metafor 4.8: rma(yi, sei, method = "FE", level = 99); at 95% it is 120.0683 to 122.3320.
  await expect(app.locator('#fixed_effect_summary')).toContainText('119.7126  122.6877', { timeout: 40_000 });

  await app.locator('[data-value="tab_forest"]').first().click();
  for (const p of ['forest', 'funnel']) {
    const at = id => app.locator('#' + id).evaluate(e => Number(e.value));
    await expect.poll(() => at(p + '_xmax'), { timeout: 20_000 }).toBeGreaterThan(135.9);
    const lo = await at(p + '_xmin');
    expect(lo).toBeLessThan(118.3); expect(lo).toBeGreaterThan(50);
  }

  await app.locator('[data-value="tab_setup"]').first().click();
  await app.locator('#file').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('trial,est,lo,hi\na,1,0,2\nb,2,1,3\n') });
  await expect(app.locator('.shiny-output-error').first()).toContainText('The CSV has no column: study, mean, lower, upper', { timeout: 30_000 });
});

test('mean-single-group: the cumulative fit carries the study names', () => {
  const src = JSON.parse(fs.readFileSync(new URL('../../../r-shiny/mean-single-group/app.json', import.meta.url), 'utf8')).find(f => f.name === 'app.R').content;
  expect(src).toMatch(/res_cum <- rma\([^\n]*slab=df_ord\$study/);
});
