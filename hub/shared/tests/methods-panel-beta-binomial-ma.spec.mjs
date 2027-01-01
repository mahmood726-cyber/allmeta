import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
const effects='A,0.2,0.10\nB,0.5,0.15\nC,-0.1,0.20\nD,0.4,0.12\nE,0.8,0.30\nF,0.3,0.18';
const nested='A,0.2,0.10,a1\nA,0.3,0.15,a2\nB,-0.1,0.20,b1\nB,0.4,0.12,b2\nC,0.8,0.30,c1\nC,0.7,0.18,c2';
methodsContract({staleInputs:true,slug:"beta-binomial-ma",data:'#src',run:'#btn-run',load:async p=>{await p.click('#btn-example-dz');},method:'profile likelihood',value:'#results tbody tr:nth-child(2) td:nth-child(2)',verify:p=>tableNumbers(p,['#results tbody tr:nth-child(2) td:nth-child(2)','#results tbody tr:nth-child(2) td:nth-child(3)']),
changes:[{run:async p=>{await p.fill('#src','A,10,100,20,100\nB,10,100,20,100\nC,10,100,20,100');await p.click('#btn-run');await expect(p.locator('#alm-mp-results')).toContainText('0 (boundary)');},method:'maximum likelihood',absent:/tau-squared|REML|Paule-Mandel/}]});
