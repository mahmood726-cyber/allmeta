import {test,expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
const data='0.2,0.10,A\n0.5,0.15,B\n-0.1,0.20,C\n0.4,0.12,D\n0.8,0.30,E';
methodsContract({slug:'limit-ma',data:'#src',run:'#btn-run',staleInputs:true,
  load:async p=>{await p.fill('#src',data);await p.click('#btn-run');},method:'Rücker beta0',
  value:'#body tr:last-child td:nth-child(2)',verify:async p=>{
    await tableNumbers(p,['#body tr:last-child td:nth-child(2)','#body tr:last-child td:nth-child(4)']);
    await p.click('#loo-run');
    await expect.poll(()=>p.evaluate(()=>!!_almLastLimit()?.leave_one_out)).toBe(true);
    const loo=await p.evaluate(()=>JSON.stringify(_almLastLimit().leave_one_out));
    const text=await p.evaluate(()=>__almMethodsPanel.current().text);
    await p.evaluate(()=>{const s=__almLimitValidationSnapshot();__almLimitValidationRun('');__almLimitValidationRestore(s);});
    await expect.poll(()=>p.evaluate(()=>__almMethodsPanel.current()?.text)).toBe(text);
    expect(await p.evaluate(()=>JSON.stringify(_almLastLimit().leave_one_out))).toBe(loo);
  },
  changes:[{run:async p=>{await p.fill('#src','0.0002,0.0001,A\n0.0005,0.00015,B\n-0.0001,0.0002,C\n0.0004,0.00012,D');await p.click('#btn-run');},method:'DerSimonian-Laird'}]});

for(const width of [1280,390])test('limit-ma rejected upload blocks text at '+width+'px',async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto('/limit-ma/');await page.fill('#src',data);await page.click('#btn-run');
  await expect(page.locator('#alm-mp-results')).toBeVisible();
  await page.evaluate(()=>__almLimitLoad([{yi:'not a number',sei:0.1,study:'A'}]));
  await expect(page.locator('#src')).toHaveValue(data);
  await expect(page.locator('#alm-mp-blocked')).toBeVisible();await expect(page.locator('#alm-mp-copy')).toHaveCount(0);
  await page.click('#btn-run');await expect(page.locator('#alm-mp-results')).toBeVisible();
});
