// [B6] N4: a decimal comma must be refused and named, never split into label and numbers.
// "Trial A, -0,12, 0.20" was read as label "Trial A, -0", estimate 12, SE 0.20 with no warning.
const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
const EX='Trial A, -0.12, 0.20\nTrial B, -0.45, 0.22\nTrial C, -0.18, 0.18\nTrial D, -0.34, 0.15\nTrial E, 0.05, 0.25\nTrial F, -0.22, 0.16';
const BAD=[
  ['Trial A, -0,12, 0.20', '-0,12'],
  ['Trial A, -0,12, 0,20', '-0,12'],
  ['Trial A, -0.12, 0,20', '0,20'],
  ['Trial A\t-0,12\t0,20', '-0,12'],
  ['-0,12, 0.20', '-0,12'],
  ['Trial A, 1,200, 0.20', '1,200'],
];
test('a decimal comma or thousands separator is refused by line, and nothing is analysed', () => {
  const h=load();
  for (const [row, shown] of BAD) {
    const data=EX.replace('Trial A, -0.12, 0.20', row);
    const p=h.api.parseStudies(data);
    assert.equal(p.warnings.length, 1, row);
    assert.match(p.warnings[0], /^Line 1 /, row);
    assert.ok(p.warnings[0].includes(shown), row+' -> '+p.warnings[0]);
    assert.match(p.warnings[0], /decimal comma|thousands separator/, row);
    assert.ok(!p.studies.some(s => s.est === 12 || s.se === 20 || s.est === 0 && s.se === 20), row);
    h.el('f-data').value=data; h.api.render();
    assert.equal(h.c.__almRCheckInputs(), null, row);
    assert.equal(h.api.currentSvg(), null, row);
  }
});
test('point-decimal input, including labels that contain a comma or a year, is read exactly as before', () => {
  const h=load();
  const p=h.api.parseStudies(EX); assert.equal(p.warnings.length, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(p.studies.map(s => [s.label, s.est, s.se]))), [['Trial A',-0.12,0.2],['Trial B',-0.45,0.22],['Trial C',-0.18,0.18],['Trial D',-0.34,0.15],['Trial E',0.05,0.25],['Trial F',-0.22,0.16]]);
  for (const [row, label, est, se] of [
    ['Smith, 2010, -0.12, 0.20', 'Smith, 2010', -0.12, 0.2],
    ['Smith,2010,-0.12,0.20', 'Smith, 2010', -0.12, 0.2],
    ['Trial A,-0.12,0.20', 'Trial A', -0.12, 0.2],
    ['Trial A\t-0.12\t0.20', 'Trial A', -0.12, 0.2],
    ['Trial 1, 1, 0.5', 'Trial 1', 1, 0.5],
    ['Good, -1e-2, .2', 'Good', -0.01, 0.2],
  ]) {
    const q=h.api.parseStudies(row);
    assert.equal(q.warnings.length, 0, row+' '+q.warnings.join(' '));
    assert.deepEqual([q.studies[0].label, q.studies[0].est, q.studies[0].se], [label, est, se], row);
  }
});
