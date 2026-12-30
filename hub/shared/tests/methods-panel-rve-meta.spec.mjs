import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
import {tableNumbers} from './methods-panel-batch2-support.mjs';
const effects='A,0.2,0.10\nB,0.5,0.15\nC,-0.1,0.20\nD,0.4,0.12\nE,0.8,0.30\nF,0.3,0.18';
const nested='A,0.2,0.10,a1\nA,0.3,0.15,a2\nB,-0.1,0.20,b1\nB,0.4,0.12,b2\nC,0.8,0.30,c1\nC,0.7,0.18,c2';
methodsContract({staleInputs:true,slug:"rve-meta",data:'#src',run:'#btn-run',load:async p=>{await p.fill('#src','cluster,yi,vi\nA,0.2,0.01\nA,0.3,0.02\nB,-0.1,0.04\nB,0.1,0.03\nC,0.8,0.09\nC,0.7,0.03\nD,0.4,0.02\nD,0.6,0.02\nE,0.5,0.04\nE,0.7,0.05');await p.click('#btn-run');},method:'correlated-effects (CORR)',value:'#coef-body tr:first-child td:first-of-type',verify:p=>tableNumbers(p,['#coef-body tr:first-child td:first-of-type','#coef-body tr:first-child td:nth-of-type(5)']),
changes:[{run:async p=>{await p.selectOption('#f-model','HIER');await p.click('#btn-run');},method:'hierarchical-effects (HIER)',absent:/CORR|working correlation/}]});
