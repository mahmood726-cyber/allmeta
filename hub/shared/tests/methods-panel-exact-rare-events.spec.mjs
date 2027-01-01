import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
const data='study,x,n,y,m\nA,2,120,4,120\nB,3,120,6,120\nC,1,120,3,120';
methodsContract({slug:'exact-rare-events',data:'#f-data',run:'#btn-run',staleInputs:true,
  load:async p=>{await p.fill('#f-data',data);await p.click('#btn-run');},method:'confidence distributions',
  value:'#tbl-converged tbody tr:first-child td:nth-child(2)',verify:async p=>{
    const table=await p.locator('#tbl-converged').count()?'#tbl-converged':'#tbl-combined';
    await tableNumbers(p,[table+' tbody tr:first-child td:nth-child(2)',table+' tbody tr:first-child td:nth-child(3)']);
  },
  changes:[{run:async p=>{await p.selectOption('#f-level','0.9');await p.uncheck('#f-exp');await p.click('#btn-run');},method:'Common-effect',absent:/tau-squared|DerSimonian|Wald/},
    // Existing illustrative tolerance-regression case, also used by gmsr-exact-rare-limit-tolerance.test.mjs.
    {run:async p=>{await p.fill('#f-data','study,x,n,y,m\nA,0,2000,30,2000\nB,1,3000,60,3000\nC,0,1500,25,1500');await p.check('#f-exp');await p.click('#btn-run');},method:'full-precision solution',absent:/tau-squared|DerSimonian|Wald/}]});
