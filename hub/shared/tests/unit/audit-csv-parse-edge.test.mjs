import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const src = readFileSync(new URL('hub/shared/csv-upload.js', root), 'utf8');
const ctx = { window: {} };
vm.runInNewContext(src, ctx);
const rawParse = ctx.window.alm.csvUpload.parse;
const parse = (t, c) => JSON.parse(JSON.stringify(rawParse(t, c)));
const cols = [{ name: 'study', type: 'string' }, { name: 'yi', type: 'float' }, { name: 'vi', type: 'float' }];

test('hex, binary and octal literals are not numbers', () => {
  for (const v of ['0x10', '0b11', '0o7', '0X1F']) {
    const r = parse('study,yi,vi\na,' + v + ',2\n', cols);
    assert.equal(r.rows[0].yi, null, v);
    assert.ok(r.warnings.some(w => /not float/.test(w)), v);
  }
  assert.equal(parse('study,yi,vi\na,1e-3,.5\n', cols).rows[0].yi, 0.001);
});

test('classic-Mac CR-only line endings are line breaks', () => {
  const r = parse('study,yi,vi\ra,1,2\rb,3,4\r', cols);
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[1].vi, 4);
  const crlf = parse('study,yi,vi\r\na,1,2\r\nb,3,4\r\n', cols);
  assert.equal(crlf.rows.length, 2);
});

test('a leading byte-order mark does not break a quoted header', () => {
  const r = parse('\uFEFF"study","yi","vi"\na,1,2\n', cols);
  assert.deepEqual(r.headers, ['study', 'yi', 'vi']);
  assert.deepEqual(r.warnings, []);
});

test('tab or semicolon separated text is refused, not loaded as one column', () => {
  for (const sep of ['\t', ';']) {
    const r = parse(['study', 'yi', 'vi'].join(sep) + '\na' + sep + '1' + sep + '2\n', cols);
    assert.deepEqual(r.rows, []);
    assert.ok(r.warnings.some(w => /CSV rejected/.test(w) && /comma/.test(w)));
  }
});
