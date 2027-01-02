// dosresmeta 2.2.0 register, topics Input, Missing data, Model and Helpers (lane l1): what the page does
// with the nearest input a user can type. Every case goes through the real page parser (parse() cut out
// of dose-response-ma/index.html) and the real engine. "Refused" means an error that names the row, the
// study and the field. The page does not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadEngine, loadParse, EXAMPLE, cells, edit } from './helpers/rbug-drm-l1.mjs';

const DR = loadEngine(), parse = loadParse();
const refused = (lines, cov) => { try { parse(lines.join('\n'), cov); return null; } catch (e) { return e.message; } };
const fit = (lines, opts = {}) => DR.fitDR(parse(lines.join('\n'), opts.covariance), opts);
const BASE = fit(EXAMPLE).coef[0];

test('I011 relative risks pasted in place of log relative risks are caught at the reference row (RR = 1)', () => {
  // dosresmeta analyses them without a word: slope 0.0313 instead of -0.0044 (R 4.5.1, lane l1)
  const rr = EXAMPLE.map((l) => { const p = cells(l); p[4] = String(Math.exp(+p[4])); return p.join(', '); });
  assert.match(refused(rr), /^Row 1 \(study 1\), SE: a positive SE is required for a non-reference dose; a reference row has logRR 0\./);
  // Limit of the check, stated: if the reference rows are typed as 0 and only the other rows hold RRs, nothing
  // can tell the scale, and the page fits them (0.0313, as dosresmeta does).
  const mixed = EXAMPLE.map((l) => { const p = cells(l); if (p[5] !== '') p[4] = Math.exp(+p[4]).toFixed(4); return p.join(', '); });
  assert.ok(Math.abs(fit(mixed).coef[0] - 0.03127882) < 2e-5);
});

test('I056 a missing outcome or dose is refused by row and field (dosresmeta: "(subscript) logical subscript too long")', () => {
  for (const blank of ['', 'NA', 'NaN', 'null', '.']) {
    assert.match(refused(edit(EXAMPLE, 2, (p) => { p[4] = blank; })), /^Row 3 \(study 1\), logRR: /);
    assert.match(refused(edit(EXAMPLE, 2, (p) => { p[1] = blank; })), /^Row 3 \(study 1\), dose: /);
    assert.match(refused(edit(EXAMPLE, 0, (p) => { p[1] = blank; })), /^Row 1 \(study 1\), dose: /);
  }
  assert.match(refused(edit(EXAMPLE, 2, (p) => { p[1] = '27g'; })), /dose: enter a finite number; found "27g"/);
  assert.match(refused(edit(EXAMPLE, 2, (p) => { p[1] = 'Inf'; })), /dose: enter a finite number/);
  // a missing covariate is refused only when meta-regression is asked for
  const withCov = EXAMPLE.map((l, i) => l + ', ' + (cells(l)[0] === '3' ? '' : '1990'));
  assert.equal(parse(withCov.join('\n'), 'gl', false).length, 6);
  assert.throws(() => parse(withCov.join('\n'), 'gl', true), /study 3\), covariate: a number is required for meta-regression/);
});

test('I057 a missing SE never becomes a second reference row in silence', () => {
  // dosresmeta turns NA into variance 0 and fails with "length of 'center' must equal the number of columns of 'x'"
  assert.match(refused(edit(EXAMPLE, 2, (p) => { p[5] = ''; })), /^Row 3 \(study 1\), SE: a positive SE is required for a non-reference dose/);
  assert.match(refused(edit(EXAMPLE, 2, (p) => { p[5] = '0'; })), /^Row 3 \(study 1\), SE: a positive SE is required/);
  assert.match(refused(edit(EXAMPLE, 2, (p) => { p[5] = 'NA'; })), /^Row 3 \(study 1\), SE: enter a finite number; found "NA"/);
  assert.match(refused(edit(EXAMPLE, 2, (p) => { p[5] = '-0.2'; })), /^Row 3 \(study 1\), SE: must be positive/);
  // log RR exactly 0 with a blank SE cannot be told from a reference row: refused as a second reference
  assert.match(refused(edit(EXAMPLE, 2, (p) => { p[4] = '0'; p[5] = ''; })), /^Row 3 \(study 1\), SE: each study must have exactly one reference row/);
  assert.match(refused(EXAMPLE.concat(['1, 0, 126, 414, 0, , cc'])), /^Row 26 \(study 1\), SE: each study must have exactly one reference row/);
  // a real RR of 1.00 with its SE is an ordinary row
  const one = fit(edit(EXAMPLE, 2, (p) => { p[4] = '0'; }));
  assert.equal(one.ok, true); assert.equal(one.nobs, 19);
  // the engine, called directly with two blank SEs, refuses too (the page stops if any study is excluded)
  const st = parse(EXAMPLE.join('\n')); st[0].rows[2].se = null;
  const r = DR.fitDR(st, {});
  assert.equal(r.excluded.length, 1); assert.equal(r.excluded[0].id, '1'); assert.match(r.excluded[0].reason, /more than one reference row/);
  // an SE too large to square is refused by study, not turned into Infinity
  const huge = fit(edit(EXAMPLE, 2, (p) => { p[5] = '1e200'; }));
  assert.equal(huge.ok, false); assert.match(huge.error, /^study 1: covariance reconstruction failed/);
});

test('I062/I063/I117/I118 reference rows: none, non-zero, or nothing but one', () => {
  assert.match(refused(EXAMPLE.slice(1)), /^Row 1 \(study 1\), SE: each study needs a reference row \(SE blank or 0, logRR 0\)\./); // dosresmeta: "'x' must have positive length"
  assert.match(refused(edit(EXAMPLE, 0, (p) => { p[4] = '1'; })), /^Row 1 \(study 1\), SE: a positive SE is required for a non-reference dose; a reference row has logRR 0\./); // dosresmeta: ignored, same result
  assert.match(refused(EXAMPLE.concat(['7, 0, 10, 100, 0, , cc'])), /^Row 26 \(study 7\), dose: each study needs at least one non-reference dose\./); // dosresmeta: "'a' is 0-diml"
});

test('I100-I102 a missing study label is refused; labels are matched as typed', () => {
  assert.match(refused(edit(EXAMPLE, 2, (p) => { p[0] = ''; })), /^Row 3, study: a study label is required\./);
  // "1" and "01" are two labels: the second has no reference row and is refused, not merged or mis-assigned
  assert.match(refused(EXAMPLE.map((l, i) => (i === 3 || i === 4 ? l.replace(/^1,/, '01,') : l))), /^Row 4 \(study 01\), SE: each study needs a reference row/);
  // quotes and outer spaces do not make a new study
  assert.equal(fit(EXAMPLE.map((l, i) => (i === 3 ? l.replace(/^1,/, '" 1 ",') : l))).coef[0], BASE);
  // labels that are property names of Object do not collide with anything
  const odd = fit(EXAMPLE.map((l) => l.replace(/^1,/, '__proto__,').replace(/^2,/, 'constructor,')));
  assert.equal(odd.ok, true); assert.equal(odd.k, 6); assert.equal(odd.coef[0], BASE);
});

test('I064 a study with too few doses for the curve: two-stage is refused by study, one-stage fits', () => {
  // study 9 has one non-reference dose
  const lines = EXAMPLE.concat(['9, 0, 50, 200, 0, , cc', '9, 12, 40, 210, -0.3, 0.25, cc']);
  const two = fit(lines, { model: 'quadratic' });
  assert.equal(two.ok, false);
  assert.match(two.error, /^A two-stage fit needs at least 2 non-reference dose levels in every study; too few in: 9 \(1\)\. Use the one-stage approach/);
  const one = fit(lines, { model: 'quadratic', proc: '1stage', method: 'fixed' });
  assert.equal(one.ok, true); assert.equal(one.k, 7);
  assert.equal(fit(lines, {}).ok, true, 'a linear two-stage fit needs only one');
});

test('I124 one study: the change to a one-stage fixed-effect fit is said', () => {
  const r = fit(EXAMPLE.filter((l) => cells(l)[0] === '1'), { method: 'reml' }); // dosresmeta returns "fixed", "1stage" without a message
  assert.equal(r.ok, true); assert.equal(r.proc, '1stage'); assert.equal(r.method, 'fixed');
  assert.match(r.warnings.join(' '), /A single study was fitted as a one-stage fixed-effect analysis/);
});

test('I174 repeated powers do not give repeated fractional polynomial models', () => {
  const context = vm.createContext({}); context.globalThis = context;
  for (const f of ['shared/dose-response.js', 'dose-response-ma/fracpol.js']) vm.runInContext(readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8'), context);
  const grid = (p, d) => JSON.parse(JSON.stringify(context.AlmFracPol.grid(p, d)));
  assert.deepEqual(grid([1, 1, 2], 2), [[1, 1], [1, 2], [2, 2]]); // dosresmeta::fpgrid(c(1,1,2)): 7 rows, 3 unique
  assert.deepEqual(grid([1, 1, 2], 'both'), [[1], [2], [1, 1], [1, 2], [2, 2]]);
  assert.equal(grid(null, 2).length, 36); assert.equal(grid(null, 'both').length, 44);
});

test('input formats: header, tabs, semicolons with decimal commas and exponents give the same fit', () => {
  assert.equal(fit(['study,dose,cases,n,logRR,SE,type'].concat(EXAMPLE)).coef[0], BASE);
  assert.equal(fit(EXAMPLE.map((l) => cells(l).join('\t'))).coef[0], BASE);
  // Since January 2027 the page refuses a comma followed by exactly three digits beside other decimals (46,425 may be 46.425 or 46425);
  // with a fourth digit the same table is read, and gives the same fit.
  const commas = EXAMPLE.map((l) => cells(l).map((c) => c.replace('.', ',')).join(';'));
  assert.match(refused(commas), /^Row 8, column 2: ambiguous thousands-shaped comma number/);
  assert.equal(fit(commas.map((l) => l.replace(/;(\d+,\d{3});/, ';$10;'))).coef[0], BASE);
  assert.match(refused(edit(EXAMPLE, 2, (p) => { p.push('1', '2'); })), /^Row 3 \(study 1\), columns: expected study, dose, cases, n, logRR, SE, type and an optional covariate\./);
  assert.match(refused(EXAMPLE.map((l, i) => (i === 2 ? cells(l).slice(0, 5).join(', ') : l))), /^Row 3 \(study 1\), SE: include the SE cell/);
});
