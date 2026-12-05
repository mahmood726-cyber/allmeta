// B3/B18: the user chooses the 3PSM selection direction on the real page and the
// displayed 3PSM row matches metafor::selmodel(..., alternative="less").
// One page load drives every case (page loads dominate run time on a busy host).
import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const url='/limit-ma/index.html';
const read=p=>JSON.parse(readFileSync(new URL('../../../limit-ma/'+p,import.meta.url),'utf8'));
const fixture=read('tests/fixtures/3psm-direction-less.json');
const pinned=read('validate/plus/reference.json'),corpus=read('validate/plus/corpus.json');
const rel=(a,r)=>Math.abs(a-r)/Math.max(1,Math.abs(r));
const tol=q=>/^(se|ciLo|ciHi)$/.test(q)?1e-4:1e-6;
async function enter(page,te,se){await page.locator('#src').fill(te.map((x,i)=>x+','+se[i]).join('\n'));}
async function run(page){
 await page.evaluate(()=>{document.getElementById('plus-status').textContent='';});
 await page.locator('#plus-run').click();await expect(page.locator('#plus-status')).toContainText('complete');
}
async function shown(page){
 const out={};for(const q of ['mu','se','ciLo','ciHi','tau2','delta','logLik'])out[q]=Number(await page.locator(`#alm-plus [data-plus-number="selection.${q}"]`).first().textContent());
 return out;
}
test('3PSM selection direction: UI control, warning, metafor "less" parity and exact mirror image',async({page})=>{
 test.setTimeout(600_000);
 await page.goto(url,{waitUntil:'domcontentloaded'});await page.evaluate(()=>AlmLimitPlusReady);
 const select=page.locator('#plus-direction'),warning=page.locator('#plus-direction-warning'),row=page.locator('#plus-body tr[data-plus-method="selection"]');
 await expect(select).toHaveValue('greater');
 for(const id of ['dat.bcg::001','dat.yusuf1985::001']){
  const x=fixture.cases.find(c=>c.id===id&&!c.mirror),r=x.selection.values;
  await select.selectOption('greater');await enter(page,x.te,x.se);await run(page);
  // Default direction with a negative pooled estimate: visible warning, never silent.
  await expect(warning).toBeVisible();await expect(warning).toContainText('negative');
  // "Negative effects favourable": the change re-runs the comparison.
  await select.selectOption('less');
  await expect(warning).toBeHidden();await expect(row).toContainText('3PSM (ML, step .025, negative)');
  const a=await shown(page);
  for(const q of Object.keys(a))expect(rel(a[q],r[q]),`${id} ${q}: page ${a[q]} vs R ${r[q]}`).toBeLessThanOrEqual(tol(q));
  expect(a.mu).toBeLessThan(0);
 }
 // Mirror image of a pinned "greater" fit.
 const i=corpus.findIndex(c=>c.id==='dat.aloe2013::001'),c=corpus[i],p=pinned[i].methods.selection.values;
 await select.selectOption('greater');await enter(page,c.te,c.se);await run(page);
 const up=await shown(page);
 await expect(warning).toBeHidden();
 for(const q of Object.keys(up))expect(rel(up[q],p[q]),`pinned ${q}`).toBeLessThanOrEqual(tol(q));
 await enter(page,c.te.map(v=>-v),c.se);await select.selectOption('less');await run(page);
 const down=await shown(page);
 expect(down.mu).toBe(-up.mu);expect(down.ciLo).toBe(-up.ciHi);expect(down.ciHi).toBe(-up.ciLo);
 for(const q of ['se','tau2','delta','logLik'])expect(down[q]).toBe(up[q]);
 // Mis-directed: the mirrored data under "greater" is refused and the warning says why.
 await select.selectOption('greater');
 await expect(page.locator('#plus-body [data-plus-refusal="selection"]')).toContainText('empty-interval');
 await expect(warning).toBeVisible();
});
