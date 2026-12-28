const fs = require('node:fs');
const vm = require('node:vm');
const E = require('./before.cjs');
const bench = JSON.parse(fs.readFileSync('hub/shared/tests/unit/registry-survival-recon-benchmark.json'));
const arm = c => ({arm_id:'a', N:c.N, total_events:c.total_events, follow_up_max:c.follow_up_max,
  km_points:c.t.map((t,i)=>({t,S:c.S[i]})), nar_points:c.trisk.map((t,i)=>({t,n:c.nrisk[i]}))});
const ctx = {window:{}}; vm.runInNewContext(fs.readFileSync('shared/vendor/registry-ipd/examples.js','utf8'),ctx);
const fixtures = Object.values(ctx.window.RIPD_EXAMPLES).map(x=>x.trial).filter(Boolean);
for (const name of fs.readdirSync('shared/tests/fixtures').filter(x=>x.endsWith('.json'))) fixtures.push(JSON.parse(fs.readFileSync('shared/tests/fixtures/'+name)));
fixtures.push(...bench.cases.map(c=>({nct_id:'synthetic-benchmark-'+c.id,arms:[arm(c)]})));
const totalOnly=fixtures.filter(t=>t.arms?.every(a=>a.total_events!=null)).map(t=>({ ...t, arms:t.arms.map(a=>({...a,nar_points:[]}))}));
fs.writeFileSync('.codex-scratch/fxS/total-only-before.json',JSON.stringify(totalOnly.map(trial=>({trial,result:JSON.stringify(E.reconstruct(trial))}))));
fs.writeFileSync('.codex-scratch/fxS/before-metrics.json',JSON.stringify(bench.cases.map(c=>{const a=arm(c),r=E.reconstruct({arms:[a]}),ipd=r.arms[0].ipd;return {id:c.id,events:ipd.reduce((s,x)=>s+x.status,0),risk:a.nar_points.map(p=>ipd.filter(x=>x.time>=p.t).length),posted:c.nrisk,rmst:E._.rmst(E._.kmFromIPD(ipd),c.tau)};}),null,2));
console.log('saved total-only baselines:',totalOnly.length);
console.log(fs.readFileSync('.codex-scratch/fxS/before-metrics.json','utf8').slice(0,900));
