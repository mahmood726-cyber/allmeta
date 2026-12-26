import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('documented league coverage equals the off-diagonal fixture cells per fit and combined', () => {
  const ref = JSON.parse(readFileSync(new URL('./transported-nma-r-validation.json', import.meta.url), 'utf8'));
  const cells = ref.cases.reduce((n, c) => n + c.treatments.length * (c.treatments.length - 1), 0);
  assert.equal(ref.cases.length, 46);
  assert.equal(cells, 1172);
  const html = readFileSync(new URL('../../../../transported-nma/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes(`${cells.toLocaleString('en-US')} league cells per fit`));
  assert.ok(html.includes(`${(2 * cells).toLocaleString('en-US')} across source and transported fits combined`));
});
