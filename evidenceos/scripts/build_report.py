"""Build the EvidenceOS demo report."""

from __future__ import annotations

import argparse
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

from evidenceos_engine import TOPIC_CONFIG, build_report, fetch_sources, load_json, make_topic, write_json  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Build EvidenceOS source-backed demo report.")
    parser.add_argument("--offline", action="store_true", help="Use data/source-cache.json instead of live APIs.")
    parser.add_argument("--cache", default=None)
    parser.add_argument("--out", default=None)
    topic_group = parser.add_argument_group(
        "any topic",
        "Without these the built-in demo topic (finerenone, cardiorenal) is built exactly as before. "
        "With --title and --ctgov-query the report is built for that topic and written to "
        "data/report-<slug>.json (open the page with ?report=<slug>).",
    )
    topic_group.add_argument("--title", help="topic title, e.g. 'Empagliflozin in heart failure'")
    topic_group.add_argument("--ctgov-query", help="ClinicalTrials.gov query.term, e.g. 'empagliflozin AND heart failure'")
    topic_group.add_argument("--openalex-query", help="OpenAlex search (default: the ClinicalTrials.gov query)")
    topic_group.add_argument("--condition-term", action="append", default=[], help="condition word that makes a trial core; repeatable. None: every returned trial is core")
    topic_group.add_argument("--anchor", help="surveillance anchor yyyy-mm-dd (default: one year ago)")
    topic_group.add_argument("--min-meta-ready", type=int, default=2, help="completed trials with results needed to call the topic meta-ready")
    topic_group.add_argument("--topic-file", help="JSON with the same fields (title, ctgov_query, openalex_query, condition_terms, surveillance_anchor, minimum_meta_ready_trials)")
    args = parser.parse_args()

    topic = None
    if args.topic_file:
        spec = load_json(Path(args.topic_file))
        topic = make_topic(
            spec["title"], spec["ctgov_query"], spec.get("openalex_query"), spec.get("condition_terms"),
            spec.get("clinical_question"), spec.get("surveillance_anchor"), int(spec.get("minimum_meta_ready_trials", 2)),
        )
    elif args.title or args.ctgov_query:
        if not (args.title and args.ctgov_query):
            parser.error("--title and --ctgov-query go together")
        topic = make_topic(args.title, args.ctgov_query, args.openalex_query, args.condition_term, None, args.anchor, args.min_meta_ready)
    slug_part = f"-{topic['slug']}" if topic else ""
    cache_path = Path(args.cache or ROOT / "data" / f"source-cache{slug_part}.json")
    out_path = Path(args.out or ROOT / "data" / f"report{slug_part}.json")
    if args.offline:
        sources = load_json(cache_path)
    else:
        sources = fetch_sources(topic=topic or TOPIC_CONFIG)
        write_json(cache_path, sources)

    report = build_report(sources, topic)
    write_json(out_path, report)
    print(
        "EvidenceOS report built: "
        f"{report['summary']['core_trials']} core trials, "
        f"{report['summary']['publication_candidates']} publication candidates, "
        f"receipt {report['truthcert']['payload_hash'][:16]}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
