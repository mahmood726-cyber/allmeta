import {tableNumbers} from './methods-panel-batch2-support.mjs';
import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
const generic='A,0.2,0.10\nB,0.5,0.15\nC,-0.1,0.20\nD,0.4,0.12\nE,0.8,0.30\nF,0.3,0.18';
const effects='0.2,0.10,A\n0.5,0.15,B\n-0.1,0.20,C\n0.4,0.12,D\n0.8,0.30,E\n0.3,0.18,F';
const diag='A,80,40,20,160\nB,95,5,5,95\nC,60,30,40,170\nD,88,12,12,88\nE,70,50,30,150\nF,92,8,8,192\nG,55,45,45,155';
methodsContract({staleInputs:true,verify:p=>tableNumbers(p,["#stats-wrap .stat:nth-child(2) .v", "#stats-wrap .stat:nth-child(3) .v"]),slug:'dta-sroc',data:'#f-data',run:'#btn-run',load:async p=>{await p.fill('#f-data',diag);await p.click('#btn-run');},method:'restricted maximum likelihood',value:'#stats-wrap .stat:nth-child(2) .v',extract:s=>s.split(' [')[0],
changes:[{run:async p=>{await p.selectOption('#f-method','ml');},method:'maximum likelihood (ML)',absent:'restricted'},
{run:async p=>{await p.selectOption('#f-method','fixed');await expect(p.locator('#alm-mp-results')).not.toContainText(/tau-squared|prediction|I-squared/i);},method:'common-effect',absent:/random-effects|REML|tau-squared/}]});
