// Dose tables must never be pooled row by row, whatever the dose column is called, however the uncertainty is
// given and however the dose is written.
import test from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), root = '../../../../shared/';
const P = require(root + 'analysis-plan.js'), D = require(root + 'analysis-plan-dose.js'), A = require(root + 'analyse-my-data.js');

const names = ['dose', 'doses', 'dosage', 'exposure', 'level', 'concentration', 'dosemg', 'intake', 'dose_mg', 'mg', 'amount'];
const layouts = {
  ci: { head: 'rr,lower,upper', ref: '1,1,1', rows: ['1.25,1.05,1.49', '1.52,1.20,1.93'] },
  se: { head: 'log_rr,se', ref: '0,0', rows: ['0.2231,0.0893', '0.4187,0.1212'] },
  variance: { head: 'log_rr,vi', ref: '0,0', rows: ['0.2231,0.007974', '0.4187,0.014689'] }
};
const styles = { number: ['0', '10', '20'], unit: ['0 mg', '10 mg', '20 mg'], range: ['0-5', '5-10', '10-20'], words: ['none', 'low dose', 'high dose'] };
const make = (name, L, doses) => [`study,${name},${L.head}`, ...['A', 'B', 'C', 'D'].flatMap((s) => [`${s},${doses[0]},${L.ref}`, `${s},${doses[1]},${L.rows[0]}`, `${s},${doses[2]},${L.rows[1]}`])].join('\n');

test('every name, layout and dose style: dose-response, or refused with the reason', () => {
  for (const name of names) for (const [layout, L] of Object.entries(layouts)) for (const [style, doses] of Object.entries(styles)) {
    const d = A.detect(A.parseTable(make(name, L, doses))), at = `${name} / ${layout} / ${style}`;
    assert.ok(d.type === null || d.type === 'dose-response', `${at}: ${d.type}`);
    if (d.type === null) assert.match(d.reasons[0], /dose/i, at);
  }
});

test('variances give the same linear trend as standard errors', () => {
  const trend = (L) => {
    const t = A.parseTable(make('dose', L, styles.number)), det = A.detect(t);
    assert.strictEqual(det.type, 'dose-response');
    return P.run(P.propose(P.design(t, det)), t, det).results.find((r) => r.id === 'main').est[0].mu;
  };
  assert.ok(Math.abs(trend(layouts.variance) - trend(layouts.se)) < 1e-4);
});

test('one row per study with a dose column is an ordinary table, with limits or variances', () => {
  for (const name of ['dose', 'exposure', 'level', 'intake']) {
    for (const head of ['yi,vi', 'rr,lower,upper']) {
      const cells = head === 'yi,vi' ? ['.2,.01', '.3,.01', '.4,.02'] : ['1.2,1,1.5', '1.4,1.1,1.8', '1.6,1.2,2.1'];
      const d = A.detect(A.parseTable([`study,${name},${head}`, `A,10,${cells[0]}`, `B,20,${cells[1]}`, `C,30,${cells[2]}`].join('\n')));
      assert.strictEqual(d.type, head === 'yi,vi' ? 'effect-se' : 'effect-ci', `${name} ${head}`);
    }
  }
});
