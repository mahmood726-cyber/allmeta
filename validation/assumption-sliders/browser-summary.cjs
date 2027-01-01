// Keep machine-specific paths and traces in scratch; publish only measured results.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const rawPath=path.join(root,'.codex-scratch/fxX/browser-raw.json');
const source=process.argv[2]||rawPath;
const raw=JSON.parse(fs.readFileSync(source,'utf8'));
if(path.resolve(source)!==rawPath)fs.writeFileSync(rawPath,JSON.stringify(raw,null,2)+'\n');
const cases=[],latency=[];
function walk(s){for(const spec of s.specs||[])for(const test of spec.tests||[]){
 const r=test.results.at(-1);cases.push({test:spec.title,project:test.projectName,status:r.status,durationMs:r.duration});
 for(const a of r.attachments||[])if(a.name==='slider-latency')latency.push({project:test.projectName,measurements:JSON.parse(Buffer.from(a.body,'base64').toString('utf8'))});
 }for(const child of s.suites||[])walk(child);}
for(const s of raw.suites)walk(s);
const summary={runner:'Playwright / Chromium, local dependencies, external requests blocked',viewports:[{project:'wide',width:1280,height:900},{project:'mobile',width:390,height:844}],passed:cases.filter(t=>t.status==='passed').length,failed:cases.filter(t=>t.status!=='passed').length,cases,latency,maxSliderUpdateMs:Math.max(...latency.flatMap(p=>p.measurements.map(m=>m.maxMs)))};
fs.writeFileSync(path.join(__dirname,'browser-results.json'),JSON.stringify(summary,null,2)+'\n');
if(summary.failed||summary.passed!==20||summary.maxSliderUpdateMs>=100)throw Error('Browser contract failed');
console.log(`${summary.passed} browser tests passed; max fit + DOM update ${summary.maxSliderUpdateMs.toFixed(2)} ms`);
