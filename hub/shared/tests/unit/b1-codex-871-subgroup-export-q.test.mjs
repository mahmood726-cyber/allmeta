// Codex review of #871 at fdc91bf9 (and the API review of the same head): the exported R code's Q did not reproduce the
// panel's.
// (1) Hartung-Knapp: the export's zero-spread rule (`same`) also caught one-study subgroups (range 0), set their SE to 0
//     and dropped them from Q; the panel, like meta, keeps a one-study subgroup's Wald SE. yi 0, .3, .7, SE .2, groups
//     a, b, b, REML common HK: panel and meta Q 2.08333333333333, p 0.148914673178766; export Q 0, p 1.
// (2) HSk (no meta method.tau) with common tau^2: the export printed only metafor's moderator model, whose knha SEs
//     (0.2236 for both groups on yi .1, .3, .3, .9, SE .2, groups a, a, b, b) are not the panel's subgroup HK SEs (0.1,
//     0.3), and no between-subgroup Q (panel Q 1.6, p 0.205903210732068).
// This test runs the exported code in R (R 4.6.0, meta 8.5, metafor 5.2-1 here) and compares its Q and p with the panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const S = require('../../../../cumulative-subgroup/subgroup-tests.js');
const mk = (yi, se, g) => yi.map((y, i) => ({ yi: y, vi: se[i] * se[i], group: g[i] }));
const noR = spawnSync('Rscript', ['-e', 'library(meta); library(metafor)']).status !== 0 && 'R with meta and metafor not found';

const sets = {
  single: mk([0, 0.3, 0.7], [0.2, 0.2, 0.2], ['a', 'b', 'b']),
  hsk: mk([0.1, 0.3, 0.3, 0.9], [0.2, 0.2, 0.2, 0.2], ['a', 'a', 'b', 'b']),
  api: mk([0.2, 0.5, -0.1, 0.9, 0.3, 0.7], [0.2, Math.sqrt(0.02), Math.sqrt(0.05), Math.sqrt(0.03), Math.sqrt(0.03), Math.sqrt(0.06)], ['a', 'a', 'a', 'b', 'c', 'c']),
};
const runs = [];
for (const [name, d] of Object.entries(sets)) for (const method of ['REML', 'DL', 'HSk', 'EE']) for (const tau of ['common', 'separate']) {
  if (method === 'EE' && tau === 'separate') continue;
  if (name === 'single' && method !== 'EE' && tau === 'separate') continue;   // a one-study subgroup has no separate tau^2 to speak of in R
  for (const ci of ['HK', 'classic']) {
    if (ci === 'classic' && method !== 'HSk') continue;
    runs.push({ name, d, opts: { method, tau, ci } });
  }
}

test('the exported R code prints the panel\'s between-subgroup Q and p (one-study subgroups, HSk with common tau^2)', { skip: noR }, () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sgq-'));
  let code = 'suppressPackageStartupMessages({library(meta); library(metafor)})\n', want = [];
  runs.forEach((r, i) => {
    const res = S.analyze(r.d, r.opts);
    want.push([res.between.Q, res.between.p]);
    code += 'local({\n' + S.rCode(r.d, r.opts).replace(/^library\(meta\); library\(metafor\)\n/, '') +
      `cat("RUN${i}", if (exists("Q", inherits = FALSE)) sprintf("%.15g", c(Q, pchisq(Q, length(unique(g)) - 1, lower.tail = FALSE))) else "none", "\\n")\n})\n`;
  });
  const f = path.join(dir, 'q.R'); writeFileSync(f, code);
  const out = spawnSync('Rscript', ['--vanilla', f], { encoding: 'utf8', maxBuffer: 1 << 26 });
  assert.equal(out.status, 0, out.stderr);
  runs.forEach((r, i) => {
    const m = new RegExp('RUN' + i + ' (.*)').exec(out.stdout), what = `${r.name} ${r.opts.method} ${r.opts.tau} ${r.opts.ci}`;
    assert.ok(m, what + ': no line');
    const got = m[1].trim().split(/\s+/);
    assert.notEqual(got[0], 'none', what + ': the export computes no Q');
    got.map(Number).forEach((g, j) => assert.ok(Math.abs(g - want[i][j]) <= 1e-7 * Math.max(1, Math.abs(want[i][j])), `${what} ${j ? 'p' : 'Q'}: R ${g}, panel ${want[i][j]}`));
  });
  const single = S.analyze(sets.single, { method: 'REML', tau: 'common', ci: 'HK' }).between;
  assert.ok(Math.abs(single.Q - 2.08333333333333) < 1e-9 && Math.abs(single.p - 0.148914673178766) < 1e-9, `${single.Q} ${single.p}`);
  const hsk = S.analyze(sets.hsk, { method: 'HSk', tau: 'common', ci: 'HK' });
  assert.deepEqual(hsk.groups.map((g) => +g.se.toFixed(12)), [0.1, 0.3]);
  assert.ok(Math.abs(hsk.between.Q - 1.6) < 1e-9 && Math.abs(hsk.between.p - 0.205903210732068) < 1e-9);
});

// Codex review of 8c88816c: REML with common tau^2 has two likelihood peaks on 4.7, -3.39, -3.57, -4.37, 0.99 (SE 2.71,
// .22, .12, .26, .5; groups a, a, a, a, b). The panel takes the higher (tau^2 0.266355, Q 34.7735, p 3.7e-9); metagen()
// and rma() from their default start stopped at tau^2 6.2295 (Q 1.5930, p 0.2069). Started at the panel's tau^2
// (tau2.init in ctl) R 4.6.0 / meta 8.5 / metafor 5.2-1 give the panel's: metagen Q.b.random 34.77352, rma tau2 0.2663553.
test('the export starts R at the panel\'s common tau^2 (REML with two likelihood peaks)', { skip: noR }, () => {
  const d = mk([4.7, -3.39, -3.57, -4.37, 0.99], [2.71, 0.22, 0.12, 0.26, 0.5], ['a', 'a', 'a', 'a', 'b']);
  const res = S.analyze(d, { method: 'REML', tau: 'common', ci: 'classic' });
  assert.ok(Math.abs(res.between.Q - 34.77352354606284) < 1e-6, String(res.between.Q));
  const code = S.rCode(d, { method: 'REML', tau: 'common', ci: 'classic' });
  const f = path.join(mkdtempSync(path.join(os.tmpdir(), 'sgq-')), 'q.R');
  writeFileSync(f, 'suppressPackageStartupMessages({library(meta); library(metafor)})\n' + code.replace(/^library\(meta\); library\(metafor\)\n/, '') +
    'cat("QB", sprintf("%.12g", c(m$Q.b.random, r$tau2, r$QM)), "\\n")\n');
  const out = spawnSync('Rscript', ['--vanilla', f], { encoding: 'utf8' });
  assert.equal(out.status, 0, out.stderr);
  const [qb, t2, qm] = /QB (.*)/.exec(out.stdout)[1].trim().split(/\s+/).map(Number);
  assert.ok(Math.abs(qb - res.between.Q) < 1e-6 * res.between.Q, `metagen Q ${qb} vs panel ${res.between.Q}`);
  assert.ok(Math.abs(t2 - res.tau2) < 1e-8, `rma tau2 ${t2} vs panel ${res.tau2}`);
  assert.ok(Math.abs(qm - res.between.Q) < 1e-6 * res.between.Q, `rma QM ${qm}`);
});
