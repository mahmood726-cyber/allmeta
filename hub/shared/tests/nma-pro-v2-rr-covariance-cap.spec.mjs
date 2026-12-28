import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const R=JSON.parse(readFileSync(new URL('../../../nma-pro-v2/tests/fixtures/rr-covariance-cap.json',import.meta.url),'utf8'));

test('RR zero-arm network displays the exact covariance result from R',async({page})=>{
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(()=>typeof FrequentistNMA!=='undefined'&&typeof Plotly!=='undefined');
  const r=await page.evaluate(async(input)=>{
    AppState.studies=input;
    document.getElementById('effectMeasureSelect').value='RR';
    document.getElementById('estimatorSelect').value='REML';
    document.getElementById('smallStudyCorrectionSelect').value='none';
    AppState.reference='A';renderStudyTable();
    document.getElementById('referenceSelect').value='A';
    await runAnalysis();
    return {effects:AppState.results.effects.effects,Q:AppState.results.heterogeneity.Q,tau2:AppState.results.tau2};
  },R.input);
  expect(Math.abs(r.Q-R.netmeta.Q)).toBeLessThanOrEqual(1e-6);
  expect(Math.abs(r.tau2-R.netmeta.tau2)).toBeLessThanOrEqual(1e-6);
  for(const t of ['B','C']) {
    expect(Math.abs(r.effects[t].estimate-R.netmeta.TE[t])).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(r.effects[t].se-R.netmeta.seTE[t])).toBeLessThanOrEqual(1e-6);
    const row=page.locator('#panel-results table tr').filter({has:page.locator('td:first-child',{hasText:new RegExp(`^${t}$`)})}).first();
    await expect(row.locator('td').nth(1)).toHaveText(Math.exp(R.netmeta.TE[t]).toFixed(2));
  }
});
