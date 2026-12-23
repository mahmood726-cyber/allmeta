import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const helper = new URL('./finite-maximum.mjs', import.meta.url);
const finiteMaximum = existsSync(helper) ? (await import(helper.href)).finiteMaximum : undefined;

// Exercise the actual suite reducers, including their callback shapes. A bad
// early value must not disappear when later cases contain finite discrepancies.
for (const [file, name] of [
  ['rare-events-glmm-r-validation.test.mjs', 'maxOver'],
  ['transported-nma-r-validation.test.mjs', 'worst'],
]) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const declaration = source.match(new RegExp(`const ${name} = .*;`))[0];
  for (const bad of [NaN, Infinity, -Infinity]) test(`${name} rejects ${bad} before a later finite discrepancy`, () => {
    const cases = [{ id: 'bad', value: bad }, { id: 'later', value: 0.25 }];
    const reduce = vm.runInNewContext(`${declaration}\n${name}`, {
      assert, finiteMaximum, REF: { cases }, fits: cases.map(c => ({ c, r: {} })),
    });
    const callback = name === 'maxOver' ? c => [[c.value, 'tau2']] : c => [c.value];
    assert.throws(() => reduce(callback), /finite.*bad|bad.*finite/i);
  });
}

for (const [suite, engine, method, mutation] of [
  ['rare-events-glmm', 'shared/rare-events-glmm.js', 'fitModel', "if (args[0] === 'UM.FS' && !changed) { result.tau2 = NaN; changed = true; }"],
  ['transported-nma', 'shared/transported-nma-v1.js', 'run', 'if (!changed) { result.source.tau2 = NaN; changed = true; }'],
]) test(`${suite} validation fails when the first fit has NaN tau2`, () => {
  const root = fileURLToPath(new URL('../../../../', import.meta.url));
  const scratch = path.join(root, '.codex-scratch');
  mkdirSync(scratch, { recursive: true });
  const dir = mkdtempSync(path.join(scratch, 'nonfinite-'));
  try {
    const preload = path.join(dir, 'inject.cjs');
    writeFileSync(preload, `const engine = require(${JSON.stringify(path.join(root, engine))});
const original = engine.${method}; let changed = false;
engine.${method} = function (...args) { const result = original.apply(this, args); ${mutation} return result; };\n`);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const result = spawnSync(process.execPath, ['--require', preload, '--test', '--test-reporter=tap',
      fileURLToPath(new URL(`${suite}-r-validation.test.mjs`, import.meta.url))],
      { cwd: root, env, encoding: 'utf8', timeout: 180000 });
    assert.equal(result.error, undefined);
    assert.match(result.stdout, /# tests (?:11|5)\b/);
    assert.notEqual(result.status, 0, 'validation silently accepted NaN tau2');
    assert.match(result.stdout + result.stderr, /finite/i);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
