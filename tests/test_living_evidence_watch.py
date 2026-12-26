"""Tests for scripts/living_evidence_watch.py — diff logic + summary writer.

Doesn't hit live ClinicalTrials.gov / OpenAlex (those calls are CI-time).
Tests the pure-logic functions directly.
"""
from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "living_evidence_watch.py"

# Load the script as a module so we can call its functions directly.
spec = importlib.util.spec_from_file_location("living_evidence_watch", SCRIPT)
lew = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lew)


def test_diff_lists_finds_only_new():
    prev = [{"id": "A"}, {"id": "B"}, {"id": "C"}]
    curr = [{"id": "A"}, {"id": "C"}, {"id": "D"}, {"id": "E"}]
    new = lew.diff_lists(prev, curr)
    assert sorted(x["id"] for x in new) == ["D", "E"]


def test_diff_lists_empty_prev_returns_all():
    new = lew.diff_lists([], [{"id": "X"}, {"id": "Y"}])
    assert sorted(x["id"] for x in new) == ["X", "Y"]


def test_diff_lists_empty_curr_returns_nothing():
    new = lew.diff_lists([{"id": "X"}], [])
    assert new == []


def test_write_summary_emits_well_formed_markdown(tmp_path: Path):
    out = tmp_path / "summary.md"
    trials = [
        {"id": "NCT01234567", "title": "Sample trial", "status": "Recruiting",
         "url": "https://clinicaltrials.gov/study/NCT01234567"},
    ]
    pubs = [
        {"id": "https://openalex.org/W1234", "doi": "10.1000/example", "date": "2026-05-20",
         "title": "Sample publication", "url": "https://openalex.org/W1234"},
    ]
    lew.write_summary(out, trials, pubs, "Test topic")
    text = out.read_text(encoding="utf-8")
    assert "new: 2" in text
    assert "new-trials: 1" in text
    assert "new-pubs: 1" in text
    assert "NCT01234567" in text
    assert "Sample trial" in text
    assert "Sample publication" in text
    # The workflow checks `grep -qE '^new\s*:\s*[1-9]'` — make sure the
    # canonical line is present.
    assert any(line.startswith("new:") for line in text.splitlines())


def test_write_summary_with_no_diffs(tmp_path: Path):
    out = tmp_path / "summary.md"
    lew.write_summary(out, [], [], "Empty topic")
    text = out.read_text(encoding="utf-8")
    assert "new: 0" in text


def test_workflow_yaml_present_and_well_formed():
    yml = ROOT / ".github" / "workflows" / "living-evidence.yml"
    assert yml.is_file()
    text = yml.read_text(encoding="utf-8")
    # Critical structural elements.
    assert "name: living-evidence" in text
    assert "schedule" in text and "cron:" in text
    assert "living_evidence_watch.py" in text
    assert "gh issue create" in text
    # Permissions
    assert "issues: write" in text
    assert "contents: write" in text


# bt5: every run logged "OpenAlex fetch failed: HTTP Error 400" and ended "new: 0" with a green tick, so no
# publication was ever recorded; the issue step was skipped every time (hashFiles cannot see /tmp).
def _watch(monkeypatch, tmp_path, trials, pubs):
    monkeypatch.setattr(lew, "ROOT", tmp_path)
    topic = tmp_path / "evidenceos" / "topics" / "t.json"
    topic.parent.mkdir(parents=True, exist_ok=True)
    topic.write_text(json.dumps({"name": "T", "ctgov_terms": "x", "openalex_query": "x"}), encoding="utf-8")

    def fake(url, timeout=30):
        got = trials if "clinicaltrials" in url else pubs
        if got is None:
            raise lew.urllib.request.HTTPError(url, 400, "Bad Request", {}, None)
        return {"studies": [{"protocolSection": {"identificationModule": {"nctId": i}}} for i in got],
                "results": [{"id": i} for i in got]}
    monkeypatch.setattr(lew, "_fetch_json", fake)
    monkeypatch.setattr(sys, "argv", ["w", "--topic", "t", "--state-dir", "s", "--out-summary", str(tmp_path / "o.md")])
    monkeypatch.setattr(sys, "stdout", type("S", (), {"write": lambda s, t: len(t), "flush": lambda s: None})())
    code = lew.main()
    state = tmp_path / "s" / "t.json"
    return code, (tmp_path / "o.md").read_text(encoding="utf-8"), json.loads(state.read_text(encoding="utf-8")) if state.is_file() else None


def test_a_failed_source_is_not_reported_as_no_news(monkeypatch, tmp_path):
    assert _watch(monkeypatch, tmp_path, ["N1"], ["W1"])[0] == 0
    code, text, state = _watch(monkeypatch, tmp_path, ["N1", "N2"], None)
    assert code == 1 and "failed: OpenAlex" in text and "new-trials: 1" in text
    assert [p["id"] for p in state["pubs"]] == ["W1"]          # the earlier snapshot is kept
    code, text, _ = _watch(monkeypatch, tmp_path, ["N1", "N2"], ["W1", "W2"])
    assert code == 0 and "new: 1\n" in text                     # W2 only, not every publication again


def test_items_that_leave_and_come_back_are_not_new_again(monkeypatch, tmp_path):
    _watch(monkeypatch, tmp_path, ["N1"], ["W1", "W2"])
    _watch(monkeypatch, tmp_path, ["N1"], ["W2", "W3"])
    assert "new: 0" in _watch(monkeypatch, tmp_path, ["N1"], ["W1", "W2", "W3"])[1]


def test_openalex_query_asks_for_existing_fields(monkeypatch):
    urls = []
    monkeypatch.setattr(lew, "_fetch_json", lambda url, timeout=30: urls.append(url) or {"results": [
        {"id": "W1", "primary_location": {"source": {"display_name": "Lancet"}}}]})
    assert lew.fetch_openalex("x", 2022)[0]["venue"] == "Lancet"
    assert "host_venue" not in urls[0]                          # removed from the OpenAlex API: HTTP 400


def test_the_issue_step_is_not_behind_hashfiles_outside_the_workspace():
    text = (ROOT / ".github" / "workflows" / "living-evidence.yml").read_text(encoding="utf-8")
    assert "if: hashFiles('/tmp" not in text


# One dead source must not silence the other: the script exits 1, and GitHub skips every later step after a
# failure unless the step has its own condition, so the new trials were neither shown, committed nor reported.
def _steps():
    yaml = pytest.importorskip("yaml")
    text = (ROOT / ".github" / "workflows" / "living-evidence.yml").read_text(encoding="utf-8")
    return {s.get("name"): s for s in yaml.safe_load(text)["jobs"]["watch"]["steps"]}


def test_after_a_failed_source_the_other_source_is_still_committed_and_reported():
    steps = _steps()
    assert "!cancelled()" in steps["Commit updated state if changed"].get("if", "")
    cond = steps["Open issue if new signals"].get("if", "")
    # not when the commit failed: the same items would be new again, and get an issue again, every day
    assert "!cancelled()" in cond and "steps.commit.outcome == 'success'" in cond
    assert steps["Commit updated state if changed"].get("id") == "commit"


def test_the_summary_is_printed_and_the_step_still_fails_when_a_source_failed(tmp_path):
    out = tmp_path / "watch-summary.md"
    fake = tmp_path / "python"
    fake.write_text(f"#!/bin/sh\necho 'failed: OpenAlex' > '{out}'\nexit 1\n", encoding="utf-8")
    fake.chmod(0o755)
    run = _steps()["Run living-evidence watch"]["run"].replace("/tmp/watch-summary.md", str(out))
    r = subprocess.run(["bash", "-e", "-c", run], capture_output=True, text=True,
                       env={"PATH": f"{tmp_path}:/usr/bin:/bin", "TOPIC": "t"})
    assert r.returncode == 1 and "failed: OpenAlex" in r.stdout


def test_titles_from_the_two_services_cannot_mention_people_or_add_lines(tmp_path):
    item = {"id": "W1", "url": "https://openalex.org/W1", "title": "A trial\n\n# Heading @octocat"}
    lew.write_summary(tmp_path / "o.md", [dict(item)], [dict(item)], "T")
    text = (tmp_path / "o.md").read_text(encoding="utf-8")
    assert "@octocat" not in text and "\n# Heading" not in text and text.count("A trial # Heading") == 2
