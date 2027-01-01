import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
methodsContract({slug:'heterogeneity',data:'#f-data',run:'#btn-run',load:async p=>{await p.locator('#btn-example').click();},method:'Paule-Mandel',value:'#stats-wrap .stat:has-text("RE pooled (modified HK") .v',extract:s=>s.split(' [')[0],changes:[{run:async p=>{await p.selectOption('#f-tau2','reml');},method:'restricted maximum likelihood',absent:'Paule-Mandel'},{run:async p=>{await p.selectOption('#f-tau2','dl');},method:'Paule-Mandel',absent:'by the DerSimonian'}]});

