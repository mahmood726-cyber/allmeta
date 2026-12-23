// usage: node gen-real.mjs out.json o1.txt o2.txt o3.txt  -- merges "@@section" outputs of real-networks-r-validation.R
import fs from 'node:fs';
const [,, out, ...files] = process.argv;
const fx = { generator: 'hub/shared/tests/unit/real-networks-r-validation.R', R: 'R 4.5.1 (webR), metafor 4.8-0, netmeta 3.4-0, meta 8.3-0', sections: {} };
for (const f of files) {
  const t = fs.readFileSync(f, 'utf8');
  for (const m of t.matchAll(/^@@(\w+)\n(.*)$/gm)) fx.sections[m[1]] = JSON.parse(m[2]);
}
fs.writeFileSync(out, JSON.stringify(fx) + '\n');
console.log(Object.entries(fx.sections).map(([k, v]) => k + ':' + v.length).join(' '));
