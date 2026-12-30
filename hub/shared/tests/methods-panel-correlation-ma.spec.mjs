import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
methodsContract({slug:'correlation-ma',data:'#f-data',load:async p=>{await p.locator('[data-tool="example"]').click();},method:'restricted maximum likelihood',value:'#res-body .pooled-row td:nth-child(2)',changes:[{run:async p=>{await p.selectOption('#f-method','DL');},method:'DerSimonian-Laird',absent:'restricted maximum likelihood'},{run:async p=>{await p.locator('[name="alm-plus-test"][value="adhoc"]').check();},method:'modified Hartung-Knapp'}]});
