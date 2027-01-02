// usage: node runr.cjs script.R [pkgs,comma]  -> prints stdout
const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const b=await chromium.launch();const p=await b.newPage();p.setDefaultTimeout(0);
await p.goto('http://localhost:8104/analyse-my-data/index.html');
const script=fs.readFileSync(process.argv[2],'utf8');const pk=(process.argv[3]||'netmeta').split(',');
const t0=Date.now();const r=await p.evaluate(async([s,pk])=>await window.AlmWebR.runR({script:s,packages:pk}),[script,pk]);
console.log(r.ok?r.stdout:('ERR '+r.error));console.error('seconds',(Date.now()-t0)/1000,JSON.stringify(r.versions||{}));await b.close()})()
