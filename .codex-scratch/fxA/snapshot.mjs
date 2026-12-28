import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
const root=new URL('../../',import.meta.url),read=f=>fs.readFileSync(new URL(f,root),'utf8');
// Reuse the test's browser-free loader, with only its source-file reader varied.
const source=read('hub/shared/tests/unit/pairwise-h005-h007.test.mjs');
const helper=source.slice(source.indexOf('const any ='),source.indexOf('const near='));
const out={};
for(const mode of ['before','after']) {
  const context=vm.createContext({vm,read:f=>mode==='before'&&f.startsWith('Pairwiseai/')?execFileSync('git',['show','HEAD:'+f],{encoding:'utf8',maxBuffer:10000000}):read(f)});
  vm.runInContext(helper,context);
  out[mode]={};
  for(const file of ['Pairwiseai/app.js','Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html']) {
    const {g}=vm.runInContext(`engine(${JSON.stringify(file)})`,context);
    const cases={};
    for(const [id,y,v,method] of [['EB',[-100,0,100],[1,1,1],'EB'],['DL',[0,10],[1e-20,1],'DL'],['ordinary',[0,2],[1,1],'DL'],['zero',[0,0],[1,1],'DL'],['singleton',[2],[4],'DL']]) {
      const fit=g('estimateTau2_'+method)(y,v),pooled=g('calculatePooledEstimate')(y,v,fit),I2=g('calculateI2Metafor')(fit.tau2,v);
      cases[id]={fit,pooled,I2};
    }
    out[mode][file]=cases;
  }
}
fs.writeFileSync(new URL('./before-after.json',import.meta.url),JSON.stringify(out,(k,v)=>typeof v==='number'&&!Number.isFinite(v)?String(v):v,2));
console.log('Saved before-after.json for both source consumers.');
