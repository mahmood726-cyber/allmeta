import { test, expect } from '@playwright/test';
import { openPage, exampleRun, noOverflow, download } from './new-methods-support.mjs';

test('keyboard tabs and skip link; completed results never cross tabs or survive edits/refusal', async ({ page }, testInfo) => {
  const tracked = await openPage(page, testInfo);
  await page.keyboard.press('Tab'); await expect(page.getByText('Skip to main content')).toBeFocused();
  await page.keyboard.press('Enter'); await expect(page.locator('#main')).toBeFocused();
  await page.locator('#tab-ce-meta').focus(); await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tab-poisson-tte')).toBeFocused();
  await expect(page.locator('#tab-poisson-tte')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End'); await expect(page.locator('#tab-surrogate-roc')).toBeFocused();
  await page.keyboard.press('Home'); await expect(page.locator('#tab-ce-meta')).toBeFocused();
  const cost = await exampleRun(page, 'ce-meta');
  await page.locator('#tab-fiducial-re').click();
  await expect(page.locator('#alm-mp-blocked')).toBeVisible();
  await expect(page.locator('#fiducial-re-exports [data-action="json"]')).toBeDisabled();
  await page.locator('#tab-ce-meta').click(); await expect(cost.locator('tbody tr')).not.toHaveCount(0);
  await page.locator('#ce-meta-data').fill('dC,dE,N\n1,2,10\n3,4,20');
  await expect(cost.locator('tbody tr')).toHaveCount(0); await expect(cost.locator('[data-action="json"]')).toBeDisabled();
  await expect(page.locator('#alm-mp-blocked')).toBeVisible();
  await cost.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(cost.getByRole('status')).toContainText('refused');
  await expect(cost.locator('.limits')).toBeVisible(); await noOverflow(page);
  expect(tracked.errors).toEqual([]); expect(tracked.external).toEqual([]);
});

test('fiducial k=2 and Poisson blank/zero-arm refusals are visible, clearing prior output and exports', async ({ page }, testInfo) => {
  const tracked = await openPage(page, testInfo);
  const fid = await exampleRun(page, 'fiducial-re');
  await page.locator('#fiducial-re-data').fill('y,v\n1,.1\n2,.2');
  await fid.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(fid.getByRole('status')).toContainText('3+ studies');
  await expect(fid.locator('tbody tr')).toHaveCount(0); await expect(fid.locator('[data-action="csv"]')).toBeDisabled();
  await page.locator('#tab-poisson-tte').click(); const pois = page.locator('#panel-poisson-tte');
  for (const [data, message] of [['d1,d0,b\n1,2,\n2,3,0', 'finite b'], ['d1,d0,p1,p0\n0,4,100,100\n0,6,90,95', 'no events']]) {
    await page.locator('#poisson-tte-data').fill(data); await pois.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(pois.getByRole('status')).toContainText(message); await expect(pois.locator('[data-action="json"]')).toBeDisabled();
  }
  expect(tracked.errors).toEqual([]);
});

test('NMA worker cancels on edit, explicit cancel and tab switch without publishing stale results', async ({ page }, testInfo) => {
  const tracked = await openPage(page, testInfo); await page.locator('#tab-nma-design-influence').click();
  const panel = page.locator('#panel-nma-design-influence');
  await panel.getByRole('button', { name: 'Load example', exact: true }).click();
  await page.locator('#nma-design-influence-B').fill('10000');
  const run = panel.getByRole('button', { name: 'Run', exact: true });
  await run.click(); await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(panel.getByRole('status')).toContainText('cancelled');
  await run.click(); await page.locator('#nma-design-influence-seed').fill('7');
  await expect(panel.getByRole('status')).toContainText('Inputs changed');
  await run.click(); await page.locator('#tab-ce-meta').click(); await page.locator('#tab-nma-design-influence').click();
  await expect(panel.getByRole('status')).toContainText('cancelled when switching');
  await expect(panel.locator('tbody tr')).toHaveCount(0); await expect(panel.locator('[data-action="json"]')).toBeDisabled();
  expect(tracked.errors).toEqual([]);
});

test('NMA B=2000 runs in a real worker; O-values and zero-heterogeneity nulls export correctly', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  const tracked = await openPage(page, testInfo); await page.locator('#tab-nma-design-influence').click();
  const panel = page.locator('#panel-nma-design-influence');
  await page.locator('#nma-design-influence-data').fill('study,trt,d,n\na,A,14,200\na,P,20,200\nb,B,16,200\nb,P,20,200\nc,A,14,200\nc,B,16,200');
  await page.locator('#nma-design-influence-B').fill('2000');
  await panel.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(panel.getByRole('status')).toContainText('Complete.', { timeout: 100000 });
  const r = JSON.parse((await download(page, panel.locator('[data-action="json"]'))).text);
  for (const d of r.raw.designs.filter(d => !d.skipped)) {
    expect(d.B).toBe(2000); expect(d.O.psi).toBeGreaterThanOrEqual(0); expect(d.O.psi).toBeLessThanOrEqual(1);
    expect(d.O.phi).toBeNull(); expect(d.O.xi).toBeNull();
  }
  await expect(panel.locator('[data-key="design_0_O_phi"] td')).toHaveText('Not estimable');
  await noOverflow(page); expect(tracked.errors).toEqual([]);
});

test('shared autosave restores all input drafts, never previous results', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await page.locator('#ce-meta-data').fill('dC,dE,N\n1,2,3\n4,5,6\n7,8,9');
  await page.locator('#tab-fiducial-re').click(); await page.locator('#fiducial-re-data').fill('y,v\n1,.1\n2,.2\n3,.3');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('alm-autosave:new-methods') || '{}').values?.['fiducial-re-data'])).toContain('3,.3');
  await page.reload();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('#ce-meta-data')).toHaveValue('dC,dE,N\n1,2,3\n4,5,6\n7,8,9');
  await page.locator('#tab-fiducial-re').click(); await expect(page.locator('#fiducial-re-data')).toHaveValue('y,v\n1,.1\n2,.2\n3,.3');
  await expect(page.locator('#alm-mp-blocked')).toBeVisible(); await expect(page.locator('#fiducial-re-exports [data-action="json"]')).toBeDisabled();
});
