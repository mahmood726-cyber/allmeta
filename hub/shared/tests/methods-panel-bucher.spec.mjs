import {tableNumbers} from './methods-panel-batch2-support.mjs';
import {test,expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
const generic='A,0.2,0.10\nB,0.5,0.15\nC,-0.1,0.20\nD,0.4,0.12\nE,0.8,0.30\nF,0.3,0.18';
const effects='0.2,0.10,A\n0.5,0.15,B\n-0.1,0.20,C\n0.4,0.12,D\n0.8,0.30,E\n0.3,0.18,F';
const diag='A,80,40,20,160\nB,95,5,5,95\nC,60,30,40,170\nD,88,12,12,88\nE,70,50,30,150\nF,92,8,8,192\nG,55,45,45,155';
methodsContract({staleInputs:true,verify:p=>tableNumbers(p,["#body tr:nth-child(3) td:nth-child(2)", "#body tr:nth-child(3) td:nth-child(4)"]),slug:'bucher',invalidInput:'',data:'#treatA',run:'#btn-run',load:async p=>{await p.fill('#treatA','Treatment A');await p.fill('#treatB','Treatment B');await p.fill('#treatC','Control');await p.fill('#dAC','0.4');await p.fill('#seAC','0.1');await p.fill('#dBC','0.2');await p.fill('#seBC','0.15');await p.click('#btn-run');},method:'Bucher',value:'#body tr:nth-child(3) td:nth-child(2)',
changes:[{run:async p=>{await p.selectOption('#scale','raw');await p.click('#btn-run');await expect(p.locator('#alm-mp-results')).not.toContainText(/tau-squared|prediction/i);},method:'additive input scale',absent:'exponentiated'}]});

test('Bucher rejected import and Clear all invalidate methods; Compute and Undo restore them',async({page})=>{
 await page.goto('/bucher/');await page.click('#btn-run');
 await expect(page.locator('#alm-mp-results')).toBeVisible();
 const before=await page.evaluate(()=>window.__almMethodsPanel.current().text);
 await page.evaluate(()=>window.__almBucherRefuse('test rejection'));
 await expect(page.locator('#alm-mp-blocked')).toBeVisible();await expect(page.locator('#alm-mp-copy')).toHaveCount(0);
 await page.click('#btn-run');await expect.poll(()=>page.evaluate(()=>window.__almMethodsPanel.current()?.text)).toBe(before);
 await page.getByRole('button',{name:'Clear all',exact:true}).click();
 await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
 await expect(page.locator('#alm-mp-blocked')).toBeVisible();await expect(page.locator('#alm-mp-copy')).toHaveCount(0);
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.__almMethodsPanel.current()?.text)).toBe(before);
});
