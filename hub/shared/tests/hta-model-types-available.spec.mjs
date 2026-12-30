// HTA Pro names partitioned survival, decision tree and budget impact as model types, but no screen or button runs
// them. A project of one of these types must be reported as not available, not validated and then refused on Run.
import { test, expect } from '@playwright/test';

const TYPES = { partitioned_survival: 'Partitioned survival', decision_tree: 'Decision tree', budget_impact: 'Budget impact' };

async function openAs(page, type) {
  await page.addInitScript(() => { localStorage.setItem('hta_tutorial_seen', 'true'); localStorage.setItem('hta-tutorial-completed', 'true'); });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => typeof HTAApp !== 'undefined');
  const project = await page.evaluate((t) => {
    const p = HTAApp.prototype.createDemoProject.call({});
    p.model.type = t;
    return JSON.stringify(p);
  }, type);
  await page.locator('#file-input').setInputFiles({ name: 'project.json', mimeType: 'application/json', buffer: Buffer.from(project) });
  await expect(page.locator('#model-type')).toHaveText(type);
}

for (const [type, name] of Object.entries(TYPES)) test(`HTA: a ${type} project is reported as not available`, async ({ page }) => {
  await openAs(page, type);
  await page.locator('[data-section="validation"]').first().click();
  await expect(page.locator('#validation-status')).toContainText('FAILED (1 errors)');
  await expect(page.locator('#validation-issues')).toContainText(`${name} models cannot be run in this build`);
});

test('HTA: the same project as a Markov cohort model still validates', async ({ page }) => {
  await openAs(page, 'markov_cohort');
  await page.locator('[data-section="validation"]').first().click();
  await expect(page.locator('#validation-status')).toContainText('PASSED');
});
