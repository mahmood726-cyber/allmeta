import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root = new URL('../../../../', import.meta.url);
const engineRoot = process.env.ALM_ENGINE_ROOT || fileURLToPath(root);
const ref = JSON.parse(readFileSync(new URL('multilevel-ma/validate/round2-dominant.json',root),'utf8'));
const builds = ['shared/multilevel-reml.js','Pairwiseai/app.js','Pairwiseai/app.min.js',
  'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html','Pairwiseai/TruthCert-PairwisePro-v1.0-dist.html',
  'Pairwiseai/TruthCert-PairwisePro-v1.0-min.html'];
function engine(build) {
  if(build.startsWith('shared/')) return createRequire(import.meta.url)(path.join(engineRoot,build));
  const source=readFileSync(path.join(engineRoot,build),'utf8');
  const script=build.endsWith('.html') ? [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].find(m=>m[1].includes('global.AlmMultilevelREML'))[1] : source;
  // Compile the whole shipped script as well as executing the isolated engine.
  new vm.Script(script,{filename:build});
  const marker=source.indexOf('global.AlmMultilevelREML');
  assert.ok(marker>0,`${build}: engine must be present`);
  const start=[...source.slice(0,marker).matchAll(/function\s*\(global\)\s*\{/g)].at(-1).index;
  const end=marker+source.slice(marker).match(/^global\.AlmMultilevelREML\s*=\s*api\s*;?\s*\}/)[0].length;
  const context=vm.createContext({});
  vm.runInContext('('+source.slice(start,end)+')(globalThis)',context,{filename:build});
  return context.AlmMultilevelREML;
}
for (const build of builds) for (const c of ref.cases) test(`${build}, ${c.id}: stable block REML matches R formula`, () => {
  const M=engine(build);
  const r = M.fit(c.y.map((y,i)=>({y,v:c.v[i],cluster:c.cluster[i]})));
  const actual = {...r,tau2:r.sigma2Within+r.sigma2Between};
  for(const [key,expected] of Object.entries(c.expected)) assert.ok(
    Number.isFinite(actual[key]) && Math.abs(actual[key]-expected)<=1e-8*Math.max(1,Math.abs(expected)),
    `${key}: ${actual[key]} vs R formula ${expected}`);
  if(c.id==='one_cluster') assert.equal(r.sigma2Between,0);
});
