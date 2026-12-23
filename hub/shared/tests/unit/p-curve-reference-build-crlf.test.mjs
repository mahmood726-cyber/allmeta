// The reference build scripts read the output of the R scripts; Rscript on Windows writes CRLF line ends, which made
// the "ALMxxDONE" line and the tagged JSON lines fail to match. Each build script is copied to a temp folder (it writes
// its JSON next to itself), fed CRLF output, and must give the same JSON as LF output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, copyFileSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const cases = [
  { script: 'puni-star-reference-build.mjs', json: 'puni-star-reference.json', lines: ['ALMPSINFO {"R":"x"}', 'ALMPSDATA {"set":"a","yi":[1],"vi":[1]}', 'ALMPSR {"set":"a","est":1}', 'ALMPSX {"set":"a","est":1}', 'ALMPSLL {"d":0}', 'ALMPSDONE'] },
  { script: 'hybrid-reference-build.mjs', json: 'hybrid-reference.json', lines: ['ALMHYINFO {"R":"x"}', 'ALMHYDATA {"set":"a","yi":[1],"vi":[1]}', 'ALMHYML {"set":"a","est":1}', 'ALMHYX {"set":"a","est":1}', 'ALMHYDONE'] },
  { script: 'snapshot-reference-build.mjs', json: 'snapshot-reference.json', lines: ['ALMSNINFO {"R":"x"}', 'ALMSNSNAP {"set":"a","p":[0.1]}', 'ALMSNREQ {"set":"a","n":10}', 'ALMSNX {"set":"a","n":10}', 'ALMSNDONE'] },
];
for (const c of cases) {
  test(`${c.script} accepts CRLF output`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'almref-'));
    copyFileSync(join(root, 'p-curve', 'validate', c.script), join(dir, c.script));
    const run = (eol, name) => {
      writeFileSync(join(dir, name), c.lines.join(eol) + eol);
      const r = spawnSync(process.execPath, [join(dir, c.script), join(dir, name)], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      return readFileSync(join(dir, c.json), 'utf8');
    };
    const lf = run('\n', 'lf.txt'), crlf = run('\r\n', 'crlf.txt');
    assert.equal(crlf, lf);
  });
}
