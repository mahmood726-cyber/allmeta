// nma "partial order" panel, R code: plot(po, "biplot") calls prcomp(P, scale = TRUE), which stops in R when a value is
// missing ("infinite or missing values in 'x'") or an outcome is the same for every treatment. The page already says
// there are no principal components then, so its R code must not ask for them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const N = createRequire(import.meta.url)('../../../../nma/netposet-panel.js');
const code = (t) => { const d = N.parse(t); return N.rCode(N.poset(d.P, d)); };
const CASES = {
  'a missing value': 'trt O1 O2 O3\na 0.5 0.6 0.9\nb 0.1 NA 0.2\nc 0.9 0.1 0.8',
  'an outcome with one value': 'trt O1 O2 O3\na 0.5 0.6 0.9\nb 0.5 0.4 0.2\nc 0.5 0.1 0.8',
};
for (const [why, t] of Object.entries(CASES)) test(`${why}: no biplot in the R code, the other displays stay`, () => {
  const r = code(t);
  assert.doesNotMatch(r, /^plot\(po, "biplot"\)/m);
  assert.match(r, /plot\(po\)[\s\S]*hasse\(po\)/);
});

test('complete data: the biplot line is still there', () => {
  assert.match(code('trt O1 O2 O3\na 0.5 0.6 0.9\nb 0.1 0.4 0.2\nc 0.9 0.1 0.8'), /^plot\(po, "biplot"\)/m);
});

test('native R runs the code up to hasse() (Rgraphviz)', { skip: process.env.RSCRIPT ? false : 'set RSCRIPT to run' }, () => {
  for (const t of Object.values(CASES)) {
    const f = join(mkdtempSync(join(tmpdir(), 'np-')), 'np.R'); writeFileSync(f, code(t).replace(/^hasse\(po\).*$/m, 'cat("END\\n")'));
    const r = spawnSync(process.env.RSCRIPT, [f], { encoding: 'utf8' });
    assert.match(r.stdout, /END/, r.stdout + r.stderr);
  }
});
