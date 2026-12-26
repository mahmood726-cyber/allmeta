import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const dir = 'validation/series-b10-b12';
const unit = 'hub/shared/tests/unit';
const script = fs.readFileSync(join(root, dir, 'triage.mjs'), 'utf8');
const archived = fs.readFileSync(join(root, dir, 'results/mutation-bucher.json'), 'utf8');
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;

for (const scenario of ['missing engine import', 'failing test after engine execution']) {
  test(`triage rejects ${scenario} without overwriting the archive`, t => {
    fs.mkdirSync(join(root, '.codex-scratch'), { recursive: true });
    const cwd = fs.mkdtempSync(join(root, '.codex-scratch/triage-'));
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
    const write = (path, data) => {
      fs.mkdirSync(join(cwd, path, '..'), { recursive: true });
      fs.writeFileSync(join(cwd, path), data);
    };
    write(`${dir}/triage.mjs`, script);
    write(`${dir}/results/mutation-bucher.json`, archived);
    if (scenario !== 'missing engine import') write('bucher/contrast-engine.js', 'module.exports = 2;\n');
    write(`${unit}/bucher-r-validation.test.mjs`, `import test from 'node:test';
import assert from 'node:assert/strict';
import answer from '../../../../bucher/contrast-engine.js';
test('planted failure', () => assert.equal(answer, 3));
`);
    // Verify the child actually fails, and exposes the filename that fooled triage.
    const baseline = spawnSync(process.execPath, ['--test', '--experimental-test-coverage', `${unit}/bucher-r-validation.test.mjs`], { cwd, env, encoding: 'utf8' });
    assert.equal(baseline.status, 1);
    assert.match(baseline.stdout + baseline.stderr, /contrast-engine\.js/);
    const result = spawnSync(process.execPath, [`${dir}/triage.mjs`], { cwd, env, encoding: 'utf8', timeout: 120000 });
    assert.ifError(result.error);
    assert.notEqual(result.status, 0, 'failed coverage execution must fail triage');
    assert.equal(fs.readFileSync(join(cwd, dir, 'results/mutation-bucher.json'), 'utf8'), archived);
  });
}

function probe(stdout) {
  const source = fs.readFileSync(join(root, 'bucher/contrast-engine.js'), 'utf8');
  let saved = JSON.stringify({ ...JSON.parse(archived), sourceSha256: createHash('sha256').update(source.replace(/\r\n?/g, '\n')).digest('hex') });
  runInNewContext(script.replace(/^import .*;\r?\n/gm, ''), {
    readFileSync: path => path === 'bucher/contrast-engine.js' ? source : saved, readdirSync: () => ['mutation-bucher.json'],
    accessSync() {}, createHash,
    writeFileSync: (_path, value) => { saved = value; },
    spawnSync: () => ({ status: 0, stdout }),
    console: { table() {}, log() {} },
  });
  return JSON.parse(saved);
}
const report = row => `# start of coverage report\n# file | line % | branch % | funcs % | uncovered lines\n${row}\n# end of coverage report\n`;

for (const [name, stdout] of [
  ['filename in diagnostic prose', '# loaded contrast-engine.js but did not execute it\n'],
  ['a different filename', report('# other-contrast-engine.js | 100.00 | 100.00 | 100.00 |')],
  ['invalid percentages', report('# contrast-engine.js | nope | 101 | 100 |')],
  ['malformed uncovered lines', report('# contrast-engine.js | 50.00 | 50.00 | 50.00 | 9-3 garbage')],
]) {
  test(`triage does not infer coverage from ${name}`, () => {
    const result = probe(stdout);
    assert.equal(result.coverageKnown, false);
    assert.ok(result.mutants.every(m => m.reached === null));
    assert.equal(result.survivedReached, 0);
    assert.equal(result.survivedUnreached, 0);
  });
}

test('triage reads valid uncovered single lines and ranges from the coverage table only', () => {
  const result = probe('# diagnostic contrast-engine.js\n' + report('#  contrast-engine.js | 50.00 | 50.00 | 50.00 | 9-14 25'));
  assert.equal(result.coverageKnown, true);
  assert.ok(result.mutants.some(m => m.line >= 9 && m.line <= 14));
  for (const m of result.mutants) assert.equal(m.reached, !(m.line >= 9 && m.line <= 14 || m.line === 25));
});

test('triage accepts an empty uncovered-lines cell as full line coverage', () => {
  const result = probe(report('# contrast-engine.js | 100.00 | 100.00 | 100.00 |'));
  assert.equal(result.coverageKnown, true);
  assert.ok(result.mutants.every(m => m.reached === true));
});

test('triage identifies the historical grade-sof text mutation even on a reached line', () => {
  const source = fs.readFileSync(join(root, 'shared/integrity-panel-v1.js'), 'utf8');
  const original = JSON.parse(fs.readFileSync(join(root, dir, 'results/mutation-grade-sof.json'), 'utf8'));
  let saved = JSON.stringify({ ...original,
    sourceSha256: createHash('sha256').update(source.replace(/\r\n?/g, '\n')).digest('hex') });
  runInNewContext(script.replace(/^import .*;\r?\n/gm, ''), {
    readFileSync: path => path === original.file ? source : saved,
    readdirSync: () => ['mutation-grade-sof.json'], accessSync() {}, createHash,
    writeFileSync: (_path, value) => { saved = value; },
    spawnSync: () => ({ status: 0, stdout: report('# integrity-panel-v1.js | 100 | 100 | 100 |') }),
    console: { table() {}, log() {} },
  });
  const mutant = JSON.parse(saved).mutants.find(m => m.change === '/ -> *');
  assert.equal(mutant.reached, true);
  assert.equal(mutant.kind, 'text of a message (string literal)');
});
