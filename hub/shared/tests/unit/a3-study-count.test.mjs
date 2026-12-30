import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { A, P, K, Report, Review, Changes, cases, run, fingerprint, hash, numericBytes } from '../helpers/a3-study-count.mjs';
const golden = JSON.parse(readFileSync(new URL('../fixtures/a3-unmodified-values.json', import.meta.url), 'utf8'));
for (const c of cases) {
  test(`A3 ${c.id}: every numerical output and executable R line is unchanged`, () => {
    assert.deepEqual(fingerprint(run(c.text)), golden[c.id]);
  });
  test(`A3 ${c.id}: interpretation, saved plan, R and reports distinguish effects from studies`, () => {
    const r = run(c.text), count = `${c.effects} effects from ${c.studies} studies`;
    assert.equal(r.fx.studies.length, c.effects);
    assert.equal(new Set(r.fx.studies.map(s => s.label)).size, c.studies);
    assert.ok(A.validate(r.table, r.det).some(f => f.code === 'DUP_LABEL'));
    const methods = A.methodsText(r.fx, r.an), interpretation = A.interpret(r.fx, r.an);
    const reports = [interpretation.join(' '), methods, r.out.results[0].say.join(' '),
      P.save(r.plan), P.protocolText(r.plan, r.table, r.det).join(' '), r.script,
      A.rScript(r.table, r.det, r.fx, r.an),
      Report.build({ ...r, methods, interpretation }), ...Object.entries(K.files(r)).filter(([name]) => /^(report.html|methods-and-results.txt|analysis.R|analysis-plan.json)$/.test(name)).map(([, text]) => text)];
    for (const text of reports) {
      assert.ok(text.includes(count), `Missing "${count}" in: ${text.slice(0, 500)}`);
      assert.doesNotMatch(text, new RegExp(`\\b${c.effects} studies\\b`));
    }
    assert.match(r.out.results[0].say.join(' '), new RegExp(`treats the ${c.effects} rows as independent`));
  });
}


const extra = JSON.parse(readFileSync(new URL('../fixtures/a3-extra-unmodified-values.json', import.meta.url), 'utf8'));
test('A3: unique labels retain exactly the old words, numbers, CSV and R code', () => {
  const text = cases[0].text.split('\n').map((line, i) => i && line ? line.replace(/^[^,]+/, 'Study ' + i) : line).join('\n');
  const r = run(text);
  assert.deepEqual(fingerprint(r), extra.unique);
  assert.equal(hash(JSON.stringify({ interpret: A.interpret(r.fx, r.an), methods: A.methodsText(r.fx, r.an), plan: P.save(r.plan), protocol: P.protocolText(r.plan, r.table, r.det), say: r.out.results.map(r => r.say), items: r.plan.items })), extra.uniqueWords);
});

test('A3: dropped rows do not inflate counts; label matching agrees with DUP_LABEL', () => {
  const r = run('study,effect,se\nA,0.2,0.1\na,0.5,0.2\nB,0.3,0.1\nC,0.4,invalid');
  assert.equal(r.fx.dropped.length, 1);
  assert.equal(A.countText(r.fx.studies), '3 effects from 2 studies');
  assert.ok(A.validate(r.table, r.det).some(f => f.code === 'DUP_LABEL'));
  assert.match(P.save(r.plan), /3 effects from 2 studies/);
  assert.equal(A.countText([{ label: 'A' }, { label: 'A' }]), '2 effects from 1 study');
});

test('A3: old saved plans do not invent a distinct-study count', () => {
  const r = run(cases[0].text), saved = JSON.parse(P.save(r.plan));
  delete saved.countText; delete saved.studiesMeaning;
  assert.equal(P.load(JSON.stringify(saved), r.plan).countThen, '8 effect rows (study count not recorded)');
});

test('A3: optional analyses keep every numeric bit; subgroup and cumulative CSV counts are effects', () => {
  const text = cases[0].text.trim().split('\n').map((line, i) => line + (i ? ',' + (i <= 4 ? 'a' : 'b') + ',' + (2000 + i) : ',region,year')).join('\n');
  const r = run(text); r.plan.items.forEach(i => P.setOn(r.plan, i.id, true));
  const out = P.run(r.plan, r.table, r.det);
  assert.equal(hash(numericBytes(out.results)), extra.groupedNumbers);
  assert.deepEqual(out.results.filter(r => r.head && r.rows).map(r => [r.id, hash(K.csv(r.head, r.rows).split('\r\n').slice(1).join('\r\n'))]), extra.groupedCsv);
  assert.equal(hash(P.rScript(r.plan, out).split('\n').filter(line => !/^\s*#/.test(line)).join('\n')), extra.groupedR);
  for (const id of ['sub:region', 'cumulative']) {
    const result = out.results.find(r => r.id === id);
    assert.ok(result && !result.error, id);
    assert.equal(result.head[1], 'Effects');
    assert.match(K.csv(result.head, result.rows), /Effects/);
  }
  const subgroup = out.results.find(r => r.id === 'sub:region');
  assert.match(subgroup.say.join(' '), /a: 4 effects from 1 study/);
  assert.match(subgroup.say.join(' '), /b: 4 effects from 3 studies/);
});


test('A3: saved review, filtered handoff and change summaries retain distinct-label counts', () => {
  const text = cases[0].text.trim().split('\n').map((line, i) => line + (i ? ',' + (i < 8 ? i : '') : ',age')).join('\n');
  const r = run(text), outcome = Review.outcome({ ...r, id: 'a3', design: r.plan.design, plan: P.save(r.plan) });
  assert.equal(outcome.countText, '8 effects from 3 studies');
  assert.equal(Review.fill('forest-plot', outcome).countText, outcome.countText);
  assert.equal(Review.fill('meta-regression', outcome, 'age').countText, '7 effects from 2 studies');
  const changed = Changes.compare(cases[0].text, cases[0].text.replace('0.6663', '0.7'));
  assert.match(Changes.summary(changed).join(' '), /8 effects from 3 studies/);
  assert.doesNotMatch(Changes.summary(changed).join(' '), /8 studies/);
});
