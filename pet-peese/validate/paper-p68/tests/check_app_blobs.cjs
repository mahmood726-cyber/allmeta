// Every file of app/ must equal its allmeta blob id (expected/app_tree_8eaf160a.txt = git ls-tree -r 8eaf160a pet-peese shared hub).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.resolve(__dirname, '..');
const lines = fs.readFileSync(path.join(root, 'expected/app_tree_8eaf160a.txt'), 'utf8').split(/\r?\n/).filter(Boolean);
let d = 0;
for (const l of lines) { const [meta, p] = l.split('\t'), id = meta.split(' ')[2];
  let b; try { b = fs.readFileSync(path.join(root, 'app', p)); } catch (e) { d++; continue; }
  const h = crypto.createHash('sha1').update('blob ' + b.length + '\0').update(b).digest('hex'); if (h !== id) d++; }
console.log(`app files ${lines.length}, differing from allmeta blobs: ${d}`); process.exit(d ? 1 : 0);
