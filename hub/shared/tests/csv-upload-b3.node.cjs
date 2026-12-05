// [B3] Shared CSV upload (hub/shared/csv-upload.js): header mapping and row-width refusals.
// Run: node --test hub/shared/tests/csv-upload-b3.node.cjs
// Each case is a failing input found in review of #785 plus the controls that must keep working.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const ctx = { window: {}, document: {}, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../csv-upload.js'), 'utf8'), ctx);
const parse = (t, c) => JSON.parse(JSON.stringify(ctx.window.alm.csvUpload.parse(t, c)));
const rejected = r => r.rows.length === 0 && r.warnings.some(w => /^CSV rejected/.test(w));

const F = n => ({ name: n, type: 'float' });
const S = n => ({ name: n, type: 'string' });
const I = n => ({ name: n, type: 'int' });
const YI_SEI = [F('yi'), F('sei'), S('study')];
const YI_VI = [S('study'), F('yi'), F('vi')];

test('an exact name after normalisation beats a synonym: "YI" is yi, not "Effect" (agy)', () => {
  const r = parse('Study,Effect,YI,SEI\nA,9,0.2,0.1', [S('study'), F('yi'), F('sei'), F('vi')]);
  assert.deepEqual(r.rows.map(x => [x.study, x.yi, x.sei]), [['A', 0.2, 0.1]]);
  assert.equal(r.rows[0].Effect, '9');
  // the same with the synonym after the exact name, and for a case-only difference of a synonym
  const r2 = parse('study,YI,Effect,sei\nA,0.2,9,0.1', [S('study'), F('yi'), F('sei')]);
  assert.deepEqual(r2.rows.map(x => [x.yi, x.sei]), [[0.2, 0.1]]);
  const r3 = parse('label,est,Estimate,SE\nA,9,0.2,0.1', [S('label'), F('estimate'), F('SE')]);
  assert.deepEqual(r3.rows.map(x => [x.estimate, x.SE]), [[0.2, 0.1]]);
});

test('a harmless known-name extra column passes through instead of refusing the file (agy)', () => {
  const cols = [S('study'), F('yi'), F('vi'), I('ni')];
  for (const extra of ['p', 'z', 't', 'k', 'q', 'df', 'ci', 'w', 'lo', 'hi']) {
    const r = parse('study,yi,vi,' + extra + '\nA,0.2,0.04,1', cols);
    assert.ok(!rejected(r), extra + ': ' + r.warnings.join(' | '));
    assert.deepEqual([r.rows[0].yi, r.rows[0].vi, r.rows[0].ni], [0.2, 0.04, undefined], extra);
    assert.equal(r.rows[0][extra], '1', extra + ' kept under its own name');
  }
  for (const extra of ['sd', 'p', 'z']) {
    const r = parse('study,yi,vi,' + extra + '\nA,0.2,0.04,3', [S('study'), F('yi'), F('vi'), I('n')]);
    assert.ok(!rejected(r), extra);
    assert.equal(r.rows[0].n, undefined);
  }
});

test('CI-limit synonyms map: ci_lb / ci_ub on declared ci_lo / ci_hi (agy)', () => {
  const r = parse('study,yi,ci_lb,ci_ub\nA,0.2,0.1,0.3', [S('study'), F('yi'), F('ci_lo'), F('ci_hi')]);
  assert.deepEqual(r.rows, [{ study: 'A', yi: 0.2, ci_lo: 0.1, ci_hi: 0.3 }]);
});

test('"year" is read for a declared "years" column; the plural is the same name (Codex)', () => {
  const r = parse('study,year\nA,2001', [S('study'), I('years')]);
  assert.deepEqual(r.rows, [{ study: 'A', years: 2001 }]);
  const r2 = parse('study,years\nA,2001', [S('study'), I('year')]);
  assert.deepEqual(r2.rows, [{ study: 'A', year: 2001 }]);
});

test('N1 class is still refused', () => {
  const cases = [
    ['study,yi,vi\nA,0.2,0.04', YI_SEI, /header "vi" is not the "sei" column/],
    ['study,yi,sei\nA,0.2,0.2', YI_VI, /header "sei" is not the "vi" column/],
    ['study,p\nA,0.01', YI_SEI, /header "p" is not the "yi" column/],
    ['study,yi,se\nA,0.2,0.2', YI_VI, /header "se" is not the "vi" column/],
    ['study,yi,sd\nA,0.2,0.2', [S('study'), F('yi'), F('se')], /header "sd" is not the "se" column/],
    ['study,te,p\nA,0.2,0.2', [S('study'), F('te'), F('se')], /header "p" is not the "se" column/],
  ];
  for (const [t, c, re] of cases) {
    const r = parse(t, c);
    assert.ok(rejected(r), t);
    assert.match(r.warnings.join(' '), re, t);
  }
});

test('existing mapping behaviour kept', () => {
  assert.deepEqual(parse('Study,YI,se_i\nA,0.2,0.1', YI_SEI).rows, [{ study: 'A', yi: 0.2, sei: 0.1 }]);
  assert.deepEqual(parse('study,te,se\nA,0.2,0.1', YI_SEI).rows, [{ study: 'A', yi: 0.2, sei: 0.1 }]);
  assert.deepEqual(parse('study,es,sei\nA,0.2,0.1', YI_SEI).rows, [{ study: 'A', yi: 0.2, sei: 0.1 }]);
  assert.deepEqual(parse('stody,yi,sei\nA,0.2,0.1', YI_SEI).rows, [{ study: 'A', yi: 0.2, sei: 0.1 }]);
  for (const t of ['study,yi,vi,se\nA,0.2,0.04,0.2', 'study,yi,se,vi\nA,0.2,0.2,0.04']) {
    assert.deepEqual(parse(t, YI_SEI).rows.map(x => [x.yi, x.sei]), [[0.2, 0.2]]);
  }
  const CS = [S('label'), F('estimate'), F('SE'), I('year'), S('group')];
  assert.deepEqual(parse('label,est,se\na,0.1,0.2', CS).rows.map(x => [x.estimate, x.SE]), [[0.1, 0.2]]);
  // warning texts other specs assert (validate-gosh, validate-cumulative-subgroup)
  assert.ok(parse('yi,"se""",study\n0.1,0.1,A', YI_SEI).warnings.some(w => w.includes('Header "se"" mapped to "sei" (Levenshtein 1)')));
  assert.ok(parse('yi,se,study\n0.1,0.05,A', YI_SEI).warnings.some(w => w.includes('mapped to "sei"')));
  assert.ok(parse('label,"estimate""",SE,year,group\nA,0.1,0.1,2001,G1', CS).warnings.some(w => w.includes('Header "estimate"" mapped to "estimate"')));
  assert.ok(parse('label,estimate,se,year,group,\nA,0.1,0.1,2001,G1,', CS).warnings.some(w => w.includes('Header "se" mapped to "SE" (Levenshtein 0)')));
  assert.ok(parse('yi,sei,study,\n0.1,0.1,A,', YI_SEI).warnings.some(w => w.includes('Header ""')));
  assert.ok(parse('stody,yi\nA,0.2', [S('study'), F('yi')]).warnings.some(w => /stody.*study/.test(w)));
  const exact = parse('study,yi,sei\nA,0.2,0.1\nB,-0.1,0.3', YI_SEI);
  assert.deepEqual(exact.warnings, []);
});

test('a populated column under a trailing empty header is accepted when no row is shifted (Codex)', () => {
  const r = parse('study,yi,vi,\nA,0.2,0.1,notes', YI_VI);
  assert.ok(!rejected(r), r.warnings.join(' | '));
  assert.deepEqual([r.rows[0].study, r.rows[0].yi, r.rows[0].vi], ['A', 0.2, 0.1]);
  const r2 = parse('study,yi,vi,\nA,0.2,0.1,notes a\nB,0.3,0.2,notes b', YI_VI);
  assert.ok(!rejected(r2));
  assert.deepEqual(r2.rows.map(x => x.yi), [0.2, 0.3]);
});

test('a row shifted into the trailing empty header is still refused', () => {
  const r = parse('study,yi,sei,\nJones 1999,0.1,0.2,\nSmith, 2001,0.2,0.1', YI_SEI);
  assert.ok(rejected(r));
  assert.match(r.warnings.join(' '), /CSV rejected: row 2 has more cells than the header \(4 vs 3\)/);
  // every row shifted: the empty-header column holds numbers -> refused, never yi = 2001
  const r2 = parse('study,yi,sei,\nSmith, 2001,0.2,0.1\nJones, 1999,0.3,0.2', YI_SEI);
  assert.ok(rejected(r2));
  assert.equal(r2.rows.length, 0);
  // a single shifted row
  assert.ok(rejected(parse('study,yi,sei,\nSmith, 2001,0.2,0.1', YI_SEI)));
});

test('B10 controls and refusals', () => {
  assert.ok(rejected(parse('study,yi,vi\nJones 1999,0.1,0.02\nSmith et al., 2001,0.04,0.0361', YI_VI)));
  assert.ok(rejected(parse('study,p\nSmith, 2001,0.01\nJones 2003,0.02', [S('study'), F('p')])));
  assert.deepEqual(parse('study,p\n"Smith, 2001",0.01', [S('study'), F('p')]).rows, [{ study: 'Smith, 2001', p: 0.01 }]);
  assert.deepEqual(parse('study,p\nSmith 2001,0.01,', [S('study'), F('p')]).rows, [{ study: 'Smith 2001', p: 0.01 }]);
  // trailing comma on every line
  assert.deepEqual(parse('yi,sei,study,\n0.1,0.1,A,\n0.2,0.2,B,', YI_SEI).rows.map(x => x.yi), [0.1, 0.2]);
});
