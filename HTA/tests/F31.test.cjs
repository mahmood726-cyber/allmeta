const {test}=require('node:test');const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');const path=require('node:path');
test('bundled R fixture exporter uses the documented endpoint weights',()=>{
 const r=spawnSync(process.env.RSCRIPT || 'Rscript',['--vanilla',path.join(__dirname,'F31-reference.R'),path.join(__dirname,'../scripts/export_r_markov_fixture_results.R')],{encoding:'utf8',timeout:30000});
 assert.equal(r.status,0,r.stderr);console.log(r.stdout);
 const lines=r.stdout.trim().split(/\r?\n/);assert.equal(lines.length,4);
 for(const line of lines){const [method,cost,qaly]=line.trim().split(/\s+/); assert.equal(Number(cost),2,method);assert.equal(Number(qaly),2,method);}
});
