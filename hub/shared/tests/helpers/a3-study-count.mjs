import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url);
export const A = require('../../../../shared/analyse-my-data.js');
export const P = require('../../../../shared/analysis-plan.js');
export const K = require('../../../../shared/plan-package.js');
export const Review = require('../../../../shared/review-path.js');
export const Changes = require('../../../../shared/what-changed.js');
export const Report = require('../../../../shared/analysis-report.js');
export const cases = [{ id: 'small', text: readFileSync(new URL('../fixtures/a3-repeated.csv', import.meta.url), 'utf8'), effects: 8, studies: 3 }];
// The full supplied reproduction stays outside the repository; CI needs only the small fixture.
if (process.env.A3_REPRO_CSV) cases.push({ id: 'reproduction', text: readFileSync(process.env.A3_REPRO_CSV, 'utf8'), effects: 112, studies: 31 });
export function run(text) {
  const table = A.parseTable(text), det = A.detect(table), fx = A.toEffects(table, det, {});
  const an = A.analyse(fx, {}), plan = P.propose(P.design(table, det)), out = P.run(plan, table, det);
  return { name: 'Repeated labels regression', text, table, det, fx, an, plan, out, script: P.rScript(plan, out) };
}
export const hash = text => createHash('sha256').update(text).digest('hex');
// Include IEEE-754 bytes and their paths, not rounded values or a numeric tolerance.
export function numericBytes(value) {
  const entries = [];
  function walk(v, path) {
    if (typeof v === 'number') { const b = Buffer.alloc(8); b.writeDoubleBE(v); entries.push([path, b.toString('hex')]); }
    else if (v && typeof v === 'object') Object.keys(v).sort().forEach(k => walk(v[k], `${path}/${k}`));
  }
  walk(value, ''); return JSON.stringify(entries);
}
const executable = script => script.split('\n').filter(line => !/^\s*#/.test(line)).join('\n');
export function fingerprint(c) {
  return {
    quick: { mu: c.an.mu, lo: c.an.lo, hi: c.an.hi, tau2: c.an.tau2, I2: c.an.I2 },
    plan: c.out.results[0].nums,
    numericBytes: hash(numericBytes({ an: c.an, results: c.out.results, overview: c.out.overview, saved: JSON.parse(P.save(c.plan)) })),
    quickR: hash(executable(A.rScript(c.table, c.det, c.fx, c.an))),
    quickCheckR: hash(executable(A.rCheckScript(c.table, c.det, c.fx, c.an))),
    planR: hash(executable(c.script)), planCheckR: hash(executable(P.rCheckScript(c.plan, c.out))),
    csv: c.out.results.filter(r => r.head && r.rows).map(r => [r.id, hash(K.csv(r.head, r.rows))])
  };
}
