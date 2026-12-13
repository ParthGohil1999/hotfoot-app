import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

if __package__:
    from .fixtures import write_fixtures
    from .score_quality import load_rubric
else:
    from fixtures import write_fixtures
    from score_quality import load_rubric


class FixtureTests(unittest.TestCase):
    def test_smoke_rubric_matches_manifest_and_image_bytes(self):
        with TemporaryDirectory() as temp:
            path = Path(temp)
            write_fixtures(path)
            manifest = json.loads((path / "manifest.json").read_text(encoding="utf-8"))
            provenance, rules = load_rubric(path / "rubric.json")
            self.assertEqual(provenance["rubric_id"], "wingman-smoke-v1")
            self.assertEqual(manifest["status"], "pilot_only")
            expected_keys = set()
            for item in manifest["vision"]:
                digest = hashlib.sha256((path / item["file"]).read_bytes()).hexdigest()
                self.assertEqual(item["sha256"], digest)
                expected_keys.add(("vision", digest))
                self.assertEqual(rules["vision", digest]["answer"], item["answer"])
            for item in manifest["text"]:
                expected_keys.add(("text", item["id"]))
                self.assertEqual(rules["text", item["id"]]["answer"], item["answer"])
            self.assertEqual(set(rules), expected_keys)
