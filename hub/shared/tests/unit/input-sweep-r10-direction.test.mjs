// Input sweep r10: the SUCRA ranking of bayesian-nma states the direction it used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
test('bayesian-nma writes the direction used above the SUCRA table', () => {
  const h = readFileSync(resolve(ROOT, 'bayesian-nma/index.html'), 'utf8');
  assert.match(h, /values better<\/strong> \(the Preferred direction setting\)/);
  assert.match(h, /direction === "negative" \? "lower" : "higher"\) \+ " values better/);
});
