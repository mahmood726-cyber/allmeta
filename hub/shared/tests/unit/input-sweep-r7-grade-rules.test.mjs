// Input sweep r7: grade-rules num() deleted every comma and read the prefix of a number (Codex claim, run before the fix).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const G = createRequire(import.meta.url)(resolve(fileURLToPath(new URL('../../../../shared/', import.meta.url)), 'grade-rules.js'));
test('a decimal comma, a percent and a range are not read as 25, 15, 12 or 0.2', () => {
  for (const p of ['0,25', '0,250', '12%', '0.2-0.8']) assert.equal(G.suggest({ effectType: 'RR', effect: '0.8', ciLo: '0.6', ciHi: '1.1' }, { eggerP: p, k: 12 }).pub, undefined, p);
  const m = G.check({ effectType: 'RR', effect: '1,5', ciLo: '0.6', ciHi: '1.1', grade: { aux: { eggerP: '0,25', k: 12 } } }).messages;
  assert.match(m[0].text, /effect "1,5"; Egger p "0,25"/);
});
test('plain numbers and thousands separators are still read', () => {
  assert.equal(G.suggest({ effectType: 'RR', effect: '0.8', ciLo: '0.6', ciHi: '1.1' }, { eggerP: '0.25', k: 12 }).pub.level, 0);
  assert.match(G.suggest({ effectType: 'RR', effect: '1,234', ciLo: '1', ciHi: '2' }, {}).large.rule, /Ratio 1234/);
  assert.equal(G.check({ effectType: 'RR', effect: '0.8', ciLo: '0.6', ciHi: '1.1', grade: { aux: { eggerP: '0.25', k: 12 } } }).messages.filter(x => x.domain === 'input').length, 0);
});
