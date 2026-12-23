// R oracle scripts are shipped and re-run by other people: they must not write into a fixed
// "C:/Projects/allmeta/..." checkout (on any other machine that path is missing, or it is somebody else's tree).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const files = execFileSync('git', ['ls-files', '--', '*.R'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 })
  .split('\n').filter(Boolean).filter((f) => existsSync(path.join(root, f)));

test('tracked .R scripts are present', () => assert.ok(files.length > 100));
test('no tracked .R script hard-codes a drive-letter or user-home path', () => {
  const bad = [];
  for (const f of files) {
    readFileSync(path.join(root, f), 'utf8').split('\n').forEach((l, i) => {
      if (/^\s*#/.test(l)) return;
      if (/["'][A-Za-z]:[\\/]|["']\/(?:Users|home)\//.test(l)) bad.push(`${f}:${i + 1}: ${l.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual(bad, []);
});
