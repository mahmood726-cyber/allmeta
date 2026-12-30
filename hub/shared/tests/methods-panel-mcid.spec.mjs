import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
const ids=['d-sd','d-sem','a-somewhat','a-none','ni-hist','ni-frac'];
methodsContract({slug:'mcid',data:'#d-sd',run:'#btn-run',staleInputs:true,invalidInput:'-1',
  empty:async p=>{for(const id of ids)await p.fill('#'+id,'');},
  load:async p=>{for(const [i,id] of ids.entries())await p.fill('#'+id,['12','5','6.5','0.5','8','0.5'][i]);await p.click('#btn-run');},method:'Thresholds were calculated',
  value:'#tbody tr:first-child td:nth-child(2)',verify:async p=>{for(let i=1;i<=await p.locator('#tbody tr').count();i++)await tableNumbers(p,[`#tbody tr:nth-child(${i}) td:nth-child(2)`]);await expect(p.locator('#alm-mp-missing')).toHaveCount(0);},
  changes:[{run:async p=>{for(const id of ids)await p.fill('#'+id,'');await p.fill('#d-sd','0.000012345');await p.click('#btn-run');},method:'0.5·SD',absent:/SEM|Juniper|NI margin/}]});
