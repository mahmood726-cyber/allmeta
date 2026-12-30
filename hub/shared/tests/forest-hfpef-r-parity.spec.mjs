/** R-parity for HFpEF in the Forest Plot app vs metafor::rma.uni across nine model runs. */
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { models, rTolerance } from './fixtures/hfpef/fixture.mjs';

const inference = { knha: 'HK', adhoc: 'HK-se', z: 'classic' };

for (const model of models) {
  test(`HFpEF Forest Plot pooling and export match metafor for ${model.id}`, async ({ page }, testInfo) => {
    await page.goto('/forest-plot/index.html');
    const studies = model.studies.map(({ name, effect, se }) => `${name}, ${effect}, ${se}`).join('\n');
    const measure = model.studies[0].scale;
    await page.locator('#f-scale').selectOption(measure === 'HR' ? 'exp' : 'linear');
    await page.locator('#f-measure').selectOption(measure);
    await page.locator('#f-data').fill(studies);
    await page.locator('#fpo-panel > summary').click();
    await page.locator('#fpo-method').selectOption(model.method);
    await page.locator('#fpo-ci').selectOption(inference[model.inference]);
    await page.locator('#fpo-pi').selectOption('none');
    await page.locator('#fpo-draw').check();
    await page.locator('#fpo-run').click();

    const reference = model.references.find(row => row.engine === 'metafor');
    const four = key => Number(reference[key]).toFixed(4);
    const random = page.locator('#fpo-summary tbody tr').filter({ hasText: 'Random effects model' });
    await expect(random.locator('td')).toHaveText([
      four('mu'), `[${four('lower')}; ${four('upper')}]`,
      Number(reference.stat).toFixed(2), Number(reference.p) < 1e-4 ? '< 0.0001' : four('p'),
    ]);
    await expect(page.locator('#fpo-weights tbody tr th')).toHaveText(model.studies.map(row => row.name));
    await expect(page.locator('#fpo-plot svg')).toContainText('RE (' + model.method);
    await expect(page.locator('#fpo-het')).toContainText(`I^2 = ${Number(reference.I2_Q).toFixed(1)}%`);

    const downloadEvent = page.waitForEvent('download');
    await page.locator('#fpo-csv').click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toBe('forest-pooling-options.csv');
    const csv = await readFile(await download.path(), 'utf8');
    // The export always quotes its fields. This fixture's rows contain no embedded quotes or newlines.
    const rows = csv.trimEnd().split(/\r?\n/).slice(1).map(line => line.slice(1, -1).split('","'));
    const find = (section, startsWith) => {
      const row = rows.find(([group, name]) => group === section && name.startsWith(startsWith));
      expect(row, `CSV row ${section}/${startsWith}`).toBeDefined();
      return row;
    };
    const summary = find('summary', 'Random effects model');
    const q = find('heterogeneity', 'Q');
    const actual = {
      mu: summary[2], lower: summary[3], upper: summary[4], se: summary[5], stat: summary[6], p: summary[9],
      tau2: find('heterogeneity', 'tau^2')[2], Q: q[2], p_Q: q[9],
      I2_Q: 100 * Number(find('heterogeneity', 'I^2 (Q-based)')[2]),
      I2_model: find('heterogeneity', 'I^2 (tau^2-based')[2],
    };

    expect(find('settings', 'method.tau')[2]).toBe(model.method);
    expect(find('settings', 'interval')[2]).toBe(inference[model.inference]);
    expect(Number(q[8])).toBe(model.studies.length - 1);
    expect(summary[7]).toBe(model.inference === 'z' ? 'z' : 't');
    for (const [metric, value] of Object.entries(actual)) {
      expect(value, metric).not.toBe('');
      const target = Number(reference[metric]);
      expect(Math.abs(Number(value) - target), `${metric}: browser ${value}, R ${target}`)
        .toBeLessThanOrEqual(rTolerance(metric, target));
    }
    await testInfo.attach('forest-pooling-options.csv', { body: csv, contentType: 'text/csv' });
  });
}
