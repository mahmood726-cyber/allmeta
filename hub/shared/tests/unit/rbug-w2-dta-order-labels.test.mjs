// R-package bug bench, wave 2. Bug classes on the diagnostic-accuracy pages:
//   results attached to the wrong row or column when the input order changes (netmeta register rows 8, 11, 12, 13),
//   continuity corrections going to the wrong cells (netmeta row 52; metafor audit rows M09, M10),
//   small k and boundary studies (sensitivity or specificity of 1).
// Engines: shared/dta-bivariate.js (dta-sroc, hsroc), shared/dta-glmm.js (dta-glmm), the dta-sroc paste parser and the
// dta-glmm table reader (dta-glmm/page-kit.js with the page's own column spec).
// Data: mada's AuditC (14 studies, two with FN = 0), from rbug-w2-infocrit-reference.json.
// Not pinned here: the hsroc paste box skips a header row without reading it, so a header in another column order
// (study, TP, FN, FP, TN: the order of mada and of the dta-glmm page) is read as TP, FP, FN, TN in silence on main.
// Open PR #915 names such a header in a warning.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
const G = require('../../../../shared/dta-glmm.js');
const K = require('../../../../dta-glmm/page-kit.js');
const FX = JSON.parse(readFileSync(new URL('./rbug-w2-infocrit-reference.json', import.meta.url), 'utf8'));
const d = FX.dta[0];
const rows = d.TP.map((t, i) => ({ label: 'S' + (i + 1), tp: t, fn: d.FN[i], fp: d.FP[i], tn: d.TN[i] }));
const PERM = [7, 2, 11, 0, 5, 9, 1, 12, 4, 3, 10, 6, 8, 13];
const stats = {};
const bump = (k, v) => { if (!(v <= (stats[k] || 0))) stats[k] = v; };
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const summary = f => [f.coef[0], f.coef[1], f.Psi[0][0], f.Psi[0][1], f.Psi[1][1], f.vcov[0][0], f.vcov[0][1], f.vcov[1][1]];

test('dta-bivariate: every method gives the same fit whatever the order of the studies', () => {
  for (const method of ['reml', 'ml', 'fixed', 'mm', 'vc']) {
    const a = summary(B.fit(rows, { method }));
    for (const order of [PERM, rows.map((_, i) => rows.length - 1 - i)]) {
      const b = summary(B.fit(order.map(i => rows[i]), { method }));
      a.forEach((x, j) => { const dd = rel(b[j], x); bump('bivariate order', dd); assert.ok(dd < 1e-8, `${method}, element ${j}: ${b[j]} vs ${x}`); });
    }
  }
});

test('dta-bivariate: the continuity correction goes to the cells mada corrects (all studies or only those with a zero)', () => {
  const logit = p => Math.log(p / (1 - p));
  // "all": 0.5 on every cell of every study once any study has a zero; the REML fit then equals mada::reitsma
  const all = B.fit(rows, { method: 'reml', correctionControl: 'all' });
  assert.ok(Math.abs(all.coef[0] - d.coef[0]) < 1e-8 && Math.abs(all.coef[1] - d.coef[1]) < 1e-8, 'mada default');
  // "single": only the two studies with FN = 0 are corrected. Check through a fixed-effect fit, which is a weighted mean.
  const single = B.fit(rows, { method: 'fixed', correctionControl: 'single' });
  let sw = 0, swy = 0, fw = 0, fwy = 0;
  for (const r of rows) {
    const c = (r.tp === 0 || r.fn === 0 || r.fp === 0 || r.tn === 0) ? 0.5 : 0;
    const tp = r.tp + c, fn = r.fn + c, fp = r.fp + c, tn = r.tn + c;
    const ws = 1 / (1 / tp + 1 / fn), wf = 1 / (1 / fp + 1 / tn);
    sw += ws; swy += ws * logit(tp / (tp + fn)); fw += wf; fwy += wf * logit(fp / (fp + tn));
  }
  bump('correction cells', Math.max(Math.abs(single.coef[0] - swy / sw), Math.abs(single.coef[1] - fwy / fw)));
  assert.ok(Math.abs(single.coef[0] - swy / sw) < 1e-10, `logit sensitivity ${single.coef[0]} vs ${swy / sw}`);
  assert.ok(Math.abs(single.coef[1] - fwy / fw) < 1e-10, `logit false-positive rate ${single.coef[1]} vs ${fwy / fw}`);
  // "none" with a zero cell is refused, not fitted on an infinite logit
  assert.throws(() => B.fit(rows, { correctionControl: 'none' }), /zero cell/);
  // swapping the roles of the diseased and non-diseased columns swaps the two outcomes (sens <-> 1 - spec mirrored)
  const mirror = B.fit(rows.map(r => ({ tp: r.fp, fn: r.tn, fp: r.tp, tn: r.fn })), { method: 'fixed', correctionControl: 'single' });
  assert.ok(Math.abs(mirror.coef[0] - single.coef[1]) < 1e-10 && Math.abs(mirror.coef[1] - single.coef[0]) < 1e-10, 'columns keep their meaning');
});

test('dta-bivariate: k = 4 fits and is order-free; k = 3 is refused with the reason', () => {
  const four = rows.slice(0, 4), a = summary(B.fit(four, {})), b = summary(B.fit(four.slice().reverse(), {}));
  a.forEach((x, j) => { bump('bivariate k=4 order', rel(b[j], x)); assert.ok(rel(b[j], x) < 1e-6, `element ${j}: ${b[j]} vs ${x}`); });
  assert.throws(() => B.fit(rows.slice(0, 3), {}), /k >= 4/);
});

test('dta-glmm: the binomial-normal fit is the same whatever the order of the studies (with zero cells, no correction)', () => {
  const a = G.fit(rows, {}), b = G.fit(PERM.map(i => rows[i]), {});
  assert.ok(a.converged && b.converged);
  bump('glmm order logLik', Math.abs(a.logLik - b.logLik));
  assert.ok(Math.abs(a.logLik - b.logLik) < 1e-8, `logLik ${a.logLik} vs ${b.logLik}`);
  assert.ok(Math.abs(a.AIC - b.AIC) < 1e-7 && Math.abs(a.BIC - b.BIC) < 1e-7);
  assert.equal(a.AIC, -2 * a.logLik + 10); // five parameters
  for (const key of ['sensitivity', 'specificity']) if (a[key] && typeof a[key].estimate === 'number') {
    bump('glmm order summary', Math.abs(a[key].estimate - b[key].estimate));
    assert.ok(Math.abs(a[key].estimate - b[key].estimate) < 1e-7, key);
  }
});

// The dta-glmm page reads its table with page-kit.js and this column spec (copied from the page and checked against it).
const html = readFileSync(new URL('../../../../dta-glmm/index.html', import.meta.url), 'utf8');
const specSrc = html.match(/var SPEC = (\{ columns: \[[\s\S]*?\] \});/);
const SPEC = specSrc && new Function('return ' + specSrc[1])();

test('dta-glmm table reader: columns are matched by header name, so TP, FP, FN, TN and TP, FN, FP, TN headers give the same counts', () => {
  assert.ok(SPEC, 'the page still defines SPEC');
  const body = o => rows.slice(0, 5).map(r => [r.label, ...o.map(k => r[k])].join(', ')).join('\n');
  const read = text => { const t = K.parseTable(text, SPEC); assert.deepEqual(t.issues, []); return t.rows.map(r => [r.values.TP, r.values.FN, r.values.FP, r.values.TN]); };
  const want = rows.slice(0, 5).map(r => [r.tp, r.fn, r.fp, r.tn]);
  assert.deepEqual(read('study, TP, FN, FP, TN\n' + body(['tp', 'fn', 'fp', 'tn'])), want);
  assert.deepEqual(read('study, TP, FP, FN, TN\n' + body(['tp', 'fp', 'fn', 'tn'])), want);
  assert.deepEqual(read('tn, study, fp, tp, fn\n' + rows.slice(0, 5).map(r => [r.tn, r.label, r.fp, r.tp, r.fn].join(', ')).join('\n')), want);
  // a header that names one count twice, or leaves one out, is refused
  assert.ok(K.parseTable('study, TP, FN, FP\n' + body(['tp', 'fn', 'fp']), SPEC).issues.length > 0);
});

// The dta-sroc paste parser, cut out of the shipped page.
const sroc = readFileSync(new URL('../../../../dta-sroc/index.html', import.meta.url), 'utf8');
const a0 = sroc.indexOf("const COUNT_FIELDS = ['TP', 'FP', 'FN', 'TN'];"), a1 = sroc.indexOf('return {studies: warnings.length ? [] : studies, warnings, notes};', a0);
const DtaColumns = require('../../../../shared/dta-columns.js');
const parseStudies = a0 > 0 && a1 > a0 ? new Function('window', sroc.slice(a0, a1) + 'return {studies: warnings.length ? [] : studies, warnings, notes}; }\n return parseStudies;')({ AlmDtaColumns: DtaColumns }) : null;

test('dta-sroc paste parser: a header naming the counts in another order is read by name, never by position; an unknown header blocks the analysis', () => {
  assert.ok(parseStudies, 'parser found in the page');
  const body = rows.slice(0, 5).map(r => [r.label, r.tp, r.fp, r.fn, r.tn].join(', ')).join('\n');
  const ok = parseStudies('label, TP, FP, FN, TN\n' + body, 'none');
  assert.equal(ok.studies.length, 5); assert.deepEqual(ok.warnings, []);
  assert.deepEqual([ok.studies[0].tp, ok.studies[0].fp, ok.studies[0].fn, ok.studies[0].tn], [rows[0].tp, rows[0].fp, rows[0].fn, rows[0].tn]);
  // a heading in another order is followed by its names, and the page says so
  for (const order of [['tp', 'fn', 'fp', 'tn'], ['tn', 'fn', 'fp', 'tp']]) {
    const head = 'study, ' + order.join(', ').toUpperCase();
    const r = parseStudies(head + '\n' + rows.slice(0, 5).map(x => [x.label, ...order.map(k => x[k])].join(', ')).join('\n'), 'none');
    assert.deepEqual(r.warnings, [], head);
    assert.deepEqual(r.studies.map(x => [x.tp, x.fp, x.fn, x.tn]), rows.slice(0, 5).map(x => [x.tp, x.fp, x.fn, x.tn]), head);
    assert.match(r.notes.join(' '), /heading/i, head);
  }
  const unnamed = parseStudies('study, a, b, c, d\n' + body, 'none');
  assert.equal(unnamed.studies.length, 0);
  assert.match(unnamed.warnings.join(' '), /Analysis blocked/);
  // unsorted and repeated labels: all rows kept in input order, the repeat is named
  const shuffled = parseStudies(PERM.slice(0, 6).map(i => [rows[i].label, rows[i].tp, rows[i].fp, rows[i].fn, rows[i].tn].join(', ')).concat('S8, 1, 2, 3, 4').join('\n'), 'none');
  assert.deepEqual(shuffled.studies.map(s => s.label), ['S8', 'S3', 'S12', 'S1', 'S6', 'S10', 'S8']);
  assert.match(shuffled.notes.join(' '), /same label \(S8\)/);
  // counts that are not whole numbers are refused, not truncated
  for (const bad of ['S1, 12.5, 3, 4, 5', 'S1, 12abc, 3, 4, 5', 'S1, 95%, 3, 4, 5', 'S1, -1, 3, 4, 5', 'S1, NA, 3, 4, 5'])
    assert.equal(parseStudies(bad + '\n' + body, 'none').studies.length, 0, bad);
});

test('DTA engines: largest differences (printed for the record)', () => {
  console.log('rbug-w2-dta-order-labels:', JSON.stringify(stats));
});
