import {test,expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
// Illustrative counts; all reporting numbers come from the actual page fit.
const data='8,100,18,100,A\n5,90,14,95,B\n11,120,21,118,C';
methodsContract({slug:'mh-peto',data:'#src',run:'#btn-run',staleInputs:true,
  load:async p=>{await p.fill('#src',data);await p.click('#btn-run');},method:'common-effect Mantel-Haenszel',
  value:'#pooled-body tr:first-child td:nth-child(2)',
  verify:async p=>{
    await tableNumbers(p,['#pooled-body tr:first-child td:nth-child(2)','#pooled-body tr:first-child td:nth-child(3)']);
    await expect(p.locator('#alm-mp-methods')).not.toContainText(/tau-squared|between-study variance|DerSimonian/);
    if(await p.inputValue('#measure')==='OR')await tableNumbers(p,['#pooled-body tr:nth-child(2) td:nth-child(2)','#pooled-body tr:nth-child(2) td:nth-child(3)']);
    const text=await p.evaluate(()=>__almMethodsPanel.current().text);
    await p.evaluate(()=>{const r=_almLastMhPeto();AlmPageMethods.begin();__mhValidation.restoreResult(r);});
    await expect.poll(()=>p.evaluate(()=>__almMethodsPanel.current()?.text)).toBe(text);
  },
  changes:[{run:async p=>{await p.selectOption('#measure','RD');await p.click('#btn-run');},method:'Mantel-Haenszel RD',absent:'Peto odds ratio'},
    {run:async p=>{await p.selectOption('#measure','RR');await p.click('#btn-run');},method:'Mantel-Haenszel RR',absent:'Peto odds ratio'}]});

for(const width of [1280,390])test('mh-peto rejected upload blocks text at '+width+'px',async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto('/mh-peto/');await page.fill('#src',data);await page.click('#btn-run');
  await expect(page.locator('#alm-mp-results')).toBeVisible();
  await page.evaluate(()=>__almLoad([{e1:1,n1:50,e2:3,n2:50,study:'A\nB'}]));
  await expect(page.locator('#src')).toHaveValue(data);
  await expect(page.locator('#alm-mp-blocked')).toBeVisible();await expect(page.locator('#alm-mp-copy')).toHaveCount(0);
  await page.click('#btn-run');await expect(page.locator('#alm-mp-results')).toBeVisible();
});
