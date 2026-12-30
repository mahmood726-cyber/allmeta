// PCL-RE (the round 3 candidate) on the exported datasets. Never regenerates data; the datasets are read from the files
// whose hashes the manifest records. One slice = the same whole settings as the R slice with the same number.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const PCL = require('../../../shared/pcl-re.js');
const { sha, read, write, normalise, PCL_ARM } = require('./run-round3.cjs');
const { cli, selection, idsFor } = require('./r-run-round3.cjs');
const sliceName = (k, n) => `pcl-raw.slice-${k}-of-${n}.json`;
function fitAll(data, ids) {
  const chosen = new Set(ids), records = [];
  for (const d of data) {
    if (!chosen.has(d.id)) continue;
    let fit;
    try { fit = normalise(PCL.fit(d.rows)); } catch (e) { fit = { ok: false, reason: 'exception: ' + e.message }; }
    records.push({ id: d.id, rep: d.rep, arm: PCL_ARM, ...fit });
  }
  return records;
}
function run(o) {
  if (!o.input) throw new Error('--input is required');
  const dir = path.resolve(o.input), manifest = read(path.join(dir, 'manifest.json')), sel = selection(o);
  if (!['smoke', 'benchmark'].includes(manifest.mode) || manifest.seedBase !== (manifest.mode === 'smoke' ? 20260101 : 20261230)) throw new Error('Invalid mode/seed');
  if (sha(fs.readFileSync(path.join(dir, 'datasets.csv'))) !== manifest.csvHash) throw new Error('Exported CSV hash mismatch');
  const data = read(path.join(dir, 'datasets.json'));
  if (sha(JSON.stringify(data)) !== manifest.datasetsHash) throw new Error('Dataset hash mismatch');
  const manifestHash = sha(JSON.stringify(manifest)), keyOf = f => `${f.id}/${f.rep}`;
  const allIds = manifest.conditions.map(c => c.id);
  if (sel && sel.k !== undefined) {
    const { k, n } = sel, ids = idsFor(manifest, k, n), target = path.join(dir, sliceName(k, n));
    if (fs.existsSync(target)) throw new Error('PCL slice output already exists');
    const started = Date.now(), records = fitAll(data, ids);
    if (records.length !== ids.length * manifest.reps.length) throw new Error('PCL slice record count mismatch');
    write(target, { manifestHash, csvHash: manifest.csvHash, slice: { k, n, ids }, seconds: (Date.now() - started) / 1000, records });
    console.log(`PCL-RE slice ${k}/${n}: ${ids.length} settings, ${records.length} fits`);
    return;
  }
  const dest = path.join(dir, 'pcl-results.json');
  if (fs.existsSync(dest)) throw new Error('PCL results already exist');
  let records;
  if (sel) { // merge
    const names = Array.from({ length: sel.n }, (_, k) => sliceName(k, sel.n));
    const found = fs.readdirSync(dir).filter(f => /^pcl-raw\.slice-.*\.json$/.test(f));
    if (JSON.stringify(found.sort()) !== JSON.stringify([...names].sort())) throw new Error('Missing, duplicate or unexpected PCL slice files');
    records = [];
    for (let k = 0; k < sel.n; k++) {
      const part = read(path.join(dir, names[k])), ids = idsFor(manifest, k, sel.n);
      if (part.manifestHash !== manifestHash || part.csvHash !== manifest.csvHash) throw new Error('PCL slice hash mismatch');
      if (JSON.stringify(part.slice) !== JSON.stringify({ k, n: sel.n, ids })) throw new Error('PCL slice identity mismatch');
      for (const r of part.records) records.push(r);
    }
  } else records = fitAll(data, allIds); // whole run in one process (smoke only in practice)
  const seen = new Set();
  for (const r of records) { const key = keyOf(r); if (seen.has(key)) throw new Error('Duplicate PCL record ' + key); seen.add(key); }
  if (seen.size !== allIds.length * manifest.reps.length) throw new Error('Missing PCL records: ' + (allIds.length * manifest.reps.length - seen.size));
  write(dest, { manifestHash, csvHash: manifest.csvHash, records });
  console.log(`PCL-RE: ${records.length} fits`);
}
if (require.main === module) run(cli(process.argv.slice(2)));
module.exports = { run, fitAll };
