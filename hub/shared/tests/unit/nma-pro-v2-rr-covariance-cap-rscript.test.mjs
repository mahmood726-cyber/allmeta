// Live R is deliberately separate: stored-R regression tests always run offline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadNmaPro } from './helpers/nma-pro-vm.mjs';

const exe = process.env.RSCRIPT || 'Rscript';
const probe = spawnSync(exe, ['--version'], { encoding:'utf8', timeout:15000, windowsHide:true });
test('live netmeta and metafor reproduce RR covariance-cap regression', { skip:probe.error?.code === 'ENOENT', timeout:120000 }, () => {
  assert.equal(probe.status,0,probe.error?.message || probe.stderr);
  const script = fileURLToPath(new URL('../../../../nma-pro-v2/tests/fixtures/rr-covariance-cap.R',import.meta.url));
  const run = spawnSync(exe,['--vanilla',script],{ encoding:'utf8',timeout:110000,windowsHide:true });
  assert.equal(run.status,0,run.error?.message || run.stderr);
  const R = JSON.parse(run.stdout);
  const r = loadNmaPro()('FrequentistNMA').analyze(R.input,{reference:'A',effectMeasure:'RR',estimator:'REML',smallStudyCorrection:'none'});
  for(const ref of [R.netmeta,R.metafor]) {
    for(const [label,a,b] of [['tau2',r.tau2,ref.tau2],['Q',r.heterogeneity.Q,ref.Q],
      ...['B','C'].flatMap(t=>[[t,r.effects.effects[t].estimate,ref.TE[t]],[`${t} SE`,r.effects.effects[t].se,ref.seTE[t]]])])
      assert.ok(Math.abs(a-b)<=1e-6,`${label}: page ${a}, R ${b}`);
  }
});
