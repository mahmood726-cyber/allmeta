import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const ref = JSON.parse(readFileSync(new URL('./unit/hunt-h017-h018-mcmc-reference.json',import.meta.url)));

test.describe('bayesian-mcmc H017/H018', () => {
  test('exact fault inputs agree with the independent R reference in the page', async ({page}) => {
    await page.goto('/bayesian-mcmc/');
    const got = await page.evaluate(() => ({
      rhat:rhat([Array.from({length:1001},(_,i)=>i+1),Array.from({length:1001},(_,i)=>i+101)]),
      ess:ess(Array.from({length:10000},(_,i)=>i+1))
    }));
    expect(Math.abs(got.rhat-ref.rhat.find(c=>c.n===1001).rhat)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(got.ess-ref.ess.find(c=>c.id==='trend10000').ess)).toBeLessThanOrEqual(1e-6);
  });

  test('undefined ESS is flagged in the table, warning and exported result', async ({page}) => {
    await page.goto('/bayesian-mcmc/');
    await expect(page.locator('#btn-run')).toBeEnabled();
    // Deliberately antithetic diagnostic fixture; not a posterior simulation.
    await page.evaluate(() => {
      gibbs = (_rows,n) => ({mu:Array.from({length:n},(_,i)=>i%2?1:-1),
        tau:Array.from({length:n},(_,i)=>i%2?3:1),acceptance:0.3});
    });
    await page.fill('#iter','1000');
    await page.fill('#burn','500');
    await page.fill('#chains','2');
    await page.click('#btn-run');
    await expect(page.locator('#status')).toContainText('ESS is undefined');
    await expect(page.locator('#body tr').first().locator('td').nth(5)).toContainText('—');
    await expect(page.locator('#body')).not.toContainText('NaN');
    const [dl] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'JSON',exact:true}).click()]);
    const exported = JSON.parse(readFileSync(await dl.path(),'utf8'));
    expect(exported.converged).toBe(false);
    expect(exported.ess_mu).toBeNull();
    expect(exported.ess_tau).toBeNull();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  });
});
