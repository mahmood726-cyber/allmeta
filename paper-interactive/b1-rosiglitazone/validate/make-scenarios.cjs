const {chromium}=require('playwright'); const fs=require('fs');
(async()=>{
 const b=await chromium.launch(); const p=await b.newPage();
 await p.goto('file://'+require('path').resolve(__dirname,'../../../')+'/paper-interactive/b1-rosiglitazone/index.html');
 const base=await p.evaluate(()=>window.__b1.paperRows);
 const idx=(a)=>a.map(i=>i-1);
 const dz=base.map((r,i)=>(r[0]+r[2]===0?i:-1)).filter(i=>i>=0);
 const all=base.map((_,i)=>i);
 const sc=[
  ['paper',all,0.5,null],['drop41_42',all.filter(i=>i!==40&&i!==41),0.5,null],['drop41',all.filter(i=>i!==40),0.5,null],['drop42',all.filter(i=>i!==41),0.5,null],
  ['add0.1',all,0.1,null],['add0.01',all,0.01,null],['add1',all,1,null],['dropDZ',all.filter(i=>!dz.includes(i)),0.5,null],
  ['edit41',all,0.5,{40:[25,2635,9,2634]}],['first10',all.slice(0,10),0.5,null],['every4th',all.filter(i=>i%4===0),0.1,null],['drop41_42_add0.1',all.filter(i=>i!==40&&i!==41),0.1,null],
  ['edit_zero_to_events',all,0.5,{1:[3,391,1,207],2:[2,774,1,185]}]
 ];
 let R='',out=[];
 for(const [name,ids,add,ed] of sc){
  const rows=ids.map(i=>(ed&&ed[i])?ed[i]:base[i]);
  const g=rows.map(r=>({e1:r[0],n1:r[1],e2:r[2],n2:r[3]}));
  const c=await p.evaluate(([g,add])=>window.__b1.compute(g,add),[g,add]);
  out.push({name,add,k:rows.length,peto:c.peto&&[c.peto.est,c.peto.lo,c.peto.hi],iv:c.iv&&[c.iv.est,c.iv.lo,c.iv.hi],bb:c.bb&&[c.bb.est,c.bb.lo,c.bb.hi],bbErr:c.bbErr});
  R+=`sc[["${name}"]]<-list(add=${add},ai=c(${rows.map(r=>r[0])}),n1i=c(${rows.map(r=>r[1])}),ci=c(${rows.map(r=>r[2])}),n2i=c(${rows.map(r=>r[3])}))\n`;
 }
 fs.writeFileSync('scenario-data.R','sc<-list()\n'+R); fs.writeFileSync('page-output.json',JSON.stringify(out,null,1));
 await b.close();
})();
