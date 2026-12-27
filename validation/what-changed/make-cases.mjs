// Cases for the R check: two versions of a dataset each. node make-cases.mjs > cases.R
import {createRequire} from 'node:module'; const require=createRequire(import.meta.url);
import {CASES} from './cases.mjs';
const A=require('../../shared/analyse-my-data.js'); const out=['suppressPackageStartupMessages(library(metafor))','cases <- list()'];
for(const c of CASES){const e=t=>{const p=A.parseTable(t),d=A.detect(p),fx=A.toEffects(p,d,{measure:c.measure});return {p,d,fx};};
  const v=a=>'c('+a.join(', ')+')', q=a=>'c('+a.map(x=>JSON.stringify(x)).join(', ')+')';
  const part=t=>{const {p,d,fx}=e(t),m=d.mapping,col=r=>v(p.rows.map(x=>Number(x[m[r]])));
    const lab=q(p.rows.map(x=>x[m.label]));
    const data=d.type==='binary'?`escalc(measure="${fx.measure}", ai=${col('ev1')}, n1i=${col('n1')}, ci=${col('ev0')}, n2i=${col('n0')})`:d.type==='continuous'?`escalc(measure="${fx.measure}", m1i=${col('m1')}, sd1i=${col('sd1')}, n1i=${col('n1')}, m2i=${col('m0')}, sd2i=${col('sd0')}, n2i=${col('n0')})`:d.type==='correlation'?`escalc(measure="ZCOR", ri=${col('r')}, ni=${col('n')})`:`data.frame(yi=${v(fx.studies.map(s=>s.yi))}, vi=${v(fx.studies.map(s=>s.vi))})`;
    return `data.frame(lab=${lab}, ${data})`;};
  out.push(`cases[["${c.name}"]] <- list(old=${part(c.old)}, new=${part(c.now)})`);}
console.log(out.join('\n'));
