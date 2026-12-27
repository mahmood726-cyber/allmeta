// Run from the repository root: node --test screen/tests/tilde-approx.test.mjs
// "~20" is "about 20": it merges with "20" as on main, and stays apart from "-20".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    // ---- dedup math'), end = html.indexOf('    function runDedup()');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedupCore = dedupCore;', ctx);
const R = (id, title) => ({ id, title, authors: ['Smith J'], year: '2020', doi: '' });
const dups = (a, b) => { const recs = [R('a', a), R('b', b)]; ctx.dedupCore(recs, {}); return recs.map(r => r.dup ? r.dupOf : '-').join(' '); };

test('"~20" is about 20, not minus 20', () => {
  const t = 'Effects of storage at %s degrees C on vaccine potency and stability in clinical practice';
  assert.equal(dups(t.replace('%s', '~20'), t.replace('%s', '20')), '- a');
  assert.equal(dups(t.replace('%s', '~20'), t.replace('%s', '-20')), '- -');
});
