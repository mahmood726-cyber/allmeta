"""Licence exceptions are declared everywhere a reader looks for the licence.

allmeta is MIT except files that carry a non-MIT SPDX header, such as shared/km-guyot-v1.js
(GPL-2.0-only, a translation of R IPDfromKM, the KM reconstructor's default method; owner
decision 14 Dec 2026). Every such file must be named in NOTICE, and the root README, the LICENSE
file and CITATION.cff must point to the exception instead of saying "MIT" alone.
"""
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKIP_DIRS = ("node_modules/", "r-shiny/", "shared/vendor/")


def _non_mit_spdx_files():
    out = subprocess.run(["git", "ls-files", "-z", "*.js", "*.mjs", "*.cjs", "*.html", "*.css"],
                         cwd=ROOT, capture_output=True, text=True, check=True).stdout.split("\0")
    found = {}
    for rel in out:
        if not rel or rel.startswith(SKIP_DIRS) or not (ROOT / rel).is_file():
            continue
        head = (ROOT / rel).read_text(encoding="utf-8", errors="replace")[:600]
        # Either an SPDX header or the prose form used by shared/rve-eigen.js
        # ("Licence of this file: GPL-3.0, ...") declares a file's licence.
        m = (re.search(r"SPDX-License-Identifier:\s*([A-Za-z0-9.+\-]+)", head)
             or re.search(r"Licen[cs]e of this file:\s*([A-Za-z0-9.+\-]*[A-Za-z0-9+])", head))
        if m and m.group(1) != "MIT":
            found[rel] = m.group(1)
    return found


def test_km_guyot_port_is_the_known_gpl_file():
    found = _non_mit_spdx_files()
    assert found.get("shared/km-guyot-v1.js") == "GPL-2.0-only"


def test_rve_eigen_webr_binaries_are_a_known_gpl3_file():
    # shared/rve-eigen.js inlines webR's libRblas/libRlapack builds (GPL-3.0 as webR distributes
    # them; see shared/numerics/LICENSES-rve-eigen.md) and is loaded by rve-meta.
    assert _non_mit_spdx_files().get("shared/rve-eigen.js") == "GPL-3.0"


def test_readme_does_not_claim_every_other_file_is_mit():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    section = re.search(r"^## Licen[cs]e\n(.*?)(?=^## |\Z)", readme, re.M | re.S).group(1)
    flat = " ".join(section.split())
    assert "Every other file is MIT" not in flat
    for rel in _non_mit_spdx_files():
        assert rel in section, f"README licence section does not name {rel}"
    # Vendored third-party libraries (pdf.js and SheetJS are Apache-2.0) keep their own licences.
    assert "shared/vendor" in section
    # The webR/shinylive runtime under r-shiny/ ships R and CRAN packages under their own
    # licences (e.g. MASS is GPL-2 | GPL-3); the scanner skips that tree, so name it.
    assert "r-shiny/shinylive" in section


def test_notice_names_the_bundled_webr_runtime():
    assert "r-shiny/shinylive" in (ROOT / "NOTICE").read_text(encoding="utf-8")


def test_every_non_mit_file_is_named_in_notice_with_its_licence():
    notice = (ROOT / "NOTICE").read_text(encoding="utf-8")
    for rel, spdx in _non_mit_spdx_files().items():
        assert rel in notice, f"{rel} ({spdx}) is not listed in NOTICE"
        assert spdx in notice, f"NOTICE does not name {spdx} for {rel}"
    assert (ROOT / "shared" / "LICENSE-GPL-2.0-km-guyot").read_text(encoding="utf-8").lstrip().startswith(
        "GNU GENERAL PUBLIC LICENSE")


def test_readme_licence_section_names_the_exception():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    m = re.search(r"^## Licen[cs]e\n(.*?)(?=^## |\Z)", readme, re.M | re.S)
    assert m, "README.md has no '## Licence' section"
    section = m.group(1)
    for needle in ("MIT", "GPL-2.0-only", "shared/km-guyot-v1.js", "NOTICE", "IPDfromKM", "km-reconstructor"):
        assert needle in section, f"README licence section does not mention {needle}"


def test_licence_file_points_to_notice():
    text = (ROOT / "LICENSE").read_text(encoding="utf-8")
    assert "NOTICE" in text and "shared/km-guyot-v1.js" in text and "GPL-2.0-only" in text
    assert "shared/rve-eigen.js" in text and "GPL-3.0" in text


def test_citation_cff_lists_both_licences():
    cff = (ROOT / "CITATION.cff").read_text(encoding="utf-8")
    m = re.search(r"^license:\s*\n((?:\s+-\s+\S+\n)+)", cff, re.M)
    assert m, "CITATION.cff license: must be a list naming every licence in the repository"
    listed = re.findall(r"-\s+(\S+)", m.group(1))
    assert listed == ["MIT", "GPL-2.0-only", "GPL-3.0"], listed
