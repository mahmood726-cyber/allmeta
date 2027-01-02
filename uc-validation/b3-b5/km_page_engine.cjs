// Runs the page's own Guyot engine (shared/km-guyot-v1.js) on the fixture curve and writes the pseudo-IPD CSVs.
const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..','..');
require(path.join(root,'shared','km-guyot-v1.js'));
const G=globalThis.AlmKmGuyot;
const F=JSON.parse(fs.readFileSync(path.join(root,'km-reconstructor','tests','fixtures','b5-two-arm.json'),'utf8')).pairs[0];
const parse=t=>t.trim().split('\n').map(l=>l.split(',').map(Number));
for(const [i,a] of [[1,F.arm1],[2,F.arm2]]){
  const pts=parse(a.curve_txt).map(r=>({t:r[0],s:r[1]}));
  const risk=parse(a.risk_txt).map(r=>({t:r[0],n:r[1]}));
  const ipd=G.reconstruct(pts,risk,NaN,a.maxy);
  const rows=ipd.ipd;
  if(!rows){console.error(Object.keys(ipd));process.exit(1);}
  fs.writeFileSync(path.join(__dirname,`ipd_arm${i}_page.csv`),'time,status\n'+rows.map(r=>`${r.time},${r.event}`).join('\n')+'\n');
  console.log('arm',i,'N',rows.length,'events',rows.reduce((s,r)=>s+r.event,0));
}
