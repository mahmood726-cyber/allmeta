import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const read = path => readFileSync(new URL('../../../../' + path, import.meta.url), 'utf8');
const dir = 'validation/series-b10-b12/';
const script = name => read(dir + name).replace(/^import .*;\r?\n/gm, '')
  .replaceAll('import.meta.url', JSON.stringify(new URL('../../../../' + dir + name, import.meta.url).href));

// Execute the real CLI with in-memory IO: no mutants, coverage files or archives
// are written, and no child test process is launched by the mutation/triage probes.
function sample(id, source) {
  let result, restored;
  const writes = [];
  runInNewContext(script('mutate.mjs'), {
    process: { argv: ['node', 'mutate.mjs', id], env: {} },
    readFileSync: () => source,
    writeFileSync: (path, value) => {
      if (path.endsWith('.json')) result = JSON.parse(value);
      else { restored = value; writes.push(value); }
    },
    mkdirSync() {}, accessSync() {}, createHash, createRequire, URL, spawnSync: () => ({ status: 0 }), console: { log() {} },
  });
  assert.equal(restored, source, 'restore the original bytes, including line endings');
  return { result, writes: writes.slice(0, -1) };
}

for (const [id, file] of [['nmi', 'shared/nmi.js'], ['living-meta', 'living-meta/living-meta-complete.html']]) {
  test(`${id}: seeded mutation sites and sample are independent of LF/CRLF`, () => {
    const lf = read(file).replace(/\r\n?/g, '\n');
    const a = sample(id, lf), b = sample(id, lf.replace(/\n/g, '\r\n'));
    assert.equal(b.result.candidateSites, a.result.candidateSites, 'candidate counts');
    assert.deepEqual(b.result.mutants, a.result.mutants, 'same ordered seeded sample');
    assert.deepEqual(b.writes.map(s => s.replace(/\r\n?/g, '\n')), a.writes);
  });
}

test('CRLF trailing comments supply no mutation sites', () => {
  const { result, writes } = sample('nmi', 'const answer = 2; // 42 + 99\r\n');
  assert.equal(result.candidateSites, 1);
  assert.equal(result.mutants.length, 1);
  assert.equal(writes[0].replace(/\r\n/g, '\n'), 'const answer = 3; // 42 + 99\n');
});

test('mutation sites exclude literal contents but retain arithmetic outside strings', () => {
  const source = [
    'const message = "applies to ratio / SMD measures";',
    "const single = 'ratio / SMD 42';",
    String.raw`const escaped = "a \"quoted / 42\" message";`,
    'const url = "https://example.invalid"; const answer = 8 / 2;',
    '/* multi-line comment',
    '42 / 99',
    '*/',
    'const template = `multi-line',
    '42 / 99',
    '`;',
    '',
  ].join('\n');
  const { result, writes } = sample('nmi', source);
  assert.equal(result.candidateSites, 3, 'only the division and two numeric operands');
  assert.ok(result.mutants.every(m => m.line === 4));
  assert.ok(writes.includes(source.replace('8 / 2', '8 * 2')), 'real division must still be sampled');
});

test('grade-sof sampling never mutates the ratio/SMD message or other literal contents', () => {
  const source = read('shared/integrity-panel-v1.js');
  const { result, writes } = sample('grade-sof', source);
  assert.ok(result.mutants.length > 0);
  assert.ok(writes.every(s => s.includes('applies to ratio / SMD measures')),
    'a slash in message text is not a computation');
  assert.ok(writes.every(s => s.includes('needs ≥3 studies') && s.includes('needs ≥4 studies') && s.includes('low power (k<10)')),
    'numeric text must not be sampled as code constants');
});

test('triage separates original and supplemented runs in both summaries and coverage', () => {
  const files = readdirSync(new URL('../../../../' + dir + 'results/', import.meta.url));
  const archive = new Map(files.map(f => [dir + 'results/' + f, read(dir + 'results/' + f)]));
  let table, summary;
  const coverageCalls = [];
  runInNewContext(script('triage.mjs'), {
    accessSync() {}, createHash,
    readFileSync: path => archive.get(path), readdirSync: () => files,
    writeFileSync: (path, value) => archive.set(path, value),
    spawnSync: (cmd, args) => { coverageCalls.push([...args]); return { status: 0, stdout: '' }; },
    console: { table: rows => { table = JSON.parse(JSON.stringify(rows)); }, log: s => { summary = JSON.parse(s); } },
  });
  assert.deepEqual(Object.keys(summary).sort(), ['original', 'supplement']);
  const total = run => Object.values(summary[run]).flatMap(Object.values).reduce((a, b) => a + b, 0);
  const count = (run, id) => Object.values(summary[run][id]).reduce((a, b) => a + b, 0);
  assert.equal(total('original'), 277);
  assert.equal(total('supplement'), 75);
  assert.equal(count('original', 'cross-design'), 17);
  assert.equal(count('supplement', 'cross-design'), 12);
  assert.equal(count('original', 'everything-model'), 37);
  assert.equal(count('supplement', 'everything-model'), 35);
  assert.equal(table.filter(r => r.experiment === 'original').length, 12);
  assert.equal(table.filter(r => r.experiment === 'supplement').length, 4);
  assert.equal(coverageCalls.filter(args => args.includes('hub/shared/tests/unit/ci-limits-b10-b11.test.mjs')).length, 4);
});

for (const id of ['living-meta', 'cross-network', 'bucher', 'nma-global-inconsistency', 'bayesian-nma', 'nmi', 'multi-outcome-nma']) {
  test(`${id}: RESULTS reports every printed comparison maximum and its normalization`, () => {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', `hub/shared/tests/unit/${id}-r-validation.test.mjs`], {
      cwd: root, env, encoding: 'utf8', timeout: 120000,
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    let maxima;
    if (id === 'living-meta') {
      maxima = Object.fromEntries([...r.stdout.matchAll(/# (.+?): \d+ values, max scaled difference ([\de.+-]+)/g)].map(m => [m[1].replace(/^\\# /, ''), Number(m[2])]));
      assert.equal(Object.keys(maxima).length, 10);
    } else {
      maxima = JSON.parse(r.stdout.match(/max (?:relative )?differences vs (?:R|netmeta): (\{[^\n]+\})/)[1]);
      delete maxima.netmetaFits; // a count, not an error measurement
      assert.ok(Object.keys(maxima).length >= 4);
    }
    const doc = read(dir + 'RESULTS.md');
    const headline = doc.split('\n').find(l => l.startsWith(`| ${id} |`)).split('|')[4].trim();
    const actual = Math.max(...Object.values(maxima));
    assert.ok(Math.abs(Number(headline) / actual - 1) < 0.005, `headline ${headline} must report ${actual} (rounded)`);
    for (const [category, maximum] of Object.entries(maxima)) {
      const row = doc.split('\n').find(l => l.startsWith(`| ${id} | ${category} |`));
      assert.ok(row, `missing category ${category}`);
      const cells = row.split('|').map(s => s.trim());
      assert.ok(maximum === 0 ? Number(cells[3]) === 0 : Math.abs(Number(cells[3]) / maximum - 1) < 0.005, `${category}: ${cells[3]} vs ${maximum}`);
      assert.ok(cells[4].length > 5, `${category}: missing normalization`);
    }
  });
}
