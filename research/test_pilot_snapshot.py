"""Synthetic unit tests only; no test records are study inputs."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

if __package__:
    from . import pilot_snapshot
    from .test_analyze import trial
else:
    import pilot_snapshot
    from test_analyze import trial


def probe(**kwargs):
    return trial(track="runtime", evidence_kind="runtime_probe", **kwargs)


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def export(self, name, *rows):
        path = self.root / name
        path.write_text("\n".join(map(json.dumps, rows)), encoding="utf-8")
        return path

    def test_unknown_image_never_inherits_operator_label(self):
        row = probe(workload="vision", fixture_id="a" * 64, output_text="blue")
        result = pilot_snapshot.snapshot([self.export("probe.jsonl", row)])
        batch, = result["runtime_batches"].values()
        self.assertEqual(batch["device_passes"], 1)
        self.assertEqual(batch["rubric_scored"], 0)
        self.assertIsNone(batch["rubric_exact_matches"])
        self.assertNotIn("output_text", json.dumps(result))

    def test_wrong_answers_and_unusual_eos_retained(self):
        trace = {
            "version": 1, "clock": "steady_clock", "completed": True, "truncated": False,
            "prefill_start_us": 0, "prefill_end_us": 10,
            "tokens": [{"id": 1, "at_us": 10, "eos": True}, {"id": 2, "at_us": 20, "eos": False}],
        }
        row = probe(fixture_id="arith-01", output_text="9", outcome="wrong",
                    quality_pass=False, native_trace=trace)
        result = pilot_snapshot.snapshot([self.export("probe.jsonl", row)])
        batch, = result["runtime_batches"].values()
        self.assertEqual(batch["nonterminal_eos_rows_1_based"], [1])
        self.assertEqual(batch["rubric_exact_matches"], 0)
        times = batch["all_recorded_times_including_wrong"]
        self.assertEqual(times["latency_ms"]["median"], 10)
        self.assertEqual(times["native_ttft_ms"]["median"], 0.02)

    def test_duplicate_app_export_is_one_unpaired_capture(self):
        capture = {
            "evidence_kind": "app_engine_trace", "schema_version": 1, "model_id": "model",
            "session_id": "session", "device_id": "phone", "build_id": "build",
            "requested_tools": 0, "requested_images": 0, "stopped_early": False,
            "attempts": [{"path": "requested", "outcome": "error", "native_trace": None}],
        }
        report = pilot_snapshot.snapshot([self.export(name, capture) for name in ("a.json", "b.json")])
        self.assertEqual(report["duplicate_files"], 1)
        self.assertEqual(len(report["app_engine_captures"]), 1)
        self.assertEqual(report["runtime_batches"], {})

    def test_overlaps_or_mixed_builds_rejected(self):
        a, b = probe(), probe(run_id="r2", build_id="different")
        with self.assertRaisesRegex(ValueError, "mixed batch"):
            pilot_snapshot.snapshot([self.export("mixed.jsonl", a, b)])
        with self.assertRaisesRegex(ValueError, "overlapping"):
            pilot_snapshot.snapshot([self.export("a.jsonl", a), self.export("b.jsonl", probe(latency_ms=11))])
