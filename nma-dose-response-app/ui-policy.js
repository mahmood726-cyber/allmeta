(function(root) {
  function unavailableControls() { return {
    covariateColumns: "only one numeric covariate column is supported, with a single common slope",
    detectCovariatesButton: "only one numeric covariate column is supported, with a single common slope",
    exportAll: "batch export is not implemented; use the individual export buttons",
    exportArchive: "ZIP export is not implemented; use the individual export buttons",
    useKnappHartung: "Knapp-Hartung correction is not implemented for this dose-response model",
    showPredictionInterval: "the prediction interval display toggle is unavailable; existing intervals are unvalidated",
    runExactCI: "exact confidence intervals are not implemented for this dose-response model"
  }; }
  root.NmaUiPolicy = { unavailableControls };
})(globalThis);
