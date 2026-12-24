// nma-pro-v2 (NMA Pro v8.0): the Guardian must say so when rows are accepted but cannot mean what was typed, and must
// not report zero-event studies on data that has no counts. Runs the page's own NetworkGuardian / FrequentistNMA.
// netmeta 3.4-0 stops on the first two inputs ("Study 'm' has a wrong number of comparisons"); the page analyses
// them, so it has to warn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro, effectRow, countsRow } from './helpers/nma-pro-vm.mjs';

const get = loadNmaPro();
const G = get('NetworkGuardian');
const base = () => [effectRow('s1', 'B', 'A', -0.5, 0.2), effectRow('s2', 'C', 'A', -1.0, 0.2), effectRow('s3', 'C', 'B', -0.4, 0.2), effectRow('s4', 'B', 'A', -0.6, 0.2)];
const warns = data => Array.from(G.analyze(data).checks).filter(c => c.status === 'warn').map(c => c.message);

test('effect + SE data are not reported as zero-event studies', () => {
  const w = warns(base());
  assert.equal(w.filter(m => /zero-event/.test(m)).length, 0, w.join(' | '));
});

test('count data with zero-event arms are still reported, with the number of count rows', () => {
  const data = [countsRow('c1', 'B', 0, 50, 'A', 4, 50), countsRow('c2', 'C', 2, 50, 'A', 5, 50), countsRow('c3', 'C', 0, 50, 'B', 3, 50), effectRow('e1', 'B', 'A', -0.5, 0.2)];
  const w = warns(data).filter(m => /zero-event/.test(m));
  assert.equal(w.length, 1);
  assert.match(w[0], /2 of 3 rows with counts/);
});

test('a three-arm study given as 2 of its 3 contrasts gets a warning that names it', () => {
  const w = warns([...base(), effectRow('m', 'B', 'A', -0.5, 0.2), effectRow('m', 'C', 'A', -1.0, 0.2)]);
  const hit = w.filter(m => /Multi-arm study "m" has 2 of the 3 contrasts/.test(m));
  assert.equal(hit.length, 1, w.join(' | '));
  assert.match(hit[0], /independent comparisons/);
});

test('a four-arm study given as 3 of its 6 contrasts gets the warning; a complete one does not', () => {
  const star = [effectRow('m4', 'B', 'A', -0.5, 0.2), effectRow('m4', 'C', 'A', -1.0, 0.2), effectRow('m4', 'D', 'A', -1.0, 0.2)];
  assert.equal(warns([...base(), ...star]).filter(m => /3 of the 6 contrasts of its 4 arms/.test(m)).length, 1);
  const full = [effectRow('m3', 'B', 'A', -0.5, 0.2), effectRow('m3', 'C', 'A', -1.0, 0.2), effectRow('m3', 'C', 'B', -0.5, 0.2)];
  assert.equal(warns([...base(), ...full]).filter(m => /contrasts of its/.test(m)).length, 0);
});

test('count rows of a three-arm study with one comparison left out do not get the warning (arms are rebuilt from counts)', () => {
  const data = [countsRow('s1', 'B', 12, 100, 'A', 20, 100), countsRow('s2', 'C', 8, 100, 'A', 22, 100), countsRow('s3', 'C', 9, 100, 'B', 14, 100),
    countsRow('m', 'B', 10, 100, 'A', 20, 100), countsRow('m', 'C', 6, 100, 'A', 20, 100)];
  assert.equal(warns(data).filter(m => /contrasts of its/.test(m)).length, 0);
});

test('the same comparison twice under one study name gets a warning, whichever way round the second row is', () => {
  for (const second of [effectRow('d', 'B', 'A', -0.7, 0.2), effectRow('d', 'A', 'B', 0.7, 0.2)]) {
    const w = warns([...base(), effectRow('d', 'B', 'A', -0.5, 0.2), second]);
    assert.equal(w.filter(m => /Study "d" has 2 rows for A vs B/.test(m)).length, 1, w.join(' | '));
  }
});

test('names that contain | or quotes are not confused when looking for duplicates', () => {
  const w = warns([...base(), effectRow('p', 'a|b', 'c', -0.5, 0.2), effectRow('p', 'a', 'b|c', -0.5, 0.2), effectRow('p', 'a|b', 'a', -0.5, 0.2)]);
  assert.equal(w.filter(m => /has 2 rows for/.test(m)).length, 0, w.join(' | '));
});

test('a row whose variance is not its SE squared gets a warning that says which is used', () => {
  const w = warns([...base(), { ...effectRow('x', 'B', 'A', -0.5, 0.2), vi: 0.2 }]);
  const hit = w.filter(m => /"x" \(B vs A\): variance 0\.2 is not SE squared/.test(m));
  assert.equal(hit.length, 1, w.join(' | '));
  assert.match(hit[0], /variance column is used/);
});

test('regular data get none of the new warnings, and the analysis is not blocked by them', () => {
  assert.equal(get('FrequentistNMA').rowStructureWarnings(base()).length, 0);
  const g = G.analyze([...base(), effectRow('m', 'B', 'A', -0.5, 0.2), effectRow('m', 'C', 'A', -1.0, 0.2)]);
  assert.equal(g.canProceed, true);
  assert.equal(g.structureWarnings.length, 1);
});
