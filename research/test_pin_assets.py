import hashlib
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from pin_assets import CHUNK_SIZE, build_manifest


MODEL = "https://example.org/models/resolve/main/weights.pte"
TOKENIZER = "https://example.org/models/resolve/main/tokenizer.json"
VAD = "https://example.org/aux/vad.pte"
TOKENIZER_BYTES = b'{"test":true}'


class PinAssetsTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.descriptor = self.root / "copies.json"
        self.logs = [self.root / name for name in ("first.jsonl", "second.jsonl")]
        self.copies = {
            "schema_version": 1,
            "device_id": "pilot-01",
            "build_id": "research-build",
            "assets": {
                MODEL: {"file": "phone-copy/weights.pte"},
                TOKENIZER: {
                    "file": str(self.root / "phone-copy" / "tokenizer.json"),
                    "revision": "release-1",
                    "license": "Apache-2.0",
                },
            },
        }
        self.model = self.root / "phone-copy" / "weights.pte"
        self.model.parent.mkdir()
        self.model.write_bytes(b"abc")
        (self.model.parent / "tokenizer.json").write_bytes(TOKENIZER_BYTES)
        self.write_descriptor()

    def write_descriptor(self):
        self.descriptor.write_text(json.dumps(self.copies), encoding="utf-8")

    def row(self, run_id="batch-a-1", **overrides):
        return {
            "schema_version": 1,
            "run_id": run_id,
            "session_id": "excluded-session",
            "device_id": "pilot-01",
            "build_id": "research-build",
            "pair_id": None,
            "track": "runtime",
            "workload": "text",
            "fixture_id": "arith-01",
            "model_id": "lfm2-5-350m-q",
            "condition": "warm",
            "network": "offline",
            "recorded_at": "2026-01-01T00:00:00.000Z",
            "device": {"platform": "ios", "model_name": "excluded-model"},
            "asset_bytes_by_source": {MODEL: 3, TOKENIZER: len(TOKENIZER_BYTES)},
            "evidence_kind": "runtime_probe",
            "latency_ms": 17,
            "outcome": "ok",
            "quality_pass": True,
            "output_text": "excluded-output",
            **overrides,
        }

    def write_log(self, *rows, index=0):
        self.logs[index].write_text(
            "\n".join(json.dumps(row) for row in rows) + "\n", encoding="utf-8"
        )

    def manifest(self, *, both=False):
        return build_manifest(self.descriptor, self.logs if both else self.logs[:1])

    def cli(self, *logs):
        return subprocess.run(
            [sys.executable, "-B", str(Path(__file__).with_name("pin_assets.py").resolve()),
             str(self.descriptor), *map(str, logs)],
            cwd=self.root, capture_output=True, text=True, check=False,
        )

    def test_pins_streamed_copies_and_preserves_run_observations(self):
        payload = b"abc\0" * (CHUNK_SIZE // 4) + b"last chunk"
        self.model.write_bytes(payload)
        full = {MODEL: len(payload), TOKENIZER: len(TOKENIZER_BYTES)}
        self.write_log(self.row("batch-c-1", asset_bytes_by_source=full))
        self.write_log(
            self.row("batch-b-1", outcome="blocked", failure_stage="preflight",
                     asset_bytes_by_source={MODEL: len(payload)}),
            self.row("batch-a-1", outcome="blocked", failure_stage="preflight",
                     asset_bytes_by_source={}),
            index=1,
        )

        result = self.cli(*self.logs)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(result.stderr)
        manifest = json.loads(result.stdout)
        self.assertEqual(manifest["device_id"], "pilot-01")
        self.assertEqual(manifest["build_id"], "research-build")
        self.assertEqual(manifest["runs"], [
            {"run_id": "batch-a-1", "asset_bytes_by_source": {}},
            {"run_id": "batch-b-1", "asset_bytes_by_source": {MODEL: len(payload)}},
            {"run_id": "batch-c-1", "asset_bytes_by_source": full},
        ])
        self.assertEqual(manifest["assets"][MODEL], {
            "size_bytes": len(payload),
            "sha256": hashlib.sha256(payload).hexdigest(),
            "recorded_metadata": {"revision": None, "license": None},
        })
        self.assertEqual(manifest["assets"][TOKENIZER], {
            "size_bytes": len(TOKENIZER_BYTES),
            "sha256": hashlib.sha256(TOKENIZER_BYTES).hexdigest(),
            "recorded_metadata": {"revision": "release-1", "license": "Apache-2.0"},
        })
        boundary = manifest["observation_boundary"]
        self.assertIn("no on-device checksum", boundary["local_copy"])
        self.assertIn("not independently verified", boundary["recorded_metadata"])
        for excluded in (str(self.root), "phone-copy", "excluded-model", "excluded-session", "excluded-output"):
            self.assertNotIn(excluded, result.stdout)

        self.copies["assets"] = dict(reversed(list(self.copies["assets"].items())))
        self.copies["assets"][MODEL]["license"] = None
        self.write_descriptor()
        self.write_log(
            self.row("batch-c-1", asset_bytes_by_source=dict(reversed(list(full.items()))))
        )
        reordered = self.cli(*reversed(self.logs))
        self.assertEqual(reordered.returncode, 0, reordered.stderr)
        self.assertEqual(reordered.stdout, result.stdout)

    def test_rejects_mixed_or_mismatched_device_build(self):
        self.write_log(self.row())
        for field in ("device_id", "build_id"):
            with self.subTest(field=field):
                self.write_log(self.row("batch-b-1", **{field: "different"}), index=1)
                with self.assertRaisesRegex(ValueError, "export 2, line 1: .*must match the descriptor"):
                    self.manifest(both=True)

    def test_rejects_duplicate_run_and_conflicting_size_across_exports(self):
        self.write_log(self.row())
        self.write_log(self.row(), index=1)
        with self.assertRaisesRegex(ValueError, "duplicate run_id"):
            self.manifest(both=True)
        self.write_log(self.row("batch-b-1", asset_bytes_by_source={MODEL: 4}), index=1)
        with self.assertRaisesRegex(ValueError, "export 2, line 1: .*conflicting reported sizes"):
            self.manifest(both=True)

    def test_rejects_missing_mappings_and_unobserved_descriptor_entries(self):
        self.write_log(self.row(asset_bytes_by_source={VAD: 12, MODEL: 3}))
        with self.assertRaisesRegex(ValueError, "descriptor missing observed source"):
            self.manifest()
        self.write_log(self.row(asset_bytes_by_source={MODEL: 3}))
        with self.assertRaisesRegex(ValueError, "descriptor lists unobserved source"):
            self.manifest()

    def test_size_mismatch_fails_cli_without_emitting_a_partial_manifest(self):
        self.write_log(self.row())
        self.model.write_bytes(b"too long")
        result = self.cli(*self.logs[:1])
        self.assertEqual(result.returncode, 2)
        self.assertFalse(result.stdout)
        self.assertIn("size mismatch: copy has 8 bytes, probe reported 3", result.stderr)

    def test_does_not_infer_same_size_means_same_content(self):
        self.write_log(self.row())
        before = self.manifest()["assets"][MODEL]["sha256"]
        self.model.write_bytes(b"xyz")
        after = self.manifest()["assets"][MODEL]["sha256"]
        self.assertNotEqual(before, after)
        self.assertEqual(after, hashlib.sha256(b"xyz").hexdigest())

    def test_rejects_missing_and_nonregular_copies(self):
        self.write_log(self.row())
        self.model.unlink()
        with self.assertRaisesRegex(ValueError, "could not read copy"):
            self.manifest()
        self.model.mkdir()
        with self.assertRaisesRegex(ValueError, "copy must be a regular file"):
            self.manifest()

    def test_rejects_malformed_pin_fields(self):
        for overrides, message in (
            ({"schema_version": True}, "schema_version"),
            ({"track": "app"}, "runtime probe"),
            ({"evidence_kind": None}, "runtime probe"),
            ({"run_id": " "}, "run_id"),
            ({"asset_bytes_by_source": []}, "asset_bytes_by_source"),
            *(
                ({"asset_bytes_by_source": {MODEL: size}}, "positive safe integer")
                for size in (0, -1, True, 3.0, "3", None, 1 << 53)
            ),
        ):
            with self.subTest(overrides=overrides):
                self.write_log(self.row(**overrides))
                with self.assertRaisesRegex(ValueError, message):
                    self.manifest()

    def test_rejects_malformed_descriptor_metadata(self):
        self.write_log(self.row())
        for entry, message in (
            ("weights.pte", "asset entry"),
            ({}, "missing required field"),
            ({"file": None}, "file must be"),
            ({"file": "weights.pte", "license": False}, "license must be"),
            ({"file": "weights.pte", "revision": ""}, "revision must be"),
            ({"file": "weights.pte", "sha256": "claimed"}, "unexpected descriptor field"),
        ):
            with self.subTest(entry=entry):
                self.copies["assets"][MODEL] = entry
                self.write_descriptor()
                with self.assertRaisesRegex(ValueError, message):
                    self.manifest()

    def test_rejects_invalid_or_sensitive_source_urls(self):
        for source in ("file:///cache/source", "https:///no-host", "https://bad:port/asset",
                       "https://user:pass@example.org/asset", f"{MODEL}?signed=token",
                       f"{MODEL}#fragment", f"{MODEL} with spaces"):
            with self.subTest(source=source):
                self.write_log(self.row(asset_bytes_by_source={source: 3}))
                with self.assertRaisesRegex(ValueError, "source URL must be an HTTP"):
                    self.manifest()

    def test_rejects_invalid_json_and_duplicate_members_in_both_inputs(self):
        duplicates = f'{{"{MODEL}": 3, "{MODEL}": 3}}'
        row = json.dumps(self.row(asset_bytes_by_source={}))
        for bad_row, message in (
            (b"{", "export 1, line 1"),
            (b"\xff", "utf-8"),
            (row.replace("{}", duplicates).encode(), "duplicate JSON object key"),
            (row.replace('"latency_ms": 17', '"latency_ms": NaN').encode(), "nonstandard JSON"),
        ):
            with self.subTest(message=message):
                self.logs[0].write_bytes(bad_row)
                with self.assertRaisesRegex(ValueError, message):
                    self.manifest()
        self.descriptor.write_text(
            f'{{"assets":{{"{MODEL}":{{"file":"a"}},"{MODEL}":{{"file":"b"}}}}}}',
            encoding="utf-8",
        )
        with self.assertRaisesRegex(ValueError, "descriptor: duplicate JSON object key"):
            self.manifest()

    def test_needs_at_least_one_reported_source(self):
        self.write_log()
        with self.assertRaisesRegex(ValueError, "no runtime probe rows"):
            self.manifest()
        self.write_log(self.row(asset_bytes_by_source={}, outcome="blocked", failure_stage="preflight"))
        with self.assertRaisesRegex(ValueError, "no asset sources reported"):
            self.manifest()


if __name__ == "__main__":
    unittest.main()
