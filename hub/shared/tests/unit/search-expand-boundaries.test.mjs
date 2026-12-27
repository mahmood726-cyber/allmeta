// "Expand query" on the Search page replaces a keyword by an OR-group. Inside a quoted phrase, a hyphenated word or a
// truncated word the group breaks the query. Run from the repository root:
// node --test hub/shared/tests/unit/search-expand-boundaries.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../../../search/index.html', import.meta.url), 'utf8');
// A browser reads a NUL byte in a page as U+FFFD.
const src = html.slice(html.indexOf('var SYN = {'), html.indexOf('// ======== TF-IDF cosine')).replace(/\0/g, '\uFFFD');
const run = new Function('clean', src + '; return expandQuery;')((s) => String(s).trim());
const same = (q) => assert.deepEqual(run(q), { query: q, added: 0 });

test('a keyword inside a quoted phrase is left alone', () => {
  same('"acute stroke unit"');
  same('"in-hospital cardiovascular mortality rate"');
  assert.equal(run('"acute stroke unit" AND dapagliflozin').query, '"acute stroke unit" AND (dapagliflozin OR Farxiga OR Forxiga)');
});
test('a keyword that is part of a hyphenated or truncated word is left alone', () => {
  same('post-stroke depression');
  same('stroke-free survival');
  same('stroke* prevention');
});
test('separate keywords are expanded as before', () => {
  assert.equal(run('stroke').query, '(stroke OR "cerebrovascular accident" OR CVA)');
  assert.equal(run('(stroke, tumour)').query, '((stroke OR "cerebrovascular accident" OR CVA), (tumour OR tumor))');
  assert.equal(run('glp-1 AND edema').query, '(glp-1 OR GLP1 OR "glucagon-like peptide 1" OR incretin) AND (edema OR oedema)');
});
test('a phrase in curly quotation marks (pasted from Word) and a word joined by an en dash are left alone', () => {
  same('\u201Cacute stroke unit\u201D');
  same('stroke\u2013free survival');
});
