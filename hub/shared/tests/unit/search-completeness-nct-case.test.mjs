// search-completeness: registry ids are case-insensitive.
//
// Fault (break-test lane B9, sc_drive.py): the page accepts lower-case NCT ids (its regex is
// /NCT\d{8}/gi) but assess() matched them case-sensitively, so
//  - a ghost typed "nct06041217" never matched the cohort entry "NCT06041217", which was then
//    classed "no-link" instead of "ghost";
//  - the same trial typed "NCT06041217" and "nct06041217" was counted twice (n = 2), inflating the
//    denominator and the miss rate.
// assess() now folds cohort ids, ghost ids and linkage keys with trim + upper-case.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const M = createRequire(import.meta.url)('../../../../shared/search-completeness-v1.js');
const cat = (r, nct) => r.perTrial.find(t => t.nct === nct).category;

test('a lower-case ghost id matches the upper-case cohort id (ghost, not no-link)', () => {
  const r = M.assess({ cohort: ['NCT03611582', 'NCT06041217'], searchHits: ['33567185'],
    linkage: { NCT03611582: ['33567185'] }, ghosts: ['nct06041217'] });
  assert.equal(cat(r, 'NCT06041217'), 'ghost');
  assert.equal(r.breakdown.ghost, 1);
  assert.equal(r.breakdown.noLink, 0);
});

test('a lower-case cohort id matches an upper-case ghost id', () => {
  const r = M.assess({ cohort: ['nct06041217'], searchHits: [], linkage: {}, ghosts: ['NCT06041217'] });
  assert.equal(r.perTrial[0].nct, 'NCT06041217');
  assert.equal(r.perTrial[0].category, 'ghost');
});

test('the same trial typed in two cases is one trial, not two', () => {
  const r = M.assess({ cohort: ['NCT06041217', 'nct06041217', ' Nct06041217 '], searchHits: [], linkage: {}, ghosts: ['NCT06041217'] });
  assert.equal(r.n, 1);
  assert.equal(r.missed, 1);
  assert.equal(r.sensitivity, 0);
  assert.equal(r.breakdown.ghost, 1);
});

test('linkage keys are matched case-insensitively and merged when duplicated', () => {
  const r = M.assess({ cohort: ['NCT03611582'], searchHits: ['222222'],
    linkage: { nct03611582: ['111111'], NCT03611582: ['222222'] }, ghosts: [] });
  assert.equal(r.n, 1);
  assert.equal(r.found, 1);
  assert.equal(r.perTrial[0].linkedPmids, 2);
  assert.equal(r.perTrial[0].category, 'found');
});

test('unchanged behaviour: PMIDs, exact-case ids and categories', () => {
  const r = M.assess({ cohort: ['NCT00000001', 'NCT00000002', 'NCT00000003', 'NCT00000004'],
    searchHits: ['100001'], linkage: { NCT00000001: ['100001'], NCT00000002: ['100002'] }, ghosts: ['NCT00000003'] });
  assert.deepEqual(r.perTrial.map(t => t.category), ['found', 'published-not-found', 'ghost', 'no-link']);
  assert.equal(r.n, 4);
  assert.equal(r.found, 1);
  assert.equal(M.assess({ cohort: [] }).ok, false);
});

test('an id that is not an NCT id keeps the case it was typed in', () => {
  const ids = ['ChiCTR2000029308', 'EudraCT2019-001234-56', 'Smith 2020'];
  const r = M.assess({ cohort: ids, searchHits: ['100001'], linkage: { 'Smith 2020': ['100001'] }, ghosts: [] });
  assert.deepEqual(r.perTrial.map(t => t.nct), ids);
  assert.equal(cat(r, 'Smith 2020'), 'found');
});
