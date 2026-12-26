import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const dir = 'validation/series-b10-b12';
const unit = 'hub/shared/tests/unit';
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;
const digest = source => createHash('sha256').update(source.replace(/\r\n?/g, '\n')).digest('hex');

function fixture(t, id, supplement = false) {
  fs.mkdirSync(join(root, '.codex-scratch'), { recursive: true });
  const cwd = fs.mkdtempSync(join(root, '.codex-scratch/triage-inputs-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const write = (path, data) => {
    fs.mkdirSync(join(cwd, path, '..'), { recursive: true });
    fs.writeFileSync(join(cwd, path), data);
  };
  const archive = `${dir}/results/mutation-${supplement ? 'supp-' : ''}${id}.json`;
  const original = fs.readFileSync(join(root, archive), 'utf8');
  const record = JSON.parse(original);
  for (const path of [`${dir}/triage.mjs`, record.file, 'shared/ma-core.js', `${unit}/${id}-r-validation.test.mjs`, `${unit}/${id}-r-validation.json`,
    ...(id === 'living-rob-pool' ? [`${unit}/helpers/page-vm.mjs`, 'shared/sequential-ma.js', 'living-rob-pool/index.html'] : [])]) {
    write(path, fs.readFileSync(join(root, path)));
  }
  write(archive, original);
  const run = () => {
    const result = spawnSync(process.execPath, [`${dir}/triage.mjs`], { cwd, env, encoding: 'utf8', timeout: 120000 });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    return result;
  };
  return { cwd, archive, original, record, write, run, read: () => fs.readFileSync(join(cwd, archive), 'utf8') };
}

for (const missing of ['supplement', 'archived test']) {
  test(`triage refuses a missing ${missing} even when the other selected test passes`, t => {
    const f = fixture(t, 'cross-design', true);
    f.record.sourceSha256 = digest(fs.readFileSync(join(f.cwd, f.record.file), 'utf8'));
    if (missing === 'archived test') {
      fs.rmSync(join(f.cwd, unit, 'cross-design-r-validation.test.mjs'));
      f.write(`${unit}/ci-limits-b10-b11.test.mjs`, "import test from 'node:test'; test('available test', () => {});\n");
    }
    const before = JSON.stringify(f.record);
    f.write(f.archive, before);
    const result = f.run();
    assert.notEqual(result.status, 0, 'must not publish coverage for an incomplete selection');
    assert.match(result.stderr, /selected test.*unavailable/i);
    assert.equal(f.read(), before, 'archive must remain byte-identical');
  });
}

test('historical living-rob-pool positions cannot establish current reachability without source identity', t => {
  const f = fixture(t, 'living-rob-pool');
  const lines = fs.readFileSync(join(f.cwd, f.record.file), 'utf8').split(/\r?\n/);
  for (const line of [102, 199]) {
    const mutant = f.record.mutants.find(m => m.line === line && m.status === 'survived');
    assert.ok(mutant);
    assert.notEqual(lines[line - 1].trim().slice(0, 140), mutant.text);
    // The statement still exists, at another line: how far it moved depends on later edits to the source.
    assert.ok(lines.some(l => l.trim().slice(0, 140) === mutant.text), mutant.text);
  }
  assert.equal(f.run().status, 0);
  const result = JSON.parse(f.read());
  assert.equal(result.coverageKnown, false);
  assert.ok(result.mutants.every(m => m.reached === null));
  assert.equal(result.survivedReached, 0);
  assert.equal(result.survivedUnreached, 0);
});

for (const change of ['inserted line', 'same-line edit', 'CRLF only', 'unchanged']) {
  test(`triage binds coverage to the complete source (${change})`, t => {
    const f = fixture(t, 'cross-design');
    const source = fs.readFileSync(join(f.cwd, f.record.file), 'utf8').replace(/\r\n?/g, '\n');
    f.record.sourceSha256 = digest(source);
    f.write(f.archive, JSON.stringify(f.record));
    f.write(f.record.file, change === 'inserted line' ? '// shifted source\n' + source
      : change === 'same-line edit' ? source.replace('Cross-design synthesis', 'Edited description')
      : change === 'CRLF only' ? source.replaceAll('\n', '\r\n') : source);
    const child = f.run();
    assert.equal(child.status, 0, child.stdout + child.stderr);
    const result = JSON.parse(f.read());
    const matched = change === 'unchanged' || change === 'CRLF only';
    assert.equal(result.coverageKnown, matched);
    assert.ok(result.mutants.every(m => matched ? typeof m.reached === 'boolean' : m.reached === null));
  });
}
