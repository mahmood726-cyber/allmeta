# Dose Response Pro

> **The browser page no longer fits curves.** It used the wrong model: it ignored each study's
> reference dose, so its relative risks could be wrong, even in direction. Use
> [Dose-Response MA](../dose-response-ma/) instead; it is checked against the R package dosresmeta.
> Earlier claims in this folder that the page matches R came from `dose-response-cli.py`, a
> separate Python program. They never tested the page.

## Installation
Use the dependency files in this directory (for example `requirements.txt`, `environment.yml`, `DESCRIPTION`, or equivalent project-specific files) to create a clean local environment before running analyses.
Document any package-version mismatch encountered during first run.

## Features

- The browser page reads and previews a data file. It does not fit curves.
- `dose-response-cli.py` is a separate command-line program.

---

## Directory Structure

```
dosehtml/
├── dose-response-pro.html              # Data check only
├── dose-response-pro-v18.3-fixed.html  # Old copy, switched off
├── dose-response-pro-v19.0.html        # Old copy, switched off
├── dose-response-cli.py                # Command-line tool
├── dose-response-worker.js             # Prototype worker module (not wired into active UI)
│
├── docs/                               # Documentation
│   ├── Getting_Started_Guide.md        # 👈 Start here!
│   ├── Computational_Complexity.md     # Performance analysis
│   ├── Version_Comparison.md           # v1.0 vs v18.1 comparison
│   ├── Complete_Documentation.md       # Full API reference
│   ├── GLS_Method_Documentation.md     # Methodology details
│   ├── Validation_Results_v18.1_Corrected.md
│   └── ... (more docs)
│
├── sample_data/                        # Teaching datasets (NEW)
│   ├── linear_trend_teaching.csv       # Perfect linear trend
│   ├── u_shaped_curve_teaching.csv     # Non-linear U-shape
│   ├── high_heterogeneity_teaching.csv # High I² example
│   ├── saturation_effect_teaching.csv  # Exponential plateau
│   └── edge_case_zero_cases.csv        # Handling zero events
│
├── tests/
│   ├── unit_tests.html                 # Independent math worksheet used during development
│   └── validate_dose_response_pro.R    # External dosresmeta comparator
│
└── archive/                            # Older versions (v2-v17)
```

---

## Documentation Guide

| For... | Read This |
|--------|-----------|
| **First-time users** | [Getting Started Guide](docs/Getting_Started_Guide.md) |
| **Methodology** | [GLS Method Documentation](docs/GLS_Method_Documentation.md) |
| **Performance** | [Computational Complexity](docs/Computational_Complexity.md) |
| **API Reference** | [Complete Documentation](docs/Complete_Documentation.md) |
| **Validation** | [Validation Results](docs/Validation_Results_v18.1_Corrected.md) |
| **Version History / Snapshot Notes** | [Version Comparison](docs/Version_Comparison.md) |

---

## Usage Examples

### Command-Line (Python)
```bash
# Basic analysis
python dose-response-cli.py --input data.csv --output results.json

# Fixed-effect analysis
python dose-response-cli.py --input data.csv --output results.json --tau2 0

# Batch processing
python dose-response-cli.py --batch batch.csv --output-dir results/

# Pretty print
python dose-response-cli.py --input data.csv --output - --pretty
```

### R Validation
```r
# In R console
source("tests/validate_dose_response_pro.R")
```

### Release Snapshot (New)
```powershell
pwsh -File .\scripts\freeze_release_snapshot.ps1 -Version 18.1.0 -ReleaseTag stable
```

This generates:
- `archive/release-snapshots/<snapshot-name>/` with captured release files
- `SHA256SUMS.txt` and `release_metadata.json`
- `archive/release-snapshots/<snapshot-name>.zip`

### CI Validation (New)

GitHub Actions workflow: `.github/workflows/ci.yml`

The workflow runs:
- Python compile checks
- `node --check dose-response-worker.js`
- CLI smoke test
- External `dosresmeta` validation
- Selenium suites (`test_dose_response_main.py`, `test_dose_response_app.py`, `test_v19_comprehensive.py`, `selenium_full_test.py`)

---

## Sample Data

Load the teaching datasets to learn:

| Dataset | Demonstrates |
|---------|--------------|
| `linear_trend_teaching.csv` | Clear linear dose-response |
| `u_shaped_curve_teaching.csv` | Non-linear U-shaped curve |
| `high_heterogeneity_teaching.csv` | High I², subgroup differences |
| `saturation_effect_teaching.csv` | Exponential saturation |
| `edge_case_zero_cases.csv` | Handling zero events |

---

## Version Information

| Property | Value |
|----------|-------|
| **Version** | 18.1 Ultimate |
| **Release Date** | 2025-01-15 |
| **File Size** | ~135 KB |
| **Dependencies** | None (standalone HTML) |
| **Browser Support** | Chrome, Firefox, Safari, Edge |

---

## Citation

If you use Dose Response Pro in your research:

```bibtex
@software{dose_response_pro,
  title = {Dose Response Pro v18.1: A Browser-Based Dose-Response Meta-Analysis Tool},
  author = {{M25 Evidence Synthesis Lab}},
  year = {2025},
  url = {https://github.com/your-repo/dose-response-pro},
  version = {18.1 Ultimate}
}
```

---

## Support

### Documentation
- Full documentation in `docs/`
- Teaching datasets in `sample_data/`
- Developer worksheet in `tests/unit_tests.html`

### Common Issues
| Issue | Solution |
|-------|----------|
| "Matrix is singular" | Check for collinear doses |
| "Need at least 2 studies" | Add more studies |
| "Zero cases in category" | Add 0.5 continuity correction |

---

## Future Enhancements

See [Improvement Roadmap v19.0](docs/Improvement_Roadmap_v19.md) for planned features including:
- Network meta-analysis
- Publication bias assessment
- Individual patient data (IPD) meta-analysis
- Advanced meta-regression
- Cloud-based collaboration

---

## License

MIT License - See LICENSE file for details.

---

## Changelog

### v18.1 Ultimate (2025-01-15)
- ✅ Fixed all peer review issues
- ✅ Added exploratory restricted cubic spline subgroup mode
- ✅ Added experimental exponential helper code
- ✅ True REML implementation
- ✅ Bootstrap helper prototype
- ✅ Bundled worker prototype
- ✅ CLI tool for batch processing
- ✅ Comprehensive documentation
- ✅ Teaching datasets
- ✅ Added external dosresmeta comparator artifacts

### Previous Versions
- See [Version Comparison](docs/Version_Comparison.md) for complete history

---

**M25 Evidence Synthesis Lab** | Version 18.1 Ultimate | 2025
