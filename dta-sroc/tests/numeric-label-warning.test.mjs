import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import B from '../../shared/dta-bivariate.js';
import '../../shared/upper-tail.js';
import T from '../../shared/threshold-screen.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const example = JSON.parse(html.match(/const EXAMPLE = ("[^\r\n]+");/)[1]);
const plain = value => JSON.parse(JSON.stringify(value));
function excerpt(start, end) {
  const from = html.indexOf(start), to = html.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `App source boundaries: ${start}`);
  return html.slice(from, to);
}

// Execute the production parser, fitter and results serializer. The generic
// example is a UI fixture, not clinical evidence or an independent R reference.
function run(data, cov = '') {
  const state = { data, cov, method: 'reml', cc: 'all' };
  const context = vm.createContext({ window: { AlmDTABivariate: B, AlmThresholdScreen: T }, readState: () => state });
  vm.runInContext(excerpt('    const COUNT_FIELDS =', '    function escapeXml(') +
    excerpt('    // Results accessor for results-export', '    function readState()'), context);
  return {
    parsed: plain(context.parseStudies(data, cov)),
    result: plain(context.window.__almResults()),
  };
}

const formats = [
  ['scientific notation', tp => `${tp}e0`],
  ['trailing decimal', tp => `${tp}.`],
  ['signed uppercase exponent', tp => `+${tp}E+0`],
  ['negative exponent', tp => `${tp}0e-1`],
  ['leading decimal', tp => `.${tp}e${tp.length}`],
];

for (const cov of ['', 'last']) {
  const mode = cov ? 'last-column covariate' : 'no covariate';
  // Alternating categories keep the covariate control estimable.
  const baseRows = example.split('\n').filter(line => line.trim() && !line.startsWith('#')).map((line, i) =>
    line.split(/\s*,\s*/).concat(cov ? [String(i % 2)] : []));
  const baseline = run(baseRows.map(parts => parts.join(', ')).join('\n'), cov);

  for (const [name, format] of formats) {
    const rows = baseRows.map(parts => [parts[0], format(parts[1]), ...parts.slice(2)]);
    test(`${mode}: accepted ${name} counts preserve ordinary results without warnings`, () => {
      const { parsed, result } = run(rows.map(parts => parts.join(', ')).join('\n'), cov);
      assert.deepEqual(parsed.warnings, []);
      assert.deepEqual(result.warnings, []);
      assert.deepEqual(result.rows, baseline.result.rows);
      assert.deepEqual(result.bivariate, baseline.result.bivariate);
    });

    test(`${mode}: extra column with ${name} TP is named in exported warnings`, t => {
      const data = rows.map(parts => [...parts, '2020'].join(', ')).join('\n');
      const { parsed, result } = run(data, cov);
      assert.deepEqual(parsed.warnings, [], 'ambiguous labels remain accepted');
      assert.equal(result.k, rows.length);
      const first = result.rows[0];
      assert.equal(first.study, `${rows[0][0]}, ${rows[0][1]}`);
      assert.deepEqual([first.TP, first.FP, first.FN, first.TN],
        rows[0].slice(2).concat('2020').slice(0, 4).map(Number));
      t.diagnostic(JSON.stringify({ first, sensitivity: result.bivariate?.sens,
        baselineSensitivity: baseline.result.bivariate.sens, warnings: result.warnings }));
      assert.equal(parsed.notes.length, 4, 'three named rows plus the remaining-row summary');
      assert.match(parsed.notes[0], /Line 1 .*the label ends in a number/);
      assert.ok(parsed.notes[0].includes(`(${first.study})`));
      assert.ok(parsed.notes[0].includes(rows[0].slice(2).concat('2020').join(', ')));
      assert.match(parsed.notes[3], /4 more rows.*lines 4, 5, 6, 7/);
      for (const note of parsed.notes) assert.ok(result.warnings.includes(note));
    });
  }

  test(`${mode}: nonnumeric comma-containing labels do not trigger the numeric warning`, () => {
    const data = baseRows.map(parts => [parts[0], 'site A', ...parts.slice(1)].join(', ')).join('\n');
    const { parsed, result } = run(data, cov);
    assert.deepEqual(parsed.notes, []);
    assert.deepEqual(result.warnings, []);
    assert.equal(result.rows[0].study, 'Study A, site A');
  });
}
