/* Static server for the repository, used by the runners. node serve.cjs <root> <port>, or require("./serve.cjs")(root, port) -> Promise<{ base, close }>. Port 0 picks a free one. */
const http = require("http"), fs = require("fs"), path = require("path");
const T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".gz": "application/gzip" };
function serve(root, port) {
  root = path.resolve(root);
  const s = http.createServer((q, r) => {
    let p = path.join(root, decodeURIComponent(q.url.split("?")[0])); if (p !== root && !p.startsWith(root + path.sep)) { r.writeHead(403); return r.end(); }
    fs.stat(p, (e, st) => { if (!e && st.isDirectory()) p = path.join(p, "index.html"); fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); return r.end("not found"); } r.writeHead(200, { "content-type": T[path.extname(p)] || "application/octet-stream", "cache-control": "max-age=0" }); r.end(b); }); });
  });
  return new Promise((ok, no) => s.on("error", no).listen(port || 0, "127.0.0.1", () => ok({ base: "http://localhost:" + s.address().port, close: () => s.close() })));
}
module.exports = serve;
if (require.main === module) serve(process.argv[2] || ".", +process.argv[3] || 8219).then(s => console.log("serving at " + s.base));
