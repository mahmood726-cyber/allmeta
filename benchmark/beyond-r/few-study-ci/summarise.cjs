// Merge part-*.json from head2head.cjs into results.json and results.md (tables of coverage / mean width, CI and PI).
const fs=require('fs'),path=require('path');
const parts=fs.readdirSync(__dirname).filter(f=>/^part-.*\.json$/.test(f)).map(f=>JSON.parse(fs.readFileSync(path.join(__dirname,f),'utf8')));
const extra=JSON.parse(fs.readFileSync(path.join(__dirname,'pi-extra.json'),'utf8')).rows;
const rows=parts.flatMap(p=>p.rows).sort((a,b)=>a.design.localeCompare(b.design)||a.k-b.k||a.I2-b.I2), design=parts[0].design;
rows.forEach(r=>{const e=extra.find(x=>x.design===r.design&&x.k===r.k&&x.I2===r.I2);if(e)Object.assign(r.pi,e.pi);});
const first=parts[0].rows[0];
fs.writeFileSync(path.join(__dirname,'results.json'),JSON.stringify({design:{...design,nSim:first.nSim,nCD:first.nCD,B:first.B,mcse95_cheap:+Math.sqrt(.95*.05/first.nSim).toFixed(4),mcse95_cd:+Math.sqrt(.95*.05/first.nCD).toFixed(4)},rows},null,1));
const L={reml_wald:'REML Wald',dl_wald:'DL Wald',reml_hksj:'REML+HKSJ',reml_hksj_floor:'REML+HKSJ floor',pm_hksj:'PM+HKSJ',dl_hksj:'DL+HKSJ',cd_edgington:'CD-Edgington'}, P={t_k1_reml_wald:'t(k-1) REML Wald (meta default; heterogeneity page)',hts_t_k2:'HTS t(k-2)',core_t_k1_hksj:'t(k-1) HKSJ (page)',z_wald:'z (metafor predict)',pcd_full:'PCD-full (Edgington)'};
let md='';
for(const kind of ['ci','pi']){const M=kind==='ci'?L:P;
  for(const design of ['equal','unequal']){
    md+=`\n### ${kind==='ci'?'Mean-effect 95% CI':'95% prediction interval for a new true effect'}, ${design} within-study variances\nCell = coverage / mean width. Nominal 0.95.\n\n| k | I2 | `+Object.values(M).join(' | ')+' |\n|---|---|'+Object.keys(M).map(()=>'---|').join('')+'\n';
    for(const r of rows.filter(r=>r.design===design&&(kind==='ci'||r.k>=3)))md+=`| ${r.k} | ${r.I2} | `+Object.keys(M).map(m=>{const t=r[kind][m];return t&&t.n?`${t.coverage.toFixed(3)} / ${t.meanWidth.toFixed(2)}`:'-';}).join(' | ')+' |\n';
  }}
fs.writeFileSync(path.join(__dirname,'results.md'),md); console.log(md.length,'chars');
