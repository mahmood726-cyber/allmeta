import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const ref = JSON.parse(fs.readFileSync(new URL('./unit/h002-begg-r-validation.json', import.meta.url), 'utf8'));
for (const width of [1280,390]) {
  test(`H002 Begg R parity, four-study refusal and five-study display at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await page.goto('/pubbias-tests/');
    for (const id of ['h002','five_study_ui']) {
      const d = ref.cases[id];
      const rows = d.yi.map((te,i)=>({te,se:d.se[i]}));
      await page.locator('#src').fill(rows.map(r=>`${r.te}, ${r.se}`).join('\n'));
      await page.locator('#btn-run').click();
      const results = await page.evaluate(rows => ({main:__almPubBiasEngine.beggMazumdar(rows), plus:AlmPubbiasPlus.tests(rows).begg}), rows);
      for (const field of ['tau','p']) {
        expect(Math.abs(results.main[field]-d[field])).toBeLessThanOrEqual(1e-6);
        expect(Math.abs(results.plus.values[field]-d[field])).toBeLessThanOrEqual(1e-6);
      }
      if (id === 'h002') await expect(page.locator('#body')).toContainText('at least 5 studies are needed');
      else {
        const tr = page.locator('#body tr').filter({hasText:'Begg-Mazumdar'});
        await expect(tr).toContainText('1.000');
        await expect(tr).toContainText('0.017');
        const exported = await page.evaluate(()=>_almLastPubbias());
        expect(Math.abs(exported.begg_tau-d.tau)).toBeLessThanOrEqual(1e-6);
        expect(Math.abs(exported.begg_p-d.p)).toBeLessThanOrEqual(1e-6);
        await expect(page.locator('#glance-headline')).toContainText('2 of 4 tests flag');
        await expect(tr).toContainText('p < 0.05');
      }
    }
  });
}
