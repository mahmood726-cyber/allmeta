const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const inventory=JSON.parse(fs.readFileSync(path.join(__dirname,'copies-before.json')));
const ref=JSON.parse(fs.readFileSync(path.join(root,'hub/shared/tests/unit/h004-pairwise-estimators-reference.json'))).cases[0];
const results=[];
for(const item of inventory){
  const src=fs.readFileSync(path.join(root,item.file),'utf8');
  function fn(name){const start=src.indexOf('function '+name+'(');if(start<0)return '';let d=0;for(let i=src.indexOf('{',start);i<src.length;i++){if(src[i]==='{')d++;if(src[i]==='}'&&--d===0)return src.slice(start,i+1);}throw Error(name);}
  try{
    const ctx=vm.createContext({Math,console,log:{warn(){}}});
    vm.runInContext(['sum','mean','estimateTau2_DL','estimateTau2_PM','estimateTau2_HS','estimateTau2_SJ','estimateTau2_EB'].map(fn).join('\n'),ctx);
    const values=Object.fromEntries(['HS','SJ','EB'].map(m=>[m,ctx['estimateTau2_'+m](ref.y,ref.v).tau2]));
    results.push({...item,values,agrees:Object.entries(values).every(([m,v])=>Math.abs(v-ref.expected[m].tau2)<(m==='EB'?1e-4:1e-6))});
  }catch(e){results.push({...item,error:e.message});}
}
fs.writeFileSync(path.join(__dirname,'copies-after.json'),JSON.stringify(results,null,2));
for(const r of results)console.log(r.file, r.error||JSON.stringify(r.values),r.agrees);
