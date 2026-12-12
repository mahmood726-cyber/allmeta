// Codex #294: the current-analysis R check must not build FE prediction
// intervals now that the page shows none. Runs the adapter's real R script.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const code = readFileSync(new URL('proportion-ma/validate/adapter.js', root), 'utf8');
const window = { __almPropValidation: {} };
vm.runInContext(code, vm.createContext({
  window, AlmValidate: { mount: () => ({}) },
  document: { getElementById: () => ({}), querySelector: () => null },
}));
const { buildScript } = window.AlmProportionValidationAdapter.live;

const candidates = [process.env.RSCRIPT, 'C:/Program Files/R/R-4.6.0/bin/Rscript.exe', 'Rscript'].filter(Boolean);
const rscript = candidates.find(p => p === 'Rscript'
  ? spawnSync(p, ['--version']).status === 0 : existsSync(p));
const hasMetafor = rscript && spawnSync(rscript, ['-e', 'quit(status=!requireNamespace("metafor",quietly=TRUE))']).status === 0;

const rows = [[12, 150], [8, 40], [30, 200], [3, 100], [25, 120]].map(([x, n]) => ({ x, n }));
function runR(tr, method) {
  const dir = mkdtempSync(join(tmpdir(), 'p09-live-'));
  const file = join(dir, 'ref.R');
  writeFileSync(file, buildScript({ rows, tr, method }));
  const out = spawnSync(rscript, ['--vanilla', file], { encoding: 'utf8' });
  rmSync(dir, { recursive: true, force: true });
  const line = out.stdout.split('\n').find(l => l.startsWith('ALMJSON:'));
  assert.ok(line, out.stderr);
  return JSON.parse(line.slice(8));
}

for (const tr of ['logit', 'ft', 'raw']) {
  test(`live R reference has no FE prediction interval (${tr})`, { skip: !hasMetafor && 'Rscript with metafor not found' }, () => {
    const z = runR(tr, 'FE');
    for (const q of ['piLo', 'piHi', 'poolPiLo', 'poolPiHi']) assert.equal(z[q], null, q);
    assert.equal(z.k, 5);
  });
}

test('live R reference keeps the random-effects prediction interval', { skip: !hasMetafor && 'Rscript with metafor not found' }, () => {
  const z = runR('logit', 'DL');
  for (const q of ['piLo', 'piHi', 'poolPiLo', 'poolPiHi']) assert.equal(typeof z[q], 'number', q);
  assert.ok(z.piLo < z.mu_re && z.mu_re < z.piHi);
});
