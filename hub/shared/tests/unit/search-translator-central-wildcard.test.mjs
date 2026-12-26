// CENTRAL does not combine quotation marks with truncation: "Phrase searching cannot be used in conjunction with
// wildcard operators. Use proximity operator NEXT instead." (Cochrane Library search syntax guide). A translation
// such as ("cardiac fail*"):ti,ab therefore loses the truncated records.
// Run from the repository root: node --test hub/shared/tests/unit/search-translator-central-wildcard.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../../../search-translator/index.html', import.meta.url), 'utf8');
const src = html.slice(html.indexOf('const MESH_TO_EMTREE'), html.indexOf('function countTokens'));
const run = new Function(src + '; return t => translate(t);')();

test('truncated words and phrases leave the quotation marks', () => {
  assert.equal(run('random*[tiab]').central, '(random*):ti,ab');
  assert.equal(run('"cardiac fail*"[tiab] OR cardi*[ti]').central, '(cardiac NEXT fail*):ti,ab OR (cardi*):ti');
  assert.equal(run('("SGLT2 inhibitor*"[tw] OR "heart failure"[tw])').central, '((SGLT2 NEXT inhibitor*):ti,ab,kw OR ("heart failure"):ti,ab,kw)');
  assert.equal(run('"heart fail*" AND "sglt* inhibit*"[all]').central, '(heart NEXT fail*) AND (sglt* NEXT inhibit*)');
});
test('phrases without truncation, headings and untranslated terms are unchanged', () => {
  assert.equal(run('"heart failure"[tiab] AND "Heart Failure"[mh]').central, '("heart failure"):ti,ab AND [mh "Heart Failure"]');
  assert.equal(run('"heart fail*"[ot]').central, '<<NOT TRANSLATED: "heart fail*" (PubMed tag: ot)>>');
});
test('Embase allows truncation inside quotation marks and keeps it', () => {
  assert.equal(run('"cardiac fail*"[tiab]').embase, "'cardiac fail*':ti,ab");
});
