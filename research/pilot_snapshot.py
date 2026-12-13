"""Reproduce descriptive pilot statistics from raw public-fixture exports.

One runtime batch per JSONL, one app-engine capture per JSON. These are NOT
pairs. A device score isn't a verified fixture match. No imputation or TPS.
"""

import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory

if __package__:
    from . import analyze, fixtures, score_quality
else:
    import analyze
    import fixtures
    import score_quality


def runtime_batch(rows, rules):
    if not rows:
        raise ValueError("empty batch")
    keys = (*analyze.GROUP_FIELDS, "fixture_id", "session_id")
    first = rows[0]
    group = {key: first[key] for key in keys}
    if group["track"] != "runtime" or group["workload"] not in ("text", "vision"):
        raise ValueError("expected a text or vision runtime batch")
    validated = []
    eos_anomalies = []
    for index, row in enumerate(rows, 1):
        if row.get("evidence_kind") != "runtime_probe" or any(row[k] != v for k, v in group.items()):
            raise ValueError("mixed batch or incorrect evidence kind")
        trial = analyze.validate(row)
        validated.append(trial)
        events = (row.get("native_trace") or {}).get("tokens", [])
        if any(event["eos"] for event in events[:-1]):
            eos_anomalies.append(index)

    rule = rules.get((first["workload"], score_quality._fixture_key(first["fixture_id"])))
    # Never relabel an unknown image from its filename, answer, or operator score.
    matches = [score_quality._measure(row, rule)[0] for row in rows] if rule else []
    flags = [row["quality_pass"] for row in validated if row["quality_pass"] is not None]
    return {
        **group,
        "n": len(rows),
        "outcomes": dict(Counter(row["outcome"] for row in validated)),
        "device_scored": len(flags),
        "device_passes": sum(flags) if flags else None,
        "rubric_scored": len(matches) - matches.count(None),
        "rubric_exact_matches": matches.count(True) if any(x is not None for x in matches) else None,
        "nonterminal_eos_rows_1_based": eos_anomalies,
        "all_recorded_times_including_wrong": {
            key: analyze.distribution(row[key] for row in validated)
            for key in ("model_load_ms", "latency_ms", "prefill_ms", "native_ttft_ms")
        },
    }


def app_capture(record):
    if (type(record.get("schema_version")) is not int or record["schema_version"] != 1
            or record.get("evidence_kind") != "app_engine_trace"):
        raise ValueError("expected a v1 app-engine capture")
    if type(record.get("stopped_early")) is not bool or not record.get("attempts"):
        raise ValueError("missing stop state or engine attempts")
    attempts = []
    for attempt in record["attempts"]:
        eligible = attempt["outcome"] == "returned" and not record["stopped_early"]
        trace = attempt["native_trace"]
        attempts.append({
            "path": attempt["path"], "outcome": attempt["outcome"],
            "timing": analyze._trace_metrics(trace, eligible) if trace is not None else None,
        })
    return {
        **{key: record[key] for key in ("device_id", "build_id", "session_id", "model_id",
                                       "requested_images", "requested_tools", "stopped_early")},
        "attempts": attempts,
    }


def snapshot(paths):
    with TemporaryDirectory() as temp:
        fixtures.write_fixtures(Path(temp))
        provenance, rules = score_quality.load_rubric(Path(temp) / "rubric.json")
    report = {"scope": "exploratory_only", "rubric_sha256": provenance["rubric_sha256"],
              "reference_png_sha256": {rule["answer"]: key for (kind, key), rule in rules.items()
                                       if kind == "vision"},
              "runtime_batches": {}, "app_engine_captures": {}, "duplicate_files": 0}
    seen_files, seen_runs = set(), set()
    for path in paths:
        data = path.read_bytes()
        digest = sha256(data).hexdigest()
        if digest in seen_files:
            report["duplicate_files"] += 1
            continue
        seen_files.add(digest)
        if path.suffix == ".jsonl":
            rows = [score_quality._loads(line) for line in data.splitlines() if line.strip()]
            batch = runtime_batch(rows, rules)
            for row in rows:
                if row["run_id"] in seen_runs:
                    raise ValueError("overlapping runtime runs")
                seen_runs.add(row["run_id"])
            report["runtime_batches"][digest] = batch
        elif path.suffix == ".json":
            report["app_engine_captures"][digest] = app_capture(score_quality._loads(data))
        else:
            raise ValueError("expected .jsonl or .json")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("exports", type=Path, nargs="+")
    parser.add_argument("--output", type=Path, help="Write a NEW summary file instead of stdout")
    parser.add_argument("--archive", type=Path, help="Copy raw inputs to a NEW private directory outside the repo")
    args = parser.parse_args()
    result = snapshot(args.exports)
    if args.archive:
        root = Path(__file__).resolve().parents[1]
        dest = args.archive.resolve()
        if dest == root or root in dest.parents:
            parser.error("keep raw exports outside the repository")
        dest.mkdir(mode=0o700, exist_ok=False)
        for path in args.exports:
            data = path.read_bytes()
            key = sha256(data).hexdigest()
            if key not in result["runtime_batches"] and key not in result["app_engine_captures"]:
                raise ValueError("input changed during archiving")
            with (dest / path.name).open("xb") as target:
                target.write(data)
    text = json.dumps(result, indent=2, sort_keys=True, allow_nan=False)
    if args.output:
        with args.output.open("x", encoding="utf-8") as target:
            print(text, file=target)
    else:
        print(text)
