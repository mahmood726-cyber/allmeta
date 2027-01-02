# TruthCert-MA

Cross-platform JavaScript meta-analysis engine with TruthCert integrity certification.

The Code tab's Python export always runs DerSimonian–Laird (DL), using the page's selected HKSJ or z confidence-interval method. When the page uses another estimator (including the default REML), Python is explicitly labelled as a separate analysis; use the R export to reproduce the page's estimator.

CSV import of continuous, generic, hazard-ratio and proportion files reads decimal commas (`12,4`) when the file is separated by semicolons or tabs; in a comma-separated file a cell that is not a plain number stays blank and the row is reported as left out.

Binary CSV import reports excluded rows, including rows with both totals zero. It retains legacy numeric coercions such as `12.5` to `12` and `10abc` to `10`, with cell warnings; it is not strict numeric validation.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/Truthcert1/
