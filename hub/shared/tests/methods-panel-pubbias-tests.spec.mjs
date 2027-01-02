import {tableNumbers} from './methods-panel-batch2-support.mjs';
import {expect} from '@playwright/test';
import {methodsContract} from './methods-panel-contract.mjs';
const generic='A,0.2,0.10\nB,0.5,0.15\nC,-0.1,0.20\nD,0.4,0.12\nE,0.8,0.30\nF,0.3,0.18';
const effects='0.2,0.10,A\n0.5,0.15,B\n-0.1,0.20,C\n0.4,0.12,D\n0.8,0.30,E\n0.3,0.18,F';
const diag='A,80,40,20,160\nB,95,5,5,95\nC,60,30,40,170\nD,88,12,12,88\nE,70,50,30,150\nF,92,8,8,192\nG,55,45,45,155';
methodsContract({staleInputs:true,verify:p=>tableNumbers(p,["#body tr:first-child td:nth-child(2)", "#body tr:first-child td:nth-child(3)"]),slug:'pubbias-tests',data:'#src',run:'#btn-run',load:async p=>{await p.fill('#src',effects);await p.click('#btn-run');},method:'Egger',value:'#body tr:first-child td:nth-child(2)',
changes:[{run:async p=>{await p.selectOption('#format','binary');await p.fill('#src','20,100,10,100,A\n35,120,20,120,B\n10,90,12,95,C\n40,150,22,155,D\n15,80,10,85,E\n25,110,18,115,F');await p.click('#btn-run');},method:'Peters'}]});
