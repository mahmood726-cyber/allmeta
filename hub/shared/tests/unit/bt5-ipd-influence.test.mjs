// IPD-Meta-Pro, Beyond-R 36 "Influence Diagnostics": Cook's distance held tau2 fixed (0.27 where metafor gives 0.85) and the
// summary's largest Cook's distance was always empty. Reference: influence(rma(y, sei = s)), metafor 4.8-0.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();
const call = (code, data) => { p.sandbox.__d = data; return JSON.parse(p.run(`JSON.stringify(${code})`)); };
const Y = [-0.13473259397015672, 0, -1.9328380674879604, -0.24794174380226688, -3.044522437723423, 0.14953173397096384, -0.6241543090729939];
const S = [0.5193025878651223, 0.4767312946227962, 0.7484699970761193, 0.35255402854646695, 1.0681165741027596, 0.38688797724970914, 0.5632600684958101];
const R = {
  studentizedDeletedResidual: [0.5181, 0.7073, -2.2053, 0.4271, -2.577, 1.0178, -0.0617],
  dffits: [0.4487, 0.5118, -1.1243, 0.4253, -0.9454, 0.5965, 0.2036],
  cooksDistance: [0.3109, 0.3942, 0.8496, 0.3436, 0.7211, 0.4607, 0.0618],
  covarianceRatio: [1.8412, 1.7648, 0.4586, 2.0478, 0.4436, 1.5202, 1.811],
  tau2Without: [0.5687, 0.526, 0, 0.6308, 0, 0.3979, 0.5629],
  leverage: [0.1495, 0.1622, 0.0974, 0.2042, 0.0574, 0.1919, 0.1375],
  dfbetas: [0.446, 0.5156, -1.4056, 0.4525, -1.2949, 0.6094, 0.1995],
};

test('every diagnostic equals metafor::influence', () => {
  const r = call('BeyondR40.influenceDiagnostics(__d)', Y.map((yi, i) => ({ yi, vi: S[i] ** 2, study: 'ABCDEFG'[i] })));
  for (const [key, ref] of Object.entries(R)) r.studyDiagnostics.forEach((d, i) => assert.ok(typeof d[key] === 'number' && Math.abs(d[key] - ref[i]) < 3e-4, `${key}, study ${i}: ${d[key]}, R gives ${ref[i]}`));
  assert.equal(r.influentialStudies.join(), 'C,E,F'); // is.infl in R
  assert.ok(Math.abs(r.summary.maxCooksD - 0.8496) < 3e-4, String(r.summary.maxCooksD));
});
