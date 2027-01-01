import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
const effects='A,0.2,0.10\nB,0.5,0.15\nC,-0.1,0.20\nD,0.4,0.12\nE,0.8,0.30\nF,0.3,0.18';
const nested='A,0.2,0.10,a1\nA,0.3,0.15,a2\nB,-0.1,0.20,b1\nB,0.4,0.12,b2\nC,0.8,0.30,c1\nC,0.7,0.18,c2';
methodsContract({staleInputs:true,slug:"crossed-ma",data:'#f-data',run:'#btn-run',load:async p=>{await p.selectOption('#f-profile','no');await p.fill('#f-data','study,yi,vi\nA,0.2,0.01\nA,0.3,0.02\nB,-0.1,0.04\nB,0.1,0.03\nC,0.8,0.09\nC,0.7,0.03');await p.fill('#f-terms','study');await p.fill('#f-mods','');await p.click('#btn-run');},method:'restricted maximum likelihood',value:'#tbl-main tbody tr:first-child td:nth-child(2)',verify:p=>tableNumbers(p,['#tbl-main tbody tr:first-child td:nth-child(2)','#tbl-main tbody tr:first-child td:nth-child(6)']),
changes:[{run:async p=>{await p.selectOption('#f-method','ML');await p.selectOption('#f-test','t');await p.selectOption('#f-level','0.9');await p.click('#btn-run');},method:'maximum likelihood (ML)',absent:'REML'}]});
