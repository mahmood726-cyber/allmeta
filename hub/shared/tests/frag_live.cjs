const {chromium,firefox,webkit}=require('playwright-core'),fs=require('fs');
const [CORPUS,PROBES,OUT,which]=process.argv.slice(2);
(async()=>{
 const b=which==='firefox'?await firefox.launch():which==='webkit'?await webkit.launch():await chromium.launch({channel:'chrome'});
 const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('https://mahmood726-cyber.github.io/allmeta/fragility/index.html',{waitUntil:'load'});
 const corpus=JSON.parse(fs.readFileSync(CORPUS)),probes=JSON.parse(fs.readFileSync(PROBES));
 const out=await p.evaluate(({corpus,probes})=>{
  const arr=x=>x==null?[]:[].concat(x),$=i=>document.getElementById(i);
  const real=AlmFragility.fragility;let calls=[];
  AlmFragility.fragility=(s,o)=>{const r=real(s,o);calls.push({studies:structuredClone(s),result:r});return r;};
  function run(text,M){calls=[];$('data').value=text;$('measure').value=M;$('tbody').innerHTML='';$('mods').innerHTML='';
   let pageError;try{$('btn-run').click();}catch(e){pageError=e.message;}
   const table={};for(const tr of $('tbody').rows){const th=tr.querySelector('th');table[th?th.textContent:'_']=tr.querySelector('td')?.textContent??'';}
   return{call:calls.at(-1),table,mods:[...$('mods').children].map(x=>x.textContent),engineCalls:calls.length,pageError};}
  const o={app:'live',scripts:[],configurations:[],pageProbes:[]};
  for(const inp of corpus){const e1=arr(inp.e1),n1=arr(inp.n1),e0=arr(inp.e0),n0=arr(inp.n0),lines=e1.map((_,i)=>`${e1[i]}, ${n1[i]}, ${e0[i]}, ${n0[i]}`).join('\n');
   for(const M of ['OR','RR','RD']){const pg=run(lines,M),rec={id:inp.id,measure:M,k:e1.length,table:pg.table,mods:pg.mods,engineCalls:pg.engineCalls};
    if(pg.pageError)rec.pageError=pg.pageError;
    if(pg.call){const r=pg.call.result;rec.parsed=pg.call.studies.length;rec.FI=r.FI;rec.FQ=r.FQ;rec.dir=r.dir;rec.est=r.pooled?.est;rec.lb=r.pooled?.lo;rec.ub=r.pooled?.hi;
     rec.path=(r.modifications||[]).map(m=>[m.study,m.arm,m.dir]);
     const a=e1.slice(),bb=e1.map((x,i)=>n1[i]-x),c=e0.slice(),d=e0.map((x,i)=>n0[i]-x);rec.est_iter=[];rec.lb_iter=[];rec.ub_iter=[];
     for(const [s,arm,dl] of rec.path){if(arm==='control'){c[s-1]+=dl;d[s-1]-=dl;}else{a[s-1]+=dl;bb[s-1]-=dl;}const q=AlmFragility._pool(a,bb,c,d,M);rec.est_iter.push(q?q.mu:null);rec.lb_iter.push(q?q.ciLo:null);rec.ub_iter.push(q?q.ciHi:null);}
     rec.mod_e1=a;rec.mod_e0=c;}
    o.configurations.push(rec);}}
  for(const q of probes){const pg=run(q.text,'OR');o.pageProbes.push({id:q.id,parsed:pg.call?pg.call.studies:[],table:pg.table,mods:pg.mods});}
  return o;},{corpus,probes});
 fs.writeFileSync(OUT,JSON.stringify(out));console.log(which,b.version(),out.configurations.length,'configs; page errors',errs.length);await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
