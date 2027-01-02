import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const ref=JSON.parse(readFileSync(new URL('./unit/rare-events-multiple-maxima.json',import.meta.url)));
const text=ref.rows.map((r,i)=>`s${i},${r.events_T},${r.n_T},${r.events_C},${r.n_C}`).join('\n');
test('UM.FS reports the better maximum and explains competing maxima',async({page})=>{
 await page.goto('/rare-events-glmm/index.html');
 await page.locator('#src').fill(text);await page.locator('#btn-run').click();
 await expect(page.locator('#summary')).toContainText(ref.fs.theta.toFixed(4));
 await expect(page.locator('#summary')).toContainText('Two or more likelihood maxima');
});
test('UM.RS panel reports the better maximum and explains competing maxima',async({page})=>{
 await page.goto('/rare-events-glmm/index.html');
 await page.locator('#umrs-panel summary').click();
 // the panel copies the page's rows in when it opens: typing before that mixes the two (as in rare-events-glmm-e2e)
 await expect(page.locator('#umrs-src')).not.toHaveValue('');
 await page.locator('#umrs-src').fill(text);await page.locator('#umrs-run').click();
 await expect(page.locator('#umrs-out')).toContainText(ref.rs.theta.toFixed(4));
 await expect(page.locator('#umrs-out')).toContainText('Two or more likelihood maxima');
});
