// Replay the real exporter with accepted headers that are R keywords or data.frame arguments.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const S = require('../../../../crossed-ma/struct.js');
const K = require('../../../../crossed-ma/page-kit.js');
const panel = readFileSync(new URL('../../../../crossed-ma/struct-panel.js', import.meta.url), 'utf8');
const exporter = panel.slice(panel.indexOf('  function rName('), panel.indexOf('  function csv()'));
const example = JSON.parse(panel.match(/\/\*SPATIAL-EXAMPLES\*\/([\s\S]+?)\/\*END-SPATIAL-EXAMPLES\*\//)[1]).spatial;
const rows = example.text.split('\n').slice(1).map(line => line.split(','));

for (const rhoW of [0, 0.2]) {
  const base = { yi: rows.map(r => +r[3]), vi: rows.map(r => +r[4]), outer: rows.map(r => r[0]),
    coords: rows.map(r => [+r[1], +r[2]]), inner: rows.map(r => r[1] + '|' + r[2]), outerName: 'region',
    struct: 'SPEXP', distance: 'euclidean', rhoW, fixed: 'intercept' };
  const fit = S.fit(base);
  for (const name of ['if', 'check.names', 'NA', 'stringsAsFactors']) {
    test(`spatial export executes with coordinate ${name}, rhoW=${rhoW}`, t => {
      const input = { ...base, coordNames: [name, 'lat'] };
      const code = vm.runInNewContext(exporter + '\nrScriptSpatial(input, fit)', { K, input, fit });
      const r = spawnSync(process.env.RSCRIPT || 'Rscript', ['--vanilla', '-'], {
        input: code + '\ncat("REPLAY", paste(sprintf("%.17g", c(res$tau2, res$rho, coef(res), res$se, as.numeric(logLik(res)))), collapse=","), "\\n")\n',
        encoding: 'utf8', timeout: 60000,
      });
      if (r.error?.code === 'ENOENT') { t.skip('Rscript unavailable; set RSCRIPT to replay exports'); return; }
      assert.equal(r.status, 0, r.stderr + r.stdout);
      const match = r.stdout.match(/REPLAY ([^\r\n]+)/);
      assert.ok(match, r.stdout);
      const actual = match[1].trim().split(',').map(Number);
      [fit.tau2[0], fit.rho[0], fit.beta[0], fit.se[0], fit.logLik].forEach((value, i) => {
        assert.ok(Math.abs(actual[i] - value) < 1e-6, `component ${i}: R ${actual[i]}, page ${value}`);
      });
    });
  }
}
