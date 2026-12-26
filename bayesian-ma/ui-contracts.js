/* Pure page-local presentation and transfer contracts. */
(function(root) {
  "use strict";
  function priorSlider(value) {
    const n=Number(value), log=Math.log10(n);
    return {value: Number.isFinite(log) ? Math.max(-2,Math.min(3,log)) : 0,
      text: n>0 && Number.isFinite(n) ? n.toFixed(2)+(log < -2 || log > 3 ? " (outside slider range)" : "") : "invalid prior"};
  }
  function analysisExport(state, analysis, build) {
    return Object.assign({_schema:"bayesian-ma-v1"}, state, {
      analysis: analysis ? JSON.parse(JSON.stringify(analysis)) : null,
      model: "Normal-normal posterior conditional on selected tau-squared; intervals are credible intervals on the supplied effect scale.",
      producedBy: build || null
    });
  }
  function revisionGuard() {
    let revision=0;
    return {invalidate: () => ++revision, current: ticket => ticket === revision};
  }
  function sharedInput(studies) {
    const measures=new Set(studies.map(s => s.measure).filter(m => typeof m === "string" && m.length));
    if (measures.size>1) throw new Error("Mixed effect measures: "+Array.from(measures).join(", "));
    if (studies.some(s => /[\r\n]/.test(String(s.label)))) throw new Error("Study labels cannot contain line breaks.");
    const text=studies.map(s => [root.MaStudies ? root.MaStudies.lineLabel(s.label) : s.label,s.est,s.se].join(", ")).join("\n");
    const parsed=root.BayesInput.parseStudies(text);
    if (parsed.warnings.length) throw new Error(parsed.warnings.join("; "));
    return text;
  }
  function gradeModel(strategy) { return strategy === "0" ? "fixed" : "random"; }
  root.BayesUI = {priorSlider, analysisExport, revisionGuard, sharedInput, gradeModel};
})(typeof window !== "undefined" ? window : globalThis);
