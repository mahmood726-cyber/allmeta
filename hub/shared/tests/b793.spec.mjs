import { test, expect } from '@playwright/test';
for (const app of ['bayesian-ma','bayesian-mcmc','bma-tau-priors','tsa']) test('own R check named: '+app, async ({page})=>{
  await page.goto('/webr-validator/index.html');
  await page.evaluate(()=>MaStudies.write([{label:'a',yi:0.1,sei:0.2},{label:'b',yi:0.3,sei:0.2},{label:'c',yi:-0.1,sei:0.25}]));
  await page.goto('/webr-validator/index.html?fromBus=1&from='+app);
  const b=page.locator('#source-banner');
  await expect(b).toContainText('Opened from '+app);
  await expect(b).toContainText(app==='tsa'?'Verify in R here (WebR)':'Verify this analysis in R (WebR)');
  await expect(b).not.toContainText('no in-browser R check');
});
