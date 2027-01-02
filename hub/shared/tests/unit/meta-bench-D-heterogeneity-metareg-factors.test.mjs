// Test bench: faults registered for R package meta 9.0-0 (register rows 75, 76, 110, 111, 112, 113), run against the
// meta-regression page (factor-panel.js and estimator-panel.js). Pins that the page does not show these faults on the
// tested inputs:
//   row 75        a categorical moderator with a chosen reference level, also when level names need quoting
//                 ("it's b", "low dose", "TRUE", numbers as categories): the page's numbers equal metafor's, and the
//                 R script the page exports reproduces them (meta strips the quotes from the formula);
//   rows 76, 110  the moderator values are the ones typed for that study: rows that do not line up with the analysed
//                 studies are refused, a missing value is refused, reserved names (x, yi, vi) cannot be shadowed;
//   row 113       test = "knha" (and "adhoc") is applied, not silently replaced by the normal test;
//   rows 111, 112 the page offers no user weights and no preset tau in meta-regression, so nothing is ignored.
// Reference: fixtures/meta-bench-D-heterogeneity-metareg-factors.json, made by running
// meta-bench-D-heterogeneity-metareg-factors.R (the page's own exported scripts) with metafor 4.8-0 in R 4.5.1.
// `node meta-bench-D-heterogeneity-metareg-factors.test.mjs --write-r` prints the script blocks again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const E = require('../../../../meta-regression/estimator-panel.js');
const Fp = require('../../../../meta-regression/factor-panel.js');
const here = (p) => new URL(p, import.meta.url);
const y = [0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05], se = [0.2, 0.3, 0.15, 0.25, 0.1, 0.35, 0.28, 0.2, 0.18];
const x = [-0.63, 0.18, -0.84, 1.6, 0.33, -0.82, 0.49, 0.74, 0.58];
const SETS = {
  plain: 'g\na\na\na\nb\nb\nb\nc\nc\nc', refb: 'g[ref=b]\na\na\na\nb\nb\nb\nc\nc\nc',
  odd: "grp[ref=it's b]\nlow dose\nlow dose\nlow dose\nit's b\nit's b\nit's b\nTRUE\nTRUE\nTRUE",
  numcat: 'factor(dose)[ref=10]\n5\n5\n5\n10\n10\n10\n2.5\n2.5\n2.5', two: 'g[ref=c],h\na,u\na,v\na,u\nb,v\nb,u\nb,v\nc,u\nc,v\nc,u' };
function cases() {
  const out = [];
  for (const [name, text] of Object.entries(SETS)) for (const t of ['z', 'knha', 'adhoc']) for (const useX of [false, true]) {
    const columns = Fp.parseColumns(text, 9), a = { yi: y, vi: se.map((s) => s * s), x: useX ? x : null, columns, method: 'REML', test: t, hypText: '', perm: null };
    const res = Fp.analyse(a);
    const script = Fp.rScript({ yi: y, sei: se, x: a.x, columns, method: 'REML', test: t, L: [], rhs: [], perm: null, control: E.rControl({ yi: y, sei: se }), terms: res.designTerms });
    out.push({ key: `${name}|${t}|${useX}`, res, script });
  }
  return out;
}
if (process.argv.includes('--write-r')) {
  for (const c of cases()) console.log(`OUT[[${JSON.stringify(c.key)}]] <- tryCatch({\n${c.script.replace('library(metafor)\n', '')}\nlist(names=rownames(res$beta),b=as.numeric(res$beta),se=res$se,p=res$pval,lb=res$ci.lb,tau2=res$tau2,QM=res$QM,QMp=res$QMp)}, error=function(e) list(error=conditionMessage(e)))`);
  process.exit(0);
}
const R = JSON.parse(readFileSync(here('../fixtures/meta-bench-D-heterogeneity-metareg-factors.json'), 'utf8'));
const rFile = readFileSync(here('./meta-bench-D-heterogeneity-metareg-factors.R'), 'utf8');
const near = (a, b, what, tol = 1e-9) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);

test('row 75: 30 models with categorical moderators and chosen reference levels equal metafor run on the page\'s exported R script', () => {
  const all = cases();
  assert.equal(all.length, 30); assert.equal(R.provenance.metafor, '4.8.0');
  for (const c of all) {
    const ref = R[c.key], f = c.res.fit;
    assert.ok(ref && !ref.error, `${c.key}: R ran the exported script (${ref && ref.error})`);
    assert.ok(rFile.includes(c.script.replace('library(metafor)\n', '')), `${c.key}: the script in the .R file is the one the page exports today`);
    assert.deepEqual(f.coef.map((o) => o.name), ref.names, c.key + ' coefficient names');
    f.coef.forEach((o, j) => { near(o.estimate, ref.b[j], `${c.key} ${o.name}`); near(o.se, ref.se[j], `${c.key} ${o.name} SE`); near(o.ci_lb, ref.lb[j], `${c.key} ${o.name} lower`);
      assert.ok(Math.abs(o.p - ref.p[j]) <= 1e-9, `${c.key} ${o.name} p`); });
    near(f.tau2, ref.tau2, c.key + ' tau2'); near(f.QM, ref.QM, c.key + ' QM'); assert.ok(Math.abs(f.QMp - ref.QMp) <= 1e-9, c.key + ' QM p');
  }
  // the reference level is the one asked for: with [ref=b] the coefficients are ga and gc, and gb with the default
  assert.deepEqual(R['refb|z|false'].names, ['intrcpt', 'ga', 'gc']); assert.deepEqual(R['plain|z|false'].names, ['intrcpt', 'gb', 'gc']);
  assert.deepEqual(R['odd|z|false'].names, ['intrcpt', 'grplow dose', 'grpTRUE']); assert.deepEqual(R['numcat|z|false'].names, ['intrcpt', 'dose2.5', 'dose5']);
});

test('row 113: the Knapp-Hartung test is applied (t on k - p df, scaled variance), and "adhoc" floors the scale at 1', () => {
  const z = R['refb|z|true'], kh = R['refb|knha|true'], ad = R['refb|adhoc|true'];
  assert.deepEqual(z.b, kh.b);
  assert.ok(z.se.every((s, j) => Math.abs(s - kh.se[j]) > 1e-4), 'knha SEs differ from the z SEs');
  assert.ok(z.p.every((p, j) => Math.abs(p - kh.p[j]) > 1e-4), 'knha p-values differ from the z p-values');
  const columns = Fp.parseColumns(SETS.refb, 9), fit = (t) => Fp.analyse({ yi: y, vi: se.map((s) => s * s), x, columns, method: 'REML', test: t, hypText: '', perm: null }).fit;
  assert.equal(fit('knha').ddf, 9 - 4); assert.equal(fit('z').ddf, null); assert.equal(fit('knha').test, 'knha');
  const s2 = (fit('knha').coef[1].se / fit('z').coef[1].se) ** 2;
  if (s2 < 1) ad.se.forEach((s, j) => near(s, z.se[j], 'adhoc SE is the model SE when the scale is below 1')); else ad.se.forEach((s, j) => near(s, kh.se[j], 'adhoc SE is the knha SE when the scale is above 1'));
});

test('rows 76, 110: moderator rows must line up with the analysed studies; a missing value or a shadowing name is refused', () => {
  const refused = (fn, re) => assert.throws(fn, (e) => e.refusal === true && re.test(e.message));
  refused(() => Fp.parseColumns('g\na\na\na\nb\nb\nb\nc\nc', 9), /8 data rows, but the page analysed 9 studies/);
  refused(() => Fp.parseColumns('g\na\na\na\nb\nb\nb\nc\nc\nc\nc', 9), /10 data rows, but the page analysed 9 studies/);
  for (const miss of ['NA', '', '.', 'n/a', 'NaN']) refused(() => Fp.parseColumns('g,h\na,1\na,2\n' + miss + ',3\nb,4\nb,5\nb,6\nc,7\nc,8\nc,9', 9), /value is missing|values but 2 column names/);
  for (const name of ['x', 'yi', 'vi', 'sei', 'dat', 'res', 'TRUE', 'intrcpt']) refused(() => Fp.parseColumns(name + '\n1\n2\n3\n4\n5\n6\n7\n8\n9', 9), /not usable as a moderator name/);
  refused(() => Fp.parseColumns('g[ref=z]\na\na\na\nb\nb\nb\nc\nc\nc', 9), /reference level "z" does not occur/);
  refused(() => Fp.parseColumns('g\na\na\na\nb\nb\nb\n1\n2\n3', 9), /is not a number but 3 other values are/);
  refused(() => E.parseExtra('age\n1\n2\n3\n4\n5\n6\n7\n8', 9), /8 data rows, but the page analysed 9 studies/);
  refused(() => E.parseExtra('age\n1\n2\nNA\n4\n5\n6\n7\n8\n9', 9), /"NA" is not a number/);
  refused(() => E.parseExtra('x\n1\n2\n3\n4\n5\n6\n7\n8\n9', 9), /not usable as a moderator name/);
  // permuting the studies together with their moderator rows changes no coefficient
  const order = [4, 0, 8, 2, 6, 1, 7, 3, 5], g = ['a', 'a', 'a', 'b', 'b', 'b', 'c', 'c', 'c'];
  const fit = (idx) => Fp.analyse({ yi: idx.map((i) => y[i]), vi: idx.map((i) => se[i] ** 2), x: idx.map((i) => x[i]),
    columns: Fp.parseColumns('g[ref=b]\n' + idx.map((i) => g[i]).join('\n'), 9), method: 'REML', test: 'knha', hypText: '', perm: null }).fit;
  const a = fit([0, 1, 2, 3, 4, 5, 6, 7, 8]), b = fit(order);
  a.coef.forEach((o, j) => { assert.equal(b.coef[j].name, o.name); near(b.coef[j].estimate, o.estimate, 'permuted ' + o.name, 1e-9); near(b.coef[j].se, o.se, 'permuted SE ' + o.name, 1e-9); });
});
