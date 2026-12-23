/* Rating-fragility panel for the traffic-light page. Engine: shared/rob-fragility.js. It reads the ratings above and
 * never changes them. */
(function () {
  "use strict";
  var host = document.getElementById("frag-panel"), F = window.RobFragility;
  if (!host || !F) return;
  var EXAMPLE = "Smith 2018, 0.25, 0.12\nJones 2019, 0.40, 0.15\nLee 2020, 0.18, 0.14\nPatel 2021, 0.35, 0.20\nKhan 2022, 0.10, 0.13\nOkafor 2023, 0.22, 0.16\nTanaka 2024, 0.45, 0.18";
  host.innerHTML =
    '<h2>Would another rater change the conclusion?</h2>' +
    '<p class="hint">Leaves out studies by their Overall rating above, then finds the fewest ratings that would have to change for the pooled conclusion to change.</p>' +
    '<label for="frag-data"><span class="lbl">One study per line: label, effect, standard error (log scale for ratios)</span><textarea id="frag-data" spellcheck="false"></textarea></label>' +
    '<label for="frag-rule"><span class="lbl">Sensitivity analysis</span><select id="frag-rule"><option value="high">Leave out High</option><option value="low">Keep only Low</option></select></label>' +
    '<label for="frag-ci"><span class="lbl">Confidence interval</span><select id="frag-ci"><option value="z">Wald (REML)</option><option value="hk">Hartung-Knapp, never narrower</option></select></label>' +
    '<label for="frag-d"><span class="lbl">Chance another rater puts a study on the other side of the line (%)</span><input id="frag-d" type="number" min="0" max="100" step="any" value="15"></label>' +
    '<p class="hint">15% is only a starting value. Use the disagreement seen in your own double rating.</p>' +
    '<div class="actions"><button type="button" id="frag-example">Fill example effects</button></div>' +
    '<div id="frag-out" role="status" aria-live="polite"></div>' +
    '<details id="frag-r" hidden><summary>Check in R (metafor)</summary><pre style="overflow-x:auto;max-width:100%" tabindex="0" aria-label="R script"></pre></details>';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function lines(id) { return $(id).value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(function (s) { return s && s[0] !== "#"; }); }
  var MAP = { low: "low", l: "low", "+": "low", some: "some", "some concerns": "some", s: "some", sc: "some", "?": "some", moderate: "some",
    high: "high", h: "high", "-": "high", serious: "high", critical: "high" }; // same reading as the page's own parser
  function ratings() {
    var dom = $("f-domains").value.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    var at = dom.findIndex(function (s) { return /^overall$/i.test(s); }), out = Object.create(null);
    if (at < 0) throw new RangeError("the table above needs an Overall column");
    lines("f-data").forEach(function (l) { var p = l.split(/\s*,\s*/); out[p[0].toLowerCase()] = MAP[(p[at + 1] || "").toLowerCase()] || null; });
    return out;
  }
  function numeric(s) { return s === undefined || s === "" ? NaN : Number(s); }
  var WORD = { "1": "above no difference", "-1": "below no difference", "0": "compatible with no difference" };
  function ci(r) { return r.mu.toFixed(3) + " (" + r.lo.toFixed(3) + " to " + r.hi.toFixed(3) + "), " + r.k + " studies: " + WORD[r.conclusion]; }

  function render() {
    var out = $("frag-out"), rbox = $("frag-r");
    rbox.hidden = true;
    var rows = lines("frag-data");
    if (!rows.length) { out.innerHTML = '<p class="hint">Enter effects to see the result.</p>'; return; }
    try {
      var rate = ratings(), o = { y: [], se: [], keep: [], labels: [], ci: $("frag-ci").value, d: numeric($("frag-d").value) / 100, maxFlips: 3 }, skip = [];
      rows.forEach(function (l) {
        var p = l.split(/\s*,\s*/), g = rate[p[0].toLowerCase()];
        if (!g) { skip.push(p[0]); return; }
        o.labels.push(p[0]); o.y.push(numeric(p[1])); o.se.push(numeric(p[2])); o.keep.push($("frag-rule").value === "high" ? g !== "high" : g === "low");
      });
      if (o.y.length > 40) throw new RangeError("this panel handles up to 40 studies");
      if (isNaN(o.d)) throw new RangeError("enter the chance of a different rating");
      var a = F.analyse(o), html = "<p>All studies: " + ci(a.all) + ".</p><p>After the exclusion: " + ci(a.base) + ".</p>";
      if (a.fragility === null) html += "<p><strong>No change of up to " + a.searched + " ratings alters the conclusion.</strong></p>";
      else {
        html += "<p><strong>" + a.fragility + (a.fragility === 1 ? " changed rating is" : " changed ratings are") + " enough to alter the conclusion.</strong> " +
          (a.fragility === 1 ? "Any one of these:" : "Any of these sets:") + "</p><ul>" +
          a.sets.slice(0, 10).map(function (s) { return "<li>" + s.map(function (i) { return esc(o.labels[i]) + (o.keep[i] ? " (would be left out)" : " (would be kept)"); }).join(" + ") + "</li>"; }).join("") + "</ul>" +
          (a.sets.length > 10 ? "<p>and " + (a.sets.length - 10) + " more.</p>" : "") + "<p>Recheck these ratings first.</p>";
      }
      html += "<p>If each rating had a " + +(100 * a.d).toFixed(1) + "% chance of falling on the other side, the conclusion would differ in <strong>" + (100 * a.pChange).toFixed(1) + "%</strong> of re-ratings" +
        (a.exact ? "" : " (4,000 simulated re-ratings, standard error " + (100 * a.mcse).toFixed(1) + " points)") + (a.pNone >= 0.0005 ? ", and in " + (100 * a.pNone).toFixed(1) + "% fewer than two studies would remain" : "") + ".</p>";
      if (skip.length) html += '<p class="hint">Not used, no Low, Some or High Overall rating above: ' + skip.map(esc).join(", ") + ".</p>";
      out.innerHTML = html;
      rbox.querySelector("pre").textContent = F.rScript(o);
      rbox.hidden = false;
    } catch (e) { out.innerHTML = '<p class="hint">Cannot calculate: ' + esc(e.message) + ".</p>"; }
  }
  ["frag-data", "frag-rule", "frag-ci", "frag-d", "f-data", "f-domains"].forEach(function (id) { $(id).addEventListener("input", render); });
  ["btn-example", "btn-reset"].forEach(function (id) { if ($(id)) $(id).addEventListener("click", function () { setTimeout(render, 0); }); });
  $("frag-example").addEventListener("click", function () { $("frag-data").value = EXAMPLE; render(); });
  render();
})();
