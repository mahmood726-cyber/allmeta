/* node replay.cjs [--rscript path/to/Rscript] [--only app] [--timeout 900]
 * Runs every collected script, unmodified, with desktop R in its own empty folder, one at a time. Saves after each to raw/<app>__<file>.json. */
const fs = require("fs"), os = require("os"), path = require("path"), crypto = require("crypto"), { spawnSync } = require("child_process");
const { judge } = require("./lib.cjs"), { fromStdout } = require("../parity-claim/parse.cjs");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const RS = arg("rscript", process.env.RSCRIPT || "Rscript"), ONLY = arg("only", "").split(",").filter(Boolean), TMO = +arg("timeout", 900) * 1000;
const TOP = process.env.OUT_DIR || __dirname, OUT = path.join(TOP, "collected"), RAW = path.join(TOP, "raw"); fs.mkdirSync(RAW, { recursive: true });
const idx = JSON.parse(fs.readFileSync(path.join(OUT, "index.json"), "utf8"));
for (const [app, a] of Object.entries(idx)) for (const f of a.files) {
  const to = path.join(RAW, app + "__" + f.file + ".json"); if (ONLY.length ? !ONLY.includes(app) : fs.existsSync(to)) continue;
  const src = path.join(OUT, app, f.file), dir = fs.mkdtempSync(path.join(process.env.REPLAY_TMP || os.tmpdir(), "rx-")); fs.copyFileSync(src, path.join(dir, f.file));
  const t0 = Date.now(), r = spawnSync(RS, ["--vanilla", f.file], { cwd: dir, encoding: "utf8", timeout: TMO, maxBuffer: 5e7 });
  const stdout = r.stdout || "", stderr = r.stderr || "", v = judge({ code: r.status, stdout, stderr, timedOut: !!(r.error && r.error.code === "ETIMEDOUT") });
  const rec = { app, file: f.file, via: f.via, button: f.button, sha256: crypto.createHash("sha256").update(fs.readFileSync(src)).digest("hex"), seconds: Math.round((Date.now() - t0) / 100) / 10, code: r.status, ...v, rows: fromStdout(stdout), stdout: stdout.slice(-6000), stderr: stderr.slice(-3000) };
  fs.writeFileSync(to, JSON.stringify(rec, null, 1)); fs.rmSync(dir, { recursive: true, force: true });
  console.log(app, f.file, rec.outcome, rec.seconds + "s", rec.cause || "", "rows=" + rec.rows.length);
}
