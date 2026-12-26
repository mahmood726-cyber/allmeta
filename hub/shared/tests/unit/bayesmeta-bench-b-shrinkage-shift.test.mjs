// Bench against the 2026-12-24 audit of bayesmeta 3.5 (lane B): other pages that show study- or subgroup-level
// shrinkage estimates. bayesmeta's shrinkage MODES are wrong for outlying studies (finding 1) and several of its
// summaries fail for effects far from zero (findings 3, 5, 6). The pages below report shrinkage MEANS in closed
// form (no mode search, no integral over the whole real line), so those faults have no counterpart; what is pinned
// is that their output only moves by the shift when every effect is shifted, including with an outlying study.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require(path.join(root, 'shared/ma-core.js'));
const PT = require(path.join(root, 'shared/personalised-te.js'));
const EM = require(path.join(root, 'shared/everything-model.js'));

let s = 1; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} for ${b}`);

test('personalised-te: subgroup shrinkage estimates move by the shift (200, 1e4, 1e6); weights and SEs do not change', () => {
  const rows = [];
  for (let i = 0; i < 6; i++) for (const g of ['young', 'old', 'female', 'male']) rows.push({ study: 'S' + i, subgroup: g, yi: -0.3 + 0.4 * (g === 'old') + 0.3 * (rnd() - 0.5), vi: 0.01 + 0.03 * rnd() });
  const base = PT.fit(rows, {});
  for (const shift of [200, 1e4, 1e6]) {
    const r = PT.fit(rows.map((x) => ({ ...x, yi: x.yi + shift })), {});
    near(r.overall.mu - shift, base.overall.mu, 1e-8, 'overall'); near(r.overall.se, base.overall.se, 1e-8, 'overall SE');
    for (const g of Object.keys(base.subgroups)) {
      near(r.subgroups[g].theta_shrunk - shift, base.subgroups[g].theta_shrunk, 1e-8, g);
      near(r.subgroups[g].se_shrunk, base.subgroups[g].se_shrunk, 1e-8, g + ' SE');
      near(r.subgroups[g].shrinkage_weight, base.subgroups[g].shrinkage_weight, 1e-8, g + ' weight');
    }
  }
});

test('everything-model: with one outlying study, the mean and the study effects are unchanged by a shift of every effect', () => {
  const rows = [];
  for (let i = 0; i < 8; i++) for (const t of [2020, 2022]) rows.push({ study: 'S' + i, time: t, outcome: 'o1', yi: 0.2 + 0.3 * (rnd() - 0.5) + (i === 7 ? 3 : 0), vi: 0.01 + 0.02 * rnd(), rob: 'low' });
  const base = EM.fit(rows, {});
  for (const shift of [200, 1e4, 1e6]) {
    const r = EM.fit(rows.map((x) => ({ ...x, yi: x.yi + shift })), {});
    near(r.mu.o1.estimate - shift, base.mu.o1.estimate, 1e-7, 'mean'); near(r.mu.o1.se, base.mu.o1.se, 1e-7, 'SE');
    near(r.tau2_delta, base.tau2_delta, 1e-7, 'tau2');
    for (const k of Object.keys(base.delta)) near(r.delta[k].estimate, base.delta[k].estimate, 1e-7, 'study effect ' + k);
  }
});
