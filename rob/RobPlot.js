(function (root) {
  "use strict";
    function render(studies, helpers) {
      var domVerdict = helpers.domVerdict, overallVerdict = helpers.overallVerdict, esc = helpers.esc, sym = helpers.sym, colorVar = helpers.colorVar;
      if (!studies.length) return {width:0,height:0,markup:""};
      var maxDoms = 0; studies.forEach(function (s) { maxDoms = Math.max(maxDoms, s.domains.length); });
      var nCols = maxDoms + 1;
      var padL = 150, padT = 34, cellW = 44, cellH = 30, r = 11;
      var W = Math.max(690, padL + nCols * cellW + 20);
      var H = padT + studies.length * cellH + 60;
      var description = studies.map(function (st) {
        return st.label + " (" + st.framework + "): " + st.domains.map(function (d) {
          return d.id + " " + d.name + " " + domVerdict(st, d.id) + (st.confirmed && st.confirmed[d.id] ? " confirmed" : " suggested");
        }).join("; ") + "; Overall " + overallVerdict(st);
      }).join(". ");
      var parts = ["<title>Risk-of-bias assessments</title><desc>" + esc(description) + "</desc>"];
      // column headers
      for (var c = 0; c < maxDoms; c++) {
        var cx = padL + c * cellW + cellW / 2;
        parts.push("<text x='" + cx + "' y='" + (padT - 12) + "' text-anchor='middle' font-size='11' fill='currentColor'>D" + (c + 1) + "</text>");
      }
      parts.push("<text x='" + (padL + maxDoms * cellW + cellW / 2) + "' y='" + (padT - 12) + "' text-anchor='middle' font-size='11' fill='currentColor' font-weight='700'>Ov</text>");
      // rows
      studies.forEach(function (st, ri) {
        var y = padT + ri * cellH + cellH / 2;
        parts.push("<text x='" + (padL - 10) + "' y='" + (y + 4) + "' text-anchor='end' font-size='11' fill='currentColor'>" + esc((st.label || "Study " + (ri + 1)).slice(0, 22)) + " (" + esc(st.framework) + ")" + "</text>");
        st.domains.forEach(function (d, ci) {
          var v = domVerdict(st, d.id);
          var marker = st.confirmed && st.confirmed[d.id] ? "" : "?";
          var cx = padL + ci * cellW + cellW / 2;
          parts.push("<circle cx='" + cx + "' cy='" + y + "' r='" + r + "' fill='" + colorVar(v) + "' opacity='0.9'/>");
          parts.push("<text x='" + cx + "' y='" + (y + 4) + "' text-anchor='middle' font-size='12' fill='#fff' font-weight='700'>" + (sym(v) + marker).replace("&minus;", "−").replace("&times;", "×") + "</text>");
        });
        var ov = overallVerdict(st), ocx = padL + maxDoms * cellW + cellW / 2;
        parts.push("<circle cx='" + ocx + "' cy='" + y + "' r='" + r + "' fill='" + colorVar(ov) + "' opacity='0.95' stroke='currentColor' stroke-width='1'/>");
        parts.push("<text x='" + ocx + "' y='" + (y + 4) + "' text-anchor='middle' font-size='12' fill='#fff' font-weight='700'>" + (sym(ov) + (st.domains.every(function (d) { return st.confirmed && st.confirmed[d.id]; }) ? "" : "?")).replace("&minus;", "−").replace("&times;", "×") + "</text>");
      });
      // legend
      var ly = padT + studies.length * cellH + 24, lx = padL;
      [["low", "Low"], ["some", "Some/Moderate"], ["high", "High/Serious"], ["crit", "Critical"]].forEach(function (kv) {
        parts.push("<circle cx='" + (lx + 7) + "' cy='" + ly + "' r='7' fill='" + colorVar(kv[0]) + "' opacity='0.9'/>");
        parts.push("<text x='" + (lx + 20) + "' y='" + (ly + 4) + "' font-size='11' fill='currentColor'>" + kv[1] + "</text>");
        lx += 130;
      });
      return {width:W,height:H,markup:parts.join("")};
    }
  var api = { render: render };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RobPlot = api;
})(typeof window !== "undefined" ? window : globalThis);
