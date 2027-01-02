// HTA Pro, Component NMA panel: the rows of the Network MA table are arms (n, events / mean, sd), but the panel read
// an effect and a se from them, so every run ended in "N/A" for every component and said "completed".
// Expected values: R 4.6, netmeta::pairwise(sm = "OR") + discomb(inactive = "Placebo"), random effects; the same
// on metafor::escalc("SMD") for the continuous rows.
import { test, expect } from '@playwright/test';

const BINARY = `study,treatment,n,events
S1,Placebo,100,40
S1,A,100,20
S2,Placebo,120,50
S2,B,118,40
S3,Placebo,90,38
S3,A+B,95,10
S4,A,150,48
S4,A+B,149,15
S5,B,80,25
S5,C,82,40
S6,Placebo,60,25
S6,C,61,8`;
const CONTINUOUS = `study,treatment,n,mean,sd
S1,Placebo,40,10,3
S1,A,42,8.5,3.2
S2,Placebo,50,11,2.8
S2,B,48,9.1,3.1
S3,Placebo,30,10.4,3.3
S3,A+B,33,7.2,3`;

async function open(page) {
  await page.addInitScript(() => { localStorage.setItem('hta_tutorial_seen', 'true'); localStorage.setItem('hta-tutorial-completed', 'true'); });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => !!window.advancedUI?.synthesis);
  await page.evaluate(() => window.app.loadDemoModel());
}
async function run(page, data, { outcome = 'binary', model = 'additive', reference = 'Placebo' } = {}) {
  return page.evaluate(async ({ data, outcome, model, reference }) => {
    document.getElementById('nma-outcome').value = outcome;
    document.getElementById('nma-data-input').value = data;
    document.getElementById('cnma-model').value = model;
    window.app.navigateToSection('component-nma');
    const click = async () => { document.getElementById('btn-run-cnma').click(); await new Promise(r => setTimeout(r, 50)); };
    await click(); // fills the list of inactive arms
    document.getElementById('cnma-reference').value = reference;
    await click();
    return { rows: [...document.querySelectorAll('#cnma-effects-body tr')].map(tr => [...tr.cells].map(c => c.textContent.trim())),
      note: document.getElementById('cnma-scale-note')?.textContent };
  }, { data, outcome, model, reference });
}

test('HTA component NMA: arm rows with events give the netmeta discomb effects', async ({ page }) => {
  await open(page);
  const { rows, note } = await run(page, BINARY);
  expect(rows).toEqual([
    ['A', '-0.871', '-1.938 to 0.195', '0.1094', '0.544'],
    ['B', '-1.076', '-1.872 to -0.281', '0.0080', '0.406'],
    ['C', '-0.887', '-1.998 to 0.224', '0.1176', '0.567']
  ]);
  expect(note).toContain('log odds ratio');
  await page.locator('#cnma-components-select input[value="A"]').check();
  await page.locator('#cnma-components-select input[value="B"]').check();
  await page.locator('#btn-predict-cnma').click();
  await expect(page.locator('#cnma-pred-effect')).toHaveText('-1.948');
});

test('HTA component NMA: arm rows with mean and sd give Hedges g effects', async ({ page }) => {
  await open(page);
  const { rows, note } = await run(page, CONTINUOUS, { outcome: 'continuous' });
  expect(rows.map(r => [r[0], r[1], r[4]])).toEqual([['A', '-0.444', '0.187'], ['B', '-0.609', '0.178']]);
  expect(note).toContain('Hedges');
});

test('HTA component NMA: a refused run does not leave the earlier effects on screen', async ({ page }) => {
  await open(page);
  await run(page, BINARY);
  await expect(page.locator('#cnma-results')).toBeVisible();
  await run(page, BINARY + '\nS7,Placebo,50,9\nS7,A,50,8\nS7,B,50,7'); // three arms: refused
  await expect(page.locator('#cnma-results')).toBeHidden();
});
