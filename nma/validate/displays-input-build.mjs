// Writes displays-input.csv: the page's example networks (nma/example-datasets.js and the page's own generic example)
// as one table, so displays-reference.R analyses exactly the rows the page analyses.
//   node displays-input-build.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(here, '..', 'example-datasets.js'), 'utf8'), ctx);
const html = fs.readFileSync(path.join(here, '..', 'index.html'), 'utf8');
const generic = html.match(/const EXAMPLE = \[([\s\S]*?)\]\.join/)[1].split('\n').map((l) => (l.match(/"(.*)"/) || [])[1]).filter((l) => l && !l.startsWith('#'));
const sets = { generic: generic.join('\n') };
for (const [k, v] of Object.entries(ctx.window.NMA_EXAMPLES)) sets[k] = v.data;
const out = ['dataset\tstudy\tt1\tt2\test\tse'];
for (const [id, text] of Object.entries(sets)) for (const line of text.split('\n')) {
  const p = line.split(',').map((x) => x.trim());
  if (p.length !== 5 || p.some((x) => /[\t"]/.test(x))) throw Error('unexpected row in ' + id + ': ' + line);
  out.push([id, ...p].join('\t'));
}
fs.writeFileSync(path.join(here, 'displays-input.csv'), out.join('\n') + '\n');
console.log(Object.keys(sets).length, 'datasets,', out.length - 1, 'rows');
