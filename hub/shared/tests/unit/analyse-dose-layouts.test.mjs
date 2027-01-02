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

const detect = (head, rows) => A.detect(A.parseTable([head, ...rows].join('\n')));
const two = (cells) => ['A', 'B', 'C'].flatMap((s) => cells.map((c) => `${s},${c}`));

test('"level" beside a subgroup column is left as on main', () => {
  for (const levels of [['1', '2'], ['low', 'high']]) {
    assert.strictEqual(detect('study,level,subgroup,yi,vi', two([`${levels[0]},x,.2,.01`, `${levels[1]},y,.3,.01`])).type, 'effect-se');
    assert.strictEqual(detect('study,level,subgroup,rr,lower,upper', two([`${levels[0]},x,1.2,1,1.5`, `${levels[1]},y,1.4,1.1,1.8`])).type, 'effect-ci');
  }
});

test('other dose headings are recognised with counts, limits and variances', () => {
  for (const h of ['mg', 'mg/day', 'g', 'mcg', 'dose_level', 'dosage mg/day']) {
    assert.strictEqual(detect(`study,${h},events,total`, two(['0,5,100', '10,9,100'])).type, 'dose-response', h);
    if (h === 'g') continue;   // "g" is also Hedges' g, so beside an effect column it is left as on main
    assert.strictEqual(detect(`study,${h},rr,lower,upper`, two(['10,1.2,1,1.5', '20,1.4,1.1,1.8'])).type, 'dose-response', h);
    assert.strictEqual(detect(`study,${h},rr,lower,upper`, two(['5-10,1.2,1,1.5', '10-20,1.4,1.1,1.8'])).type, null, h);
  }
});

test('a text column about dosing, and one row per study, are left as on main', () => {
  assert.strictEqual(detect('study,dosage form,events,total', two(['tablet,5,100', 'capsule,9,100'])).type, 'proportion');
  assert.strictEqual(detect('study,dose frequency,events,total', two(['1x,5,100', '2x,9,100'])).type, 'proportion');
  for (const h of ['overdose deaths', 'overdose history', 'dose reduction events']) {
    assert.strictEqual(detect(`study,site,${h},events,total`, two(['x,1,5,100', 'y,2,9,100'])).type, 'proportion', h);
  }
  assert.strictEqual(detect('study,mg,events,total', ['A,10,5,100', 'B,20,9,100', 'C,30,7,100']).type, 'proportion');
});

test('a column headed g beside effects is left as on main', () => {
  assert.strictEqual(detect('study,g,yi,sei', two(['1,.2,.1', '2,.3,.1'])).type, 'effect-se');
});

test('whole headings from the fixed list are doses; every other heading is left as on main', () => {
  const counts = (h) => detect(`study,${h},events,total`, two(['10,5,100', '20,9,100'])).type;
  for (const h of ['mg', 'MG/Day', 'mcg', 'g', 'dose_level', 'Dose Level', 'daily dose', 'daily_dose (mg)', 'dose (mg/day)', 'dosage mg/day', 'Dose [mcg]', 'mg / kg / day']) {
    assert.strictEqual(counts(h), 'dose-response', h);
  }
  for (const h of ['dose response', 'dose_response', 'dose group', 'overdose deaths', 'mean dose', 'dosage form', 'dose category', 'overdose history', 'dose reduction events', 'max dose', 'mg group']) {
    assert.strictEqual(counts(h), 'proportion', h);
  }
});
