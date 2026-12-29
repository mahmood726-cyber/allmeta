// Rebuild only the changed functions: older bundles contain independent fixes and
// regression markers outside these functions that a wholesale rebuild would erase.
const fs = require('node:fs');
const path = require('node:path');
const acorn = require('acorn');
const {minify} = require('terser');
const baseline = JSON.parse(fs.readFileSync('.repair-tools/main-sources.json','utf8'));
const functions = ['zCurveAnalysis','renderZCurvePlot','runZCurveAnalysis','robustBayesianMA','metaAnalyticZCurve'];
const source = fs.readFileSync('Pairwiseai/app.js','utf8');
const parse = s => acorn.parse(s,{ecmaVersion:'latest',sourceType:'script'}).body;
async function rebuild(original) {
  const nodes = parse(original), replacements = [];
  for (const name of functions) {
    const from = parse(source).find(n=>n.type==='FunctionDeclaration'&&n.id.name===name);
    const to = nodes.find(n=>n.type==='FunctionDeclaration'&&n.id.name===name);
    if(!from||!to)throw Error('Missing function '+name);
    const {code} = await minify(source.slice(from.start,from.end),{compress:true,mangle:false});
    replacements.push({start:to.start,end:to.end,code});
  }
  let result = original;
  for(const r of replacements.sort((a,b)=>b.start-a.start)) result=result.slice(0,r.start)+r.code+result.slice(r.end);
  const old='const bf10 = (effectWeight / nullWeight) / (0.5 / 0.5);';
  if(!result.includes(old))throw Error('Missing worker Bayes factor');
  return result.replace(old,'const bf10 = (effectWeight / nullWeight) / (models.filter(m => m.hasEffect).length / models.filter(m => !m.hasEffect).length);');
}
(async () => {
  fs.writeFileSync('Pairwiseai/app.min.js',await rebuild(baseline[path.resolve('Pairwiseai/app.min.js').toLowerCase()]));
  for(const variant of ['dist','min']) {
    const file=`Pairwiseai/TruthCert-PairwisePro-v1.0-${variant}.html`;
    let html=fs.readFileSync(file,'utf8');
    const original=baseline[path.resolve(file).toLowerCase()];
    const find=s=>[...s.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].find(m=>m[1].includes('function robustBayesianMA('));
    const m=find(html), old=find(original);
    if(!m||!old)throw Error('Missing inline script');
    const start=m.index+m[0].indexOf('>')+1;
    html=html.slice(0,start)+await rebuild(old[1])+html.slice(start+m[1].length);
    fs.writeFileSync(file,html);
  }
  console.log('Rebuilt changed functions independently in each existing Pairwise bundle.');
})();
