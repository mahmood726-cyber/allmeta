// netpairwise labels and signs every comparison by netmeta's own internal order ("B:A" for rows entered A,B or B,A;
// netmeta 3.4: ABC network gives B:A, C:A, B:C), not by entry order. The page shows first minus second with the names in
// code-unit order ("A vs B"), so the R download must convert netpairwise's table to that orientation, and the note must
// not say "as entered" (rows entered B,A with TE = 2 appear as A vs B = -2; R prints B:A = 2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { harness } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';

const require = createRequire(import.meta.url);
const N = require('../../../../nma-inconsistency/net-impact.js');
const { c: page } = harness();
const src = readFileSync(new URL('../../../../nma-inconsistency/net-impact.js', import.meta.url), 'utf8');
const rows = [
  { study: 's1', A: 'B', B: 'A', te: 2, se: 0.3 }, { study: 's2', A: 'B', B: 'A', te: 1.5, se: 0.4 },
  { study: 's3', A: 'A', B: 'B', te: -1, se: 0.3 }, { study: 's4', A: 'A', B: 'C', te: 0.5, se: 0.5 },
  { study: 's5', A: 'C', B: 'B', te: 0.3, se: 0.4 },
];
const state = () => ({ rows, model: 'FE', tau2: 0, impact: { studies: [], comparisons: [], matrix: [] }, pairwise: N.pairwise(rows, { method: 'DL', chiSqSF: page.chiSqSF }) });

test('page orientation: first minus second in code-unit order (netmeta 3.4 common-effect B:A 1.5, C:A -0.5, B:C -0.3 become A vs B -1.5, A vs C 0.5, B vs C -0.3)', () => {
  const got = Object.fromEntries(state().pairwise.comparisons.map((p) => [p.a + ' vs ' + p.b, p.common.est]));
  assert.deepEqual(Object.keys(got).sort(), ['A vs B', 'A vs C', 'B vs C']);
  assert.ok(Math.abs(got['A vs B'] - -1.5) < 1e-9 && Math.abs(got['A vs C'] - 0.5) < 1e-9 && Math.abs(got['B vs C'] - -0.3) < 1e-9);
});

test('R code converts netpairwise labels and signs to the page orientation', () => {
  const code = N.rCode(state());
  assert.match(code, /lev <- strsplit\(np\$subgroup\.levels, net\$sep\.trts, fixed = TRUE\)/);
  assert.match(code, /page_treatments <- c\("A", "B", "C"\)/);
  assert.match(code, /common = sgn \* np\$TE\.common\.w/);
  assert.match(code, /random = sgn \* np\$TE\.random\.w/);
  assert.match(code, /comparison = comparison/);
});

test('the note no longer says "as entered" for the effect direction', () => {
  assert.ok(!/first treatment minus second, as entered/.test(src));
  assert.ok(/not the order of entry/.test(src));
});

// Native R is opt-in, as in b4-nma-inconsistency-pm-rscript.test.mjs.
// These are synthetic regression contrasts, not research results. Execute the complete
// download and inspect its final data.frame, rather than matching sign-expression text.
const RSCRIPT = process.env.RSCRIPT;
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const unicodeRows = rows.map(r => ({ ...r, A: rename(r.A), B: rename(r.B) }));
// Synthetic review fixture: full names must survive a caller's abbreviation setting.
const abbreviationRows = page.parse(`Aspirin,Placebo,2,0.3,s1
Aspirin,Placebo,1.5,0.4,s2
Placebo,Aspirin,-1,0.3,s3
Placebo,Clopidogrel,0.5,0.5,s4
Clopidogrel,Aspirin,0.3,0.4,s5`);
function rename(s) { return s === 'B' ? '\u{1D400}' : s === 'A' ? '\uFF21' : s; }
const nativeResults = new Map();
function exportedTable(input, ncharTrts) {
  if (nativeResults.has(input)) return nativeResults.get(input);
  const pairwise = N.pairwise(input, { method: 'DL', chiSqSF: page.chiSqSF });
  mkdirSync(new URL('../../../../.codex-scratch/', import.meta.url), { recursive: true });
  const dir = mkdtempSync(new URL('../../../../.codex-scratch/netpairwise-', import.meta.url));
  try {
    writeFileSync(`${dir}/export.R`, N.rCode({ rows: input, model: 'FE', tau2: 0, pairwise }), 'utf8');
    const scriptPath = JSON.stringify(`${dir.replace(/\\/g, '/')}/export.R`);
    const probe = [
      'if (.Platform$OS.type == "windows") Sys.setlocale("LC_CTYPE", ".UTF-8")',
      ...(ncharTrts === undefined ? [] : ['library(netmeta)', `settings.meta(nchar.trts = ${ncharTrts})`]),
      `result <- source(${scriptPath}, encoding = "UTF-8")$value`,
      'cat("ALM_TABLE ", jsonlite::toJSON(list(table = result, row_names = rownames(result)), dataframe = "rows", digits = 16), "\\n", sep = "")',
    ].join('\n');
    const run = spawnSync(RSCRIPT, ['--vanilla', '-'], { input: probe, cwd: root, encoding: 'utf8', timeout: 120000 });
    assert.equal(run.status, 0, `${run.error || ''}\n${run.stdout}\n${run.stderr}`);
    const line = run.stdout.split(/\r?\n/).find(s => s.startsWith('ALM_TABLE '));
    assert.ok(line, `No exported table: ${run.stdout}`);
    const result = { ...JSON.parse(line.slice('ALM_TABLE '.length)), pairwise };
    nativeResults.set(input, result);
    return result;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const nativeOptions = { skip: !RSCRIPT && 'set RSCRIPT to execute the complete download with netmeta and jsonlite' };
for (const [name, input, ncharTrts] of [
  ['ASCII', rows], ['supplementary Unicode', unicodeRows],
  ['abbreviation enabled (nchar.trts = 4)', abbreviationRows, 4],
]) {
  test(`native R: ${name} labels and common/random signs match the page`, nativeOptions, () => {
    const { table, pairwise } = exportedTable(input, ncharTrts);
    const actual = new Map(table.map(r => [r.comparison, r]));
    assert.equal(actual.size, pairwise.comparisons.length);
    for (const p of pairwise.comparisons) {
      const label = `${p.a} vs ${p.b}`, r = actual.get(label);
      assert.ok(r, `Missing page orientation ${label}; R exported ${[...actual.keys()].join(', ')}`);
      for (const model of ['common', 'random']) {
        assert.ok(Math.abs(r[model] - p[model].est) < 1e-6, `${label} ${model}: R ${r[model]}, page ${p[model].est}`);
        assert.ok(Math.abs(r[`se.${model}`] - p[model].se) < 1e-6, `${label} ${model} SE`);
      }
    }
  });
}

test('native R: printed row names do not retain the old comparison orientation', nativeOptions, () => {
  const result = exportedTable(rows);
  assert.deepEqual(result.row_names, result.table.map((_, i) => String(i + 1)));
});
