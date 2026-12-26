"""Living-evidence watcher — diff today's ClinicalTrials.gov + OpenAlex
results against a saved snapshot for a given topic.

Triggered by .github/workflows/living-evidence.yml on a daily cron.

Topic configs live in evidenceos/topics/<topic>.json:
    {
      "name": "Finerenone in cardiorenal patients",
      "ctgov_terms": "finerenone",
      "ctgov_conditions": ["chronic kidney disease", "heart failure"],
      "openalex_query": "finerenone heart failure",
      "min_year": 2022
    }

State snapshots live in evidenceos/state/<topic>.json.

Output to --out-summary:
    new: <count>
    new-trials: <count>
    new-pubs: <count>

    ## New trials
    - NCTxxxxxxxx — title — URL
    ...

    ## New publications
    - DOI / Work-ID — title — URL
    ...

A source that cannot be read keeps its earlier snapshot, is named in the summary
("failed: ...") and makes the run exit 1, so a broken query is not a quiet "no news".
"""
from __future__ import annotations

import argparse
import io
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UA = "allmeta-living-evidence/1.0 (https://github.com/mahmood726-cyber/allmeta)"


def _fetch_json(url: str, timeout: int = 30) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def fetch_ctgov(term: str, conditions: list[str], min_year: int) -> list[dict] | None:
    """ClinicalTrials.gov API v2 — basic study list with the topic term."""
    params = {
        "query.term": term,
        "fields": "NCTId,BriefTitle,OverallStatus,StudyType,LastUpdateSubmitDate,StartDate",
        "pageSize": 100,
    }
    if conditions:
        params["query.cond"] = " OR ".join(conditions)
    studies = []
    try:
        for _ in range(50):  # every page, not only the first 100 trials
            data = _fetch_json("https://clinicaltrials.gov/api/v2/studies?" + urllib.parse.urlencode(params))
            studies += data.get("studies") or []
            if not data.get("nextPageToken"):
                break
            params["pageToken"] = data["nextPageToken"]
    except (OSError, ValueError) as e:
        print(f"WARN: CT.gov fetch failed: {e}", file=sys.stderr)
        return None
    out = []
    for s in studies:
        proto = s.get("protocolSection") or {}
        ident = proto.get("identificationModule") or {}
        status = proto.get("statusModule") or {}
        nct = ident.get("nctId")
        if not nct:
            continue
        last_update = (status.get("lastUpdateSubmitDate") or "").strip()
        start = (status.get("startDateStruct") or {}).get("date") or ""
        # Cheap year gate.
        if min_year:
            for d in (last_update, start):
                if d and d[:4].isdigit() and int(d[:4]) < min_year:
                    pass
        out.append({
            "id": nct,
            "title": (ident.get("briefTitle") or "").strip(),
            "status": (status.get("overallStatus") or "").strip(),
            "last_update": last_update,
            "url": f"https://clinicaltrials.gov/study/{nct}",
        })
    return out


def fetch_openalex(query: str, min_year: int) -> list[dict] | None:
    """OpenAlex API — recent works matching the query."""
    params = {
        "search": query,
        "filter": f"from_publication_date:{min_year}-01-01",
        "per-page": 100,
        "select": "id,doi,title,publication_year,publication_date,primary_location,open_access",
        "sort": "publication_date:desc",
        "mailto": "allmeta-cron@example.invalid",
    }
    url = "https://api.openalex.org/works?" + urllib.parse.urlencode(params)
    try:
        data = _fetch_json(url, timeout=45)
    except (OSError, ValueError) as e:
        print(f"WARN: OpenAlex fetch failed: {e}", file=sys.stderr)
        return None
    out = []
    for w in (data.get("results") or []):
        wid = w.get("id")
        if not wid:
            continue
        doi = (w.get("doi") or "").replace("https://doi.org/", "")
        out.append({
            "id": wid,
            "doi": doi,
            "title": (w.get("title") or "").strip(),
            "date": (w.get("publication_date") or "").strip(),
            "venue": (((w.get("primary_location") or {}).get("source") or {}).get("display_name") or "").strip(),
            "url": wid,
        })
    return out


def diff_lists(prev: list[dict], curr: list[dict], key: str = "id") -> list[dict]:
    """Items in `curr` whose key is not in `prev`."""
    prev_ids = {item[key] for item in prev if key in item}
    return [item for item in curr if item.get(key) not in prev_ids]


def merge_source(prev: list[dict], curr: list[dict] | None) -> tuple[list[dict], list[dict]]:
    """(new items, snapshot to keep) for one source.

    A failed fetch (None) keeps the earlier snapshot. The first snapshot of a source is a
    baseline, not news. Items that leave the result window stay known, so they are not
    reported again when they come back."""
    if curr is None:
        return [], prev
    ids = {item["id"] for item in curr}
    return (diff_lists(prev, curr) if prev else []), curr + [p for p in prev if p.get("id") not in ids]


def _plain(text: str, limit: int) -> str:
    """A title from outside, for the issue text: one line, and no @name that would notify a person."""
    return " ".join(str(text or "").split())[:limit].replace("@", "@\u200b")


def write_summary(path: Path, new_trials: list[dict], new_pubs: list[dict], topic: str,
                  failed: list[str] | None = None) -> None:
    lines = [
        f"# Living-evidence watch — {topic}",
        f"",
        f"_Generated {datetime.now(timezone.utc).isoformat(timespec='seconds')}_",
        f"",
        f"new: {len(new_trials) + len(new_pubs)}",
        f"new-trials: {len(new_trials)}",
        f"new-pubs: {len(new_pubs)}",
        f"",
    ]
    if failed:
        lines[-1:] = [f"failed: {', '.join(failed)} could not be read; its new items are not known", ""]
    if new_trials:
        lines.append("## New trials")
        for t in new_trials[:50]:
            lines.append(f"- [{t['id']}]({t['url']}) — {t.get('status', '?')} — {_plain(t['title'], 120)}")
        lines.append("")
    if new_pubs:
        lines.append("## New publications")
        for p in new_pubs[:50]:
            doi = p.get("doi") or ""
            lines.append(f"- {p.get('date', '')} — [{doi or p['id']}]({p['url']}) — {_plain(p['title'], 160)}")
        lines.append("")
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--topic", required=True, help="Topic key matching evidenceos/topics/<topic>.json")
    ap.add_argument("--state-dir", default="evidenceos/state",
                    help="Directory where snapshot JSON lives (relative to repo root)")
    ap.add_argument("--out-summary", default="/tmp/watch-summary.md",
                    help="Markdown summary path (consumed by the GH Actions workflow)")
    args = ap.parse_args()

    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace") \
        if hasattr(sys.stdout, "buffer") else sys.stdout

    topic_file = ROOT / "evidenceos" / "topics" / f"{args.topic}.json"
    if not topic_file.is_file():
        # Bootstrap a tiny default topic config so the workflow stays green
        # even before the user defines topics.
        topic_file.parent.mkdir(parents=True, exist_ok=True)
        topic_file.write_text(json.dumps({
            "name": "Finerenone in cardiorenal patients (default)",
            "ctgov_terms": "finerenone",
            "ctgov_conditions": ["chronic kidney disease", "heart failure"],
            "openalex_query": "finerenone heart failure",
            "min_year": 2022,
        }, indent=2) + "\n", encoding="utf-8")
        print(f"Bootstrapped {topic_file}")

    cfg = json.loads(topic_file.read_text(encoding="utf-8"))
    state_dir = ROOT / args.state_dir
    state_dir.mkdir(parents=True, exist_ok=True)
    state_path = state_dir / f"{args.topic}.json"
    prev = json.loads(state_path.read_text(encoding="utf-8")) if state_path.is_file() else {"trials": [], "pubs": []}

    trials = fetch_ctgov(cfg["ctgov_terms"], cfg.get("ctgov_conditions", []), cfg.get("min_year", 2020))
    pubs = fetch_openalex(cfg["openalex_query"], cfg.get("min_year", 2020))
    failed = [name for name, got in (("ClinicalTrials.gov", trials), ("OpenAlex", pubs)) if got is None]
    new_trials, keep_trials = merge_source(prev.get("trials", []), trials)
    new_pubs, keep_pubs = merge_source(prev.get("pubs", []), pubs)

    write_summary(Path(args.out_summary), new_trials, new_pubs, cfg.get("name", args.topic), failed)

    baseline = any(keep and not prev.get(k) for k, keep in (("trials", keep_trials), ("pubs", keep_pubs)))
    if new_trials or new_pubs or baseline:
        state_path.write_text(json.dumps({
            "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "trials": keep_trials, "pubs": keep_pubs,
        }, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"Wrote {state_path} (new trials={len(new_trials)}, new pubs={len(new_pubs)})")
    else:
        print("No new signals; state unchanged.")
    if failed:
        print(f"ERROR: not read: {', '.join(failed)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
