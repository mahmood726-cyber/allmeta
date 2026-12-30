// Builds p-plots-reference.json from the output of p-plots-reference.R.   node p-plots-reference-build.mjs out.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const file = process.argv[2];
if (!file) { console.error('usage: node p-plots-reference-build.mjs <R output>'); process.exit(1); }
const one = (x) => (Array.isArray(x) && x.length === 1 ? x[0] : x);
const out = { provenance: { script: 'p-curve/validate/p-plots-reference.R', versions: null,
  note: 'albatross: arguments of metap::albatros and what it computes with the plotting calls intercepted (xlims, ylims, validp, validn, tick positions and labels, sigs, '
    + 'and per contour the exact knots, the 101 spline points drawn and the label position); real = the same call with nothing intercepted (error text if it stops). '
    + 'schweder: metap::schweder(p, drawline = c("bh", "ls")) (p = plotted values, bh line a, b, si, di, ldi; ls line a, b). NA is null.' }, albatross: [], schweder: [] };
let done = false; const byId = new Map();
for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
  const m = /^(ALMPP[A-Z]+) ?(.*)$/.exec(line);
  if (!m) continue;
  if (m[1] === 'ALMPPDONE') { done = true; continue; }
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMPPINFO') out.provenance.versions = { R: one(o.R), metap: one(o.metap) };
  else if (m[1] === 'ALMPPALB') {
    const c = { id: one(o.id), p: o.p, n: o.n, yscale: one(o.yscale), type: one(o.type), contvals: o.contvals, xlimit: o.xlimit.length ? o.xlimit[0] : null, ylimit: o.ylimit.length ? o.ylimit : null, warnings: o.warnings.filter((w) => w !== '') };
    if (o.error) c.error = one(o.error); else { Object.assign(c, { xlims: o.xlims, ylims: o.ylims, validp: o.validp, validn: o.validn, sigs: o.rec.sigs, axis1: o.rec.axis1, axis2: o.rec.axis2, points: o.rec.points });
      c.contours = (o.rec.contours || []).map((k) => ({ value: one(k.value), knotsP: k['knots.p'], knotsN: k['knots.n'], x: k.x, y: k.y, label: k.label })); }
    byId.set(c.id, c); out.albatross.push(c);
  } else if (m[1] === 'ALMPPREAL') byId.get(one(o.id)).real = o.error ? { error: one(o.error) } : { xlims: o.xlims, ylims: o.ylims, nvalid: one(o.nvalid) };
  else if (m[1] === 'ALMPPSCH') { const c = { id: one(o.id), input: o.input, frac: o.frac.length ? o.frac[0] : null, warnings: o.warnings.filter((w) => w !== '') };
    if (o.error) c.error = one(o.error); else { Object.assign(c, { p: o.p, bh: { a: one(o['bh.a']), b: one(o['bh.b']), si: o.si, di: o.di, ldi: one(o.ldi) } }); if (o['ls.a']) c.ls = { a: one(o['ls.a']), b: one(o['ls.b']) }; }
    out.schweder.push(c); }
}
if (!done || !out.provenance.versions) { console.error('incomplete R output'); process.exit(1); }
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'p-plots-reference.json'), JSON.stringify(out) + '\n');
console.log(`albatross ${out.albatross.length}, schweder ${out.schweder.length}`);
