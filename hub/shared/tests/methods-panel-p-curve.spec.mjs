import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
methodsContract({slug:'p-curve',data:'#src',run:'#btn-run',staleInputs:true,
  load:async p=>{await p.fill('#src','0.001\n0.008\n0.013\n0.024\n0.035\n0.043');await p.click('#btn-run');},method:'Fisher combination',
  value:'[data-q="fisher_chisq"]',extract:v=>v.match(/= ([\d.]+)/)[1],
  verify:async p=>{
    await expect(p.locator('#alm-mp-results')).toContainText((await p.locator('[data-q="fisher_chisq"]').textContent()).split('= ')[1]);
    await tableNumbers(p,['[data-q="fisher_p"]']);
    for(const key of ['skew_full_z','skew_full_p','skew_half_z','skew_half_p','flat_full_z','flat_full_p','flat_half_z','flat_half_p'])
      if(await p.locator('[data-q="'+key+'"]').count())await tableNumbers(p,['[data-q="'+key+'"]']);
    const pu=['pu_est','pu_ci_lb','pu_ci_ub'];
    if((await Promise.all(pu.map(k=>p.locator('[data-q="'+k+'"]').textContent()))).every(t=>t.trim()!=='—'))
      await tableNumbers(p,pu.map(k=>'[data-q="'+k+'"]'));
  },
  changes:[{run:async p=>{await p.selectOption('#test','t');await p.fill('#df','20');await p.click('#btn-run');},method:'non-central t, df=20'},
    {run:async p=>{await p.fill('#src','0.03\n0.04\n0.045');await p.click('#btn-run');},method:'Fisher combination',absent:/Half-curve/}]});
