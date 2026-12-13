"""Score schema-v1 pilot trials without changing their recorded outcomes.

Usage: python3 research/score_quality.py --rubric RUBRIC.json --output NEW.jsonl LOG.jsonl [...]

The UTF-8 operator rubric is a JSON object in this format:
  {
    "schema_version": 1,
    "rubric_id": "pilot-01",
    "fixtures": [
      {"workload": "text", "fixture_id": "arith-01", "answer": "43"},
      {"workload": "vision", "sha256": "<64 hex digits>", "answer": "blue"},
      {"workload": "stt", "fixture_id": "speech-01",
       "reference": "the library opens at nine", "max_wer": 0.2},
      {"workload": "rag", "fixture_id": "alder-v1", "answer": "N7",
       "k": 3, "relevant_document_ids": ["alder-v1:notes"]}
    ]
  }
Each fixture needs fixture_id, sha256, or both (aliases within its workload).
For file-backed probes, compute the SHA-256 of the exact fixture bytes: exports
put that hash in fixture_id. Hex digests are case-insensitive; other IDs are
case-sensitive. The tool matches recorded IDs; it does not inspect device files.

On the trial row, output_text is the observed final answer or STT transcript.
Omitted/null means unobserved, distinct from an explicitly empty string.
Answer normalization: NFC, lowercase, trim, remove at most one final ASCII
'.', '!' or '?', then trim again. The entire result must match; no extraction.
STT: NFC, casefold, split on Unicode punctuation and whitespace. References
must yield words. WER is (S+D+I)/reference_words; max_wer is inclusive and
applies per trial. The threshold is compared exactly and recorded as a decimal
string in the score. Tied edit paths prefer diagonal, then deletion, then insertion.

For app vision the operator must add image_evidence: {"processed": true,
"source": "trace-or-observation-id"}, attesting that this exact trial used
the fixture image in the answer-producing path. A request/attachment count
or a correct answer is not evidence. Use processed:false for observed failure
with its source. Source references are recorded assertions, not checked by the tool.
Use fallback:true on any fallback not already encoded by outcome:"fallback".
If the app timing attempts array is merged into a row, without_image or
without_tools paths also mark fallback. Non-OK outcomes and fallbacks never qualify.

RAG requires ranked_document_ids on the trial, an ordered array of stable
document IDs (not answer citations); [] is an observed empty result. The
rubric annotates the nonempty set of required relevant IDs. Count unique hits
within the first k positions, without backfilling repeated IDs. The pilot
gate is exact answer AND Recall@k = 1. This is retrieval support, not proof
that a model used or was faithful to the retrieved text.

Logs are processed in argument and line order; use '-' once for stdin. Output
must not exist and its parent must exist. The curated copy retains raw fields
and outcome, but derives quality_pass (null for unscorable OK rows), recording
any input quality_pass in quality_score alongside reason, metrics, and rubric
provenance. Already scored input is rejected. Unsupported workloads stay
unscored. Stdout reports JSON corpus WER by summing counts across STT rows
with an observed transcript and reference, excluding fallbacks but retaining
observations on non-OK trials; no missing transcript is counted as empty.
"""

import argparse
from contextlib import nullcontext
from decimal import Decimal, InvalidOperation
from fractions import Fraction
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
import unicodedata

if __package__:
    from . import analyze
else:
    import analyze


VERSION = 1
DIGEST = re.compile(r"[0-9a-fA-F]{64}")
RULE_FIELDS = {
    "text": {"answer"},
    "vision": {"answer"},
    "stt": {"reference", "max_wer"},
    "rag": {"answer", "k", "relevant_document_ids"},
}
COUNTS = ("substitutions", "deletions", "insertions", "reference_words")


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate JSON key {key!r}")
        result[key] = value
    return result


def _invalid_constant(value):
    raise ValueError(f"{value} is not valid JSON")


def _loads(text, *, parse_float=float):
    return json.loads(text, object_pairs_hook=_unique_object, parse_constant=_invalid_constant,
                      parse_float=parse_float)


def _fields(obj, required, optional=()):
    if not isinstance(obj, dict):
        raise ValueError("expected an object")
    if missing := required - obj.keys():
        raise ValueError(f"missing field(s): {', '.join(sorted(missing))}")
    if unknown := obj.keys() - required - set(optional):
        raise ValueError(f"unknown field(s): {', '.join(sorted(unknown))}")


def _id(value):
    if (
        not isinstance(value, str) or not value or value != value.strip()
        or any(unicodedata.category(char) in {"Cc", "Cs"} for char in value)
    ):
        raise ValueError("expected a nonempty, trimmed ID without control characters or surrogates")
    return value


def _fixture_key(value):
    return value.lower() if DIGEST.fullmatch(value) else value


def _document_ids(value, field):
    if not isinstance(value, list):
        raise ValueError(f"{field} must be an array of stable document IDs")
    try:
        return [_id(item) for item in value]
    except ValueError as exc:
        raise ValueError(f"{field}: {exc}") from exc


def normalize_answer(value):
    value = unicodedata.normalize("NFC", value).lower().strip()
    return value[:-1].rstrip() if value.endswith((".", "!", "?")) else value


def _words(value):
    normalized = unicodedata.normalize("NFC", value).casefold()
    return "".join(" " if unicodedata.category(char).startswith("P") else char for char in normalized).split()


def load_rubric(path):
    """Load rubric provenance and index unambiguous (workload, fixture) aliases."""
    data = path.read_bytes()
    try:
        rubric = _loads(data.decode("utf-8"), parse_float=Decimal)
        _fields(rubric, {"schema_version", "rubric_id", "fixtures"})
        if type(rubric["schema_version"]) is not int or rubric["schema_version"] != VERSION:
            raise ValueError("rubric schema_version must be the integer 1")
        rubric_id = _id(rubric["rubric_id"])
        if not isinstance(rubric["fixtures"], list):
            raise ValueError("fixtures must be an array")
        rules = {}
        for i, rule in enumerate(rubric["fixtures"], 1):
            try:
                if not isinstance(rule, dict) or "workload" not in rule:
                    raise ValueError("expected a fixture object with workload")
                workload = rule["workload"]
                if not isinstance(workload, str) or workload not in RULE_FIELDS:
                    raise ValueError("unsupported fixture workload")
                _fields(rule, {"workload"} | RULE_FIELDS[workload], {"fixture_id", "sha256"})
                keys = set()
                if "fixture_id" in rule:
                    keys.add(_fixture_key(_id(rule["fixture_id"])))
                if "sha256" in rule:
                    digest = rule["sha256"]
                    if not isinstance(digest, str) or not DIGEST.fullmatch(digest):
                        raise ValueError("sha256 must be 64 hex digits")
                    keys.add(digest.lower())
                if not keys:
                    raise ValueError("requires fixture_id or sha256")
                if workload == "stt":
                    if not isinstance(rule["reference"], str) or not _words(rule["reference"]):
                        raise ValueError("reference must be a string with at least one normalized word")
                    threshold = rule["max_wer"]
                    if type(threshold) not in (int, Decimal) or threshold < 0:
                        raise ValueError("max_wer must be a finite nonnegative number")
                elif not isinstance(rule["answer"], str) or not normalize_answer(rule["answer"]):
                    raise ValueError("answer must be a nonempty normalized string")
                if workload == "rag":
                    if type(rule["k"]) is not int or rule["k"] < 1:
                        raise ValueError("k must be a positive integer")
                    ids = _document_ids(rule["relevant_document_ids"], "relevant_document_ids")
                    if not ids or len(ids) != len(set(ids)):
                        raise ValueError("relevant_document_ids must be nonempty and unique")
                for key in sorted(keys):
                    if (workload, key) in rules:
                        raise ValueError(f"duplicate fixture selector {key!r} for {workload}")
                    rules[workload, key] = rule
            except ValueError as exc:
                raise ValueError(f"fixtures[{i - 1}]: {exc}") from exc
    except (ValueError, InvalidOperation) as exc:
        raise ValueError(f"{path}: {exc}") from exc
    provenance = {
        "schema_version": VERSION,
        "rubric_id": rubric_id,
        "rubric_sha256": hashlib.sha256(data).hexdigest(),
        "unicode_version": unicodedata.unidata_version,
    }
    return provenance, rules


def wer_counts(reference, hypothesis):
    """Return additive (S, D, I, W) using deterministic word-level Levenshtein."""
    reference, hypothesis = _words(reference), _words(hypothesis)
    previous = [(0, 0, j) for j in range(len(hypothesis) + 1)]
    for i, word in enumerate(reference, 1):
        current = [(0, i, 0)]
        for j, candidate in enumerate(hypothesis, 1):
            s, d, ins = previous[j - 1]
            diagonal = (s + (word != candidate), d, ins)
            s, d, ins = previous[j]
            deletion = (s, d + 1, ins)
            s, d, ins = current[j - 1]
            insertion = (s, d, ins + 1)
            current.append(min((diagonal, deletion, insertion), key=sum))
        previous = current
    return (*previous[-1], len(reference))


def _measure(row, rule):
    output = row.get("output_text")
    if output is not None and not isinstance(output, str):
        raise ValueError("output_text must be a string or null")
    workload = row["workload"]
    if workload == "stt":
        metrics = dict.fromkeys((*COUNTS, "wer"))
        metrics["max_wer"] = str(rule["max_wer"])
        if output is None:
            return None, "missing_output_text", metrics
        counts = wer_counts(rule["reference"], output)
        ratio = Fraction(sum(counts[:3]), counts[3])
        metrics.update(zip(COUNTS, counts))
        metrics["wer"] = float(ratio)
        passed = ratio <= rule["max_wer"]
        return passed, "wer_met" if passed else "wer_exceeded", metrics

    match = None if output is None else normalize_answer(output) == normalize_answer(rule["answer"])
    metrics = {"answer_exact_match": match}
    if workload == "rag":
        k = rule["k"]
        relevant = set(rule["relevant_document_ids"])
        ranked = row.get("ranked_document_ids")
        hits = None if ranked is None else len(relevant.intersection(_document_ids(ranked, "ranked_document_ids")[:k]))
        metrics.update(k=k, relevant_documents=len(relevant), relevant_retrieved=hits,
                       recall_at_k=None if hits is None else hits / len(relevant))
        if ranked is None:
            return None, "missing_ranked_document_ids", metrics
        if match and hits != len(relevant):
            return False, "recall_below_one", metrics
    elif workload == "vision" and row["track"] == "app":
        evidence = row.get("image_evidence")
        if evidence is not None:
            _fields(evidence, {"processed", "source"})
            if type(evidence["processed"]) is not bool:
                raise ValueError("image_evidence.processed must be a boolean")
            _id(evidence["source"])
        processed = None if evidence is None else evidence["processed"]
        metrics["image_processed"] = processed
        if processed is None:
            return None, "missing_image_processing_evidence", metrics
        if not processed:
            return False, "image_not_processed", metrics
    if match is None:
        return None, "missing_output_text", metrics
    if not match:
        return False, "answer_mismatch", metrics
    return True, "answer_and_recall_met" if workload == "rag" else "exact_match", metrics


def _score(row, provenance, rules):
    if "quality_score" in row:
        raise ValueError("quality_score already present; use the raw trial export")
    fallback = row.get("fallback")
    if fallback is not None and type(fallback) is not bool:
        raise ValueError("fallback must be a boolean or null")
    attempts = row.get("attempts")
    if isinstance(attempts, list):
        fallback = fallback or any(
            isinstance(attempt, dict) and attempt.get("path") in ("without_image", "without_tools")
            for attempt in attempts
        )
    metadata = {**provenance, "metrics": {}}
    if "quality_pass" in row:
        metadata["input_quality_pass"] = row["quality_pass"]
    key = row["workload"], _fixture_key(row["fixture_id"])
    if fallback or row["outcome"] == "fallback":
        passed, reason = False, "fallback"
    else:
        rule = rules.get(key)
        if rule is not None:
            passed, reason, metadata["metrics"] = _measure(row, rule)
        else:
            passed = None
            reason = "fixture_not_in_rubric" if key[0] in RULE_FIELDS else "unsupported_workload"
        if row["outcome"] != "ok":
            metadata["measurement_reason"] = reason
            passed, reason = False, "outcome_not_ok"
    metadata["reason"] = reason
    return {**row, "quality_pass": passed, "quality_score": metadata}


def _curate(inputs, destination, provenance, rules):
    seen = {}
    stt_attempts = stt_scored = 0
    totals = dict.fromkeys(COUNTS, 0)
    for name in inputs:
        with nullcontext(sys.stdin) if name == "-" else Path(name).open(encoding="utf-8") as lines:
            for line_number, line in enumerate(lines, 1):
                if not line.strip():
                    continue
                location = f"{'stdin' if name == '-' else name}:{line_number}"
                try:
                    raw = _loads(line)
                    run_id = analyze.validate(raw)["run_id"]
                    if run_id in seen:
                        raise ValueError(f"duplicate run_id {run_id!r} (first seen at {seen[run_id]})")
                    curated = _score(raw, provenance, rules)
                    destination.write(json.dumps(curated, sort_keys=True, allow_nan=False, separators=(",", ":")) + "\n")
                except ValueError as exc:
                    raise ValueError(f"{location}: {exc}") from exc
                seen[run_id] = location
                if raw["workload"] == "stt":
                    stt_attempts += 1
                    metrics = curated["quality_score"]["metrics"]
                    if metrics.get("wer") is not None:
                        stt_scored += 1
                        for field in COUNTS:
                            totals[field] += metrics[field]
    words = totals["reference_words"]
    return {
        "attempts": len(seen),
        "stt": {
            "attempts": stt_attempts,
            "scored": stt_scored,
            **(totals if words else dict.fromkeys(COUNTS)),
            "corpus_wer": sum(totals[field] for field in COUNTS[:3]) / words if words else None,
        },
    }


def main(argv=None):
    description, _, epilog = __doc__.partition("\n\n")
    parser = argparse.ArgumentParser(description=description, epilog=epilog, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--rubric", required=True, type=Path, help="versioned operator rubric JSON")
    parser.add_argument("--output", required=True, type=Path, help="new curated JSONL file")
    parser.add_argument("inputs", nargs="+", metavar="LOG", help="UTF-8 trial JSONL files (or - for stdin)")
    args = parser.parse_args(argv)
    if args.inputs.count("-") > 1:
        parser.error("stdin may only be specified once")
    if args.output == Path("-"):
        parser.error("--output must be a new file, not stdout")
    try:
        if os.path.lexists(args.output):
            raise ValueError(f"output already exists: {args.output}")
        provenance, rules = load_rubric(args.rubric)
        with TemporaryDirectory(dir=args.output.parent) as temp:
            staged = Path(temp) / "curated.jsonl"
            with staged.open("w", encoding="utf-8", newline="\n") as destination:
                summary = _curate(args.inputs, destination, provenance, rules)
            # Atomic publication without replacing a path created after the initial check.
            os.link(staged, args.output)
    except (OSError, ValueError) as exc:
        parser.exit(2, f"{parser.prog}: {exc}\n")
    print(json.dumps(summary, sort_keys=True, allow_nan=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
