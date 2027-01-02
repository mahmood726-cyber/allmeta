import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
methodsContract({slug:'rate-glmm',data:'#f-data',run:'#btn-run',load:async p=>{await p.selectOption('#f-example','hart');},method:'maximum likelihood',value:'#tbl-main tbody tr:first-child td:nth-child(2)',extract:s=>s.split(' (')[0],changes:[{run:async p=>{await p.selectOption('#f-model','CM.EL');await expect(p.locator('#alm-mp-blocked')).toBeVisible();await p.click('#btn-run');},method:'conditional binomial model',absent:'unconditional Poisson'}]});
