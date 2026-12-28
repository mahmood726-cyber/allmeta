import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {CORE} from '../../hub/shared/tests/unit/_hta_load.mjs';
const require = createRequire(import.meta.url);
const AlmTail = require('../../shared/upper-tail.js');
const files=[...CORE,'engine/evppi.js','engine/nma.js','engine/survival.js','engine/editorialRevisions.js','engine/advancedStatistics.js','engine/partitioned_survival.js','engine/modelAveraging.js'];
function load(before) {
  const context=vm.createContext({console,performance,setTimeout,clearTimeout,AlmTail});
  context.window=context;
  for(const f of files) {
    const p='HTA/src/'+f;
    vm.runInContext(before ? execFileSync('git',['show','HEAD:'+p],{encoding:'utf8',maxBuffer:2000000}) : fs.readFileSync(p,'utf8'),context,{filename:p});
  }
  return vm.runInContext('({SurvivalAnalysisEngine,GompertzDistribution,ExponentialDistribution,SurvivalModelSelection,BayesianModelAveraging,PartitionedSurvivalEngine,ModelAveragingEngine})',context);
}
const ref=JSON.parse(fs.readFileSync('hub/shared/tests/unit/hta-survival-boundary-waning-reference.json','utf8'));
const fitref=JSON.parse(fs.readFileSync('hub/shared/tests/unit/hta-survival-r-validation.json','utf8'));
function capture(lib) {
  const engine=new lib.SurvivalAnalysisEngine();
  const gompertz=ref.gompertz.map(r=>{
    const d=new lib.GompertzDistribution(r.a,r.b);
    return {a:r.a,t:r.t,H:d.cumHazard(r.t),s:d.survival(r.t),ll:d.calculateLogLikelihood(ref.events)};
  });
  const copies=ref.copies.map(r=>({input:r,
    SurvivalModelSelection:new lib.SurvivalModelSelection()._survivalFunction(r.t,{shape:r.a,rate:r.b},'gompertz'),
    BayesianModelAveraging:new lib.BayesianModelAveraging()._survivalFunction(r.t,{shape:r.a,rate:r.b},'gompertz'),
    PartitionedSurvivalEngine:new lib.PartitionedSurvivalEngine().gompertzSurvival(r.t,r.a,r.b),
    ModelAveragingEngine:new lib.ModelAveragingEngine()._survivalFunction('gompertz',{eta:r.a,b:r.b},r.t)}));
  const fits=fitref.cases.map(c=>{
    const km=engine.importKaplanMeier(c.time.map((t,i)=>({time:t,survival:c.survival[i],...(c.atrisk?{atRisk:c.atrisk[i]}:{})})),
      c.N===null?{}:c.atrisk?{totalPatients:c.N,atRiskProvided:true}:{totalPatients:c.N});
    const result=engine.fitAllDistributions(km).fits;
    return {id:c.id,fits:Object.fromEntries(Object.entries(result).map(([key,value])=>[key,{parameters:value.parameters,ll:value.logLikelihood,aic:value.aic,s:c.time.map(t=>value.fitted.survival(t))}]))};
  });
  return {gompertz,copies,fits};
}
const before=capture(load(true)),after=capture(load(false));
const changes=[];
let unchangedNonGompertz=0,maxGompertzSurvivalDifference=0,maxGompertzLikelihoodDifference=0;
before.fits.forEach((b,i)=>{
  for(const name of Object.keys(b.fits)) {
    const x=b.fits[name],y=after.fits[i].fits[name];
    if(name!=='gompertz' && JSON.stringify(x)===JSON.stringify(y)) unchangedNonGompertz++;
    if(name==='gompertz') {
      maxGompertzLikelihoodDifference=Math.max(maxGompertzLikelihoodDifference,Math.abs(x.ll-y.ll));
      maxGompertzSurvivalDifference=Math.max(maxGompertzSurvivalDifference,...x.s.map((s,j)=>Math.abs(s-y.s[j])));
    }
    if(JSON.stringify(x)!==JSON.stringify(y)) changes.push({id:b.id,name,before:x,after:y});
  }
});
const summary={fitCases:fitref.cases.length,unchangedNonGompertz,changedFits:changes.length,maxGompertzLikelihoodDifference,maxGompertzSurvivalDifference};
fs.writeFileSync('.codex-scratch/fxD/impact.json',JSON.stringify({summary,before,after,changes},null,2));
console.log(JSON.stringify({summary,copiesBefore:before.copies,copiesAfter:after.copies},null,2));
