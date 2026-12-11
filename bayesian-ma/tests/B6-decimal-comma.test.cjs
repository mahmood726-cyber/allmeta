// [B6] N4: a possible decimal comma is named, never split into label and numbers in silence.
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
// Parser rule (Codex/agy review of #803): keep main's reading and warn; refuse only on certain evidence. A comma is a
// field break, as on main; when it sits inside a number-like token in a spaced or tabbed row the row is analysed as
// main reads it and named in a note beside the result (decimal part and exponent forms included).
const SUSPECT=BAD.concat([['Trial A, 1,200.5, 0.20', '1,200.5'], ['Trial A, -0.12, 1,200.5', '1,200.5'], ['Trial A, -0,12e-2, 0.20', '-0,12e-2']]);
test('a possible decimal comma or thousands separator is read as main reads it and named in a note', () => {
  const h=load();
  for (const [row, shown] of SUSPECT) {
    const data=EX.replace('Trial A, -0.12, 0.20', row);
    const p=h.api.parseStudies(data);
    assert.equal(p.warnings.length, 0, row+' '+p.warnings.join(' '));
    assert.equal(p.notes.length, 1, row);
    assert.match(p.notes[0], /^Line 1 /, row);
    assert.ok(p.notes[0].includes(shown), row+' -> '+p.notes[0]);
    assert.match(p.notes[0], /decimal comma|thousands separator/, row);
    // main's reading: split at every comma/tab, the last two fields are estimate and SE
    const parts=row.split(/\s*[,\t]\s*/), want=parts.slice(-2).map(Number);
    assert.deepEqual([p.studies[0].est, p.studies[0].se], want, row);
    h.el('f-data').value=data; h.api.render();
    assert.ok(h.c.__almRCheckInputs(), row+': analysed');
  }
});
test('compact CSV with integer effects and SEs is read as written, with no note (Codex review of #803)', () => {
  const h=load();
  const p=h.api.parseStudies('A,0,1\nB,1,2\nC,2,3');
  assert.equal(p.warnings.length, 0, p.warnings.join(' '));
  assert.equal(p.notes.length, 0, p.notes.join(' '));
  assert.deepEqual(JSON.parse(JSON.stringify(p.studies.map(s => [s.label, s.est, s.se]))), [['A',0,1],['B',1,2],['C',2,3]]);
  h.el('f-data').value='A,0,1\nB,1,2\nC,2,3'; h.api.render();
  assert.ok(h.c.__almRCheckInputs(), 'analysed');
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
    assert.equal(q.notes.length, 0, row+' '+q.notes.join(' '));
    assert.deepEqual([q.studies[0].label, q.studies[0].est, q.studies[0].se], [label, est, se], row);
  }
});
test('a possible decimal comma is warned about above the results, naming the row', () => {
  const h=load(), banner=() => h.el('warn-banner').innerHTML;
  assert.match(h.html, /id="warn-banner"[^>]*role="alert"[\s\S]*id="stats-wrap"/);
  h.el('f-data').value=EX.replace('Trial A, -0.12, 0.20', 'Trial A, -0,12, 0.20'); h.api.render();
  assert.match(banner(), /Check your data/); assert.match(banner(), /Line 1 \(Trial A\)/); assert.match(banner(), /looks like decimal commas, use dots/);
  h.el('f-data').value=EX; h.api.render(); assert.doesNotMatch(banner(), /Check your data/);
});
