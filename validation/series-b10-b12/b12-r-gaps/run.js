const fs=require('fs'),path=require('path'),cp=require('child_process');
// usage: ROBVIS=<cran/robvis> PRISMA=<cran/prisma2020> node run.js robvis_check.R   (webR from r-shiny/shinylive; needs the 'ws' module)
const base=path.resolve(__dirname,'../../../r-shiny/shinylive/webr'), pk=path.join(base,'packages');
const {WebR}=require(path.join(base,'webr.cjs'));
const rp=path.join(base,'repo/bin/emscripten/contrib/4.5');
const tgz=n=>{const d=path.join(pk,n);if(fs.existsSync(d))return path.join(d,fs.readdirSync(d).find(x=>x.endsWith('.tgz')));const f=fs.readdirSync(rp).find(x=>x.startsWith(n+'_'));return f?path.join(rp,f):null};
const seen=new Set(), order=[];
function need(n){if(seen.has(n))return;seen.add(n);const f=tgz(n);if(!f)return;
 const desc=cp.execFileSync('tar',['-xzOf',f,n+'/DESCRIPTION']).toString().replace(/\n[ \t]+/g,' ');
 for(const k of ['Depends','Imports','LinkingTo']){const m=desc.match(new RegExp('^'+k+':(.*)$','m'));if(m)for(const d of m[1].split(','))need(d.replace(/\(.*\)/,'').trim())}
 order.push([n,f]);}
['ggplot2','tidyr','scales','dplyr','stringr'].forEach(need);
(async()=>{
 const r=new WebR({baseUrl:base+'/',interactive:false});await r.init();
 for(const [n,f] of order){await r.FS.writeFile('/tmp/'+n+'.tgz',fs.readFileSync(f));await r.evalRVoid(`untar('/tmp/${n}.tgz',exdir=.libPaths()[1],tar="internal")`);}
 await r.evalRVoid('dir.create("/rv");dir.create("/pr")');
 for(const f of ['rob_traffic_light.R','rob_summary.R'])await r.FS.writeFile('/rv/'+f,fs.readFileSync(path.join(process.env.ROBVIS,'R',f)));
 for(const f of fs.readdirSync(path.join(process.env.PRISMA,'R')))await r.FS.writeFile('/pr/'+f,fs.readFileSync(path.join(process.env.PRISMA,'R',f)));
 await r.FS.writeFile('/pr/PRISMA.csv',fs.readFileSync(path.join(process.env.PRISMA,'inst/extdata/PRISMA.csv')));
 const sh=await new r.Shelter();
 const cap=await sh.captureR(fs.readFileSync(process.argv[2],'utf8'));
 process.stdout.write(cap.output.map(x=>typeof x.data==='string'?x.data:(x.data&&x.data.message)||'').join('\n')+'\n');
 await r.close();process.exit(0);
})().catch(e=>{console.error(e.message||e);process.exit(1)});
