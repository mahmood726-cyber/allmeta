// Input sweep r11: ranking pages state the direction they used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
const page = (d) => readFileSync(resolve(ROOT, d, 'index.html'), 'utf8');
test('transported-nma: the P-score note names the direction from the checkbox', () => {
  const h = page('transported-nma');
  assert.match(h, /higher effects better" : "lower effects better"/);
  assert.ok(!/for the chosen direction\./.test(h));
});
test('benefit-risk: the summary names each criterion as higher or lower is better', () => {
  const h = page('benefit-risk');
  assert.match(h, /Direction read for each criterion: /);
  assert.match(h, /lower is better" : "higher is better"/);
});
