// Materialise ./app from the frozen blob list with `git cat-file --batch` (no line-ending conversion), run from inside the allmeta repo.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const root = path.resolve(__dirname, '..');
const lines = fs.readFileSync(path.join(root, 'expected/app_tree_8eaf160a.txt'), 'utf8').split(/\r?\n/).filter(Boolean);
const ids = lines.map(l => l.split('\t')[0].split(' ')[2]), paths = lines.map(l => l.split('\t')[1]);
const out = cp.execFileSync('git', ['cat-file', '--batch'], { input: ids.join('\n') + '\n', cwd: root, maxBuffer: 1 << 30 });
let pos = 0;
fs.rmSync(path.join(root, 'app'), { recursive: true, force: true });
for (let i = 0; i < ids.length; i++) {
  const nl = out.indexOf(10, pos), [id, type, size] = out.slice(pos, nl).toString().split(' ');
  if (type !== 'blob' || id !== ids[i]) throw new Error('missing blob ' + ids[i] + ' for ' + paths[i]);
  const n = Number(size), f = path.join(root, 'app', paths[i]);
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, out.slice(nl + 1, nl + 1 + n)); pos = nl + 1 + n + 1;
}
console.log('materialised', ids.length, 'files');
