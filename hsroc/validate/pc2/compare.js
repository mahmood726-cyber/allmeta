// Page engine (shared/dta-bivariate.js, ML) vs mada::reitsma (REML) and HSROC 2.1.9 posterior means. Usage: node compare.js
const fs=require('fs'),path=require('path'),vm=require('vm');
const ctx={console,Math,window:{}};ctx.global=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','..','..','shared','dta-bivariate.js'),'utf8'),ctx);
const A=ctx.AlmDTABivariate||ctx.window.AlmDTABivariate;
const csv=fs.readFileSync(path.join(__dirname,'..','..','tests','fixtures','hsroc-tiny.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(l=>{const c=l.split(',');return{tp:+c[1],fp:+c[2],fn:+c[3],tn:+c[4]};});
const au=JSON.parse(fs.readFileSync(path.join(__dirname,'auditc.json'),'utf8'));
const mada=JSON.parse(fs.readFileSync(path.join(__dirname,'mada_ref.json'),'utf8')),hs=JSON.parse(fs.readFileSync(path.join(__dirname,'hsroc_summary.json'),'utf8')).summary;
const ex=x=>1/(1+Math.exp(-x));let rows=[];
for(const [nm,d] of [['tiny',csv],['AuditC',au]]){
 const f=A.fit(d,{method:'ml'}),fr=A.fit(d,{method:'reml'});const se=ex(f.muLogitSe),sp=1-ex(f.muLogitFPR),ser=ex(fr.muLogitSe),spr=1-ex(fr.muLogitFPR);
 rows.push(`${nm} k=${d.length}`);
 rows.push(`  page ML    Se ${se.toFixed(4)} Sp ${sp.toFixed(4)}`);
 rows.push(`  page REML  Se ${ser.toFixed(4)} Sp ${spr.toFixed(4)}   mada REML Se ${mada[nm].sens.toFixed(4)} Sp ${mada[nm].spec.toFixed(4)}  (diff Se ${(ser-mada[nm].sens).toExponential(1)}, Sp ${(spr-mada[nm].spec).toExponential(1)})`);
 const H=hs[nm];rows.push(`  HSROC mean Se ${H['S overall'].est.toFixed(4)} [${H['S overall'].lo.toFixed(3)},${H['S overall'].hi.toFixed(3)}] Sp ${H['C overall'].est.toFixed(4)} [${H['C overall'].lo.toFixed(3)},${H['C overall'].hi.toFixed(3)}]`);
 const inSe=se>=H['S overall'].lo&&se<=H['S overall'].hi,inSp=sp>=H['C overall'].lo&&sp<=H['C overall'].hi;
 rows.push(`  page ML inside HSROC 95% CrI: Se ${inSe}, Sp ${inSp}; |page ML - HSROC mean| Se ${Math.abs(se-H['S overall'].est).toFixed(4)} Sp ${Math.abs(sp-H['C overall'].est).toFixed(4)}`);
}
console.log(rows.join('\n'));
