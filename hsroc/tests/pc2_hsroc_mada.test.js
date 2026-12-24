"use strict";
// Offline check against references produced on pc2 (validate/pc2): the page's REML fit equals mada::reitsma defaults to
// 1e-9, and its ML pooled Se/Sp lie inside HSROC 2.1.9's 95% credible intervals. A planted shift must be caught.
// Run: node hsroc/tests/pc2_hsroc_mada.test.js
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const dir=path.join(__dirname,'..','validate','pc2');
const ctx={console,Math,window:{}};ctx.global=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','..','shared','dta-bivariate.js'),'utf8'),ctx);const A=ctx.AlmDTABivariate||ctx.window.AlmDTABivariate;
const tiny=fs.readFileSync(path.join(__dirname,'fixtures','hsroc-tiny.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(l=>{const c=l.split(',');return{tp:+c[1],fp:+c[2],fn:+c[3],tn:+c[4]};});
const au=JSON.parse(fs.readFileSync(path.join(dir,'auditc.json'),'utf8'));
const mada=JSON.parse(fs.readFileSync(path.join(dir,'mada_ref.json'),'utf8')),hs=JSON.parse(fs.readFileSync(path.join(dir,'hsroc_summary.json'),'utf8')).summary;
const ex=x=>1/(1+Math.exp(-x));
function check(shift){const bad=[];for(const [nm,d] of [['tiny',tiny],['AuditC',au]]){
 const r=A.fit(d,{method:'reml'}),m=A.fit(d,{method:'ml'});const se=ex(r.muLogitSe+shift),sp=1-ex(r.muLogitFPR);
 if(!(Math.abs(se-mada[nm].sens)<1e-9))bad.push(nm+' REML Se vs mada');if(!(Math.abs(sp-mada[nm].spec)<1e-9))bad.push(nm+' REML Sp vs mada');
 const H=hs[nm],mse=ex(m.muLogitSe+shift),msp=1-ex(m.muLogitFPR);
 if(!(mse>=H['S overall'].lo&&mse<=H['S overall'].hi))bad.push(nm+' ML Se outside HSROC CrI');if(!(msp>=H['C overall'].lo&&msp<=H['C overall'].hi))bad.push(nm+' ML Sp outside HSROC CrI');}
 return bad;}
assert.deepStrictEqual(check(0),[],'page must match mada and sit inside HSROC CrIs');
assert.ok(check(0.2).length>0,'planted 0.2 logit shift must be caught');
console.log('PASS hsroc page vs mada (REML, 1e-9) and HSROC 2.1.9 CrIs (ML); planted shift caught');
