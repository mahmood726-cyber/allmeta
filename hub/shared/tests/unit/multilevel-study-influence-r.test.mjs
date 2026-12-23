// Study-level case diagnostics of the multilevel page (che-engine.js diagnostics()) against R: metafor
// cooks.distance / dfbetas / rstudent / rstandard (cluster = study) and hatvalues for rma.mv, and the same
// quantities from exact leave-one-study-out fits (multilevel-ma/validate/diag-reference.R).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..', '..', '..', '..', 'multilevel-ma');
const E = createRequire(import.meta.url)(join(app, 'che-engine.js'));
const ref = JSON.parse(readFileSync(join(app, 'validate', 'diag-reference.json'), 'utf8'));
const arr = (v) => Array.isArray(v) ? v : [v];
const rowsOf = (name) => { const s = ref.sets[name]; return s.study.map((c, i) => ({ cluster: c, y: s.yi[i], v: s.vi[i] })); };
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const SMALL = new Set(['assink.thousandths', 'assink.tenthousandths']);
const ILL = (f) => f.set === 'berkey1998';            // large effects on tiny variances: covariance badly conditioned at high correlation
const cache = new Map();
const page = (f) => { const key = [f.set, f.rho, f.model, f.method].join('|'); if (!cache.has(key)) cache.set(key, E.diagnostics(rowsOf(f.set), { rho: f.rho, model: f.model, method: f.method })); return cache.get(key); };
const scale = (f) => { const v = ref.sets[f.set].vi; return v.reduce((a, b) => a + b, 0) / v.length; };
const each = (fn) => { for (const f of ref.fits) { const d = page(f), ids = arr(f.ids); ids.forEach((id, j) => fn(f, d.studies.find((q) => q.study === id), j, d)); } };

test('reference: data sets, fits and studies left out', () => {
  assert.equal(Object.keys(ref.sets).length, 26);
  assert.equal(ref.fits.length, 130);
  assert.equal(ref.fits.filter((f) => f.exact.error || f.shipped.error).length, 0);
  let n = 0; each(() => { n++; }); console.log('leave-one-study-out cases:', n);
  assert.equal(n, 2275);
});

test('every quantity equals its definition evaluated in R with exact fits', () => {
  const mx = { hat: 0, intX2: 0, mu: 0, tau2: 0, omega2: 0, cook: 0, dfbetas: 0, X2: 0 }; let notFit = 0, ill = 0;
  each((f, p, j) => {
    const x = f.exact, s2 = scale(f), ys = Math.max(Math.sqrt(s2), Math.abs(x.mu)), tag = `${f.set} rho ${f.rho} ${f.model} ${f.method} study ${p.study}`;
    const xe = arr(x.errors)[j];
    assert.equal(Boolean(p.error || p.partial), Boolean(xe), tag + ': both or neither not estimable');
    if (ILL(f)) { ill++; if (!p.error && !p.partial) { assert.ok(Math.abs(p.cook - arr(x.cook)[j]) < 1e-5 * Math.max(1, p.cook), tag); assert.ok(rel(p.deleted.X2, arr(x.X2)[j]) < 1e-5, tag); } return; }
    mx.hat = Math.max(mx.hat, Math.abs(p.hat - arr(x.hat)[j])); mx.intX2 = Math.max(mx.intX2, rel(p.internal.X2, arr(x.intX2)[j]));
    if (p.error || p.partial) { notFit++; return; }
    mx.mu = Math.max(mx.mu, Math.abs(p.deleted.mu - arr(x.muDel)[j]) / ys); mx.tau2 = Math.max(mx.tau2, Math.abs(p.deleted.tau2 - arr(x.tau2Del)[j]) / s2); mx.omega2 = Math.max(mx.omega2, Math.abs(p.deleted.omega2 - arr(x.omega2Del)[j]) / s2);
    mx.cook = Math.max(mx.cook, Math.abs(p.cook - arr(x.cook)[j]) / Math.max(1e-3, arr(x.cook)[j])); mx.dfbetas = Math.max(mx.dfbetas, Math.abs(p.dfbetas - arr(x.dfbetas)[j])); mx.X2 = Math.max(mx.X2, rel(p.deleted.X2, arr(x.X2)[j]));
  });
  console.log('page vs exact R:', JSON.stringify(mx), 'not estimable without the study:', notFit, 'ill-conditioned cases compared separately:', ill);
  assert.ok(mx.hat < 1e-10); assert.ok(mx.intX2 < 1e-8); assert.ok(mx.mu < 1e-8); assert.ok(mx.tau2 < 1e-6); assert.ok(mx.omega2 < 1e-6); assert.ok(mx.cook < 1e-7); assert.ok(mx.dfbetas < 1e-7); assert.ok(mx.X2 < 1e-7);
});

const atZero = (f) => f.exact.tau2 === 0 || (f.model === 'CHE' && f.exact.omega2 === 0);

test('shipped metafor functions (default optimiser) agree when no variance of the full model is estimated at 0', () => {
  const mx = { cook: 0, dfbetas: 0, X2: 0, intX2: 0, hat: 0 }; let n = 0, na = 0; const fitsUsed = new Set();
  each((f, p, j) => {
    if (SMALL.has(f.set) || ILL(f) || p.error || p.partial || atZero(f)) return;
    const h = f.shipped; n++; fitsUsed.add(f);
    for (const [k, v] of [['cook', p.cook], ['dfbetas', p.dfbetas], ['X2', p.deleted.X2], ['intX2', p.internal.X2], ['hat', p.hat]]) {
      const r = arr(h[k])[j]; if (r === null) { na++; continue; }
      mx[k] = Math.max(mx[k], k === 'dfbetas' || k === 'hat' ? Math.abs(v - r) : Math.abs(v - r) / Math.max(1e-3, v));
    }
  });
  console.log('page vs shipped metafor, no variance at 0:', fitsUsed.size, 'fits,', n, 'cases', JSON.stringify(mx), 'values R did not return:', na);
  assert.equal(na, 0);
  assert.ok(mx.cook < 1e-3); assert.ok(mx.dfbetas < 1e-4); assert.ok(mx.X2 < 1e-3); assert.ok(mx.intX2 < 1e-4); assert.ok(mx.hat < 1e-6);
});

test('metafor fault: when a variance of the full model is at 0, its leave-one-out refits start there and stay there', () => {
  // cooks.distance / dfbetas / rstudent pass the full-data estimates as starting values (control$sigma2.init).
  // A start at 0 does not move, so the variance stays 0 where the fit without the study has a positive maximum.
  let fits = 0, cases = 0, wrong = 0, worstCook = 0, signFlip = 0, wrongFits = new Set(), flagDiff = 0;
  each((f, p, j) => {
    if (SMALL.has(f.set) || ILL(f) || !atZero(f)) return;
    if (j === 0) fits++;
    if (p.error || p.partial) return; cases++;
    const x = f.exact, h = f.shipped, rc = arr(h.cook)[j], rd = arr(h.dfbetas)[j];
    // the page follows the exact value in every one of these cases
    assert.ok(Math.abs(p.cook - arr(x.cook)[j]) < 1e-7 * Math.max(1, p.cook)); assert.ok(Math.abs(p.dfbetas - arr(x.dfbetas)[j]) < 1e-7);
    if (Math.abs(rc - p.cook) > 1e-3 * Math.max(1e-3, p.cook)) {
      wrong++; wrongFits.add(f); worstCook = Math.max(worstCook, Math.max(rc, p.cook) / Math.max(Math.min(rc, p.cook), 1e-300));
      // where R is off, the deleted fit really has a positive variance that R left at 0
      assert.ok((f.exact.tau2 === 0 && arr(x.tau2Del)[j] > 0) || (f.exact.omega2 === 0 && arr(x.omega2Del)[j] > 0), `${f.set} ${p.study}`);
      if (Math.sign(rd) !== Math.sign(p.dfbetas)) signFlip++;
      if ((Math.abs(rd) > 1) !== (Math.abs(p.dfbetas) > 1) || (rc > 0.4549364231195725) !== (p.cook > 0.4549364231195725)) flagDiff++;
    }
  });
  console.log(`full-model variance at 0: ${fits} fits, ${cases} leave-one-out cases; metafor's Cook's distance wrong in ${wrong} cases of ${wrongFits.size} fits (largest ratio ${worstCook.toFixed(0)}), DFBETAS of the wrong sign in ${signFlip}, a flag differs in ${flagDiff}`);
  assert.equal(wrong, 35); assert.equal(wrongFits.size, 8); assert.ok(worstCook > 100); assert.ok(signFlip >= 1);
});

test('known example: dat.konstantopoulos2011 (three-level model), district 71 is the influential one', () => {
  const d = E.diagnostics(rowsOf('konstantopoulos2011'), { rho: 0 }), s71 = d.studies.find((x) => x.study === '71');
  assert.deepEqual(s71.flags, ['Cook', 'DFBETAS', 'outlier']);
  assert.deepEqual(d.studies.filter((x) => x.flags.length).map((x) => x.study), ['71', '108']);
  assert.ok(Math.abs(d.studies.reduce((a, x) => a + x.hat, 0) - 1) < 1e-12);
  assert.ok(Math.abs(d.bonferroni - 0.05 / 11) < 1e-15);
});

test('the same data in other units give the same diagnostics', () => {
  for (const cfg of [{ rho: 0, model: 'CHE', method: 'REML' }, { rho: 0.6, model: 'CE', method: 'REML' }]) {
    const a = E.diagnostics(rowsOf('assink2016'), cfg);
    for (const name of ['assink.thousandths', 'assink.tenthousandths', 'assink.thousands']) {
      const b = E.diagnostics(rowsOf(name), cfg);
      a.studies.forEach((x, i) => { const y = b.studies[i]; assert.ok(Math.abs(x.cook - y.cook) < 1e-7 * Math.max(1, x.cook), name + ' Cook'); assert.ok(Math.abs(x.dfbetas - y.dfbetas) < 1e-7, name + ' DFBETAS'); assert.ok(rel(y.deleted.X2, x.deleted.X2) < 1e-6, name + ' X2'); assert.ok(Math.abs(x.hat - y.hat) < 1e-9, name + ' hat'); assert.deepEqual(x.flags, y.flags); });
    }
  }
});

test('metafor fault on data in small units: rstandard gives no study test (absolute positive-definiteness check)', () => {
  let cases = 0, na = 0;
  each((f, p, j) => { if (!SMALL.has(f.set)) return; cases++; if (arr(f.shipped.intX2)[j] === null) { na++; assert.ok(Number.isFinite(p.internal.X2) && rel(p.internal.X2, arr(f.exact.intX2)[j]) < 1e-8); } });
  console.log(`small units: ${cases} cases, rstandard X2 missing in R for ${na}; the page gives the value in all`);
  assert.equal(na, 101);
});

test('a study whose removal leaves a model that cannot be fitted is reported, not given numbers', () => {
  const rows = [['1', 0.3, 0.01], ['1', 0.2, 0.01], ['1', 0.25, 0.0144], ['2', 0.5, 0.04], ['2', 0.3, 0.02]].map(([cluster, y, v]) => ({ cluster, y, v }));
  const d = E.diagnostics(rows, { rho: 0 });
  assert.ok(d.studies.every((x) => /two studies|three effect sizes/.test(x.error) && x.cook === undefined && x.flags.length === 0));
  // R returns numbers for such cases (assink.two.studies in the reference), although one study cannot give a between-study variance
  const f = ref.fits.find((x) => x.set === 'assink.two.studies' && x.rho === 0 && x.model === 'CHE');
  assert.ok(arr(f.shipped.cook).every(Number.isFinite)); assert.ok(page(f).studies.every((x) => x.error));
});

test('when leaving a study out leaves one effect size per study, only what does not depend on the variance split is given', () => {
  // the two variances then enter through their sum: estimate and Cook's distance are determined, DFBETAS and the outlier test are not
  let n = 0, worst = 0;
  each((f, p, j) => {
    if (!p.partial) return; n++;
    assert.ok(Number.isFinite(p.cook) && Number.isFinite(p.deleted.mu) && Number.isFinite(p.deleted.total)); assert.ok(Number.isNaN(p.dfbetas) && Number.isNaN(p.deleted.X2) && Number.isNaN(p.deleted.p));
    assert.ok(!p.flags.includes('DFBETAS') && !p.flags.includes('outlier'));
    worst = Math.max(worst, rel(arr(f.shipped.cook)[j], p.cook));        // R's optimiser lands somewhere on the ridge; Cook's distance is the same anywhere on it
  });
  console.log('one effect size per study after deletion:', n, 'cases; Cook distance vs shipped metafor', worst.toExponential(1));
  assert.equal(n, 6); assert.ok(worst < 1e-5);
  const rows = [['1', 0.3, 0.01], ['1', 0.2, 0.01], ['1', 0.25, 0.0144], ['2', 0.5, 0.04], ['3', 0.4, 0.01], ['4', 0.1, 0.01]].map(([cluster, y, v]) => ({ cluster, y, v }));
  const d = E.diagnostics(rows, { rho: 0 });
  assert.match(d.studies[0].partial, /only the sum of the two variances/); assert.ok(d.studies.slice(1).every((x) => !x.partial && !x.error && Number.isFinite(x.dfbetas)));
  assert.ok(Math.abs(d.bonferroni - 0.05 / 3) < 1e-15);
  // with one variance (CE) nothing is lost
  assert.ok(E.diagnostics(rows, { rho: 0, model: 'CE' }).studies.every((x) => !x.partial && !x.error));
});

test('chi-square upper tail agrees with R to 1e-13 (relative)', () => {
  // pchisq(x, df, lower.tail = FALSE) from R 4.5.1
  const R = [[3.841458820694124, 1, 0.049999999999999975], [20, 10, 0.029252688076961079], [2, 7, 0.95984036873010159], [0.5, 3, 0.91889141165467592], [100, 4, 9.8366242246159821e-21], [45, 30, 0.038601758266317329]];
  for (const [x, df, p] of R) assert.ok(rel(E._pchisqUpper(x, df), p) < 1e-12, `pchisq(${x}, ${df})`);
  assert.equal(E._pchisqUpper(0, 3), 1);
});

test('R code and CSV', () => {
  const rows = rowsOf('konstantopoulos2011'), d = E.diagnostics(rows, { rho: 0 });
  const code = E.rCallDiagnostics(rows, d.fit);
  assert.match(code, /rma\.mv\(yi, V, random = ~ 1 \| study\/esid, data = dat\)/); assert.match(code, /cooks\.distance\(res, cluster = study\)/); assert.doesNotMatch(code, /clubSandwich/);
  const lines = E.csvDiagnostics(d).trim().split('\r\n');
  assert.equal(lines.length, 12); assert.equal(lines[0].split(',').length, 18); assert.ok(lines[7].startsWith('"71",3,')); assert.match(lines[7], /"Cook DFBETAS outlier"/);
});

test('study labels that are names of Object.prototype members do not break the leave-one-out fits', () => {
  // only study "1" has two effect sizes: leaving it out leaves one per study (the partial route), which looked at the labels in a plain object
  const mk = (a, b) => [['1', 0.3, 0.01], ['1', 0.2, 0.01], [a, 0.5, 0.04], [b, 0.4, 0.01], ['4', 0.1, 0.01], ['5', 0.25, 0.03]].map(([cluster, y, v]) => ({ cluster, y, v }));
  const plain = E.diagnostics(mk('2', '3'), { rho: 0 });
  assert.match(plain.studies[0].partial, /only the sum of the two variances/);
  for (const bad of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    const d = E.diagnostics(mk(bad, '3'), { rho: 0 });
    assert.equal(d.studies.length, 5, bad);
    assert.match(d.studies[0].partial || '', /only the sum of the two variances/, bad + ': study 1 left out leaves one effect size per study');
    assert.ok(Math.abs(d.studies[0].cook - plain.studies[0].cook) < 1e-9, bad + ' cook');
  }
});

test('Bonferroni limit of the outlier test is 0.05 over the studies that have the test, and the page says so', () => {
  const rows = [['1', 0.3, 0.01], ['1', 0.2, 0.01], ['1', 0.25, 0.0144], ['2', 0.5, 0.04], ['3', 0.4, 0.01], ['4', 0.1, 0.01]].map(([cluster, y, v]) => ({ cluster, y, v }));
  const d = E.diagnostics(rows, { rho: 0 });
  assert.equal(d.studies.filter((x) => x.partial).length, 1);
  assert.ok(Math.abs(d.bonferroni - 0.05 / 3) < 1e-15);
  const src = readFileSync(join(app, 'diag-panel.js'), 'utf8');
  assert.match(src, /divided by the number of studies tested/);
  assert.match(readFileSync(join(app, 'validate', 'README-study-influence.md'), 'utf8'), /divided by the number of studies tested/);
  // the limit is this page's convention, not an R rule (metafor influence() flags nothing of the kind)
  assert.match(src, /convention of this page, not a rule of metafor/);
  assert.match(readFileSync(join(app, 'validate', 'README-study-influence.md'), 'utf8'), /convention of this page, not a rule of metafor/);
  assert.doesNotMatch(src + readFileSync(join(app, 'che-engine.js'), 'utf8'), /R definition|metafor definition/i);
});
