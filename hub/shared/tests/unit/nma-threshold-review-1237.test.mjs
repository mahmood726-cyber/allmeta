import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const header = 'study,treat1,treat2,TE,seTE\n';
// Constructed review inputs, not clinical observations.
for (const [name, file] of [['NMA', 'nma/threshold.js'], ['HTA', 'HTA/src/engine/nmaThreshold.js']]) {
  const T = require(fileURLToPath(new URL(file, root)));
  test(`${name}: hash-prefixed study identifiers retain their comparison and recommendation`, () => {
    const parsed = T.parse(header + 's1,B,A,0.5,0.2\n#2,B,A,-1,0.1');
    assert.equal(parsed.error, null);
    assert.deepEqual(parsed.rejected, []);
    assert.deepEqual(parsed.rows.map(r => r.study), ['s1', '#2']);
    const result = T.analyse(parsed.rows, { optMax: true });
    assert.equal(result.points.length, 2);
    assert.deepEqual(result.kstar, ['A']);
    const renamed = T.analyse(T.parse(header + 's1,B,A,0.5,0.2\ns2,B,A,-1,0.1').rows, { optMax: true });
    assert.deepEqual(result.estimates, renamed.estimates);
  });

  test(`${name}: malformed hash-prefixed rows are explicitly rejected`, () => {
    const parsed = T.parse(header + 's1,B,A,0.5,0.2\n#2,B,A,bad,0.1');
    assert.equal(parsed.rows.length, 1);
    assert.equal(parsed.rejected.length, 1);
    assert.equal(parsed.rejected[0].line, 3);
    assert.match(parsed.rejected[0].reason, /not a number/);
  });

  for (const heading of ['TE%', '-TE']) {
    test(`${name}: refuses unknown heading ${heading} without calculating`, () => {
      const parsed = T.parse(`study,treat1,treat2,${heading},seTE\ns1,B,A,0.5,0.2`);
      assert.match(parsed.error || '', /heading line.*not one of them/);
      assert.deepEqual(parsed.rows, []);
    });
  }

  test(`${name}: documented case, space, dot and underscore normalization remains supported`, () => {
    const parsed = T.parse(' SE_TE ; TREAT.2 ; StudLab ; tReAt 1 ; te \n0.2;A;s1;B;0.5');
    assert.equal(parsed.error, null);
    assert.deepEqual(parsed.rows, [{ se: 0.2, t2: 'A', study: 's1', t1: 'B', te: 0.5 }]);
  });
}

const doc = fs.readFileSync(new URL('nma/validate/README-threshold.md', root), 'utf8');
test('1237: PR correction discloses numerical engine, interval and study CI changes', () => {
  const correction = doc.split('## PR description correction')[1]?.split('\n## ')[0] || '';
  assert.match(correction, /changes the numerical engine/i);
  assert.match(correction, /threshold calculations and interval selection/i);
  assert.match(correction, /study confidence intervals.*exclude tau2/i);
  assert.match(correction, /infinite upper threshold.*0\.2.*B/s);
});

test('1237: PR replacement explicitly retracts untouched-engine claim with base/head evidence', () => {
  const correction = doc.split('## PR description correction')[1]?.split('\n## ')[0] || '';
  assert.match(correction, /The original PR description incorrectly states that the numerical engine is untouched/);
  // Constructed review input; the base value was reproduced from the local merge-base engine.
  const table = correction.split('\n').filter(line => line.startsWith('|'))
    .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));
  assert.deepEqual(table.find(row => row[0] === 'Base'), ['Base', '+Infinity', 'none']);
  for (const file of ['nma/threshold.js', 'HTA/src/engine/nmaThreshold.js']) {
    const T = require(fileURLToPath(new URL(file, root)));
    const p = T.analyse([{ study: 's1', t1: 'B', t2: 'A', te: 0, se: 0.2 }],
      { optMax: true, trtRank: 1, tau2: 0, mcid: 0.2, mcidType: 'change' }).points[0];
    assert.deepEqual(table.find(row => row[0] === 'This PR'), ['This PR', String(p.hi), p.hiNewKstar.join(', ')]);
  }
  assert.match(correction, /No fresh nmathresh execution is claimed/);
});

test('1237: input documentation requires the heading', () => {
  assert.doesNotMatch(doc, /with or without.*\n.*header/);
  assert.match(doc, /requires a heading line/i);
});

test('1237: installed root dependencies are removed from the source tree and ignored', () => {
  const cwd = fileURLToPath(root);
  // Inspect the working files as well as the index so this passes before staging deletions.
  const tracked = execFileSync('git', ['ls-files', '-z', '--', 'node_modules'], { cwd, encoding: 'utf8' }).split('\0').filter(Boolean);
  const present = tracked.filter(file => {
    try { fs.lstatSync(new URL(file, root)); return true; }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  });
  assert.deepEqual(present, [], 'installed dependencies must not be shipped as source files');
  const ignored = execFileSync('git', ['check-ignore', '--no-index', '--stdin'], {
    cwd, encoding: 'utf8', input: 'node_modules/playwright/package.json\n.codex-scratch/probe.txt\n',
  }).trim().split(/\r?\n/);
  assert.deepEqual(ignored, ['node_modules/playwright/package.json', '.codex-scratch/probe.txt']);
});
