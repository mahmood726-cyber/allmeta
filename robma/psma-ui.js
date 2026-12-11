/* robma/psma-ui.js - page wiring for the optional RoBMA-PSMA publication-bias ensemble (shared/robma-psma.js).
 * The default 4-model view is untouched; this panel runs only when the user selects the 36-model ensemble. */
(function (g) {
  "use strict";
  var state = { getData: null, last: null, job: 0 };
  function el(id) { return g.document.getElementById(id); }
  function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d == null ? 3 : d) : "—"; }
  function fmtBF(bf, logBf) { return g.RobmaFormat ? g.RobmaFormat.fmtBF(bf, logBf) : fmt(bf, 2); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]; }); }
  function word(bf) { return bf > 100 ? "extreme" : bf > 10 ? "strong" : bf > 3 ? "moderate" : bf > 1 ? "weak" : bf > 1 / 3 ? "weak, favours absence" : "favours absence"; }

  function clear(msg) {
    state.last = null; state.job++;          // cancels a computation in progress
    el("psma-headline").innerHTML = ""; el("psma-body").innerHTML = ""; el("ml-body").innerHTML = "";
    if (msg != null) el("psma-status").textContent = msg;
  }
  // Called by the page whenever the data change: a result for other data must never stay on screen.
  function invalidate() {
    clear(el("ens-mode").value === "psma" ? "Data changed: press Run to recompute the publication-bias ensemble." : "Select the RoBMA-PSMA ensemble to run it.");
  }

  function compute() {
    var E = g.AlmRoBMAPSMA;
    if (!E) { clear("Not analysed: the publication-bias engine did not load."); return null; }
    var d = state.getData && state.getData();
    if (!d || !d.ok) { clear("Not analysed: the study data above are not valid (see the message above)."); return null; }
    var scale = el("psma-scale").value === "logOR" ? "logOR" : "SMD", fs = scale === "logOR" ? Math.sqrt(3) / Math.PI : 1;
    // The bias models assume publication favours positive effects. For "negative" the effects are turned round (f < 0)
    // and dividing the estimates by f turns them back; SEs and posterior SDs use fs = |f|.
    var f = el("psma-dir").value === "negative" ? -fs : fs;
    var y = d.yi.map(function (v) { return v * f; }), s = d.sei.map(function (v) { return v * fs; });
    var t0 = Date.now(), st, job = ++state.job;
    try { st = E.psmaStart(y, s); } catch (e) { clear("Not analysed: " + e.message); return null; }
    function step() {
      if (job !== state.job) return;          // the data or the selection changed: abandon this computation
      var more;
      try { more = E.psmaStep(st); } catch (e) { clear("Not analysed: " + e.message); return; }
      if (more) { el("psma-status").textContent = "Computing model " + (st.next + 1) + " of 36…"; g.setTimeout(step, 0); return; }
      var r;
      try { r = E.psmaFinish(st); } catch (e) { clear("Not analysed: " + e.message); return; }
      render(r, y, s, f, scale, t0);
    }
    step();
    return null;
  }

  function render(r, y, s, f, scale, t0) {
    var E = g.AlmRoBMAPSMA;
    var ml = E.WEIGHT_FUNCTIONS.map(function (wf) { var m = E.stepML(y, s, wf); m.id = wf.id; m.label = wf.label; return m; });
    var fs = Math.abs(f), dir = f < 0 ? "negative" : "positive", sw = 0, swy = 0;
    y.forEach(function (v, i) { var w = 1 / (s[i] * s[i]); sw += w; swy += w * v; });
    var against = swy / sw < 0;             // y is already turned to the chosen direction
    var I = r.inclusion, unit = scale === "logOR" ? " (log OR)" : " (d)";
    el("psma-headline").innerHTML =
      (against ? "<span class='note' role='alert'><strong>Check the direction:</strong> the pooled effect points in the opposite direction to the publication bias being modelled (" + dir + " effects favoured). If " + (f < 0 ? "positive" : "negative") + " effects are the ones more likely to be published here, change the direction above; the bias results below do not test for that.</span><br>" : "") +
      "<span class='note'>Bias models assume publication favours " + dir + " effects.</span><br>" +
      "Effect: BF<sub>10</sub> = <strong>" + fmtBF(I.effect.bf, I.effect.logBf) + "</strong> (" + word(I.effect.bf) + ") · P(effect) = " + fmt(I.effect.post, 3) + "<br>" +
      "Heterogeneity: BF = <strong>" + fmtBF(I.hetero.bf, I.hetero.logBf) + "</strong> (" + word(I.hetero.bf) + ") · P(τ&gt;0) = " + fmt(I.hetero.post, 3) + "<br>" +
      "Publication bias: BF = <strong>" + fmtBF(I.bias.bf, I.bias.logBf) + "</strong> (" + word(I.bias.bf) + ") · P(bias) = " + fmt(I.bias.post, 3) + "<br>" +
      "<span class='stat'>Model-averaged effect" + unit + " = <strong>" + fmt(r.muMA / f, 4) + "</strong> (posterior SD " + fmt(r.muSD / fs, 4) + "); " +
      "conditional on an effect = " + fmt(r.muCond / f, 4) + " (SD " + fmt(r.muCondSD / fs, 4) + ")</span><br>" +
      "<span class='note'>Largest per-model quadrature error estimate " + r.maxErr.toExponential(1) + " on the log scale, so each inclusion log BF is within ±" + r.logBfErrBound.toExponential(1) + " if every per-model estimate holds. Posterior mean and SD are reported; credible intervals are not computed.</span>";
    el("psma-body").innerHTML = r.models.map(function (m) {
      return "<tr><td>" + (m.effect ? "present" : "absent") + "</td><td>" + (m.hetero ? "present" : "absent") + "</td><td>" + esc(m.biasLabel) +
        "</td><td>" + fmt(m.prior, 4) + "</td><td>" + fmt(m.postProb, 4) + "</td><td>" + fmt(m.logML, 4) + "</td><td>" + m.err.toExponential(1) + "</td></tr>";
    }).join("");
    el("ml-body").innerHTML = ml.map(function (m) {
      var head = "<tr><td>" + esc(m.label) + "</td><td>" + m.counts.join(" / ") + "</td>";
      if (m.refused) return head + "<td colspan='4'>Refused: " + esc(m.reason) + "</td></tr>";
      return head + "<td>" + fmt(m.mu / f, 4) + "</td><td>" + fmt(m.tau2 / (f * f), 4) + "</td><td>" + m.delta.map(function (v) { return fmt(v, 3); }).join(", ") + "</td><td>" + fmt(m.logLik, 4) + "</td></tr>";
    }).join("");
    el("psma-status").textContent = "Computed 36 models in " + ((Date.now() - t0) / 1000).toFixed(1) + " s.";
    state.last = {
      _schema: "robma-psma-v1", scale: scale, direction: dir, k: r.k, priors: r.priors,
      inclusion: { effect: I.effect, hetero: I.hetero, bias: I.bias },
      muMA: r.muMA / f, muSD: r.muSD / fs, muCond: r.muCond / f, muCondSD: r.muCondSD / fs, maxErr: r.maxErr, logBfErrBound: r.logBfErrBound,
      models: r.models.map(function (m) { return { effect: m.effect, hetero: m.hetero, bias: m.bias, prior: m.prior, postProb: m.postProb, logML: m.logML, err: m.err, muMean: m.muMean / f }; }),
      ml: ml
    };
    el("btn-psma").disabled = el("ens-mode").value !== "psma";
    return state.last;
  }

  function run() {
    clear("Computing model 1 of 36…");
    g.setTimeout(compute, 20);
  }

  function init(getData) {
    state.getData = getData;
    el("ens-mode").addEventListener("change", function () {
      var on = el("ens-mode").value === "psma";
      el("btn-psma").disabled = !on;
      if (on) run(); else clear("Select the RoBMA-PSMA ensemble to run it.");
    });
    el("btn-psma").addEventListener("click", run);
    el("psma-dir").addEventListener("change", function () { if (el("ens-mode").value === "psma") run(); else invalidate(); });
    el("psma-scale").addEventListener("change", function () { if (el("ens-mode").value === "psma") run(); else invalidate(); });
  }

  g.RobmaPSMAUI = { init: init, invalidate: invalidate, compute: compute };
  g.__almPSMAResult = function () { return state.last; };
})(typeof window !== "undefined" ? window : globalThis);
