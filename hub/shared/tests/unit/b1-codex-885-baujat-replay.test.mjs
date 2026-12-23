// Codex #885 (review of 97dc4a62): the generated R replay called baujat(res), which refits every deleted-study model
// from res's tau2.init (the full fit's tau^2). For REML on 7.5, 1, -5.5, -5.2 (SE 4.669, .055, .062, .087) that start
// traps the fit without B at an inferior mode: R tau^2 29.743 and B's Baujat y 0.0495, where the panel (global search)
// has tau^2 0.0406 and y 569.634 (the REML log-likelihood is higher there: -4.618 vs -5.385, Codex). The replay now
// refits each deletion itself, started at the panel's own deleted-study tau^2. This test runs the replay in R and
// compares every Baujat point with the panel (skipped without R / metafor).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const R = require('../../../../influence/radial-re.js');
const noR = spawnSync('Rscript', ['-e', 'library(metafor)']).status !== 0 && 'R with metafor not found';

const rows = [[7.5, 4.669, 'A'], [1, 0.055, 'B'], [-5.5, 0.062, 'C'], [-5.2, 0.087, 'D']].map(([te, se, label]) => ({ te, se, label }));
const rows2 = [[6.8, 5.43, 'A'], [-1.3, 0.574, 'B'], [0.3, 0.088, 'C'], [0.1, 8.13, 'D']].map(([te, se, label]) => ({ te, se, label }));

test('the R replay reproduces the panel\'s Baujat points, each deleted-study fit included', { skip: noR }, () => {
  const bjB = R.baujat(rows, { model: 'REML', level: 95 });
  assert.ok(Math.abs(bjB.y[1] - 569.634123715) < 1e-4, 'panel B y ' + bjB.y[1]);
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bj-'));
  for (const [data, model] of [[rows, 'REML'], [rows, 'ML'], [rows2, 'ML'], [rows, 'DL'], [rows2, 'EB']]) {
    const bj = R.baujat(data, { model, level: 95 });
    const f = path.join(dir, model + '.R');
    writeFileSync(f, 'pdf(NULL)\n' + R.rCall(data, { model, level: 95 }).replace(/^rad <- radial.*$/m, '').replace(/^print\(rad.*$/m, '') +
      'cat("BJX", sprintf("%.15g", bj$x), "\\n"); cat("BJY", sprintf("%.15g", bj$y), "\\n")\n');
    const out = spawnSync('Rscript', ['--vanilla', f], { encoding: 'utf8' });
    assert.equal(out.status, 0, out.stderr);
    const gx = /BJX (.*)/.exec(out.stdout)[1].trim().split(/\s+/).map(Number), gy = /BJY (.*)/.exec(out.stdout)[1].trim().split(/\s+/).map(Number);
    bj.x.forEach((v, i) => assert.ok(Math.abs(gx[i] - v) <= 1e-6 * Math.max(1, Math.abs(v)), `${model} x[${i}]: R ${gx[i]} panel ${v}`));
    bj.y.forEach((v, i) => assert.ok(Math.abs(gy[i] - v) <= 1e-6 * Math.max(1, Math.abs(v)), `${model} y[${i}]: R ${gy[i]} panel ${v}`));
  }
});

// Codex #885 (review of 4ed89f53): the ML/REML/EB replay built the Baujat coordinates without drawing them, so it drew
// one plot (radial) where the panel shows two; the other estimators (baujat(res)) drew two.
test('the R replay draws both plots (radial and Baujat) for every estimator', { skip: noR }, () => {
  const data = [[0.1, 0.2, 'A'], [0.3, 0.25, 'B'], [-0.2, 0.3, 'C']].map(([te, se, label]) => ({ te, se, label }));
  for (const model of ['REML', 'ML', 'EB', 'DL', 'FE']) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'bjp-')), f = path.join(dir, 'replay.R');
    writeFileSync(f, 'pdf(file.path("' + dir.replace(/\\/g, '/') + '", "p%03d.pdf"), onefile = FALSE)\n' + R.rCall(data, { model, level: 95 }) + 'invisible(dev.off())\n');
    const out = spawnSync('Rscript', ['--vanilla', f], { encoding: 'utf8' });
    assert.equal(out.status, 0, out.stderr);
    assert.equal(readdirSync(dir).filter((x) => /^p\d+\.pdf$/.test(x)).length, 2, model + ': graphics pages');
  }
});
