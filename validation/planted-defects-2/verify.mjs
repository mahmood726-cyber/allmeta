// Final direct run: original files, no mutation preload, union of all selected old and added tests.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('../../', import.meta.url));
const here = new URL('./', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('mutants.json', here), 'utf8'));
const unit = 'hub/shared/tests/unit/';
const tests = [...new Set(Object.values(manifest.pages).flatMap(p => p.tests).concat(
  readdirSync(new URL(unit, new URL('../../', import.meta.url))).filter(p => p.startsWith('planted-defects-2-') && p.endsWith('.test.mjs'))))].sort().map(t => unit + t);
const hash = s => createHash('sha256').update(s).digest('hex');
const sourceHashes = () => Object.fromEntries(Object.values(manifest.pages).map(p => {
  const h = hash(readFileSync(new URL('../../' + p.file, import.meta.url), 'utf8').replace(/\r\n?/g, '\n'));
  assert.equal(h, p.sourceSha256, `Unchanged engine: ${p.file}`); return [p.file, h];
}));
const before = sourceHashes();
const args = ['--test', '--test-reporter=tap', '--test-concurrency=1', ...tests];
console.log(`Direct original-source verification: ${tests.length} files`);
const r = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 300000, maxBuffer: 16 * 1024 * 1024 });
writeFileSync(new URL('results/final-tests.tap', here), (r.stdout || '') + (r.stderr || ''));
assert.ifError(r.error); assert.equal(r.status, 0, 'Direct original-source suite must pass');
assert.deepEqual(sourceHashes(), before);
const count = key => { const m = r.stdout.match(new RegExp(`^# ${key} (\\d+)`, 'm')); assert.ok(m, key); return Number(m[1]); };
const result = { command: ['node', ...args], node: process.version,
  commit: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim(),
  files: tests.length, tests: count('tests'), pass: count('pass'), fail: count('fail'), skipped: count('skipped'),
  sourceSha256: before, tapSha256: hash(r.stdout + (r.stderr || '')) };
writeFileSync(new URL('results/final-verification.json', here), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ files: result.files, tests: result.tests, pass: result.pass, fail: result.fail, skipped: result.skipped }));
