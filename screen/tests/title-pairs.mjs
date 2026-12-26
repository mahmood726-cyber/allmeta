// Loads the page's duplicate search for the title-number tests. The page only suggests pairs, so a pair counts as
// "the same paper" here when it is suggested without the warning that the numbers in the titles differ.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const D = createRequire(import.meta.url)('../duplicates.js');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    // ---- dedup math'), end = html.indexOf('    function runDedup()');
if (!(start > 0 && end > start)) throw Error('dedup markers');

export function load() {
  const ctx = vm.createContext({ ScreenDuplicates: D });
  vm.runInContext('var D = ScreenDuplicates;' + html.slice(start, end) + '\nthis.search = dedupCore;', ctx);
  ctx.dedupCore = (recs, opts) => {
    const byId = new Map(recs.map(r => [r.id, r]));
    for (const p of ctx.search(recs, opts).pairs) {
      const a = byId.get(p.a), b = byId.get(p.b);
      if (b.dup || D.differences(a, b).includes('the numbers in the titles differ')) continue;
      b.dup = true; b.dupOf = a.id;
    }
  };
  return ctx;
}
