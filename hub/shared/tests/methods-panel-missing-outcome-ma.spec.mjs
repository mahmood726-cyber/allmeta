import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
const effects='A,0.2,0.10\nB,0.5,0.15\nC,-0.1,0.20\nD,0.4,0.12\nE,0.8,0.30\nF,0.3,0.18';
const nested='A,0.2,0.10,a1\nA,0.3,0.15,a2\nB,-0.1,0.20,b1\nB,0.4,0.12,b2\nC,0.8,0.30,c1\nC,0.7,0.18,c2';
methodsContract({staleInputs:true,slug:"missing-outcome-ma",data:'#f-data',run:'#btn-run',load:async p=>{await p.fill('#f-data','study,ee,ne,me,ec,nc,mc\nA,10,100,5,20,100,8\nB,20,120,10,25,120,5\nC,15,90,8,30,90,10');await p.click('#btn-run');},method:'REML',value:'#tbl-main tbody tr:first-child td:nth-child(2)',extract:v=>v.split(' ')[0],verify:async p=>{await tableNumbers(p,['#tbl-main tbody tr:first-child td:nth-child(2)']);if(await p.locator('#tbl-main tbody tr:nth-child(2)').count())await tableNumbers(p,['#tbl-main tbody tr:nth-child(2) td:nth-child(2)']);},
changes:[{run:async p=>{await p.selectOption('#f-tau','DL');await p.check('#f-hk');await p.selectOption('#f-method','0');await p.click('#btn-run');},method:'unfloored Hartung-Knapp',absent:/REML|assumed missingness odds ratios/},
{run:async p=>{await p.fill('#f-data','study,ee,ne,me,ec,nc,mc\nA,10,100,5,20,100,8');await p.click('#btn-run');await expect(p.locator('#alm-mp-results')).not.toContainText(/tau-squared|I-squared|prediction/);},method:'common-effect',absent:/DL|Hartung|between-study variance/}]});
