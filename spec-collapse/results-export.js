/* Page-local full-precision result export. No restore or deployment certification. */
(function (global) {
  "use strict";
  function serialize(snapshot) {
    if (!snapshot) throw new Error("Run the multiverse first.");
    return JSON.stringify({ schema: "spec-collapse-results-v1", input: snapshot.input,
      result: snapshot.result, studyIndexBase: 0 }, function (_, value) {
      return typeof value === "number" && !Number.isFinite(value) ? String(value) : value;
    }, 2);
  }
  if (typeof module !== "undefined" && module.exports) module.exports = { serialize: serialize };
  if (global.document) {
    global.document.getElementById("btn-json").addEventListener("click", function () {
      var status = global.document.getElementById("export-status");
      if (!global.__lastSpec) { status.textContent = "Run the multiverse first."; return; }
      var url = URL.createObjectURL(new Blob([serialize(global.__lastSpec)], { type: "application/json" }));
      var a = global.document.createElement("a"); a.href = url; a.download = "spec-collapse-results.json";
      global.document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      status.textContent = "Downloaded analysed inputs, full-precision results and specification diagnostics.";
    });
  }
})(typeof window !== "undefined" ? window : globalThis);
