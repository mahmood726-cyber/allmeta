// citation-dedup against the ASySD R package (camaradesuk/ASySD 0.4.7, run under R 4.6.0).
// Reference: citation-dedup/validate/asysd-r-validation.R -> citation-dedup/validate/asysd/<mode>/<Set>.groups.tsv
// (ASySD's own duplicate groups on the five labelled sets of OSF 2b8uq). Page side:
// citation-dedup/validate/asysd-compare.cjs runs the shipped page engine and stores its groups
// (page-groups-<Set>.tsv) beside the truth groups (truth-groups-<Set>.tsv) and comparison-*.json.
//
// What this test does without the 222 MB of labelled CSVs: (1) proves the comparison maths on a planted
// case with a hand-computed answer, (2) recomputes every stored comparison number from the three stored
// group files, (3) checks the stored ASySD summaries are internally consistent with the group files.
// If ASYSD_DATA points at a folder holding Set.csv (UTF-8 copies of the OSF files) it also re-runs the page
// engine live and requires the stored page groups to be reproduced exactly.
//
// The comparison numbers are a finding, not a pass/fail threshold: the page and ASySD are two different
// deduplicators and are NOT expected to agree exactly. The test pins what was observed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const V = new URL('../../../../citation-dedup/validate/', import.meta.url);
const L = require('../../../../citation-dedup/validate/asysd-compare-lib.cjs');
const read = p => readFileSync(new URL(p, V), 'utf8');
const SETS = ['Diabetes', 'NeuroImaging', 'Cardiac', 'SRSR', 'Depression'];
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-12, `${what}: ${a} vs ${b}`);

test('compare(): planted case with a hand-computed answer', () => {
  // 8 records r1..r8. truth: {1,2,3} {4,5}; page: {1,2} {4,5} {6,7}; asysd: {1,2,3} {6,7}
  const part = o => new Map(Object.entries(o).flatMap(([c, rs]) => rs.map(r => [r, c])));
  const truth = part({ t0: ['r1', 'r2', 'r3'], t1: ['r4', 'r5'] });
  const page = part({ p0: ['r1', 'r2'], p1: ['r4', 'r5'], p2: ['r6', 'r7'] });
  const asysd = part({ a0: ['r1', 'r2', 'r3'], a1: ['r6', 'r7'] });
  const c = L.compare(8, page, asysd, truth);
  assert.equal(c.truthPairs, 4);                       // 3 + 1
  assert.deepEqual([c.page.tp, c.page.fp, c.page.fn], [2, 1, 2]);   // 12,45 true; 67 false; 13,23 missed
  assert.deepEqual([c.asysd.tp, c.asysd.fp, c.asysd.fn], [3, 1, 1]); // 12,13,23 true; 67 false; 45 missed
  assert.equal(c.pageVsAsysd.pairsBoth, 2);            // 12 and 67
  assert.equal(c.pageVsAsysd.pairsOnlyPage, 1);        // 45
  assert.equal(c.pageVsAsysd.pairsOnlyAsysd, 2);       // 13, 23
  near(c.pageVsAsysd.jaccard, 2 / 5, 'jaccard');
  assert.deepEqual(c.pageVsAsysd.clusters, { a: 3, b: 2, identical: 1 }); // only {6,7} is the same set
  assert.equal(c.truthRemoved, 3);
  assert.equal(L.readGroupsTSV(L.writeGroupsTSV(truth)).size, 5);
});

test('stored ASySD groups: summary json agrees with the group files', () => {
  let checked = 0;
  for (const mode of ['full', 'pagefields']) {
    const dir = new URL(`asysd/${mode}/`, V);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter(x => x.endsWith('.summary.json'))) {
      const s = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
      const g = L.readGroupsTSV(readFileSync(new URL(f.replace('.summary.json', '.groups.tsv'), dir), 'utf8'));
      assert.equal(s.ASySD, '0.4.7');
      assert.equal(s.records_in_groups, g.size, `${mode}/${s.set} records in groups`);
      assert.equal(s.groups_ge2, new Set(g.values()).size, `${mode}/${s.set} groups`);
      assert.equal(s.n - s.asysd_unique, g.size - s.groups_ge2, `${mode}/${s.set} removed = records in groups - groups`);
      checked++;
    }
  }
  assert.ok(checked >= 5, `expected at least 5 stored ASySD summaries, found ${checked}`);
});

test('stored comparison numbers are recomputed from the stored group files', () => {
  const dir = new URL('asysd/', V);
  const files = readdirSync(dir).filter(f => /^comparison-.*\.json$/.test(f));
  assert.ok(files.length >= 1, 'no stored comparison json');
  let nSets = 0;
  for (const f of files) {
    const J = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    for (const [name, stored] of Object.entries(J.sets)) {
      const page = L.readGroupsTSV(readFileSync(new URL(`page-groups-${name}.tsv`, dir), 'utf8'));
      const truth = L.readGroupsTSV(readFileSync(new URL(`truth-groups-${name}.tsv`, dir), 'utf8'));
      const asysd = L.readGroupsTSV(readFileSync(new URL(`${J.mode}/${name}.groups.tsv`, dir), 'utf8'));
      const c = L.compare(stored.n, page, asysd, truth);
      for (const who of ['page', 'asysd']) for (const k of ['tp', 'fp', 'fn', 'removed']) assert.equal(c[who][k], stored[who][k], `${f} ${name} ${who}.${k}`);
      for (const who of ['page', 'asysd']) for (const k of ['P', 'R', 'F1']) near(c[who][k], stored[who][k], `${f} ${name} ${who}.${k}`);
      assert.deepEqual(c.pageVsAsysd, stored.pageVsAsysd, `${f} ${name} page vs ASySD`);
      assert.equal(c.truthPairs, stored.truthPairs);
      nSets++;
    }
  }
  assert.ok(nSets >= 5, `expected at least 5 compared sets, found ${nSets}`);
});

test('live page engine reproduces the stored page groups (needs ASYSD_DATA)', { skip: process.env.ASYSD_DATA ? false : 'set ASYSD_DATA to a folder with Set.csv (UTF-8 copies of the OSF duplicates_labelled files)' }, () => {
  const tmp = mkdtempSync(join(tmpdir(), 'asysd-live-'));
  const out = execFileSync(process.execPath, [fileURLToPath(new URL('asysd-compare.cjs', V)), process.env.ASYSD_DATA, fileURLToPath(new URL('asysd/', V)), 'full', 'Diabetes'], { encoding: 'utf8', env: { ...process.env, COMPARE_OUT: tmp } });
  const live = readFileSync(join(tmp, 'page-groups-Diabetes.tsv'), 'utf8');
  assert.equal(live, readFileSync(new URL('asysd/page-groups-Diabetes.tsv', V), 'utf8'), 'live page groups differ from stored');
  assert.match(out, /^Diabetes /);
  const J = JSON.parse(out.slice(out.indexOf('{')));
  const stored = JSON.parse(readFileSync(new URL('asysd/comparison-full-Diabetes+NeuroImaging+Cardiac+SRSR+Depression.json', V), 'utf8')).sets.Diabetes;
  assert.equal(J.page.tp, stored.page.tp);
  assert.equal(J.page.fp, stored.page.fp);
});
