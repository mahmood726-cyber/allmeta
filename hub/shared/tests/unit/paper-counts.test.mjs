// Guards the numbers the flagship paper quotes: scripts/paper-counts.mjs must run and its
// numbers must equal what the live repo files say, derived here by independent means.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'paper-counts.mjs');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('script exists and prints a table with definitions', () => {
  assert.ok(fs.existsSync(SCRIPT), 'scripts/paper-counts.mjs is missing');
  const out = execFileSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  for (const s of ['Catalogue entries', 'hosted in repository', 'Parity test files', 'R-layer pages', 'entries with mode "file"']) assert.ok(out.includes(s), s);
  const j = JSON.parse(execFileSync(process.execPath, [SCRIPT, '--json'], { encoding: 'utf8' }));
  assert.equal(j.catalogueEntries, j.hosted + j.external);
});

test('catalogue numbers equal the live hub/projects.js text', async () => {
  const { computeCounts } = await import(pathToFileURL(SCRIPT).href);
  const c = computeCounts(ROOT), src = rd('hub/projects.js');
  const count = (re) => (src.match(re) || []).length;
  assert.equal(c.catalogueEntries, count(/^\s*folder:\s*"/gm));
  assert.equal(c.hosted, count(/^\s*mode:\s*"file"/gm));
  assert.equal(c.external, count(/^\s*mode:\s*"url"/gm));
  assert.equal(c.catalogueEntries, c.hosted + c.external);
});

test('hub lists, retired, unlisted and groups equal hub/groups.js', async () => {
  const { computeCounts } = await import(pathToFileURL(SCRIPT).href);
  const c = computeCounts(ROOT), g = rd('hub/groups.js');
  const arr = (name) => (g.match(new RegExp('window\\.' + name + '\\s*=\\s*\\[([\\s\\S]*?)\\]'))[1].match(/"[^"]+"/g) || []).length;
  assert.equal(c.retired, arr('HUB_RETIRED'));
  assert.equal(c.unlistedShiny, arr('HUB_UNLISTED'));
  assert.equal(c.hubGroups, (g.match(/\{\s*id:\s*"/g) || []).length);
  assert.equal(c.listedInHub, c.catalogueEntries - c.retired - c.unlistedShiny);
  const sizes = Object.values(c.groupSizes).reduce((a, b) => a + b, 0);
  assert.equal(sizes, c.listedInHub, 'every listed page is in exactly one group');
});

test('folders without a catalogue entry equal a fresh directory scan', async () => {
  const { computeCounts } = await import(pathToFileURL(SCRIPT).href);
  const c = computeCounts(ROOT), src = rd('hub/projects.js');
  const cat = new Set([...src.matchAll(/folder:\s*"allmeta\/([^"]+)"/g)].map((m) => m[1]));
  const scan = fs.readdirSync(ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules' && d.name !== 'hub' && fs.existsSync(path.join(ROOT, d.name, 'index.html')) && !cat.has(d.name))
    .map((d) => d.name).sort();
  assert.deepEqual(c.foldersWithoutEntryList, scan);
  assert.equal(c.foldersWithoutEntry, scan.length);
});

test('test-file counts equal the live parity spec and python files', async () => {
  const { computeCounts } = await import(pathToFileURL(SCRIPT).href);
  const c = computeCounts(ROOT), td = path.join(ROOT, 'hub', 'shared', 'tests');
  const specs = fs.readdirSync(td).filter((f) => /parity/i.test(f) && f.endsWith('.spec.mjs') && f !== 'parity-ledger.spec.mjs').length;
  let py = 0;
  for (const d of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name === 'node_modules' || d.name.startsWith('.')) continue;
    try { py += fs.readdirSync(path.join(ROOT, d.name, 'tests')).filter((f) => /^test_against_[a-z0-9]+\.py$/i.test(f)).length; } catch (_) { /* no tests dir */ }
  }
  assert.equal(c.browserSpecs, specs);
  assert.equal(c.directPy, py);
  assert.equal(c.testFiles, specs + py);
  assert.equal(c.ledgerRows, c.testFiles);
});

test('uncovered pages, Verify-in-R pages and the R layer are live and consistent', async () => {
  const { computeCounts } = await import(pathToFileURL(SCRIPT).href);
  const c = computeCounts(ROOT);
  assert.equal(c.noPackagedRReference, c.noPackagedRReferenceList.length);
  for (const f of c.verifyInRList) assert.ok(/Verify in R|btn-verify-in-r/.test(rd(f + '/index.html')), f);
  for (const f of c.rLayerList) assert.ok(fs.existsSync(path.join(ROOT, f, 'index.html')), f);
  assert.equal(c.rLayer, 9, 'the paper says nine R-layer pages');
  assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'PAPER_COUNTS.md')), 'docs/PAPER_COUNTS.md missing');
});
