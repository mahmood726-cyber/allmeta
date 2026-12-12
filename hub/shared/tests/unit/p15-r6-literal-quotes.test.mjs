import { test } from 'node:test';
import assert from 'node:assert/strict';
import E from '../../../../shared/rve-extras.js';

// Synthetic parser cases: quotes embedded in an unquoted field are literal.
const rows = label => [
  { cluster: label, yi: 0.2, vi: 0.04, X: [1] },
  { cluster: 'Other', yi: -0.1, vi: 0.09, X: [1] },
];
const input = (label, delim) => `${label}${delim}0.2${delim}0.04\nOther${delim}-0.1${delim}0.09`;

for (const [name, delim] of [['tab', '\t'], ['comma', ','], ['semicolon', ';']]) {
  const kind = name === 'comma' ? 'control' : 'plant';
  test(`${kind} P15-R6 review: headerless ${name} preserves an embedded literal quote`, () => {
    const label = 'Study 12" follow-up';
    const parsed = E.parseStudies(input(label, delim));
    assert.equal(parsed.delimiter, name);
    assert.equal(parsed.header, false);
    assert.deepEqual(parsed.rows, rows(label));
  });

  test(`control P15-R6 review: ${name} header preserves the same literal quote`, () => {
    const label = 'Study 12" follow-up';
    const parsed = E.parseStudies(`cluster${delim}yi${delim}vi\n${input(label, delim)}`);
    assert.equal(parsed.delimiter, name);
    assert.equal(parsed.header, true);
    assert.deepEqual(parsed.rows, rows(label));
  });

  test(`control P15-R6 review: headerless ${name} without quotes`, () => {
    const parsed = E.parseStudies(input('Study 12 follow-up', delim));
    assert.equal(parsed.delimiter, name);
    assert.deepEqual(parsed.rows, rows('Study 12 follow-up'));
  });

  test(`control P15-R6 review: ${name} field-start quotes, escapes and outer whitespace`, () => {
    const parsed = E.parseStudies(input('  "Study ""12""\tfollow-up"  ', delim));
    assert.equal(parsed.delimiter, name);
    assert.deepEqual(parsed.rows, rows('Study "12"\tfollow-up'));
    // Each numeric field also opens quoting at its own field start.
    assert.deepEqual(E.parseStudies(`"Study"${delim}"0.2"${delim}"0.04"`).rows,
      [{ cluster: 'Study', yi: 0.2, vi: 0.04, X: [1] }]);
  });
}

test('plant P15-R6 review: CSV counts commas after a semicolon and literal quote', () => {
  const label = 'Study; 12" follow-up';
  const parsed = E.parseStudies(input(label, ','));
  assert.equal(parsed.delimiter, 'comma');
  assert.deepEqual(parsed.rows, rows(label));
});

for (const label of ['Study, "12 follow-up', 'Study; "12 follow-up']) {
  test(`plant P15-R6 review: TSV punctuation does not open quoting in ${JSON.stringify(label)}`, () => {
    const parsed = E.parseStudies(input(label, '\t'));
    assert.equal(parsed.delimiter, 'tab');
    assert.deepEqual(parsed.rows, rows(label));
  });
}

test('control P15-R6 review: paired literal quotes in headerless TSV', () => {
  assert.deepEqual(E.parseStudies(input('Study "12" follow-up', '\t')).rows,
    rows('Study "12" follow-up'));
});

test('control P15-R6 review: malformed quoting still has a row-specific refusal', () => {
  for (const delim of ['\t', ',', ';']) {
    for (const label of ['"Study" x', '"" ""', '" " "Study"']) {
      assert.throws(() => E.parseStudies(input(label, delim)),
        e => e.userFacing === true && /Line 1: text after a closing quote/.test(e.message));
    }
    assert.throws(() => E.parseStudies(`cluster${delim}yi${delim}vi\n"open${delim}.2${delim}.04`),
      e => e.userFacing === true && /Line 2: unclosed double quote/.test(e.message));
  }
});

test('plant P15-R6 (Codex #424): semicolons inside a quoted CSV heading do not choose the delimiter', () => {
  const parsed = E.parseStudies('cluster,yi,vi,"dose;mg;per;day"\nA,0.2,0.04,1\nB,-0.1,0.09,2');
  assert.equal(parsed.delimiter, 'comma');
  assert.equal(parsed.rows.length, 2);
});

test('plant P15-R6 (Codex review of efa4d854): a literal quote in a TSV heading keeps main\'s tab reading', () => {
  // main reads any tab outside quoting as the delimiter; a quoted unit after a semicolon or comma in a TSV
  // heading made the head choose that punctuation and refuse the table (or split it wrongly).
  for (const name of ['dose; "mg"', 'dose, "mg"']) {
    const parsed = E.parseStudies(`cluster\tyi\tvi\t${name}\nA\t0.2\t0.04\t1\nB\t-0.1\t0.09\t2\nC\t0.3\t0.05\t3\nD\t0.4\t0.06\t4`);
    assert.equal(parsed.delimiter, 'tab', name);
    assert.deepEqual(parsed.predictorNames, [name]);
    assert.deepEqual(parsed.rows.map(r => [r.cluster, r.yi, r.vi, r.X[1]]),
      [['A', 0.2, 0.04, 1], ['B', -0.1, 0.09, 2], ['C', 0.3, 0.05, 3], ['D', 0.4, 0.06, 4]], name);
  }
});

test('plant P15-R6 (Codex review of b2bb8e1b): a literal quote in a CSV or semicolon heading keeps main\'s delimiter', () => {
  // main chose commas for cluster,yi,vi,dose; "mg" (and semicolons for the mirror case) and fitted the data; the head
  // dropped the real delimiter as "not clean" and refused the table. A delimiter that gives fewer than the three
  // required columns cannot be the delimiter.
  for (const [head, delim, name] of [['cluster,yi,vi,dose; "mg"', ',', 'comma'], ['cluster;yi;vi;dose, "mg"', ';', 'semicolon']]) {
    const body = [['A', 0.2, 0.04, 1], ['B', -0.1, 0.09, 2], ['C', 0.3, 0.05, 3], ['D', 0.4, 0.06, 4]];
    const parsed = E.parseStudies(head + '\n' + body.map(r => r.join(delim)).join('\n'));
    assert.equal(parsed.delimiter, name, head);
    assert.deepEqual(parsed.predictorNames, [head.split(delim)[3]], head);
    assert.deepEqual(parsed.rows.map(r => [r.cluster, r.yi, r.vi, r.X[1]]), body, head);
  }
});

test('plant P15-R6 (Codex review of bfba90e9): a heading with two punctuation marks around a literal quote keeps main\'s delimiter', () => {
  // main chose commas for cluster,yi,vi,dose; "mg"; daily (and semicolons for the mirror case) and fitted the data;
  // the head chose the other mark, which gives three "clean" columns in the heading but none in the data rows.
  for (const [head, delim, name] of [['cluster,yi,vi,dose; "mg"; daily', ',', 'comma'], ['cluster;yi;vi;dose, "mg", daily', ';', 'semicolon']]) {
    const body = [['A', 0.2, 0.04, 1], ['B', -0.1, 0.09, 2], ['C', 0.3, 0.05, 3], ['D', 0.4, 0.06, 4]];
    const parsed = E.parseStudies(head + '\n' + body.map(r => r.join(delim)).join('\n'));
    assert.equal(parsed.delimiter, name, head);
    assert.deepEqual(parsed.predictorNames, [head.split(delim)[3]], head);
    assert.deepEqual(parsed.rows.map(r => [r.cluster, r.yi, r.vi, r.X[1]]), body, head);
  }
});

test('plant P15-R6 (review of 0ed02640): a first study label with the same punctuation as the heading keeps main\'s delimiter', () => {
  // main chose commas for cluster,yi,vi,dose; "mg"; daily over a first row Smith; 2020; trial 1,0.2,0.04,1 and fitted the
  // data; the head found two semicolons in both rows, chose them and refused the table at yi 'mg'. A table main read
  // in full is read the same way here.
  for (const [head, label, delim, name] of [
    ['cluster,yi,vi,dose; "mg"; daily', 'Smith; 2020; trial 1', ',', 'comma'],
    ['cluster;yi;vi;dose, "mg", daily', 'Smith, 2020, trial 1', ';', 'semicolon'],
  ]) {
    const body = [[label, 0.2, 0.04, 1], ['B', -0.1, 0.09, 2], ['C', 0.3, 0.05, 3], ['D', 0.4, 0.06, 4]];
    const parsed = E.parseStudies(head + '\n' + body.map(r => r.join(delim)).join('\n'));
    assert.equal(parsed.delimiter, name, head);
    assert.deepEqual(parsed.predictorNames, [head.split(delim)[3]], head);
    assert.deepEqual(parsed.rows.map(r => [r.cluster, r.yi, r.vi, r.X[1]]), body, head);
  }
});
