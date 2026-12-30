// CM.AL (metafor rma.glmm) approximates the odds ratio only when events are rare: it models the event split with offset
// log(n1/n2), which is a risk-ratio model. With common events the page showed that number as "OR (GLMM)" with no word.
// R (metafor 4.8, lme4), COMMON below: UM.FS OR 0.401; CM.AL 0.959, which is the common-effect RISK ratio (0.960).
import { test, expect } from '@playwright/test';

const COMMON = 'A, 160, 169, 158, 160\nB, 150, 160, 155, 160\nC, 90, 100, 95, 100';
const RARE = 'A, 3, 120, 7, 118\nB, 8, 200, 5, 205\nC, 1, 90, 4, 92\nD, 12, 300, 6, 295';

async function fit(page, text, model) {
  await page.locator('#src').fill(text);
  await page.locator('#f-model').selectOption(model);
  await page.locator('#btn-run').click();
  await expect(page.locator('#compare tbody')).toContainText(model);
}

test('CM.AL with common events says that the result is not a good odds ratio', async ({ page }) => {
  await page.goto('/rare-events-glmm/index.html');
  await fit(page, COMMON, 'CM.AL');
  await expect(page.locator('#cmal-note')).toContainText('Events are not rare here (95.2% of participants)');
  await expect(page.locator('#cmal-note')).toContainText('Use UM.FS or CM.EL');
  await expect(page.locator('#summary .card').first()).toContainText('0.959');   // the number itself is metafor's and stays
});

test('no such note for rare events, or for the models that estimate the odds ratio itself', async ({ page }) => {
  await page.goto('/rare-events-glmm/index.html');
  await fit(page, RARE, 'CM.AL');
  await expect(page.locator('#cmal-note')).toHaveCount(0);
  for (const model of ['UM.FS', 'CM.EL']) {
    await fit(page, COMMON, model);
    await expect(page.locator('#cmal-note')).toHaveCount(0);
  }
});

test('the optional panel carries the same note', async ({ page }) => {
  await page.goto('/rare-events-glmm/index.html');
  await page.locator('#src').fill(COMMON);
  const panel = page.locator('section[aria-label="Optional GLMM parity tools"]');
  await panel.locator('summary').click();
  await panel.locator('button', { hasText: 'Copy current Studies' }).click();
  await panel.locator('select').first().selectOption('CM.AL');
  await panel.locator('button', { hasText: 'Run optional analysis' }).click();
  await expect(panel.locator('pre')).toContainText('Events are not rare here (95.2% of participants)');
  await panel.locator('select').first().selectOption('UM.FS');
  await panel.locator('button', { hasText: 'Run optional analysis' }).click();
  await expect(panel.locator('pre')).toContainText('"UM.FS"');
  await expect(panel.locator('pre')).not.toContainText('not rare');
});
