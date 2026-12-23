// pc2 cross-check: node validation/b9-stop-screening/pc2_stop_compare.cjs <r_stop.json> (after Rscript pc2_stop_check.R)
const SS=require('../../shared/stop-screening.js');
const C=JSON.parse(require('fs').readFileSync(process.argv[2]||'r_stop.json','utf8'));let same=0,maxdp=0;
for(const c of C){const t=SS.firstStop(c.labels,{N:c.N,step:10,minScreened:100,window:c.w,target:c.target,confidence:c.conf});
 const pn=t?t.n:null, rn=c.R.n; const ok=pn===rn; if(ok)same++; if(t&&rn!==null) maxdp=Math.max(maxdp,Math.abs(t.p-c.R.p));
 console.log(c.id,'N',c.N,'T',c.target,'conf',c.conf,'w',c.w,'R stop',rn,'page stop',pn,ok?'OK':'DIFF',t&&rn!==null?('p diff '+Math.abs(t.p-c.R.p).toExponential(2)):'')}
console.log('same',same,'/20 max|dp|',maxdp);
