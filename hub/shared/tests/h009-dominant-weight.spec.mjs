import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const ref = JSON.parse(readFileSync(new URL('./unit/h009-dominant-weight-reference.json', import.meta.url), 'utf8'));
const near = (got,want) => expect(Math.abs(got-want)).toBeLessThanOrEqual(1e-6);

test('cross-design H009: exact input renders the reference power-prior result', async ({page}) => {
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/cross-design/');
  await page.fill('#src','RCT,0,1e-13,rct\nOBS,10,1,obs');
  await page.fill('#f-alpha','0.5'); await page.click('#btn-run');
  const r=await page.evaluate(()=>__almLastCrossDesign().fits.powerPrior), c=ref.cross[0];
  for (const [key,want] of [['mu',c.mu],['sePost',c.se],['tau2',c.tau2],['ci_lo',c.lo],['ci_hi',c.hi]]) near(r[key],want);
  const row=page.locator('#results tbody tr').nth(1);
  for (const value of ['3.2890','5.7636','49.5000','-8.007, 14.586']) await expect(row).toContainText(value);
  await expect(page.locator('#forest-host')).toContainText('3.289 (-8.007, 14.586)');
  expect(errors).toEqual([]);
});

test('multi-outcome-nma H009: both outcomes show reference effects and the correlation warning', async ({page}) => {
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/multi-outcome-nma/');
  await page.fill('#src','s0,A,B,0,1e-10,0,1e-10\ns1,A,B,10,1,-10,1');
  await page.fill('#f-ref','A'); await page.click('#btn-run');
  const r=await page.evaluate(()=>__almLastMultiOutcomeNMA()), c=ref.network;
  for(let k=0;k<2;k++) {
    near(r.taus[k]**2,c.tau2); near(r.effects[k].B.estimate,k ? -c.mu : c.mu);
    near(r.effects[k].B.se,c.se);
    near(r.effects[k].B.ci_lo,k ? -c.hi : c.lo); near(r.effects[k].B.ci_hi,k ? -c.lo : c.hi);
  }
  await expect(page.locator('#effects tbody')).toContainText('4.9500');
  await expect(page.locator('#effects tbody')).toContainText('-4.9500');
  await expect(page.locator('#effects tbody')).toContainText('4.9997');
  await expect(page.locator('#meta')).toContainText('7.036, 7.036');
  await expect(page.locator('#meta')).toContainText('correlation was not estimated');
  await expect(page.locator('#sigma tbody')).toContainText('not estimated (0 used)');
  expect(errors).toEqual([]);
});
