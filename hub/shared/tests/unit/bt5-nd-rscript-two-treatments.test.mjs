// nma displays panel, R code: netmeta's rankogram() stops with "dim(X) must have a positive length" when the network
// has two treatments, so the contribution and funnel lines after it never ran. With two treatments the P-score is the
// probability of ranking first, so netrank() gives the same number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
const D = require('../../../../nma/displays-panel.js');

const TWO = [['a', 'P', 'X', 0.5, 0.1], ['b', 'P', 'X', 0.1, 0.12], ['c', 'X', 'P', 0.2, 0.2]].map(([study, t1, t2, est, se]) => ({ study, t1, t2, est, se, v: se * se }));
const OPTS = { model: 'random', method: 'DL', ref: 'P', smallValues: 'desirable', order: ['P', 'X'], contribution: 'shortestpath' };

test('two treatments: the R code ranks with netrank(), not rankogram(), and keeps the later displays', () => {
  const r = D.rScript(TWO, OPTS);
  assert.doesNotMatch(r, /rankogram\(nm/);
  assert.match(r, /print\(netrank\(nm\)\)[\s\S]*netcontrib\(nm[\s\S]*funnel\(nm/);
});

test('three treatments: the R code still uses rankogram()', () => {
  const r = D.rScript([...TWO, { study: 'd', t1: 'P', t2: 'Y', est: 0.3, se: 0.2, v: 0.04 }], { ...OPTS, order: ['P', 'X', 'Y'] });
  assert.match(r, /rk <- rankogram\(nm, nsim = 100000\)/);
  assert.doesNotMatch(r, /netrank/);
});

test('one study: no netcontrib() (it stops in R with "incorrect number of dimensions"), the funnel stays', () => {
  const r = D.rScript(TWO.slice(0, 1), OPTS);
  assert.doesNotMatch(r, /^nc <- netcontrib/m);
  assert.match(r, /print\(netrank\(nm\)\)[\s\S]*funnel\(nm/);
});

test('native R: the two-treatment script runs to its end', { skip: process.env.RSCRIPT ? false : 'set RSCRIPT to run' }, () => {
  const f = join(mkdtempSync(join(tmpdir(), 'nd-')), 'nd.R'); writeFileSync(f, D.rScript(TWO, OPTS) + 'cat("END\\n")\n');
  const r = spawnSync(process.env.RSCRIPT, [f], { encoding: 'utf8' });
  assert.match(r.stdout, /P +0\.7956[\s\S]*Contribution matrix[\s\S]*END/, r.stdout + r.stderr);
  writeFileSync(f, D.rScript(TWO.slice(0, 1), OPTS) + 'cat("END\\n")\n');
  const one = spawnSync(process.env.RSCRIPT, [f], { encoding: 'utf8' });
  assert.match(one.stdout, /END/, one.stdout + one.stderr);
});
