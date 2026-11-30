/* Pure matrix markup; labels remain data, and cell values are unchanged. */
(function (global) {
  "use strict";
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function render(r) {
      var head = "<tr><th></th>" + r.labels.map(function (l, i) { return '<th scope="col">' + (i + 1) + ". " + esc(l) + "</th>"; }).join("") + "</tr>";
      var rows = r.matrix.map(function (row, i) {
        return "<tr><th scope=\"row\" style=\"text-align:left\">" + (i + 1) + ". " + esc(r.labels[i]) + "</th>"
          + row.map(function (v, j) {
            var bg = i === j ? "var(--accent-soft)" : (v > 0 ? "rgba(176,90,28," + Math.min(0.5, v / 6) + ")" : "transparent");
            return '<td style="background:' + bg + '">' + v + "</td>";
          }).join("") + "</tr>";
      }).join("");
      return "<table><caption>Pairwise shared studies</caption>" + head + rows + "</table><p class=\"hint\">Diagonal = studies per review; off-diagonal = studies shared between the two reviews.</p>";
  }
  var api = { render: render };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmUmbrellaMatrix = api;
})(typeof window !== "undefined" ? window : globalThis);
