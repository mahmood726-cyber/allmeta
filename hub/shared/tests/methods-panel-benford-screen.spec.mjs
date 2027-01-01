import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
methodsContract({slug:'benford-screen',data:'#f-data',run:'#btn-run',staleInputs:true,
  load:async p=>{await p.click('#btn-example');},method:'Benford probabilities',
  value:'#result .stats .stat:nth-child(2) .v',verify:async p=>{await tableNumbers(p,['#result .stats .stat:nth-child(2) .v','#result .stats .stat:nth-child(4) .v','#result .stats .stat:nth-child(5) .v']);await expect(p.locator('#alm-mp-missing')).toHaveCount(0);},
  changes:[{run:async p=>{await p.fill('#f-data','12\n23\n34\n45\n56');},method:'goodness-of-fit',absent:/Egger|DerSimonian/}]});
