// The status line that a screen reader announces after a run must name the page's own result, each number after its heading.
import { test, expect } from '@playwright/test';
const B = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
for (const [app, say] of [
  ['bucher', /^Result: A vs B \(indirect, Bucher\); Estimate [\d.]+; SE [\d.]+; 95% CI \[.*\]; p [\d.< ]+\.$/],
  ['fragility', /^Result: Pooled .+: .+; Fragility index: .+\.$/],
  ['powerma', /^Result: Single-study RCT; N per arm \d+; Total N \d+; .+\.$/],
  ['mcid', /^Result: .+; Value [\d.]+; Rationale .+[^.]\.$/],
  ['evalue', /^E-value for the point estimate: [\d.]+; confidence limit E-value: .+\.$/],
]) test(`${app}: the announced result is the page's result`, async ({ page }) => {
  await page.goto(`${B}/${app}/index.html`);
  const ex = page.locator('#btn-example'); if (await ex.count() && await ex.isVisible()) await ex.click();
  const run = page.locator('#btn-run'); if (await run.count() && await run.isVisible()) await run.click();
  await expect(page.locator('#analysis-status')).toHaveText(say);
  await expect(page.locator('#analysis-status')).toHaveAttribute('role', 'status');
});
