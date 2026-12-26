"""Licence exceptions are declared everywhere a reader looks for the licence.

allmeta is MIT except files that carry a non-MIT SPDX header, such as shared/km-guyot-v1.js
(GPL-2.0-only, a translation of R IPDfromKM, the KM reconstructor's default method; owner
decision 14 Dec 2026). Every such file must be named in NOTICE, and the root README, the LICENSE
file and CITATION.cff must point to the exception instead of saying "MIT" alone.

A file whose own text says it is a port of an R package must carry such a header
(test_files_that_say_they_port_an_r_package_declare_a_licence).
"""
import posixpath
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKIP_DIRS = ("node_modules/", "r-shiny/", "shared/vendor/")
# A file that combines GPL-2-only with GPL-3 code: no single licence fits until one part is replaced.
UNRESOLVED = "LicenseRef-allmeta-unresolved"


def _non_mit_spdx_files():
    out = subprocess.run(["git", "ls-files", "-z", "*.js", "*.mjs", "*.cjs", "*.html", "*.css", "*.R"],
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


def test_no_page_combines_gpl2_only_with_gpl3():
    # The two licences cannot both be met by one program, and a page with its scripts is one program.
    found = _non_mit_spdx_files()
    assert found["shared/rve.js"] == "GPL-2.0-only"  # rve-meta: its eigen kernel was webR's GPL-3 build
    pages = subprocess.run(["git", "ls-files", "-z", "*.html"], cwd=ROOT, capture_output=True, text=True,
                           check=True).stdout.split("\0")
    for page in pages:
        if not page or page.startswith(SKIP_DIRS):
            continue
        html = (ROOT / page).read_text(encoding="utf-8", errors="replace")
        parts = [page] + [posixpath.normpath(posixpath.join(posixpath.dirname(page), src))
                          for src in re.findall(r'<script[^>]*\ssrc="([^"?#]+)', html)]
        used = {p: found[p] for p in parts if p in found}
        gpl2 = [p for p, spdx in used.items() if spdx == "GPL-2.0-only"]
        gpl3 = [p for p, spdx in used.items() if spdx.startswith("GPL-3")]
        assert not (gpl2 and gpl3), f"{page} loads {gpl2} (GPL-2 only) with {gpl3} (GPL-3)"


def test_readme_does_not_claim_every_other_file_is_mit():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    section = re.search(r"^## Licen[cs]e\n(.*?)(?=^## |\Z)", readme, re.M | re.S).group(1)
    flat = " ".join(section.split())
    assert "Every other file is MIT" not in flat
    # The two files that need their own explanation are named; the ports of R packages are listed in
    # NOTICE, and the README gives their number and points there.
    for rel in ("shared/km-guyot-v1.js", "shared/rve-eigen.js"):
        assert rel in section, f"README licence section does not name {rel}"
    n = len(_non_mit_spdx_files()) - 1  # all but rve-eigen.js, which is compiled code
    assert re.search(rf"\b{n} files contain code ported from GPL-licensed R packages", flat), n
    assert "LICENSES/" in section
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


def test_readme_licence_badge_discloses_exceptions():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    badge = re.search(r"\[!\[(License:[^\]]+)\]\(([^)]+)\)\]\(#licence\)", readme)
    assert badge, "README licence badge must link to the licence section"
    # Both the alt text and rendered badge must allow for all third-party licences.
    for text in badge.groups():
        assert "exceptions" in text.lower(), text


def test_licence_file_points_to_notice():
    text = (ROOT / "LICENSE").read_text(encoding="utf-8")
    assert "NOTICE" in text and "shared/km-guyot-v1.js" in text and "GPL-2.0-only" in text
    assert "shared/rve-eigen.js" in text and "BSD" in text


def test_citation_cff_lists_both_licences():
    cff = (ROOT / "CITATION.cff").read_text(encoding="utf-8")
    m = re.search(r"^license:\s*\n((?:\s+-\s+\S+\n)+)", cff, re.M)
    assert m, "CITATION.cff license: must be a list naming every licence in the repository"
    listed = re.findall(r"-\s+(\S+)", m.group(1))
    assert listed == ["MIT", "GPL-2.0-only", "GPL-2.0-or-later", "GPL-3.0-only", "GPL-3.0-or-later",
                      "BSD-3-Clause"], listed
    declared = set(_non_mit_spdx_files().values()) - {UNRESOLVED}
    assert declared <= set(listed), declared - set(listed)


# Third-party material that the SPDX scanner skips or cannot see (binary archives, fonts,
# datasets). Each location must be named in the README licence section and in NOTICE.
THIRD_PARTY_DIRS = ("shared/vendor/", "hub/shared/vendor/", "rct-extractor/vendor/", "shared/fonts/",
                    "r-shiny/shinylive/", "benchmark/data/", "screen/validate/")


def test_third_party_locations_exist_and_are_named():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    section = re.search(r"^## Licen[cs]e\n(.*?)(?=^## |\Z)", readme, re.M | re.S).group(1)
    notice = (ROOT / "NOTICE").read_text(encoding="utf-8")
    for d in THIRD_PARTY_DIRS:
        assert (ROOT / d).is_dir(), d
        assert d in section, f"README licence section does not name {d}"
        assert d in notice, f"NOTICE does not name {d}"
    assert "Everything else is MIT" not in " ".join(section.split())


def _notice_blocks():
    """NOTICE 'File: X ... Licence: Y' blocks -> {file: licence text of that block}."""
    text = (ROOT / "NOTICE").read_text(encoding="utf-8")
    out = {}
    for block in re.split(r"^-{20,}\s*$", text, flags=re.M):
        f = re.search(r"^File:\s+(\S+)", block, re.M)
        lic = re.search(r"^Licen[cs]e:\s+(.+)", block, re.M)
        if f and lic:
            out[f.group(1)] = lic.group(1)
    return out


def test_notice_pairs_each_non_mit_file_with_its_own_licence():
    blocks = _notice_blocks()
    names = {"GPL-2.0-only": "version 2", "GPL-2.0-or-later": "version 2 or any later",
             "GPL-3.0-only": "version 3", "GPL-3.0-or-later": "version 3 or any later",
             UNRESOLVED: "no single licence"}
    for rel, spdx in _non_mit_spdx_files().items():
        assert rel in blocks, f"NOTICE has no File: block for {rel}"
        assert re.search(r"\(" + re.escape(spdx) + r"\)", blocks[rel]) and names.get(spdx, spdx) in blocks[rel], \
            f"NOTICE gives {rel} the licence {blocks[rel]!r}, not {spdx}"


def test_gpl_texts_are_in_the_repository():
    for v in ("2", "3"):
        text = (ROOT / "LICENSES" / f"GPL-{v}.0.txt").read_text(encoding="utf-8")
        assert text.lstrip().startswith("GNU GENERAL PUBLIC LICENSE")
        assert re.search(rf"Version {v}, ", text[:200])


R_PACKAGES = ("pimeta|gmeta|metasens|metafor|meta|netmeta|dosresmeta|mixmeta|mvmeta|robumeta|EValue|nmathresh|dampack|"
              "IPDfromKM|estmeansd|metamedian|puniform|RBesT|gsDesign|rpact|PublicationBias|mada|clubSandwich")
PORT_CLAIM = re.compile(
    r"(?:\bports?(?: the algorithms)? of(?: the)?(?: R)?(?: packages?)?|\bported from|\bTransliterated from)\s+"
    rf"(?:deparse\()?`?(?:{R_PACKAGES})(?::{{2,3}}|\b(?!-))", re.I)
# Files that only mention somebody else's port, checked by hand on 26 Dec 2026.
MENTIONS_ONLY = {
    "HTA/src/engine/frontierMeta.js",       # calls shared/copas-core.js
    "copas/index.html",                     # calls shared/copas-core.js
    "km-reconstructor/index.html",          # describes shared/km-guyot-v1.js
    "dose-response-ma/index.html",          # describes shared/dose-response.js
    "hub/projects.js",                      # catalogue text about mapriors
    "pubbias-tests/fsn-ui.js",              # calls pubbias-tests/fsn.js
}


def test_files_that_say_they_port_an_r_package_declare_a_licence():
    out = subprocess.run(["git", "ls-files", "-z", "*.js", "*.html"], cwd=ROOT, capture_output=True, text=True,
                         check=True).stdout.split("\0")
    declared, missing = _non_mit_spdx_files(), []
    for rel in out:
        if not rel or rel.startswith(SKIP_DIRS) or "/tests/" in rel or rel in MENTIONS_ONLY:
            continue
        text = (ROOT / rel).read_text(encoding="utf-8", errors="replace")
        # join comment lines, so that a claim broken over two lines is still read
        flat = re.sub(r"\s*\n\s*(?:\*|//)?\s*", " ", text)
        m = PORT_CLAIM.search(flat)
        if m and rel not in declared:
            missing.append((rel, flat[max(0, m.start() - 30):m.end() + 40]))
    assert not missing, missing
