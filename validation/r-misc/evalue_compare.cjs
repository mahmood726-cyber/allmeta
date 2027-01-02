'use strict';
// Pairwiseai bundle E-value functions vs the EValue R package (evalue_r.json). Tolerance 1e-6 absolute.
const fs = require('node:fs'), path = require('node:path');
const P = require('./page_load.cjs');
const m = P.load(['eValueRR', 'eValueOR', 'eValueHR', 'eValueRD', 'eValueSMD', 'calculateEValue'], ['eValueRR', 'eValueOR', 'eValueHR', 'eValueRD', 'eValueSMD', 'calculateEValue']);
const R = JSON.parse(fs.readFileSync(path.join(__dirname, 'evalue_r.json'), 'utf8'));
const TOL = 1e-6, num = (x) => (x === 'NA' || x === null ? NaN : +x);
console.log('EValue', R.version, 'tolerance', TOL, 'absolute');
for (const c of R.cases) {
  const tag = c.measure + (c.rare === undefined ? '' : c.rare ? ' rare' : ' common') + ' est=' + (c.est !== undefined ? c.est : c.rd);
  if (c.measure === 'RD') {
    P.check('E-value', tag + ' page eValueRD vs evalues.RR(p1/p0)', m.eValueRD(c.rd, c.p0), num(c.rr_equiv), TOL, 'same quantity: E-value of the converted risk ratio');
    P.check('E-value', tag + ' page eValueRD vs evalues.RD(counts)', m.eValueRD(c.rd, c.p0), num(c.point), TOL, 'RD-EVALUE');
    continue;
  }
  const opts = { rareOutcome: c.rare !== false };
  const logs = (c.measure === 'SMD') ? [c.est, c.lo, c.hi] : [Math.log(c.est), Math.log(c.lo), Math.log(c.hi)];
  const out = m.calculateEValue(logs[0], logs[1], logs[2], c.measure, opts);
  P.check('E-value', tag + ' point', out.point, num(c.point), TOL, c.measure === 'HR' && c.rare === false ? 'HR-COMMON' : '');
  const ciPage = out.ci === null ? 1 : out.ci, ciR = isNaN(num(c.ci)) ? 1 : num(c.ci);
  if (c.measure === 'SMD') {
    const ex = isNaN(num(c.ci_exact)) ? 1 : num(c.ci_exact), r178 = isNaN(num(c.ci_rr178)) ? 1 : num(c.ci_rr178);
    P.check('E-value', tag + ' CI limit vs evalues.RR(exp(0.91 d), limits exp(0.91 * CI limit))', ciPage, ex, TOL, 'same quantity');
    // the package's own limit uses the rounded constant 1.78 in place of 0.91 * 1.959964; prove that is the whole difference
    P.check('E-value', tag + ' evalues.MD limit equals evalues.RR with 1.78 constant', ciR, r178, TOL, 'cause check (R against R)');
    P.check('E-value', tag + ' CI limit vs evalues.MD', ciPage, ciR, TOL, Math.abs(ciR - r178) <= TOL ? 'MD-1.78' : '');
  } else
  P.check('E-value', tag + ' CI limit', ciPage, ciR, TOL, c.measure === 'HR' && c.rare === false ? 'HR-COMMON' : '');
}
const bad = P.report('E-value', (r) => r.note === 'RD-EVALUE' || r.note === 'HR-COMMON' || r.note === 'MD-1.78');
process.exit(bad ? 1 : 0);
