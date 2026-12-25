// Runs a list of commands one after another in a single process tree.
//   node validation/screen/queue.mjs <queue.txt> <log>
// queue.txt: one JSON array of arguments per line, for example ["node","validation/screen/tune.mjs", ...]. Lines may be
// appended while it runs. It waits for new lines and exits on ["END"], or when <queue.txt>.stop exists (between commands).
// A second instance on the same queue refuses to start.
import { readFileSync, appendFileSync, existsSync, openSync, writeFileSync, unlinkSync } from "fs";
import { spawnSync } from "child_process";

const [q, log] = process.argv.slice(2), lock = q + ".pid";
if (existsSync(lock)) { try { process.kill(+readFileSync(lock, "utf8"), 0); console.error("already running"); process.exit(2); } catch (e) { if (e.code === "EPERM") throw e; } }
writeFileSync(lock, String(process.pid));
const fd = openSync(log, "a");
for (let i = 0; ;) {
  if (existsSync(q + ".stop")) break;
  const lines = readFileSync(q, "utf8").split("\n").filter((l) => l.trim());
  if (i >= lines.length) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000); continue; }
  const c = JSON.parse(lines[i++]); if (c[0] === "END") break;
  const r = spawnSync(c[0] === "node" ? process.execPath : c[0], c.slice(1), { stdio: ["ignore", fd, fd], windowsHide: true });
  appendFileSync(log, `[${new Date().toISOString().slice(11, 19)}] exit ${r.status} ${c.slice(1, 5).join(" ")}\n`);
}
unlinkSync(lock);
