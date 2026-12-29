import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
methodsContract({slug:'multiplicative-ma',data:'#data',run:'#btn-run',load:async p=>{await p.locator('#btn-example').click();},method:'Paule-Mandel',value:'#out tr.primary code',changes:[{run:async p=>{await p.locator('#re-options').evaluate(e=>e.open=true);await p.selectOption('#tau2method','REML');},method:'restricted maximum likelihood',absent:'Paule-Mandel'},{run:async p=>{await p.selectOption('#retest','t');},method:'unadjusted model standard error',absent:'Hartung-Knapp'}]});
