import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
const effects='A,0.2,0.10\nB,0.5,0.15\nC,-0.1,0.20\nD,0.4,0.12\nE,0.8,0.30\nF,0.3,0.18';
const nested='A,0.2,0.10,a1\nA,0.3,0.15,a2\nB,-0.1,0.20,b1\nB,0.4,0.12,b2\nC,0.8,0.30,c1\nC,0.7,0.18,c2';
methodsContract({staleInputs:true,slug:"bayesian-ma",data:'#f-data',load:async p=>{await p.fill('#f-data',effects);},method:'Paule-Mandel',value:'#stats-wrap .stat:nth-child(4) .v',verify:p=>tableNumbers(p,['#stats-wrap .stat:nth-child(4) .v','#stats-wrap .stat:nth-child(5) .v']),
changes:[{run:async p=>{await p.selectOption('#f-tau-method','manual');await p.fill('#f-tau2-manual','0.2');},method:'supplied between-study variance',absent:'Paule-Mandel'},
{run:async p=>{await p.selectOption('#f-tau-method','0');await expect(p.locator('#alm-mp-results')).not.toContainText(/tau-squared|prediction/i);},method:'common-effect',absent:/tau-squared|between-study variance|Paule-Mandel/}]});
