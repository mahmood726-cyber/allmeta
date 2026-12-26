/* Page-local, lossless result and standalone plot downloads. */
(function () {
  "use strict";
  function resultJSON(inputs, result, interpretation, build) {
    if (!result) throw new Error("Compute a valid result before exporting.");
    return JSON.stringify({ schema: "allmeta-evalue-result-v1", build: build,
      inputs: inputs, inputNote: "Entered fields; hidden fields are ignored by the calculation.",
      result: result, interpretation: interpretation }, function (key, value) {
        if (typeof value === "number" && !Number.isFinite(value))
          throw new Error("Export requires finite numbers.");
        return value;
      }, 2) + "\n";
  }
  function plotSVG(svg, palette) {
    if (!/<svg\b/.test(svg)) throw new Error("Compute a plot before exporting.");
    if (!/xmlns=/.test(svg)) svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
    return svg.replace(/var\((--[a-z-]+)\)/g, function (_, name) {
      var color = palette[name];
      if (!color || /[<>"&]/.test(color)) throw new Error("Missing or unsafe plot palette: " + name);
      return color;
    });
  }
  window.AlmEValueExport = { resultJSON: resultJSON, plotSVG: plotSVG };
  function download(kind) {
    var status = document.getElementById("export-status");
    try {
      var result = window.__almLastEValue();
      if (!result) throw new Error("Compute a valid result before exporting.");
      var text, mime;
      if (kind === "json") {
        var inputs = {};
        ["measure", "point", "lo", "hi", "se", "sd", "delta", "truev", "n11", "n10", "n01", "n00", "grid"].forEach(function (id) {
          inputs[id] = document.getElementById(id).value;
        });
        inputs.rare = document.getElementById("rare").checked;
        var build = window.AlmBuildInfo;
        text = resultJSON(inputs, result, document.getElementById("interp").textContent,
          build ? build.version + " " + (build.shortSha || "") : "unknown");
        mime = "application/json;charset=utf-8";
      } else {
        var plot = document.getElementById("plot"), style = getComputedStyle(plot), palette = {};
        ["--border", "--muted", "--accent", "--warn"].forEach(function (name) { palette[name] = style.getPropertyValue(name).trim(); });
        text = plotSVG(plot.outerHTML, palette);
        mime = "image/svg+xml;charset=utf-8";
      }
      var url = URL.createObjectURL(new Blob([text], {type:mime})), a = document.createElement("a");
      a.href = url; a.download = "evalue-result." + kind;
      document.body.appendChild(a); a.click();
      setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 0);
      status.textContent = "Downloaded " + a.download;
    } catch (e) { status.textContent = e.message; }
  }
  ["json", "svg"].forEach(function (kind) {
    document.getElementById("btn-download-" + kind).addEventListener("click", function () { download(kind); });
  });
})();
