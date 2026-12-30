// The built-in BCG examples of the pairwise pages must hold the published trials (Colditz 1994, metafor dat.bcg).
// Before 26 Dec 2026 "Comstock 1974" had the cases of Stein & Aronson 1953 (180, 372) with the group sizes of Comstock
// 1976 (16913, 17854), two trials had group sizes that were not theirs, and three Comstock trials had swapped names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../../../', import.meta.url);
// dat.bcg: tpos, tpos + tneg, cpos, cpos + cneg
const BCG = [['Aronson', 1948, 4, 123, 11, 139], ['Ferguson', 1949, 6, 306, 29, 303], ['Rosenthal', 1960, 3, 231, 11, 220], ['Hart', 1977, 62, 13598, 248, 12867],
  ['Frimodt', 1973, 33, 5069, 47, 5808], ['Stein', 1953, 180, 1541, 372, 1451], ['Vandiviere', 1973, 8, 2545, 10, 629], ['TPT Madras', 1980, 505, 88391, 499, 88391],
  ['Coetzee', 1968, 29, 7499, 45, 7277], ['Rosenthal', 1961, 17, 1716, 65, 1665], ['Comstock', 1974, 186, 50634, 141, 27338], ['Comstock', 1969, 5, 2498, 3, 2341], ['Comstock', 1976, 27, 16913, 29, 17854]];
const ROW = /name:\s*"([^"]*)",\s*(?:year:\s*(\d{4}),\s*)?events_t:\s*(\d+),\s*n_t:\s*(\d+),\s*events_c:\s*(\d+),\s*n_c:\s*(\d+)(?:,\s*year:\s*(\d{4}))?/g;

for (const f of ['Pairwiseai/app.js', 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', 'Truthcert1/app.min.js']) {
  test(`${f}: every BCG trial in a built-in example is the published one`, () => {
    let seen = 0;
    for (const m of readFileSync(new URL(f, root), 'utf8').matchAll(ROW)) {
      if (!BCG.some((b) => m[1].startsWith(b[0]))) continue;
      seen++;
      const label = Number((m[1].match(/\d{4}/) || [])[0]), t = BCG.find((b) => m[1].startsWith(b[0]) && b[1] === label);
      assert.ok(t, `no such trial: ${m[1]}`);
      assert.deepEqual([3, 4, 5, 6].map((i) => Number(m[i])), t.slice(2), m[1]);
      for (const y of [m[2], m[7]]) if (y) assert.equal(Number(y), t[1], `${m[1]} year`);
    }
    assert.ok(seen >= 40, `found ${seen} rows`);
  });
}
