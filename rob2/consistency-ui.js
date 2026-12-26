/* Consistency panel for the RoB 2 page: reads the page's radios and the reviewer's own judgements, shows AlmRoB2Check issues. */
(function () {
  "use strict";
  var C = window.AlmRoB2Check, host = document.getElementById("manual-judgements"), out = document.getElementById("consistency-issues");
  if (!C || !host || !out) return;
  var ids = C.ORDER.concat(["overall"]), names = { D1: "D1 Randomization", D2: "D2 Deviations", D3: "D3 Missing data", D4: "D4 Measurement", D5: "D5 Selection", overall: "Overall" };
  ids.forEach(function (id) {
    var row = document.createElement("div"), lab = document.createElement("label"), sel = document.createElement("select");
    row.style.cssText = "display:flex;gap:.5rem;align-items:center;margin:.25rem 0;flex-wrap:wrap";
    lab.htmlFor = "man-" + id; lab.textContent = names[id] + ": your judgement"; lab.style.minWidth = "13rem";
    sel.id = "man-" + id; [["", "not set"], ["low", "Low"], ["some", "Some concerns"], ["high", "High"]].forEach(function (o) { var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
    sel.addEventListener("change", update); row.appendChild(lab); row.appendChild(sel); host.appendChild(row);
  });
  function answers() {
    var a = {}; C.ORDER.forEach(function (d) { a[d] = {}; C.DOMAINS[d].qs.forEach(function (q) { var r = document.querySelector('input[name="' + d + "-" + q + '"]:checked'); a[d][q] = r ? r.value : null; }); }); return a;
  }
  function update() {
    var manual = {}; ids.forEach(function (id) { var v = document.getElementById("man-" + id).value; if (v) manual[id] = v; });
    out.textContent = "";
    if (!Object.keys(manual).length) { var p0 = document.createElement("p"); p0.className = "hint"; p0.textContent = "No judgement of yours entered yet."; out.appendChild(p0); return; }
    var res = C.check({ answers: answers(), manual: manual }), shown = res.issues;
    if (!shown.some(function (i) { return i.severity !== "info"; })) { var ok = document.createElement("p"); ok.id = "cons-ok"; ok.textContent = "No contradiction between your judgements and the signalling answers" + (Object.keys(manual).length < 6 ? " (for the judgements you entered)." : "."); out.appendChild(ok); }
    shown.forEach(function (i) { var p = document.createElement("p"); p.className = "cons-" + i.severity; p.setAttribute("data-code", i.code); p.textContent = (i.severity === "error" ? "Problem: " : i.severity === "warn" ? "Check: " : "Note: ") + i.msg; out.appendChild(p); });
  }
  document.addEventListener("change", function (e) { if (e.target && e.target.type === "radio") update(); });
  var b = document.getElementById("btn-eval"); if (b) b.addEventListener("click", update);
  update();
})();
