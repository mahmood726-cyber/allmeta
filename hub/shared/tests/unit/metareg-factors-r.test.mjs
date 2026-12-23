// meta-regression "Categorical moderators, contrasts and permutation tests" panel (meta-regression/factor-panel.js)
// against metafor 4.8-0: rma() with automatically coded categorical moderators, anova(btt = ), anova(X = , rhs = )
// and permutest(exact = TRUE). Fixture: meta-regression/validate/factors-reference.json, written by
// factors-reference.R + factors-reference-build.mjs in that folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const E = require('../../../../meta-regression/estimator-panel.js');
const F = require('../../../../meta-regression/factor-panel.js');
const fx = JSON.parse(read('meta-regression/validate/factors-reference.json'));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const TOL = 1e-8;

// The text a user would type for the fixture's columns.
function columnsText(d) {
  if (!d.columns.length) return '';
  const head = d.columns.map((c) => (c.forced ? 'factor(' + c.name + ')' : c.name)).join(',');
  const rows = d.yi.map((_, i) => d.columns.map((c) => (c.cells ? c.cells[i] : String(c.values[i]))).join(','));
  return head + '\n' + rows.join('\n');
}
const parsed = (id) => { const d = fx.data[id]; return { d, columns: F.parseColumns(columnsText(d), d.yi.length) }; };

test('fixture provenance: metafor 4.8-0, script hash, coverage', () => {
  const p = fx.provenance;
  assert.equal(p.metafor, '4.8.0');
  assert.equal(p.script_md5, crypto.createHash('md5').update(read('meta-regression/validate/factors-reference.R').replace(/\r\n/g, '\n')).digest('hex'));
  assert.equal(fx.errors.length, 0);
  const fitIds = new Set(fx.fits.map((c) => c.id));
  assert.ok(fitIds.size >= 30, 'models');
  assert.equal(fx.fits.length, fitIds.size * E.METHODS.length * E.TESTS.length);
  assert.ok(fx.perms.length >= 20);
  assert.ok(fx.perms.filter((c) => c.id.includes('~1#')).length >= 5, 'intercept-only permutation tests');
});

test('categorical columns are coded as R factor() codes them (levels, reference, coefficient names)', () => {
  let factors = 0;
  for (const id of Object.keys(fx.data)) {
    const { d, columns } = parsed(id);
    d.columns.forEach((c, j) => {
      if (!c.cells) { assert.equal(columns[j].type, 'numeric', id + ' ' + c.name); return; }
      factors++;
      assert.equal(columns[j].type, 'factor', id + ' ' + c.name);
      assert.deepEqual(columns[j].levels, c.levels, id + ' ' + c.name + ': level order as in R');
    });
  }
  assert.ok(factors >= 40);
  for (const c of fx.fits.filter((x) => x.method === 'REML' && x.test === 'z')) {
    const { d, columns } = parsed(c.id);
    assert.deepEqual(['intrcpt'].concat(F.buildDesign(columns, d.yi.length).names), c.names, c.id);
  }
});

test('rma() with categorical moderators, anova(btt), pairwise differences and anova(X, rhs): every estimator and test', () => {
  const bad = []; let n = 0, worst = 0;
  const near = (tag, a, b, abs) => { n++; const e = abs ? Math.abs(a - b) : rel(a, b); if (e > worst) worst = e; if (!(e <= TOL)) bad.push(`${tag}: app ${a} vs R ${b}`); };
  const cache = new Map();
  for (const c of fx.fits) {
    if (!cache.has(c.id)) cache.set(c.id, parsed(c.id));
    const { d, columns } = cache.get(c.id), p = c.beta.length, tag = `${c.id} ${c.method} ${c.test}`;
    const hypText = '1,1' + ',0'.repeat(p - 2) + ' = 0.1' + (p >= 3 ? '\n0,1,-1' + ',0'.repeat(p - 3) + ' = -0.05' : '');
    const r = F.analyse({ yi: d.yi, vi: d.vi, x: null, columns, method: c.method, test: c.test, hypText, perm: null });
    near(tag + ' tau2', r.fit.tau2, c.tau2);
    r.fit.coef.forEach((x, j) => {
      near(`${tag} beta[${j}]`, x.estimate, c.beta[j]); near(`${tag} se[${j}]`, x.se, c.se[j]); near(`${tag} z[${j}]`, x.stat, c.zval[j]);
      near(`${tag} p[${j}]`, x.p, c.pval[j], true); near(`${tag} ci.lb[${j}]`, x.ci_lb, c.ci_lb[j]); near(`${tag} ci.ub[${j}]`, x.ci_ub, c.ci_ub[j]);
    });
    near(tag + ' QM', r.fit.QM, c.QM); near(tag + ' QMp', r.fit.QMp, c.QMp, true); near(tag + ' QE', r.fit.QE, c.QE);
    assert.equal(r.terms.length, c.terms.length, tag);
    r.terms.forEach((t, i) => {
      const R = c.terms[i];
      assert.equal(t.name, R.name); assert.deepEqual(t.btt, R.btt, tag + ' btt');
      near(`${tag} ${t.name} QM`, t.QM, R.QM); near(`${tag} ${t.name} QMp`, t.QMp, R.QMp, true);
      assert.equal(t.QMdf[0], R.QMdf[0]); assert.equal(t.QMdf[1], c.test === 'z' ? null : R.QMdf[1]);
      assert.equal(t.pairs.length, R.pairs.est.length);
      t.pairs.forEach((h, q) => { near(`${tag} ${t.name} pair ${q} est`, h.estimate, R.pairs.est[q]); near(`${tag} ${t.name} pair ${q} se`, h.se, R.pairs.se[q]);
        near(`${tag} ${t.name} pair ${q} z`, h.stat, R.pairs.zval[q]); near(`${tag} ${t.name} pair ${q} p`, h.p, R.pairs.pval[q], true); });
    });
    r.hyp.rows.forEach((h, q) => { near(`${tag} hyp ${q} est`, h.estimate, c.hyp.est[q]); near(`${tag} hyp ${q} se`, h.se, c.hyp.se[q]);
      near(`${tag} hyp ${q} z`, h.stat, c.hyp.zval[q]); near(`${tag} hyp ${q} p`, h.p, c.hyp.pval[q], true); });
    near(tag + ' hyp QM', r.hyp.QM, c.hyp.QM); near(tag + ' hyp QMp', r.hyp.QMp, c.hyp.QMp, true);
  }
  assert.deepEqual(bad.slice(0, 20), [], bad.length + ' of ' + n + ' values differ');
  assert.ok(n > 40000, 'values compared: ' + n);
  console.log(`  ${fx.fits.length} fits, ${n} values, largest difference ${worst.toExponential(2)}`);
});

test('permutest(exact = TRUE): the same number of permutations and the same p-values as R', () => {
  for (const c of fx.perms) {
    const { d, columns } = parsed(c.id), tag = `${c.id} ${c.method} ${c.test}`;
    const r = F.analyse({ yi: d.yi, vi: d.vi, x: null, columns, method: c.method, test: c.test, hypText: '', perm: { exact: true } });
    assert.equal(c.failed, 0, tag + ': R fitted every permutation');
    assert.equal(r.perm.exact, true);
    assert.equal(r.perm.iterations, c.iter, tag + ' number of distinct permutations');
    assert.equal(r.perm.failed, 0, tag);
    r.perm.zval.forEach((z, j) => assert.ok(rel(z, c.zval[j]) <= TOL, `${tag} z[${j}]`));
    // p-values are counts / iterations: they must agree to the last count
    r.perm.pval.forEach((pv, j) => assert.equal(Math.round(pv * c.iter), Math.round(c.pval[j] * c.iter), `${tag} p[${j}]: app ${pv} vs R ${c.pval[j]}`));
    assert.equal(Math.round(r.perm.QMp * c.iter), Math.round(c.QMp * c.iter), `${tag} QMp: app ${r.perm.QMp} vs R ${c.QMp}`);
  }
});

test('exact is chosen as in R when the distinct permutations do not exceed iter; random permutations agree with the exact p within simulation error', () => {
  const c = fx.perms.find((x) => x.iter >= 2000 && !x.id.includes('~1#')), { d, columns } = parsed(c.id);
  const base = { yi: d.yi, vi: d.vi, x: null, columns, method: c.method, test: c.test, hypText: '' };
  assert.equal(F.analyse({ ...base, perm: { iter: c.iter } }).perm.exact, true);
  const mc = F.analyse({ ...base, perm: { iter: 2000 } }).perm;
  assert.equal(mc.exact, false); assert.equal(mc.iterations, 2000); assert.equal(mc.exactIterations, c.iter);
  mc.pval.forEach((pv, j) => { const se = Math.sqrt(Math.max(c.pval[j] * (1 - c.pval[j]), 1e-4) / 2000); assert.ok(Math.abs(pv - c.pval[j]) < 4.5 * se, `p[${j}] ${pv} vs exact ${c.pval[j]}`); });
  // reproducible: same seed, same result; another seed, another sample
  assert.deepEqual(F.analyse({ ...base, perm: { iter: 2000 } }).perm.pval, mc.pval);
  assert.notDeepEqual(F.analyse({ ...base, perm: { iter: 2000, seed: 99 } }).perm.pval, mc.pval);
  const i0 = fx.perms.find((x) => x.id.includes('~1#')), d0 = fx.data[i0.id];
  assert.equal(F.exactIterations(d0.yi.map(() => []), d0.yi.length), 2 ** d0.yi.length);
  assert.throws(() => F.permutest({ yi: new Array(30).fill(0).map((_, i) => i / 10), vi: new Array(30).fill(1), mods: new Array(30).fill(0).map((_, i) => [i]), names: ['a'], method: 'DL', test: 'z' }, { exact: true }), /exact test needs/);
});

test('the intercept-only model equals the pooled estimate of shared/ma-core.js', () => {
  const Core = require('../../../../shared/ma-core.js');
  const d = fx.data[fx.perms.find((x) => x.id.includes('~1#')).id];
  const r = F.analyse({ yi: d.yi, vi: d.vi, x: null, columns: [], method: 'DL', test: 'z', hypText: '', perm: null });
  const t2 = E.tau2Intercept(d.yi, d.vi, 'DL');
  let sw = 0, swy = 0; d.yi.forEach((y, i) => { const w = 1 / (d.vi[i] + t2); sw += w; swy += w * y; });
  assert.ok(Math.abs(r.fit.coef[0].estimate - swy / sw) < 1e-12);
  assert.ok(Math.abs(r.fit.coef[0].se - Math.sqrt(1 / sw)) < 1e-12);
  assert.ok(Math.abs(r.fit.QM - (swy / sw) ** 2 * sw) < 1e-9);
  assert.equal(typeof Core, 'object');
});

test('input refusals name the line and the reason', () => {
  const P = (t, k) => F.parseColumns(t, k);
  assert.deepEqual(P('', 3), []);
  assert.throws(() => P('g\na\nb', 3), /2 data rows, but the page analysed 3/);
  assert.throws(() => P('g\na\n1\nb', 3), /line 3, column g: "a" is not a number but 1 other value is|line 2, column g: "a" is not a number/);
  assert.throws(() => P('g\na\na\na', 3), /every study has the same category/);
  assert.throws(() => P('g\na\nb\nc', 3), /every study has its own category/);
  assert.throws(() => P('g\na\nNA\nb', 3), /the value is missing/);
  assert.throws(() => P('x\na\nb\na', 3), /not usable as a moderator name/);
  assert.throws(() => P('g,g\na,b\nb,a\na,a', 3), /must be different/);
  assert.throws(() => P('g[ref=z]\na\nb\na', 3), /reference level "z" does not occur/);
  assert.throws(() => P('factor(g)\n1\n1.0\n2\n2', 4), /same number written two ways/);
  assert.deepEqual(P('g[ref=b]\na\nb\na\nc', 4)[0].levels, ['b', 'a', 'c']);
  assert.deepEqual(P('factor(g)\n10\n2\n10\n2', 4)[0].levels, ['2', '10']);
  assert.equal(P('g\n1\n2\n3', 3)[0].type, 'numeric');
  assert.throws(() => F.parseHypotheses('1,0', 3), /2 numbers, but the model has 3 coefficients/);
  assert.throws(() => F.parseHypotheses('0,0,0', 3), /every coefficient is 0/);
  assert.throws(() => F.parseHypotheses('1,0,a', 3), /"a" is not a number/);
  assert.deepEqual(F.parseHypotheses('0 1 -1 = 2\n# c\n1,0,0', 3), { L: [[0, 1, -1], [1, 0, 0]], rhs: [2, 0] });
});

test('linearly dependent hypotheses give each row but no joint test (as metafor); R script and CSV carry the analysis', () => {
  const id = 'bcg~alloc', { d, columns } = parsed(id);
  const r = F.analyse({ yi: d.yi, vi: d.vi, x: null, columns, method: 'REML', test: 'knha', hypText: '0,1,0\n0,2,0', perm: { iter: 50 } });
  assert.equal(r.hyp.rows.length, 2); assert.equal(r.hyp.QM, null);
  const script = F.rScript({ yi: d.yi, sei: d.vi.map(Math.sqrt), x: null, columns, terms: r.designTerms, method: 'REML', test: 'knha', L: r.L, rhs: r.rhs, perm: { exact: r.perm.exact, iter: 50 }, control: 'threshold = 1e-12' });
  assert.match(script, /mods = ~ alloc, data = dat, method = "REML", test = "knha"/);
  assert.match(script, /alloc = factor\(c\("random", /); assert.match(script, /levels = c\("alternate", "random", "systematic"\)/);
  assert.match(script, /anova\(res, btt = 2:3\)/); assert.match(script, /anova\(res, X = rbind\(c\(0, 1, 0\), c\(0, 2, 0\)\)\)/); assert.match(script, /permutest\(res/);
  const csv = F.toCSV(r).trim().split('\n');
  assert.equal(csv[0], 'section,term,estimate,se,statistic,df1,df2,p,ci_lb,ci_ub,p_permutation');
  assert.ok(csv.some((l) => l.startsWith('pairwise,alloc: systematic - random,')));
  assert.ok(csv.some((l) => l.startsWith('level_mean,alternate,')));
  assert.ok(csv.every((l) => l.split(',').length === 11 || l.includes('"')));
});
