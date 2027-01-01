import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
methodsContract({slug:'cumulative-subgroup',data:'#f-data',load:async p=>{await p.locator('#btn-example').click();},method:'Paule-Mandel',value:'#stats-wrap .stat:has-text("Overall pooled") .v',extract:s=>s.split(' [')[0],changes:[{run:async p=>{await p.selectOption('#f-view','subgroup');},method:'Wald-type'}]});
