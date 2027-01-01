import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
const effects='A,0.2,0.10\nB,0.5,0.15\nC,-0.1,0.20\nD,0.4,0.12\nE,0.8,0.30\nF,0.3,0.18';
const nested='A,0.2,0.10,a1\nA,0.3,0.15,a2\nB,-0.1,0.20,b1\nB,0.4,0.12,b2\nC,0.8,0.30,c1\nC,0.7,0.18,c2';
methodsContract({staleInputs:true,slug:"prediction-interval-ma",data:'#f-data',run:'#btn-run',load:async p=>{await p.selectOption('#f-method','HTS');await p.uncheck('#f-also-boot');await p.fill('#f-data','study,y,se\n'+effects);await p.click('#btn-run');},method:'DerSimonian-Laird',value:'#tbl-methods tbody tr:has-text("(shown)") td:last-child',verify:p=>tableNumbers(p,['#tbl-methods tbody tr:has-text("(shown)") td:nth-child(2)','#tbl-methods tbody tr:has-text("(shown)") td:nth-child(5)','#tbl-methods tbody tr:has-text("(shown)") td:last-child']),
changes:[{run:async p=>{await p.selectOption('#f-method','HK');await p.click('#btn-run');},method:'restricted maximum likelihood',absent:'DerSimonian'},
{run:async p=>{await p.selectOption('#f-method','PL');await p.check('#f-exp');await p.selectOption('#f-level','0.9');await p.click('#btn-run');await expect(p.locator('#alm-mp-results')).not.toContainText('prediction interval');},method:'profile likelihood',absent:/Hartung|restricted maximum|t distribution/}]});
