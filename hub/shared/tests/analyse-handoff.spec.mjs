// "Analyse my data" hands the checked table to the page it recommends, in that page's own format.
import { test, expect } from '@playwright/test';

async function openFrom(page, context, example, linkText) {
  await page.goto('/analyse-my-data/index.html');
  await page.locator('#example').selectOption(example);
  const link = page.locator('#out .links a', { hasText: linkText }).first();
  await expect(link).toBeVisible();
  const [target] = await Promise.all([context.waitForEvent('page'), link.click()]);
  const errors = []; target.on('pageerror', e => errors.push(String(e)));
  await target.waitForLoadState('load');
  await expect(target.locator('#handoff-note')).toBeVisible();
  return { target, errors };
}
const box = (t, id) => t.locator('#' + id).inputValue();

test('diagnostic data lands in HSROC and in the SROC explorer', async ({ page, context }) => {
  for (const [label, id] of [['HSROC', 'f-data'], ['SROC explorer', 'f-data']]) {
    const { target, errors } = await openFrom(page, context, 'dta', label);
    expect((await box(target, id)).split('\n')[0]).toBe('S1, 45, 8, 5, 92');
    await expect(target.locator('#handoff-note')).toContainText('Loaded 5 row(s)');
    expect(errors).toEqual([]);
    await target.close();
  }
});

test('network arms arrive as contrasts on the network page and on the inconsistency page', async ({ page, context }) => {
  let r = await openFrom(page, context, 'network', 'Network meta-analysis');
  expect((await box(r.target, 'f-data')).split('\n')[0]).toMatch(/^S1, Placebo, Drug A, -0\.58314/);
  await expect(r.target.locator('#handoff-note')).toContainText('log odds ratios');
  expect(r.errors).toEqual([]); await r.target.close();
  r = await openFrom(page, context, 'network', 'NMA inconsistency');
  expect((await box(r.target, 'src')).split('\n')[0]).toMatch(/^Placebo, Drug A, -0\.58314\d*, [\d.]+, S1$/);   // study ID last: the page needs it for multi-arm studies
  expect(r.errors).toEqual([]); await r.target.close();
});

test('dose-response rows arrive with independent covariance selected, and the page runs them', async ({ page, context }) => {
  const { target, errors } = await openFrom(page, context, 'dose-response', 'Dose-response');
  expect((await box(target, 'f-data')).split('\n')[0]).toBe('S1, 0, , , 0, , cc');
  await expect(target.locator('#f-cov')).toHaveValue('indep');
  await expect(target.locator('body')).toContainText('k = 3 studies');
  expect(errors).toEqual([]);
});

test('zero-event binary data goes to the exact rare-events page in its own header layout', async ({ page, context }) => {
  await page.goto('/analyse-my-data/index.html');
  await page.locator('#data').fill('study,events_treatment,n_treatment,events_control,n_control\nA,0,100,2,100\nB,0,80,1,82\nC,1,120,3,118\nD,0,60,0,61\nE,0,90,2,95');
  await page.locator('#go').click();
  const link = page.locator('#out .links a', { hasText: 'Exact rare events' }).first();
  const [target] = await Promise.all([context.waitForEvent('page'), link.click()]);
  await target.waitForLoadState('load');
  await expect(target.locator('#handoff-note')).toBeVisible();
  expect((await box(target, 'f-data')).split('\n').slice(0, 2)).toEqual(['study,x,n,y,m', 'A,0,100,2,100']);
});

test('a page opened without the parameter, or a second time, is not touched', async ({ page, context }) => {
  const { target } = await openFrom(page, context, 'dta', 'HSROC');
  await target.reload(); // parameter still present, but the hand-over was consumed
  await expect(target.locator('#handoff-note')).toHaveCount(0);
  const again = await context.newPage(); await again.goto('/hsroc/index.html');
  await expect(again.locator('#handoff-note')).toHaveCount(0);
});
