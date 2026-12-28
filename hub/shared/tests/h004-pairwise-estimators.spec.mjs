import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const ref = JSON.parse(fs.readFileSync(new URL('./unit/h004-pairwise-estimators-reference.json', import.meta.url)));
const root = new URL('../../../', import.meta.url);
const files = ['Pairwiseai/pairwise-pro-v2_2_evalue (5).html',
  'Pairwiseai/e156-submission/assets/pairwise-pro-v2_2_evalue (5).html'];
for (const width of [1280,390]) for (const file of files) {
  test(`${file}: H004 formulas and estimator table at ${width}px`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({width,height:900});
    await context.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin
      ? route.continue() : route.abort());
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.dismiss());
    const response = await page.goto('/' + file);
    expect(await response.text()).toBe(fs.readFileSync(new URL(file,root),'utf8'));
    const fixture = ref.cases[0];
    const got = await page.evaluate(({y,v}) => {
      const all = estimateTau2_All(y,v);
      renderHeterogeneityPanel({tau2_all:all,tau2Result:all.HS,yi:y,vi:v,
        sei:v.map(Math.sqrt),names:y.map((_,i)=>`Fixture ${i+1}`),measure:'OR',
        pooled:calculatePooledEstimate(y,v,all.HS.tau2)});
      goToTab('heterogeneity');
      return Object.fromEntries(['HS','SJ','EB'].map(method => [method,
        {...calculatePooledEstimate(y,v,all[method].tau2),tau2:all[method].tau2}]));
    }, fixture);
    for (const method of ['HS','SJ','EB']) {
      const tolerance = method === 'EB' ? 1e-4 : 1e-6;
      for (const key of ['tau2','theta','se','ci_lower','ci_upper','p_value'])
        expect(Math.abs(got[method][key]-fixture.expected[method][key]),`${method} ${key}`).toBeLessThan(tolerance);
      const row = page.locator('#panel-heterogeneity tr').filter({has:page.locator('td:first-child',{hasText:new RegExp(`^${method}$`)})});
      await expect(row.locator('td').nth(1)).toHaveText(fixture.expected[method].tau2.toFixed(4));
      await expect(row.locator('td').nth(1)).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
}
