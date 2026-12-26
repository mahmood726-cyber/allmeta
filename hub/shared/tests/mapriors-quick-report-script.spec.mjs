// mapriors, quick mode: the R appendix of the regulatory report must be the script that recomputes the reported
// numbers, the same one "Export R Code" downloads. On main it was an RBesT gMAP call (another model) that wrote the
// continuous response as `y | se`, a logical OR in R.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

for (const type of ['binary', 'continuous']) {
  test(`report appendix reproduces the report (${type})`, async ({ page }) => {
    await page.goto('/mapriors/index.html');
    if (type === 'continuous') {
      await page.selectOption('#endpointType', 'continuous');
      await page.setInputFiles('#csvFileInput', { name: 'c.csv', mimeType: 'text/csv', buffer: Buffer.from('study,mean,sd,n\nA,5.2,2.1,121\nB,4.8,2.3,123\nC,5.5,1.9,149\n') });
    }
    await page.selectOption('#engineMode', 'quick');
    await page.click('#runBtn');
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('button[onclick="exportRCode()"]')]);
    const script = readFileSync(await file.path(), 'utf8');
    const [report] = await Promise.all([page.waitForEvent('popup'), page.click('button[onclick="generateRegulatoryReport()"]')]);
    const appendix = await report.locator('pre').textContent();
    const body = t => t.split('\n').filter(l => !l.startsWith('# Generated')).join('\n').trim();
    expect(body(appendix)).toBe(body(script));
    expect(appendix).not.toMatch(/\|\s*se\s*~/);
    expect(appendix).toContain('method = "REML"');
  });
}
