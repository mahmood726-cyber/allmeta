import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const runner = new URL('../../../../validation/series-b10-b12/mutate.mjs', import.meta.url);
const script = readFileSync(runner, 'utf8').replace(/^import .*;\r?\n/gm, '')
  .replaceAll('import.meta.url', JSON.stringify(runner.href));
function sample(source, id = 'nmi') {
  let result;
  const writes = [];
  const context = {
    process: { argv: ['node', 'mutate.mjs', id], env: {} },
    readFileSync: () => source,
    writeFileSync: (path, value) => path.endsWith('.json') ? result = JSON.parse(value) : writes.push(value),
    mkdirSync() {}, accessSync() {}, createHash, createRequire, URL,
    spawnSync: () => ({ status: 0 }), console: { log() {} },
  };
  runInNewContext(script + '\nglobalThis.candidates = sites;', context);
  assert.equal(writes.pop(), source, 'original bytes restored');
  return { result, writes, candidates: context.candidates };
}

test('quote in a regexp does not hide subsequent division or its operands', () => {
  const source = 'function esc(s) { return s.replace(/"/g, "&quot;"); }\nconst answer = 8 / 2;\nthrow new Error("message");\n';
  const { result, writes } = sample(source);
  assert.equal(result.candidateSites, 3);
  assert.ok(writes.includes(source.replace('8 / 2', '8 * 2')));
  assert.ok(writes.includes(source.replace('8 / 2', '9 / 2')));
  assert.ok(writes.includes(source.replace('8 / 2', '8 / 3')));
});

for (const [name, prefix] of [
  ['character classes', String.raw`const pattern = /["'\x60/42+*<>-]/g;`],
  ['escaped slash and comment-like text', String.raw`const pattern = /\/\*"42/;`],
  ['statement context after control parentheses', String.raw`if (ready) /"42/.test(value);`],
  ['statement context after a block', String.raw`if (ready) {} /"42/.test(value);`],
]) {
  test(`${name}: regex contents are excluded and division remains eligible`, () => {
    const source = prefix + '\nconst answer = (8) / 2;\n';
    const { result, writes } = sample(source);
    assert.equal(result.candidateSites, 3);
    assert.ok(result.mutants.every(m => m.line === 2));
    assert.ok(writes.includes(source.replace('(8) / 2', '(8) * 2')));
  });
}

test('nested templates and interpolations stay excluded without hiding following code', () => {
  const source = 'const text = `outer ${`inner ${/"42/.test(value) ? 42 : 99}`} end`;\nconst answer = 8 / 2;\n';
  const { result } = sample(source);
  assert.equal(result.candidateSites, 3);
  assert.ok(result.mutants.every(m => m.line === 2));
});

test('bayesian-nma candidates include matrix, fitting and ranking computations after escapeHtml', () => {
  const source = readFileSync(new URL('../../../../bayesian-nma/index.html', import.meta.url), 'utf8');
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const { candidates } = sample(source, 'bayesian-nma');
  for (const computation of ['s + x * v[j]', 'trts.length - 1', 'const sucraScores = pBetter.map']) {
    const line = lines.findIndex(l => l.includes(computation));
    assert.ok(line >= 0, `source contains ${computation}`);
    assert.ok(candidates.some(s => s.line === line), `sampler reaches ${computation}`);
  }
});
