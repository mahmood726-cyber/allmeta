import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const html = fs.readFileSync(new URL('../../../../bayesian-mcmc/index.html', import.meta.url), 'utf8');
const a = html.indexOf('function rhat('), b = html.indexOf('function fmt(');
assert.ok(a > 0 && b > a);
const ctx = vm.createContext({});
vm.runInContext(html.slice(a, b), ctx);
const ref = JSON.parse(fs.readFileSync(new URL('./hunt-h017-h018-mcmc-reference.json', import.meta.url)));
const seq = n => Array.from({length:n}, (_,i)=>i+1);
const near = (got, expected) => assert.ok(Number.isFinite(got) && Math.abs(got-expected)<=1e-6, `${got} vs independent R ${expected}`);

for (const c of ref.rhat) test(`H017: equal split halves, ${c.n} draws`, () => {
  const chains = [seq(c.n),seq(c.n).map(x=>x+c.offset)];
  near(ctx.rhat(chains),c.rhat);
  if (c.n%2) {
    chains.forEach(x=>{x[Math.floor(c.n/2)]=1e9;});
    near(ctx.rhat(chains),c.rhat); // the odd middle draw is omitted entirely
  }
});
const inputs = {
  trend10000:seq(10000), trend1000:seq(1000), sine:seq(1000).map(x=>Math.sin(x/10)),
  blocks:seq(1000).map(x=>Math.floor((x-1)/250)%2?1:-1),
  mixed:seq(1000).map(x=>Math.sin(x/3)+2*Math.sin(x/100)),
  odd:seq(1001), short:[0,1,2,3,4,5], alternating:seq(1000).map(x=>x%2?-1:1)
};
for (const c of ref.ess) test(`H018: full positive monotone ESS, ${c.id}`, () => {
  const got = ctx.ess(inputs[c.id]);
  if (c.ess === null) {
    assert.ok(!Number.isFinite(got), 'non-positive autocorrelation time must be flagged, not replaced by an ESS');
    assert.equal(ctx.convergenceGate({chains:2,rMu:1,rTau:1,essMu:got,essTau:500,sdMu:1,sdTau:1}).converged,false);
  } else near(got,c.ess);
});
test('H018 oracle exercises monotonicity and the formerly omitted long tail', () => {
  assert.ok(ref.ess.some(c=>c.monotoneClamps>0));
  assert.equal(ref.ess.find(c=>c.id==='trend10000').positivePairs,1830);
});
test('downloaded R verifier agrees with the independent reference for both faults', {skip:!process.env.RSCRIPT}, () => {
  const src = fs.readFileSync(new URL('../../../../bayesian-mcmc/r-check.js', import.meta.url),'utf8');
  const start = src.indexOf('var SAMPLER_R = '), end = src.indexOf('\n  function buildScript',start);
  assert.ok(start>0 && end>start);
  const rctx = vm.createContext({});
  vm.runInContext(src.slice(start,end),rctx);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'mcmc-diagnostics-'));
  try {
    fs.writeFileSync(path.join(dir,'inputs.json'),JSON.stringify({inputs,ref}));
    fs.writeFileSync(path.join(dir,'check.R'),rctx.SAMPLER_R+`
      d <- jsonlite::fromJSON('inputs.json', simplifyVector=FALSE)
      for (c in d$ref$rhat) stopifnot(abs(rhat(list(seq_len(c$n),seq_len(c$n)+c$offset))-c$rhat)<=1e-6)
      for (c in d$ref$ess) {
        got <- ess(unlist(d$inputs[[c$id]]))
        if (is.null(c$ess)) stopifnot(!is.finite(got)) else stopifnot(abs(got-c$ess)<=1e-6)
      }
      cat('R verifier reference checks passed\\n')
    `);
    const run = spawnSync(process.env.RSCRIPT,['--vanilla','check.R'],{cwd:dir,encoding:'utf8'});
    assert.equal(run.status,0,run.stdout+'\n'+run.stderr);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
