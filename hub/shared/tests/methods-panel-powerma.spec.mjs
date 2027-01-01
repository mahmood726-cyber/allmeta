import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
methodsContract({slug:'powerma',data:'#alpha',run:'#btn-run',staleInputs:true,invalidInput:'0',
  load:async p=>{await p.fill('#alpha','0.05');await p.click('#btn-run');},method:'arcsine (Cohen h)',
  value:'#tbl-body tr:first-child td:nth-child(3)',verify:async p=>{
    await tableNumbers(p,['#tbl-body tr:first-child td:nth-child(3)']);
    if((await p.locator('#tbl-body tr:last-child td:nth-child(3)').textContent()).trim()!=='—')await tableNumbers(p,['#tbl-body tr:last-child td:nth-child(3)']);
    await expect(p.locator('#alm-mp-missing')).toHaveCount(0);
    await expect(p.locator('#alm-mp-methods')).not.toContainText('NaN');
  },
  changes:[{run:async p=>{await p.selectOption('#binary-method','pooled');await p.click('#btn-run');},method:'pooled-variance binary',absent:'arcsine'},
    {run:async p=>{await p.selectOption('#outcome','continuous');await p.click('#btn-run');},method:'standardised mean difference',absent:/arcsine|pooled-variance binary/},
    {run:async p=>{await p.fill('#d2','');await p.click('#btn-run');},method:'standardised mean difference',absent:/diversity|information size|NaN/i}]});
