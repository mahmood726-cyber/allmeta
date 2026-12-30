import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
methodsContract({slug:'quantile-ma',data:'#f-data',run:'#btn-run',load:async p=>{await p.locator('#btn-example').click();},method:'DerSimonian-Laird',value:'#result table tr:nth-child(2) td:nth-child(2)' });
