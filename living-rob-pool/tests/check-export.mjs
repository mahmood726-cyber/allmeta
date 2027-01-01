// From the repo root: node living-rob-pool/tests/check-export.mjs prepare
// Rscript --vanilla living-rob-pool/tests/.r-check/run.R
// node living-rob-pool/tests/check-export.mjs verify
import fs from 'node:fs';
import assert from 'node:assert/strict';
import S from '../symmetry-anytime.js';

const dir = new URL('./.r-check/', import.meta.url);
const cases = JSON.parse(fs.readFileSync(new URL('./symmetry-anytime-r-validation.json', import.meta.url)));
cases.push({ yi: [-100, ...Array(12).fill(1.12345), 100], vi: [1e8, ...Array(12).fill(0.0001), 1e8], scale: [0.4], wt: [0] });
if (process.argv[2] === 'prepare') {
  fs.mkdirSync(dir, { recursive: true });
  const runs = [];
  cases.forEach((c, i) => {
    const rows = c.yi.map((yi, j) => ({ yi, vi: c.vi[j] }));
    fs.writeFileSync(new URL(`${i}.R`, dir), S.rScript(rows, { scale: c.scale[0], workingTau: c.wt[0] }));
    runs.push(`source("living-rob-pool/tests/.r-check/${i}.R")`,
      `write.csv(result, "living-rob-pool/tests/.r-check/${i}.csv", row.names = FALSE)`);
  });
  fs.writeFileSync(new URL('run.R', dir), runs.join('\n') + '\n');
  console.log('Prepared four exported R scripts; run .r-check/run.R from the repository root.');
} else if (process.argv[2] === 'verify') {
  let checked = 0;
  cases.forEach((c, i) => {
    const expected = S.sequence(c.yi.map((yi, j) => ({ yi, vi: c.vi[j] })), { scale: c.scale[0], workingTau: c.wt[0] });
    const lines = fs.readFileSync(new URL(`${i}.csv`, dir), 'utf8').trim().split(/\r?\n/).slice(1);
    assert.equal(lines.length, expected.length);
    lines.forEach((line, j) => {
      const fields = line.split(',');
      const nums = fields.slice(0, 5).map(s => s === 'Inf' ? Infinity : s === '-Inf' ? -Infinity : Number(s));
      const r = expected[j];
      [r.k, r.e, r.p, r.lo, r.hi].forEach((value, k) => {
        assert.ok(Object.is(value, nums[k]) || Math.abs(value - nums[k]) <= 1e-8 * Math.max(1, Math.abs(value)),
          `case ${i}, study ${j + 1}, field ${k}: JS ${value}, R ${nums[k]}`);
      });
      assert.equal(fields[5], r.crossed ? 'TRUE' : 'FALSE');
      checked++;
    });
  });
  console.log(`Exported R scripts match JS at ${checked} study updates, including intervals inside the effect range.`);
} else {
  throw new Error('Specify prepare or verify.');
}
