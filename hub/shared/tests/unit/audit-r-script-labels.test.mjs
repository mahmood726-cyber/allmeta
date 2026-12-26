import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const W = require('../../../../shared/webr-runner.js');

// Reads the string literals of `study = c(...)` the way R does (\\ \" \n \t \uXXXX).
function rLiterals(script) {
  const line = script.split('\n').find(l => /^\s*study = c\(/.test(l));
  const s = line.slice(line.indexOf('c(') + 2);
  const out = []; let i = 0;
  while (i < s.length) {
    if (s[i] === '"') {
      let v = ''; i++;
      while (s[i] !== '"') {
        if (i >= s.length) throw new Error('unterminated string in: ' + line);
        if (s[i] === '\\') {
          const n = s[i + 1];
          if (n === 'u') { v += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16)); i += 6; continue; }
          v += ({ n: '\n', t: '\t', r: '\r' })[n] ?? n; i += 2;
        } else v += s[i++];
      }
      out.push(v); i++;
    } else if (s[i] === ')') break; else i++;
  }
  return out;
}

test('reproducible R script keeps labels with backslashes and quotes intact', () => {
  const labels = ['Smith\\', 'C:\\new\\table', 'a"b', 'x\\" ); stop("injected', 'Müller 日本', 'plain'];
  const studies = labels.map((l, i) => ({ label: l, est: 0.1 * i, se: 0.1 }));
  assert.deepEqual(rLiterals(W.buildReproScript(studies, 'REML', 'z')), labels);
});
