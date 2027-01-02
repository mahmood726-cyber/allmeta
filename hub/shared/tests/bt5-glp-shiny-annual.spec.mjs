// r-shiny/annualised-plot, run for real (Shiny in the vendored webR) on groups Drug / Placebo.
//  1. The colours were keyed on "LGE+" / "LGE-", so any other two groups were the same grey, without a legend.
//  2. Outcomes with study points but no summary row were all merged into one outcome "NA".
import { test, expect } from '@playwright/test';
import { shinyReady } from './_shiny_ready.mjs';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const CSV = 'row_type,outcome,group,value,se\nsummary,Death,Drug,5.08,0.8\nsummary,Death,Placebo,9.07,0.9\npoint,Death,Drug,3.2,\npoint,Death,Drug,6.1,\npoint,Death,Placebo,8,\npoint,Death,Placebo,10.3,\npoint,Stroke,Drug,1.1,\npoint,Stroke,Placebo,3.3,\npoint,MI,Placebo,2.3,\n';

test('annualised-plot: two groups of the user are drawn in two colours, outcomes keep their names', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto(BASE + '/r-shiny/annualised-plot/', { waitUntil: 'domcontentloaded' });
  const app = page.frameLocator('iframe');
  await expect(app.locator('#downloadSample')).toBeVisible({ timeout: 150_000 });
  await shinyReady(app);
  await app.locator('#fileInput').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await app.locator('[data-value="summary"]').first().click();
  await expect(app.locator('#dataHead')).toContainText('Placebo', { timeout: 90_000 });
  await expect(app.locator('#optionsSummary')).toContainText('Drug = salmon', { timeout: 15_000 });
  await app.locator('[data-value="plot"]').first().click();
  // Bars: salmon (250,128,114) and palegreen3 (124,205,124).
  const colours = () => app.locator('#barScatterPlot img').evaluate(async img => {
    await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let a = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i] === 250 && d[i + 1] === 128 && d[i + 2] === 114) a++; if (d[i] === 124 && d[i + 1] === 205 && d[i + 2] === 124) b++; }
    return Math.min(a, b);
  }).catch(() => 0);
  await expect.poll(colours, { timeout: 40_000 }).toBeGreaterThan(1000);
});

test('annualised-plot: groups named 0 and 1 are drawn, and a third group is not another pink', async ({ page }) => {
  test.setTimeout(360_000);
  await page.goto(BASE + '/r-shiny/annualised-plot/', { waitUntil: 'domcontentloaded' });
  const app = page.frameLocator('iframe');
  await expect(app.locator('#downloadSample')).toBeVisible({ timeout: 150_000 });
  await shinyReady(app);
  const load = async (names, first) => {
    const csv = CSV.replace(/Drug/g, names[0]).replace(/Placebo/g, names[1]) + (names[2] ? `point,MI,${names[2]},4,\n` : '');
    await app.locator('#fileInput').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await app.locator('[data-value="summary"]').first().click();
    await expect(app.locator('#optionsSummary')).toContainText(first, { timeout: 120_000 });
  };
  await load(['High', 'Low', 'Sham'], 'High = salmon , Low = palegreen3 , Sham = steelblue3');   // was #E16A86, beside salmon
  await load(['1', '0'], '1 = salmon , 0 = palegreen3');
  await app.locator('[data-value="plot"]').first().click();
  await expect(app.locator('#barScatterPlot img')).toBeVisible({ timeout: 60_000 });   // was an error, without a plot
  await expect(app.locator('#barScatterPlot')).not.toHaveClass(/shiny-output-error|recalculating/, { timeout: 60_000 });
});

test('annualised-plot: outcome levels include outcomes without a summary row', async () => {
  const fs = await import('node:fs');
  const src = JSON.parse(fs.readFileSync(new URL('../../../r-shiny/annualised-plot/app.json', import.meta.url), 'utf8')).find(f => f.name === 'app.R').content;
  expect(src).not.toContain('outcomes_order <- unique(df_summary$outcome)');
  expect(src).toContain('d$outcome[d$row_type == "point"]');
});
