// B3/B18: the user chooses the 3PSM selection direction on the real page and the
// displayed 3PSM row matches metafor::selmodel(..., alternative="less").
import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const url='/limit-ma/index.html';
const read=p=>JSON.parse(readFileSync(new URL('../../../limit-ma/'+p,import.meta.url),'utf8'));
const fixture=read('tests/fixtures/3psm-direction-less.json');
const pinned=read('validate/plus/reference.json'),corpus=read('validate/plus/corpus.json');
const rel=(a,r)=>Math.abs(a-r)/Math.max(1,Math.abs(r));
async function enter(page,te,se){await page.locator('#src').fill(te.map((x,i)=>x+','+se[i]).join('\n'));}
async function shown(page){
 const out={};for(const q of ['mu','se','ciLo','ciHi','tau2','delta','logLik'])out[q]=Number(await page.locator(`#alm-plus [data-plus-number="selection.${q}"]`).first().textContent());
 return out;
}
for(const id of ['dat.bcg::001','dat.yusuf1985::001'])test(`3PSM direction "less" via the UI matches metafor for ${id}`,async({page})=>{
 const x=fixture.cases.find(c=>c.id===id&&!c.mirror),r=x.selection.values;
 await page.goto(url,{waitUntil:'domcontentloaded'});await page.evaluate(()=>AlmLimitPlusReady);
 await enter(page,x.te,x.se);
 // Default: selection for positive effects. Negative pooled estimate -> visible direction warning.
 await expect(page.locator('#plus-direction')).toHaveValue('greater');
 await page.locator('#plus-run').click();await expect(page.locator('#plus-status')).toContainText('complete');
 await expect(page.locator('#plus-direction-warning')).toBeVisible();
 await expect(page.locator('#plus-direction-warning')).toContainText('negative');
 // Choose "negative effects favourable"; the change re-runs the comparison.
 await page.locator('#plus-direction').selectOption('less');
 await expect(page.locator('#plus-direction-warning')).toBeHidden();
 await expect(page.locator('#plus-body tr[data-plus-method="selection"]')).toContainText('3PSM (ML, step .025, negative)');
 const a=await shown(page);
 for(const q of Object.keys(a))expect(rel(a[q],r[q]),`${q}: page ${a[q]} vs R ${r[q]}`).toBeLessThanOrEqual(/^(se|ciLo|ciHi)$/.test(q)?1e-4:1e-6);
 expect(a.mu).toBeLessThan(0);
});
test('3PSM mirror image: "less" on -y displays exactly minus the pinned "greater" result',async({page})=>{
 const i=corpus.findIndex(c=>c.id==='dat.aloe2013::001'),c=corpus[i],p=pinned[i].methods.selection.values;
 await page.goto(url,{waitUntil:'domcontentloaded'});await page.evaluate(()=>AlmLimitPlusReady);
 await enter(page,c.te,c.se);await page.locator('#plus-run').click();await expect(page.locator('#plus-status')).toContainText('complete');
 const up=await shown(page);
 await expect(page.locator('#plus-direction-warning')).toBeHidden();
 for(const q of ['mu','tau2','delta','logLik'])expect(rel(up[q],p[q])).toBeLessThanOrEqual(1e-6);
 await enter(page,c.te.map(v=>-v),c.se);await page.locator('#plus-direction').selectOption('less');
 await page.locator('#plus-run').click();await expect(page.locator('#plus-status')).toContainText('complete');
 const down=await shown(page);
 expect(down.mu).toBe(-up.mu);expect(down.ciLo).toBe(-up.ciHi);expect(down.ciHi).toBe(-up.ciLo);
 for(const q of ['se','tau2','delta','logLik'])expect(down[q]).toBe(up[q]);
 // Mis-directed: the mirrored data under "greater" is refused, and the warning says why.
 await page.locator('#plus-direction').selectOption('greater');
 await expect(page.locator('#plus-body [data-plus-refusal="selection"]')).toContainText('empty-interval');
 await expect(page.locator('#plus-direction-warning')).toBeVisible();
});
