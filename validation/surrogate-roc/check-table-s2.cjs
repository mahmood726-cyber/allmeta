// Usage: node check-table-s2.cjs table_s2.csv   (columns: surrogate effect, OS significant 0/1; pass names with --y and --d)
// Reproduces the headline numbers of Zhu 2026 (doi 10.1186/s12874-026-02846-9) from the paper's Table S2 once that data is in hand.
// The table is not kept in this repository: the paper is CC BY-NC-ND 4.0. It is in the paper's supplement (12874_2026_2846_MOESM1_ESM.pdf, Table S2).
const fs=require('fs'),m=require('../../shared/surrogate-roc.js');
const args=process.argv.slice(2),f=args[0],col=(n,def)=>{const i=args.indexOf(n);return i>=0?args[i+1]:def;};
const yn=col('--y','y'),dn=col('--d','d'),neg=args.includes('--negate');
const rows=fs.readFileSync(f,'utf8').trim().split(/\r?\n/).map(l=>l.split(','));const h=rows.shift(),yi=h.indexOf(yn),di=h.indexOf(dn);
if(yi<0||di<0){console.error('columns not found; header is',h.join('|'));process.exit(1);}
const y=rows.map(r=>r[yi]===''||r[yi]===undefined?null:(neg?-1:1)*+r[yi]),d=rows.map(r=>r[di]===''?null:+r[di]);
const r=m.rocAuc(y,d,{cutoffRule:'midpoint'});console.log('n',r.n,'AUC',r.auc.toFixed(3),'CI',r.lo.toFixed(3),r.hi.toFixed(3),'STE',r.ste,'Se',r.sensitivity.toFixed(3),'Sp',r.specificity.toFixed(3));
console.log('split',m.splitValidation(y,d,{R:1000,cutoffRule:'midpoint'}));
