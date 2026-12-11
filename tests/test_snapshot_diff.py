"""Tests for shared/snapshot-diff.js — semantic diff of analysis exports."""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
MODULE = ROOT / "shared" / "snapshot-diff.js"

NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")


def _run_node(script: str):
    result = subprocess.run(
        [NODE, "-e", script],
        capture_output=True, encoding="utf-8", errors="replace",
        timeout=20, check=False, cwd=str(ROOT),
    )
    if result.returncode != 0:
        raise AssertionError(
            f"node exited {result.returncode}\nSTDOUT:\n{result.stdout}\nSTDERR:\n{result.stderr}"
        )
    lines = [ln for ln in result.stdout.strip().splitlines() if ln.strip()]
    assert lines, f"node printed nothing.\nSTDERR:\n{result.stderr}"
    return json.loads(lines[-1])


def test_identical_objects_have_empty_diff():
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const a = {{ x: 1, y: [2, 3], z: "hello", studies: [{{label: "A", est: 0.1, se: 0.05}}] }};
        const d = D.diffJson(a, a);
        console.log(JSON.stringify({{
          provenance: d.provenance.length,
          fields: d.fields.length,
          studies: d.studies.length,
        }}));
    """)
    assert out == {"provenance": 0, "fields": 0, "studies": 0}


def test_numeric_field_change_reports_abs_and_relPct():
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const a = {{ effect: -0.34, tau2: 0.05 }};
        const b = {{ effect: -0.30, tau2: 0.05 }};
        const d = D.diffJson(a, b);
        const e = d.fields.find(c => c.path === 'effect');
        console.log(JSON.stringify({{
          kind: e.kind, before: e.before, after: e.after,
          abs: e.abs, relPct: Math.round(e.relPct * 100) / 100,
        }}));
    """)
    assert out["kind"] == "numeric"
    assert out["before"] == -0.34
    assert out["after"] == -0.30
    assert abs(out["abs"] - 0.04) < 1e-10
    # relPct = (0.04 / 0.34) * 100 ≈ 11.76%
    assert abs(out["relPct"] - 11.76) < 0.5


def test_timestamp_fields_reported_separately():
    """Timestamps change on every run — they should be flagged as 'timestamp'
    not 'numeric' or 'changed', so reviewers can ignore them."""
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const a = {{ _signedAt: "2026-05-25T00:00:00Z", effect: 0.5 }};
        const b = {{ _signedAt: "2026-05-25T01:00:00Z", effect: 0.5 }};
        const d = D.diffJson(a, b);
        const tsField = d.fields.find(c => c.kind === 'timestamp');
        console.log(JSON.stringify({{
          tsKind: tsField ? tsField.kind : null,
          totalFields: d.fields.length,
        }}));
    """)
    assert out["tsKind"] == "timestamp"
    assert out["totalFields"] == 1   # only the timestamp; effect unchanged


def test_provenance_fields_surfaced_separately_from_results():
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const a = {{ producedBy: {{ sha: "aaa111", version: "v1" }}, effect: 0.5 }};
        const b = {{ producedBy: {{ sha: "bbb222", version: "v2" }}, effect: 0.6 }};
        const d = D.diffJson(a, b);
        console.log(JSON.stringify({{
          provenanceCount: d.provenance.length,
          fieldsCount: d.fields.length,
          provPaths: d.provenance.map(p => p.path).sort(),
        }}));
    """)
    assert out["provenanceCount"] == 2  # sha and version both changed
    assert out["fieldsCount"] == 1  # effect
    assert out["provPaths"] == ["producedBy.sha", "producedBy.version"]


def test_study_added_detected_by_label():
    """Adding a new study should appear as 'added', not as the whole array
    being different. Study identity is by label, not index."""
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const a = {{ studies: [{{label: "A", est: 0.1, se: 0.05}}] }};
        const b = {{ studies: [
          {{label: "A", est: 0.1, se: 0.05}},
          {{label: "B", est: 0.2, se: 0.08}}
        ] }};
        const d = D.diffJson(a, b);
        console.log(JSON.stringify({{
          studiesEntries: d.studies.length,
          added: d.studies[0].studies.added.map(s => s.label),
          removed: d.studies[0].studies.removed.length,
          changed: d.studies[0].studies.changed.length,
        }}));
    """)
    assert out["studiesEntries"] == 1
    assert out["added"] == ["B"]
    assert out["removed"] == 0
    assert out["changed"] == 0


def test_study_reorder_is_not_a_change():
    """If the user re-orders the same studies, the diff should be empty
    (study identity is by label, not array index)."""
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const a = {{ studies: [
          {{label: "A", est: 0.1, se: 0.05}},
          {{label: "B", est: 0.2, se: 0.08}},
        ] }};
        const b = {{ studies: [
          {{label: "B", est: 0.2, se: 0.08}},
          {{label: "A", est: 0.1, se: 0.05}},
        ] }};
        const d = D.diffJson(a, b);
        console.log(JSON.stringify({{
          studies: d.studies.length,
          fields: d.fields.length,
          provenance: d.provenance.length,
        }}));
    """)
    assert out["studies"] == 0
    assert out["fields"] == 0
    assert out["provenance"] == 0


def test_study_field_change_detected():
    """Changing one study's est should be flagged as a per-study change."""
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const a = {{ studies: [{{label: "A", est: 0.1, se: 0.05}}] }};
        const b = {{ studies: [{{label: "A", est: 0.2, se: 0.05}}] }};
        const d = D.diffJson(a, b);
        const c = d.studies[0].studies.changed[0];
        console.log(JSON.stringify({{
          key: c.key,
          changedPaths: c.changes.map(x => x.path),
        }}));
    """)
    assert out["key"] == "A"
    # At least one change with a path ending in .est
    assert any(p.endswith(".est") for p in out["changedPaths"]), \
        f"expected an .est change, got {out['changedPaths']}"


def test_summary_counts_match_diff_contents():
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const a = {{
          producedBy: {{ sha: "aaa" }},
          effect: 0.5, tau2: 0.05,
          studies: [{{label: "A", est: 0.1}}, {{label: "B", est: 0.2}}]
        }};
        const b = {{
          producedBy: {{ sha: "bbb" }},
          effect: 0.4, tau2: 0.05,
          studies: [{{label: "A", est: 0.15}}, {{label: "C", est: 0.3}}]
        }};
        const d = D.diffJson(a, b);
        console.log(JSON.stringify(d.summary));
    """)
    assert out["provenance"] == 1
    assert out["fields"] == 1   # effect changed; tau2 unchanged
    assert out["studiesAdded"] == 1   # C
    assert out["studiesRemoved"] == 1  # B
    assert out["studiesChanged"] == 1  # A.est shifted


def test_renderHtml_produces_string_with_color_classes():
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const a = {{ effect: 0.5 }};
        const b = {{ effect: 0.6 }};
        const html = D.renderHtml(D.diffJson(a, b));
        console.log(JSON.stringify({{
          hasTable: html.includes('<table'),
          hasNumeric: html.includes('d-numeric'),
          hasBefore: html.includes('0.5'),
          hasAfter: html.includes('0.6'),
        }}));
    """)
    assert out["hasTable"] is True
    assert out["hasNumeric"] is True
    assert out["hasBefore"] is True
    assert out["hasAfter"] is True


def test_renderHtml_empty_diff_returns_friendly_message():
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const html = D.renderHtml(D.diffJson({{x:1}}, {{x:1}}));
        console.log(JSON.stringify({{ html }}));
    """)
    assert "No semantic differences" in out["html"]


def test_relDelta_handles_zero_denominator():
    """If both values are near zero, denominator is clamped to 1e-12 so we
    don't get inf% deltas that scream visual noise."""
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const d = D._relDelta(0, 1e-10);
        console.log(JSON.stringify({{
          abs: d.abs, relPct: d.relPct,
          finite: Number.isFinite(d.relPct),
        }}));
    """)
    assert out["finite"] is True
    assert abs(out["abs"] - 1e-10) < 1e-15


def test_duplicate_study_labels_do_not_hide_changes():
    """Two studies may share a label (e.g. two cohorts "Smith 2020"). Keyed by label alone, the second
    overwrote the first, so a change to the first, or the removal of one, was reported as "no
    semantic changes". Duplicates are now matched by occurrence and named in a warning."""
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const a = {{ studies: [{{label: "Smith 2020", est: -0.3, se: 0.1}}, {{label: "Smith 2020", est: -0.5, se: 0.2}}, {{label: "Lee", est: 0.1, se: 0.1}}] }};
        const b = {{ studies: [{{label: "Smith 2020", est: -0.9, se: 0.1}}, {{label: "Smith 2020", est: -0.5, se: 0.2}}, {{label: "Lee", est: 0.1, se: 0.1}}] }};
        const c = {{ studies: [{{label: "Smith 2020", est: -0.5, se: 0.2}}, {{label: "Lee", est: 0.1, se: 0.1}}] }};
        const ab = D.diffJson(a, b), ac = D.diffJson(a, c);
        console.log(JSON.stringify({{
          ab: ab.summary, ac: ac.summary,
          abChanged: ab.studies[0] ? ab.studies[0].studies.changed.map(x => x.key) : [],
          html: D.renderHtml(ab),
        }}));
    """)
    assert out["ab"]["studiesChanged"] == 1
    assert out["abChanged"] == ["Smith 2020"]
    assert out["ac"]["studiesRemoved"] + out["ac"]["studiesChanged"] >= 1
    assert out["ab"]["duplicateLabels"] == ["Smith 2020"]
    assert "Smith 2020" in out["html"] and "share a label" in out["html"]


def test_unique_labels_report_no_duplicates():
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const a = {{ studies: [{{label: "A", est: 0.1, se: 0.05}}, {{label: "B", est: 0.2, se: 0.05}}] }};
        console.log(JSON.stringify(D.diffJson(a, a).summary));
    """)
    assert out["duplicateLabels"] == []


def test_duplicate_labels_pair_unchanged_studies_first():
    """Removing the FIRST of two same-label studies, or swapping them, must not be shown as a
    change to a study whose data did not change. Identical studies are paired before the rest
    are paired by order."""
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const s1 = {{label: "Smith 2020", est: -0.3, se: 0.1}}, s2 = {{label: "Smith 2020", est: -0.5, se: 0.2}};
        const lee = {{label: "Lee", est: 0.1, se: 0.1}};
        const ac = D.diffJson({{ studies: [s1, s2, lee] }}, {{ studies: [s2, lee] }});
        const sw = D.diffJson({{ studies: [s1, s2, lee] }}, {{ studies: [s2, s1, lee] }});
        const ins = D.diffJson({{ studies: [s1, lee] }}, {{ studies: [s2, s1, lee] }});
        const st = d => d.studies[0] ? d.studies[0].studies : {{ added: [], removed: [], changed: [] }};
        console.log(JSON.stringify({{
          ac: ac.summary, acRemoved: st(ac).removed.map(x => x.est),
          sw: sw.summary, ins: ins.summary, insAdded: st(ins).added.map(x => x.est),
        }}));
    """)
    assert out["ac"]["studiesRemoved"] == 1 and out["ac"]["studiesChanged"] == 0
    assert out["acRemoved"] == [-0.3]
    assert out["sw"]["studiesChanged"] == 0 and out["sw"]["studiesAdded"] == 0 and out["sw"]["studiesRemoved"] == 0
    assert out["ins"]["studiesAdded"] == 1 and out["ins"]["studiesChanged"] == 0
    assert out["insAdded"] == [-0.5]


def test_labels_named_like_object_properties_are_counted():
    out = _run_node(f"""
        const D = require({json.dumps(str(MODULE))});
        const a = {{ studies: [{{label: "constructor", est: 0.1, se: 0.1}}, {{label: "constructor", est: 0.2, se: 0.1}}] }};
        const b = {{ studies: [{{label: "constructor", est: 0.1, se: 0.1}}, {{label: "constructor", est: 0.3, se: 0.1}}] }};
        const d = D.diffJson(a, b);
        console.log(JSON.stringify({{ s: d.summary, keys: d.studies[0].studies.changed.map(x => x.key) }}));
    """)
    assert out["s"]["duplicateLabels"] == ["constructor"]
    assert out["s"]["studiesChanged"] == 1
    assert out["keys"] == ["constructor #2"]
