const m=require('../../shared/nma-design-influence.js');
const data=JSON.parse(require('fs').readFileSync(process.env.NMA_DESIGN_DATA||'/mnt/project-files/nma-design-influence/sasaki2026-table1-data.json','utf8')).data;
const t=Date.now();const r=m.nmaDesignInfluence(data,{ref:'Placebo',B:+process.argv[2]||0,seed:7});
console.log('tau',r.tau.toFixed(4),'I2',r.i2.toFixed(3),'dropped',r.droppedStudies,'secs',(Date.now()-t)/1000);
for(const d of r.designs){if(d.skipped){console.log(d.design,d.skipped);continue}console.log(d.design.padEnd(18),'psi',d.psi.toFixed(2),'MD',d.mdffits.toFixed(2),'W',d.W.toFixed(3),'p',d.pWald.toFixed(3),'phi',d.phi.toFixed(2),'xi',d.xi.toFixed(2),d.O?'O '+STAT(d.O):'')}
function STAT(o){return Object.entries(o).map(([k,v])=>k+':'+v.toFixed(3)).join(' ')}
