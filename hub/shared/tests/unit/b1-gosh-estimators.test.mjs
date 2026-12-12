// GOSH: all-subset fits with REML, ML, PM, EB, HE, SJ, HS and HSk tau^2 (gosh/estimators.js), against
// metafor 4.8 gosh(rma(yi, sei = sei, method = M, control = list(threshold = 1e-10, tol = 1e-10, maxiter = 1000))).
// Fixture: fixtures/gosh-estimators-reference.json from ../_gosh_estimators_gen.mjs (versions in its provenance).
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const fileOf = (p) => fileURLToPath(new URL(p, root));   // a plain path: URL.pathname is not one on Windows
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const E = require('../../../../gosh/estimators.js');
const fixture = JSON.parse(read('hub/shared/tests/fixtures/gosh-estimators-reference.json'));
const corpusText = read('limit-ma/validate/corpus/corpus.json'), corpus = JSON.parse(corpusText);
const byId = new Map(corpus.map((d) => [d.id, d]));
const rNA = JSON.parse(read('hub/shared/tests/fixtures/gosh-estimators-r-na.json'));
const run = (c, opts) => { const d = byId.get(c.id); return E.enumerate(d.te, d.se, c.method, opts); };

// Tolerances, fixed before comparing. Page and R run the same Fisher scoring from the same start (ML, REML, EB) and
// the same closed forms (HE, SJ, HS, HSk), so they differ only by rounding; PM is the page's machine-precision root
// against uniroot(tol = 1e-10), which R meets only to ~1e-11 absolute in tau2. tau2, estimate, H2 and QE: 1e-8 x max(1, |R|);
// I2 (percent scale): 1e-6. I2 and H2 depend on tau2 / vt (vt = typical within-study variance), so R's absolute tau2
// tolerance of 1e-10 is added through that derivative: + 1e-10/vt for H2 and + 100 x 1e-10/vt for I2. This matters only
// for PM on correlations with tiny variances (dat.bonett2010: vt ~ 1e-4, I2 differs by up to 1.1e-5; there the page's
// root solves Q(tau2) = k - 1 to 4e-16 and R's to 5e-7).
const TOL = { estimate: 1e-8, tau2: 1e-8, I2: 1e-6, H2: 1e-8, QE: 1e-8 };
const RTAU = 1e-10;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);
function vtOf(d, mask) {
  let sw = 0, sw2 = 0, n = 0;
  d.se.forEach((s, j) => { if (mask & (1 << j)) { const w = 1 / (s * s); sw += w; sw2 += w * w; n++; } });
  return n > 1 ? (n - 1) / (sw - sw2 / sw) : Infinity;
}
const slack = (q, vt) => q === 'H2' ? RTAU / vt : q === 'I2' ? 100 * RTAU / vt : 0;

test('fixture provenance: metafor 4.8.0 gosh over the pinned corpus', () => {
  const p = fixture.provenance;
  assert.equal(p.metafor, '4.8.0');
  assert.equal(p.corpus_md5, crypto.createHash('md5').update(corpusText).digest('hex'), 'corpus changed since the R reference was made');
  for (const m of p.methods_all.concat(p.methods_k_le_8)) assert.ok(E.METHODS.includes(m), m);
  assert.deepEqual(E.CONTROL, { threshold: 1e-10, tol: 1e-10, maxiter: 1000 });
  assert.ok(fixture.cases.length >= 300);
});

test('every subset of the full-row datasets matches metafor (order, NA rows, k, QE, I2, H2, tau2, estimate)', () => {
  let n = 0;
  for (const c of fixture.cases.filter((x) => x.rows)) {
    const r = run(c), tag = `${c.id} ${c.method}`, d = byId.get(c.id);
    assert.deepEqual([...r.mask], c.rows.mask, tag + ' subset order');
    for (let i = 0; i < r.n; i++) {
      const R = c.rows.estimate[i];
      assert.equal(r.fit[i] === 1, R !== null, `${tag} row ${i + 1}: fit vs R NA`);
      if (R === null) continue;
      const vt = vtOf(d, r.mask[i]);
      for (const q of ['estimate', 'tau2', 'I2', 'H2', 'QE']) {
        const a = r[q][i], b = c.rows[q][i];
        assert.ok(Math.abs(a - b) <= TOL[q] * Math.max(1, Math.abs(b)) + slack(q, vt), `${tag} row ${i + 1} ${q}: page ${a} vs R ${b}`);
      }
      n++;
    }
  }
  assert.ok(n > 10000, 'compared ' + n + ' subset fits');
});

test('print.gosh.rma summary (mean, min, quartiles, max of every column) and failed rows match metafor for every dataset', () => {
  for (const c of fixture.cases.filter((x) => !x.error)) {
    const r = run(c), tag = `${c.id} ${c.method}`;
    assert.equal(r.nFit, c.fits, tag + ' fits succeeded');
    const na = []; for (let i = 0; i < r.n; i++) if (!r.fit[i]) na.push(i + 1);
    assert.deepEqual(na, c.na_rows, tag + ' NA rows');
    const d = byId.get(c.id); let vtMin = Infinity;
    for (let i = 0; i < r.n; i++) vtMin = Math.min(vtMin, vtOf(d, r.mask[i]));
    for (const row of E.summary(r)) E.STATS.forEach((s, j) => {
      const a = row.stats[s], b = c.summary[row.key][j], tol = (TOL[row.key] || 1e-8) * Math.max(1, Math.abs(b)) + slack(row.key, vtMin);
      assert.ok(Math.abs(a - b) <= tol, `${tag} ${row.key} ${s}: page ${a} vs R ${b}`);
    });
  }
});

test('where metafor records NA the page can still report its own fit (mirrorNA off), flagged', () => {
  const withNA = fixture.cases.filter((x) => x.na_rows && x.na_rows.length);
  // R records NA only for dat.normand1999::001 with PM: 49 subsets whose PM root exceeds tau2.max = max(100, 10 mad(yi)^2).
  assert.deepEqual(withNA.map((c) => [c.id, c.method, c.na_rows.length]), [['dat.normand1999::001', 'PM', 49]]);
  for (const c of withNA) {
    const r = run(c, { mirrorNA: false });
    for (const row of c.na_rows) {
      assert.equal(r.rFails[row - 1], 1, `${c.id} ${c.method} row ${row} flagged`);
      assert.equal(r.fit[row - 1], 1, `${c.id} ${c.method} row ${row} fitted`);
      assert.ok(Number.isFinite(r.estimate[row - 1]) && r.tau2[row - 1] >= 0);
    }
  }
  // Verified: the same R call with tau2.max = 1e6 fits these subsets and gives the page's values.
  const v = rNA.pm_tau2_max, r = run({ id: v.id, method: 'PM' }, { mirrorNA: false });
  assert.deepEqual(v.rows, withNA[0].na_rows);
  v.rows.forEach((row, i) => { near(r.tau2[row - 1], v.tau2[i], 1e-10, `PM row ${row} tau2`); near(r.estimate[row - 1], v.estimate[i], 1e-10, `PM row ${row} estimate`); });
});

test('REML Fisher scoring that cycles: NA as metafor (both controls fail in R); without mirroring, the REML maximum R finds by optimize()', () => {
  const fx = rNA.fisher_cycles;
  assert.equal(fx.cases.length, 6);
  for (const c of fx.cases) {
    assert.match(c.r_default, /Fisher scoring algorithm did not converge/); assert.match(c.r_tight, /Fisher scoring algorithm did not converge/);
    const f = E.fitSubset(c.yi, c.sei.map((s) => s * s), 'REML');
    assert.equal(f.rFails, true);
    assert.match(f.reason, /Fisher scoring did not converge/);
    assert.ok(Math.abs(f.tau2 - c.r_optimize_reml_tau2) <= 1e-7, `page ${f.tau2} vs R optimize ${c.r_optimize_reml_tau2}`);
  }
});

test('a single-study subset is rma()’s k = 1 fit and k = 2 boundary fits give tau2 = 0', () => {
  for (const m of E.METHODS) {
    assert.deepEqual(E.fitSubset([0.3], [0.04], m), { k: 1, QE: 0, I2: 0, H2: 1, tau2: 0, estimate: 0.3, rFails: false, reason: '', iter: 0 });
    const f = E.fitSubset([0.22, 0.30], [0.08 ** 2, 0.14 ** 2], m);
    if (m !== 'SJ') assert.equal(f.tau2, 0, m);
  }
});

test('32,767 REML subsets (k = 15) run in well under the time a page user waits', () => {
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const te = Array.from({ length: 15 }, () => rnd() - 0.3), se = Array.from({ length: 15 }, () => 0.05 + rnd() * 0.3);
  const r = E.enumerate(te, se, 'REML');
  assert.equal(r.n, 32767);
  assert.ok(r.ms < 5000, 'took ' + r.ms + ' ms');
  assert.throws(() => E.enumerate(te.concat(0.1), se.concat(0.1), 'REML'), /3 to 15 studies/);
  assert.throws(() => E.enumerate([0.1, 0.2], [0.1, 0.1], 'REML'), /3 to 15 studies/);
});

test('CSV and R call: metafor res columns, NA for failed rows, membership matrix', () => {
  const r = E.enumerate([0.1, 0.5, 0.3], [0.1, 0.2, 0.15], 'REML');
  const res = E.csvRes(r).trim().split('\n'), incl = E.csvIncl(r).trim().split('\n');
  assert.equal(res[0], 'row,k,QE,I2,H2,tau2,tau,estimate,metafor_rma_fails');
  assert.equal(res.length, 8); assert.equal(incl[0], 'row,1,2,3'); assert.equal(incl[7], '7,TRUE,TRUE,TRUE');
  assert.equal(incl[1], '1,TRUE,FALSE,FALSE'); assert.equal(incl[4], '4,TRUE,TRUE,FALSE');
  // Large raw units: the threshold follows range(yi)^2 (metafor left 4 of 31 subsets NA with 1e-10).
  assert.match(E.rCall([912.29, 588.62, 2124.62, 917.82, 850.45], [389, 411, 419, 292, 243], 'REML'), /threshold = 0\.000236, tol = 1e-10/);
  assert.match(E.rCall([0.1, 0.5, 0.3], [0.1, 0.2, 0.15], 'PM'), /rma\(yi, sei = sei, data = dat, method = "PM",\n\s+control = list\(threshold = 1e-10, tol = 1e-10, maxiter = 1000\)\)\nsav <- gosh\(fit\)/);
});

test('page integration: one marked opt-in block outside <main>; the page engine is unchanged without it', () => {
  const html = read('gosh/index.html');
  const block = /<!-- B1 estimators optional workspace begin -->[\s\S]*?<!-- B1 estimators optional workspace end -->\r?\n/g;
  assert.equal([...html.matchAll(block)].length, 1);
  const baseline = html.replace(block, '');
  assert.ok(!/estimators(-ui)?\.js|alm-gosh-est|ma-core\.js/.test(baseline));
  assert.ok(html.indexOf('<!-- B1 estimators') > html.indexOf('</main>'), 'outside the page-text contract roots');
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gosh-b1-'));
  try {
    const current = fileOf('gosh/index.html'), base = path.join(dir, 'baseline.html');
    writeFileSync(base, baseline);
    const probe = (p) => { const d = JSON.parse(execFileSync(process.execPath, [fileOf('gosh/tests/page-probe.cjs'), p], { encoding: 'utf8', maxBuffer: 1 << 25 })); delete d.html; return JSON.stringify(d); };
    assert.equal(probe(current), probe(base));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// API second opinion on #859 @56d2a630: the panel note said the run uses threshold = tol = 1e-10 "shown in the R call",
// but the R call scales both by max(1, range(yi)^2, max(sei)^2) (2.67e-10 on BCG log RR). The note must describe the
// scaling. R 4.6.0 / metafor 5.2.1, gosh() on the first 9 BCG studies: the scaled and the 1e-10 calls agree to 1.1e-9
// absolute in tau2 and the estimate for REML, ML, PM, EB and SJ, with the same NA rows (none).
test('API review #859: the panel note describes the scaled control that the R call shows', () => {
  const ui = read('gosh/estimators-ui.js');
  const note = ui.slice(ui.indexOf('<p id="gest-note">'), ui.indexOf('</p>', ui.indexOf('<p id="gest-note">')));
  assert.doesNotMatch(note, /tol = 1e-10, maxiter = 1000\)<\/code>, shown in the R call/);
  assert.match(note, /range\(yi\)/);
  assert.match(note, /max\(sei\)/);
});

// Codex review of 56d2a630 (still at 514cc53e): the R call also scaled tol, which metafor uses for its ML/REML
// log-likelihood comparison with tau2 = 0, so on effects 95000, -7500, 68000 (SE 23000, 3100, 28000) with ML it fitted
// subset {2,3} with tau2 9.0e8 where the panel has 0 (mean I2 34.87% vs the panel's 24.95%). Only threshold is scaled.
// R 4.6.0 / metafor 5.2.1, gosh() with threshold = 1.05 and tol = 1e-10: all 7 ML subsets equal the panel's to 2.9e-11
// relative (also REML, PM, EB, HE, SJ, HS, HSk, and dat.woods2010::001 raw and x 1000).
test('Codex #859: the R call scales threshold only; tol stays 1e-10', () => {
  const call = E.rCall([95000, -7500, 68000], [23000, 3100, 28000], 'ML');
  assert.match(call, /threshold = 1\.05, tol = 1e-10, maxiter = 1000/);
  const res = E.enumerate([95000, -7500, 68000], [23000, 3100, 28000], 'ML');
  assert.equal(res.nFit, 7);
  assert.equal(res.tau2[5], 0, 'subset {2,3}: tau2 0, as R with tol = 1e-10');
});
