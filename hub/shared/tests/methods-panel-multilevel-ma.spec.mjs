import {test,expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
const effects='A,0.2,0.10\nB,0.5,0.15\nC,-0.1,0.20\nD,0.4,0.12\nE,0.8,0.30\nF,0.3,0.18';
const nested='A,0.2,0.10,a1\nA,0.3,0.15,a2\nB,-0.1,0.20,b1\nB,0.4,0.12,b2\nC,0.8,0.30,c1\nC,0.7,0.18,c2';
methodsContract({staleInputs:true,slug:"multilevel-ma",data:'#src',run:'#btn-run',load:async p=>{await p.fill('#src',nested);await p.click('#btn-run');},method:'restricted maximum likelihood',value:'#body .pooled-row td:nth-child(2)',extract:v=>v.split(' ')[0],verify:p=>tableNumbers(p,['#body .pooled-row td:nth-child(2)']),
changes:[{run:async p=>{await p.fill('#src','A,0.2,0.1\nB,0.3,0.15\nC,-0.1,0.2\nD,0.4,0.12');await p.click('#btn-run');},method:'Only the total variance was identified'},
{run:async p=>{await p.fill('#src','A,0.2,0.1\nA,0.3,0.15\nA,-0.1,0.2\nA,0.4,0.12');await p.click('#btn-run');},method:'between-study component was fixed at zero'}]});

test('multilevel rejected upload invalidates reporting even when the input box is unchanged',async({page,context})=>{
  await context.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
  await page.goto('/multilevel-ma/');
  await page.fill('#src',nested);await page.click('#btn-run');
  await expect(page.locator('#alm-mp-results')).toBeVisible();
  await page.evaluate(()=>window.__almLoad([{study:'A\nB',effect:'0.2',SE:'0.1'}]));
  await expect(page.locator('#src')).toHaveValue(nested);
  await expect(page.locator('#alm-mp-blocked')).toBeVisible();
  await expect(page.locator('#alm-mp-copy')).toHaveCount(0);
});
