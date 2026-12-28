import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const reference = JSON.parse(fs.readFileSync(new URL('./unit/mapriors-tail-reference.json', import.meta.url), 'utf8'));
test('H016: full posterior and worker-rendered summary retain the tau tail', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/mapriors/');
  const c = reference.cases.find(c => c.id === 'y200');
  const direct = await page.evaluate(input => {
    const r = MAPEngine.gMAP(input);
    return { predictive: r.predictive, tau: r.tau, convergence: r.convergence };
  }, c.input);
  for (const [key, expected] of Object.entries(c.predictive)) {
    expect(Math.abs(direct.predictive[key]-expected), key).toBeLessThanOrEqual(1e-6);
  }
  expect(direct.convergence.converged).toBe(true);
  expect(direct.convergence.tauUpper).toBeGreaterThan(12);
  expect(direct.convergence.tailMassBound).toBeLessThanOrEqual(1e-12);

  await page.selectOption('#endpointType', 'continuous');
  await page.setInputFiles('#csvFileInput', {name:'h016.csv', mimeType:'text/csv',
    buffer:Buffer.from('study,mean,sd,n\nH016,200,1,1\n')});
  for (const [id,value] of Object.entries({engineTau:1,engineBetaMean:0,engineBetaSD:1,engineSigma:1})) {
    await page.fill('#'+id,String(value));
  }
  await page.click('#runBtn');
  await page.waitForFunction(() => mapResult?.settings?.data[0]?.y === 200 && mapResult.settings.betaSD === 1);
  const worker = await page.evaluate(() => ({settings:mapResult.settings, predictive:mapResult.model.predictive}));
  expect(worker.settings).toEqual(c.input);
  for (const [key, expected] of Object.entries(c.predictive)) {
    expect(Math.abs(worker.predictive[key]-expected), 'worker '+key).toBeLessThanOrEqual(1e-6);
  }
  const cells = page.locator('#metricsGrid tr').filter({hasText:'Predictive (quadrature)'}).locator('td');
  for (const [i,key] of ['mean','sd','q2_5','q97_5'].entries()) {
    await expect(cells.nth(i+1)).toHaveText(c.predictive[key].toPrecision(6));
  }
  await expect(page.locator('#metricsGrid')).toContainText('Quadrature converged');
});
