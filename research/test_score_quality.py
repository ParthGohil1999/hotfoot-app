import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

if __package__:
    from . import analyze, score_quality
else:
    import analyze
    import score_quality


FIXTURE_HASH = hashlib.sha256(b"synthetic fixture bytes").hexdigest()


def trial(run_id, workload="text", fixture_id="arith-01", **changes):
    return {
        "schema_version": 1,
        "run_id": run_id,
        "session_id": "synthetic-session",
        "device_id": "synthetic-device",
        "build_id": "synthetic-build",
        "pair_id": None,
        "track": "app",
        "workload": workload,
        "fixture_id": fixture_id,
        "model_id": "synthetic-model",
        "condition": "warm",
        "network": "offline",
        "outcome": "ok",
        "latency_ms": 10,
        **changes,
    }


def manifest(*fixtures):
    return {"schema_version": 1, "rubric_id": "synthetic-01", "fixtures": list(fixtures)}


def jsonl(*rows):
    return "".join(json.dumps(row) + "\n" for row in rows)


class ScoringTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.rubric = self.root / "rubric.json"
        self.out = self.root / "curated.jsonl"
        self.rubric.write_text(json.dumps(manifest(
            {"workload": "text", "fixture_id": "arith-01", "answer": "43"},
            {"workload": "vision", "fixture_id": "color-one", "sha256": FIXTURE_HASH, "answer": "Blue"},
            {"workload": "stt", "sha256": FIXTURE_HASH, "reference": "ONE TWO THREE!", "max_wer": 0.34},
            {"workload": "stt", "fixture_id": "one-word", "reference": "one", "max_wer": 1},
            {"workload": "rag", "fixture_id": "alder", "answer": "N7", "k": 3,
             "relevant_document_ids": ["support-A", "support-B"]},
        )), encoding="utf-8")

    def cli(self, *inputs, out=None, text=None):
        return subprocess.run(
            [sys.executable, "-B", str(Path(score_quality.__file__).resolve()),
             "--rubric", str(self.rubric), "--output", str(out or self.out),
             *(str(path) for path in inputs or ("-",))],
            input=text, capture_output=True, text=True, check=False,
        )

    def score(self, *raw):
        result = self.cli(text=jsonl(*raw))
        self.assertEqual(result.returncode, 0, result.stderr)
        rows = [json.loads(line) for line in self.out.read_text(encoding="utf-8").splitlines()]
        self.assertEqual(len(rows), len(raw))
        return rows, json.loads(result.stdout)

    def test_strict_text_reproducibility_and_preserved_raw_fields(self):
        raw = trial("ok", output_text="  43! \n", quality_pass=False,
                    extension={"preserve": [1, None, "✓"]})
        log = self.root / "raw.jsonl"
        log.write_text(jsonl(raw), encoding="utf-8")
        original = log.read_bytes()
        result = self.cli(log)
        self.assertEqual(result.returncode, 0, result.stderr)
        row = json.loads(self.out.read_text(encoding="utf-8"))
        score = row.pop("quality_score")
        self.assertEqual(row, {**raw, "quality_pass": True})
        self.assertIs(score["input_quality_pass"], False)
        self.assertEqual(score["rubric_sha256"], hashlib.sha256(self.rubric.read_bytes()).hexdigest())
        self.assertEqual(score["rubric_id"], "synthetic-01")
        other = self.root / "again.jsonl"
        rerun = self.cli(log, out=other)
        self.assertEqual(rerun.returncode, 0, rerun.stderr)
        self.assertEqual(rerun.stdout, result.stdout)
        self.assertEqual(other.read_bytes(), self.out.read_bytes())
        self.assertEqual(log.read_bytes(), original)
        [validated] = analyze.load_trials([("curated", io.StringIO(self.out.read_text(encoding="utf-8")))])
        self.assertTrue(validated["quality_pass"])

    def test_missing_and_mismatched_text_are_distinct(self):
        rows, _ = self.score(
            trial("extra", output_text="the answer is 43"),
            trial("two-stops", output_text="43?!"),
            trial("empty", output_text=""),
            trial("missing", quality_pass=True),
            trial("unknown", fixture_id="wrong-fixture", output_text="43", quality_pass=True),
            trial("unsupported", "tts", output_text="43", quality_pass=True),
        )
        self.assertEqual([row["quality_pass"] for row in rows], [False, False, False, None, None, None])
        self.assertEqual([row["quality_score"]["reason"] for row in rows[-3:]],
                         ["missing_output_text", "fixture_not_in_rubric", "unsupported_workload"])
        self.assertIs(rows[3]["quality_score"]["input_quality_pass"], True)
        self.assertNotIn("input_quality_pass", rows[0]["quality_score"])
        self.assertEqual(score_quality.normalize_answer(" E\u0301COLE? "), "école")

    def test_vision_requires_actual_app_processing_evidence(self):
        rows, _ = self.score(
            trial("runtime", "vision", FIXTURE_HASH.upper(), track="runtime", output_text=" blue."),
            trial("app-guess", "vision", "color-one", output_text="blue", requested_images=1, quality_pass=True),
            trial("app-attested", "vision", FIXTURE_HASH, output_text="blue",
                  image_evidence={"processed": True, "source": "synthetic-observation-1"}),
            trial("not-processed", "vision", "color-one", output_text="blue",
                  image_evidence={"processed": False, "source": "synthetic-observation-2"}),
            trial("unmatched-hash", "vision", "f" * 64, output_text="blue", track="runtime"),
        )
        self.assertEqual([row["quality_pass"] for row in rows], [True, None, True, False, None])
        self.assertIs(rows[1]["quality_score"]["metrics"]["answer_exact_match"], True)
        self.assertEqual(rows[1]["quality_score"]["reason"], "missing_image_processing_evidence")
        self.assertEqual(rows[3]["quality_score"]["reason"], "image_not_processed")

    def test_non_ok_and_fallback_cannot_be_qualified_by_a_match(self):
        not_ok = [outcome for outcome in analyze.ENUMS["outcome"] if outcome != "ok"]
        rows, _ = self.score(
            *(trial(outcome, outcome=outcome, output_text="43", quality_pass=True) for outcome in not_ok),
            trial("explicit-fallback", output_text="43", fallback=True),
            trial("trace-fallback", "vision", "color-one", output_text="blue", fallback=False,
                  image_evidence={"processed": True, "source": "earlier-attempt"},
                  attempts=[{"path": "requested"}, {"path": "without_image"}]),
            trial("requested", output_text="43", attempts=[{"path": "requested"}]),
        )
        self.assertEqual([row["outcome"] for row in rows], not_ok + ["ok"] * 3)
        self.assertEqual([row["quality_pass"] for row in rows], [False] * (len(not_ok) + 2) + [True])
        self.assertEqual([row["quality_score"]["reason"] for row in rows[-3:]], ["fallback", "fallback", "exact_match"])

    def test_stt_component_counts_ties_empty_and_corpus_aggregation(self):
        self.assertEqual(score_quality.wer_counts("a b", "b a"), (2, 0, 0, 2))
        self.assertEqual(score_quality.wer_counts("a b c d e f g h", "x b c e f y g h"), (1, 1, 1, 8))
        rows, summary = self.score(
            trial("close", "stt", FIXTURE_HASH, output_text="one TWO, four"),
            trial("empty", "stt", "one-word", outcome="error", output_text=""),
            trial("at-threshold", "stt", "one-word", output_text="two"),
            trial("above-threshold", "stt", "one-word", output_text="two three"),
            trial("missing", "stt", "one-word", quality_pass=True),
            trial("fallback", "stt", "one-word", output_text="one", outcome="fallback"),
        )
        self.assertEqual([row["quality_pass"] for row in rows], [True, False, True, False, None, False])
        metrics = [row["quality_score"]["metrics"] for row in rows]
        self.assertEqual(metrics[0], {"substitutions": 1, "deletions": 0, "insertions": 0,
                                      "reference_words": 3, "wer": 1 / 3, "max_wer": "0.34"})
        self.assertEqual(metrics[1]["deletions"], 1)
        self.assertEqual(metrics[3]["wer"], 2)
        self.assertIsNone(metrics[4]["wer"])
        self.assertEqual(summary, {"attempts": 6, "stt": {
            "attempts": 6, "scored": 4, "substitutions": 3, "deletions": 1, "insertions": 1,
            "reference_words": 6, "corpus_wer": 5 / 6,
        }})

    def test_wer_compares_the_supplied_decimal_threshold_exactly(self):
        rubric = manifest(*(
            {"workload": "stt", "fixture_id": fixture, "reference": "a b c", "max_wer": fixture}
            for fixture in ("below", "above")
        ))
        self.rubric.write_text(
            json.dumps(rubric)
            .replace('"max_wer": "below"', '"max_wer": 0.3333333333333333333333')
            .replace('"max_wer": "above"', '"max_wer": 0.3333333333333333333334'),
            encoding="utf-8",
        )
        rows, _ = self.score(
            trial("below", "stt", "below", output_text="a b d"),
            trial("above", "stt", "above", output_text="a b d"),
        )
        self.assertEqual([row["quality_pass"] for row in rows], [False, True])

    def test_rag_scores_answer_and_ranked_recall_independently(self):
        rows, _ = self.score(
            trial("full", "rag", "alder", output_text="n7!", ranked_document_ids=["support-A", "noise", "support-B"]),
            trial("duplicates", "rag", "alder", output_text="n7", ranked_document_ids=[
                "support-A", "support-A", "noise", "support-B",
            ]),
            trial("guess", "rag", "alder", output_text="N7", citations=["support-A", "support-B"]),
            trial("empty-ranking", "rag", "alder", output_text="N7", ranked_document_ids=[]),
            trial("wrong-answer", "rag", "alder", output_text="N8", ranked_document_ids=["support-A", "support-B"]),
            trial("retrieval-only", "rag", "alder", ranked_document_ids=["support-A", "support-B"]),
        )
        self.assertEqual([row["quality_pass"] for row in rows], [True, False, None, False, False, None])
        metrics = [row["quality_score"]["metrics"] for row in rows]
        self.assertEqual([m["recall_at_k"] for m in metrics], [1, 0.5, None, 0, 1, 1])
        self.assertEqual(metrics[1]["relevant_retrieved"], 1)
        self.assertEqual([m["answer_exact_match"] for m in metrics], [True, True, True, True, False, None])

    def test_empty_input_is_not_device_evidence(self):
        rows, summary = self.score()
        self.assertEqual(rows, [])
        self.assertEqual(summary["attempts"], 0)
        self.assertEqual(summary["stt"]["scored"], 0)
        self.assertIsNone(summary["stt"]["corpus_wer"])
        self.assertIsNone(summary["stt"]["reference_words"])

    def test_invalid_rows_do_not_publish_partial_output(self):
        cases = [
            (jsonl(trial("bad", latency_ms=True)), "latency_ms"),
            ('{"outcome":"error","outcome":"ok"}\n', "duplicate JSON key"),
            (jsonl(trial("bad", extra=float("nan"))), "NaN is not valid JSON"),
            (jsonl(trial("bad", quality_score={})), "quality_score already present"),
            (jsonl(trial("bad", "rag", "alder", ranked_document_ids=[""])), "ranked_document_ids"),
            (jsonl(trial("bad", "vision", "color-one", image_evidence={"processed": True})), "source"),
        ]
        for bad, message in cases:
            with self.subTest(message=message):
                result = self.cli(text=jsonl(trial("valid", output_text="43")) + bad)
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertIn("stdin:2:", result.stderr)
                self.assertIn(message, result.stderr)
                self.assertFalse(self.out.exists())

    def test_duplicate_run_ids_across_logs_are_rejected(self):
        log = self.root / "raw.jsonl"
        log.write_text("\n" + jsonl(trial("same")), encoding="utf-8")
        result = self.cli(log, "-", text=jsonl(trial("same")))
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertIn(f"stdin:1: duplicate run_id 'same' (first seen at {log}:2)", result.stderr)
        self.assertFalse(self.out.exists())

    def test_invalid_rubrics_fail_explicitly(self):
        text = {"workload": "text", "fixture_id": "smoke", "answer": "yes"}
        cases = [
            ({**manifest(text), "schema_version": True}, "schema_version"),
            (manifest(text, {**text, "answer": "no"}), "duplicate fixture selector"),
            (manifest({"workload": "vision", "sha256": "not-hex", "answer": "red"}), "sha256"),
            (manifest({"workload": "stt", "fixture_id": "mic", "reference": "...", "max_wer": 0}), "reference"),
            (manifest({"workload": "stt", "fixture_id": "mic", "reference": "ok", "max_wer": True}), "max_wer"),
            (manifest({"workload": "rag", "fixture_id": "r", "answer": "1", "k": 1,
                       "relevant_document_ids": []}), "relevant_document_ids"),
        ]
        for rubric, message in cases:
            with self.subTest(rubric=rubric):
                self.rubric.write_text(json.dumps(rubric), encoding="utf-8")
                with self.assertRaisesRegex(ValueError, message):
                    score_quality.load_rubric(self.rubric)

    def test_existing_paths_including_input_aliases_are_never_replaced(self):
        raw = self.root / "raw.jsonl"
        original = jsonl(trial("row"))
        raw.write_text(original, encoding="utf-8")
        os.link(raw, self.out)
        dangling = self.root / "dangling.jsonl"
        dangling.symlink_to(self.root / "does-not-exist")
        for out in (raw, self.out, self.rubric, dangling):
            with self.subTest(out=out):
                result = self.cli(raw, out=out)
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertIn("output already exists", result.stderr)
        self.assertTrue(dangling.is_symlink())
        self.assertTrue(raw.samefile(self.out))
        self.assertEqual(raw.read_text(encoding="utf-8"), original)


if __name__ == "__main__":
    unittest.main()
