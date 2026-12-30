import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
const data='8,100,18,100,A\n5,90,14,95,B\n11,120,21,118,C';
methodsContract({slug:'fragility',data:'#data',run:'#btn-run',staleInputs:true,
  load:async p=>{await p.fill('#data',data);await p.click('#btn-run');},method:'DerSimonian-Laird',
  value:'#tbody tr:nth-child(2) td code:first-child',verify:p=>tableNumbers(p,['#tbody tr:nth-child(2) td']),
  changes:[{run:async p=>{await p.selectOption('#measure','RD');await p.click('#btn-run');},method:'Study RD effects',absent:'Study OR effects'},
    {run:async p=>{await p.fill('#data','10,100,11,100,A\n12,100,13,100,B');await p.click('#btn-run');},method:'achieve statistical significance'}]});
