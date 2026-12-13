"""Pin local asset copies against Wingman physical-phone probe exports.

Usage: python3 research/pin_assets.py COPIES.json PROBE.jsonl [...] > manifest.json

COPIES.json is a UTF-8 object such as:
  {
    "schema_version": 1,
    "device_id": "pilot-01",
    "build_id": "pilot-build-01",
    "assets": {
      "https://example.org/models/weights.pte": {
        "file": "phone-copy/weights.pte",
        "revision": null,
        "license": null
      }
    }
  }

Use the export's exact source URLs and pseudonymous device/build IDs. Supply
only public, credential-free asset URLs (no query or fragment) and public
revision/license labels. The latter may be omitted or null when unknown.
Relative file paths are resolved beside the descriptor. Copy the actual assets
from the identified handset/build first; the tool never contacts the phone or
the upstream sources. It emits only pinning fields, not probe outputs or paths.
"""

import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
from urllib.parse import urlsplit


CHUNK_SIZE = 1024 * 1024
MAX_SAFE_INTEGER = (1 << 53) - 1
OBSERVATION_BOUNDARY = {
    "phone_probe": (
        "Source URLs and byte lengths reported per run, including any partial or empty "
        "observations. This is not a complete cache inventory or proof of a successful load."
    ),
    "local_copy": (
        "SHA-256 and byte length measured on the local copy. The descriptor supplies "
        "its claimed phone/build origin and source mapping; only byte length is compared "
        "with the run. There is no on-device checksum or content equality check."
    ),
    "recorded_metadata": (
        "Revision and license are descriptor-provided, not independently verified. "
        "Null means not recorded; no metadata is inferred from URLs or bytes."
    ),
}


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON object key")
        result[key] = value
    return result


def _invalid_constant(_):
    raise ValueError("nonstandard JSON numeric constant")


def _object(value, field):
    if not isinstance(value, dict):
        raise ValueError(f"{field} must be a JSON object")
    return value


def _parse_object(text):
    try:
        value = json.loads(
            text, object_pairs_hook=_unique_object, parse_constant=_invalid_constant
        )
    except RecursionError as exc:
        raise ValueError("JSON nesting is too deep") from exc
    return _object(value, "input")


def _fields(obj, required, optional=()):
    missing = set(required) - obj.keys()
    if missing:
        raise ValueError(f"missing required field(s): {', '.join(sorted(missing))}")
    if obj.keys() - set(required) - set(optional):
        raise ValueError("unexpected descriptor field(s)")


def _label(value, field):
    if (
        not isinstance(value, str) or not value or value != value.strip()
        or any(ord(char) < 32 or ord(char) == 127 or 0xD800 <= ord(char) <= 0xDFFF for char in value)
    ):
        raise ValueError(f"{field} must be a nonempty, trimmed string without control characters or surrogates")
    return value


def _source(value):
    url = _label(value, "source URL")
    try:
        parts = urlsplit(url)
        if (
            parts.scheme in ("http", "https") and parts.hostname and parts.port != 0
            and "@" not in parts.netloc and not any(char in url for char in "?#\\")
            and not any(char.isspace() for char in url)
        ):
            return url  # The observed URL is the exact key; do not normalize it.
    except ValueError:
        pass
    raise ValueError("source URL must be an HTTP(S) URL without credentials, query, fragment, or whitespace")


def _identity(obj):
    if type(obj.get("schema_version")) is not int or obj["schema_version"] != 1:
        raise ValueError("schema_version must be the integer 1")
    return _label(obj.get("device_id"), "device_id"), _label(obj.get("build_id"), "build_id")


def _load_descriptor(path):
    try:
        desc = _parse_object(path.read_text(encoding="utf-8"))
        _fields(desc, ("schema_version", "device_id", "build_id", "assets"))
        identity = _identity(desc)
        copies = {}
        for raw_source, entry in _object(desc["assets"], "assets").items():
            source = _source(raw_source)
            try:
                _fields(_object(entry, "asset entry"), ("file",), ("revision", "license"))
                file = path.parent / _label(entry["file"], "file")
                metadata = {
                    key: None if entry.get(key) is None else _label(entry[key], key)
                    for key in ("revision", "license")
                }
            except ValueError as exc:
                raise ValueError(f"{source}: {exc}") from exc
            copies[source] = (file, metadata)
    except OSError as exc:
        raise ValueError(f"descriptor: {exc.strerror}") from exc
    except ValueError as exc:
        raise ValueError(f"descriptor: {exc}") from exc
    return identity, copies


def _load_observations(paths, identity):
    """Validate the pinning projection, not unrelated trial metrics or outputs."""
    runs, sources, locations = {}, {}, {}
    for index, path in enumerate(paths, start=1):
        try:
            with path.open("rb") as lines:
                for line_no, line in enumerate(lines, start=1):
                    if not line.strip():
                        continue
                    location = f"export {index}, line {line_no}"
                    try:
                        row = _parse_object(line.decode("utf-8"))
                        if row.get("track") != "runtime" or row.get("evidence_kind") != "runtime_probe":
                            raise ValueError("expected a runtime probe export")
                        if _identity(row) != identity:
                            raise ValueError("device_id and build_id must match the descriptor")
                        run_id = _label(row.get("run_id"), "run_id")
                        if run_id in runs:
                            raise ValueError(f"duplicate run_id (first seen at {locations[run_id]})")
                        assets = _object(row.get("asset_bytes_by_source"), "asset_bytes_by_source")
                        for raw_source, size in assets.items():
                            source = _source(raw_source)
                            if type(size) is not int or not 1 <= size <= MAX_SAFE_INTEGER:
                                raise ValueError(f"{source}: reported size must be a positive safe integer")
                            if source in sources and size != sources[source][0]:
                                previous, first = sources[source]
                                raise ValueError(
                                    f"{source}: conflicting reported sizes ({size} versus {previous} at {first})"
                                )
                            sources.setdefault(source, (size, location))
                        runs[run_id] = assets
                        locations[run_id] = location
                    except ValueError as exc:
                        raise ValueError(f"{location}: {exc}") from exc
        except OSError as exc:
            raise ValueError(f"export {index}: {exc.strerror}") from exc
    if not runs:
        raise ValueError("no runtime probe rows supplied")
    if not sources:
        raise ValueError("no asset sources reported by the supplied probe runs")
    return runs, sources


def _pin_copy(path, expected_size):
    sha256, size = hashlib.sha256(), 0
    # Refuse directories and special files (e.g. opening a FIFO could block).
    if not stat.S_ISREG(path.stat().st_mode):
        raise ValueError("copy must be a regular file")
    with path.open("rb") as file:
        before = os.fstat(file.fileno())
        while chunk := file.read(CHUNK_SIZE):
            sha256.update(chunk)
            size += len(chunk)
        after = os.fstat(file.fileno())
    if (
        size != before.st_size or size != after.st_size
        or before.st_mtime_ns != after.st_mtime_ns or before.st_ctime_ns != after.st_ctime_ns
    ):
        raise ValueError("copy changed while being read")
    if size != expected_size:
        raise ValueError(f"size mismatch: copy has {size} bytes, probe reported {expected_size}")
    return {"size_bytes": size, "sha256": sha256.hexdigest()}


def build_manifest(descriptor, exports):
    """Return a path-free manifest after validating and hashing all copies."""
    (device_id, build_id), copies = _load_descriptor(descriptor)
    runs, observed = _load_observations(exports, (device_id, build_id))
    missing, extra = observed.keys() - copies.keys(), copies.keys() - observed.keys()
    if missing:
        raise ValueError(f"descriptor missing observed source(s): {', '.join(sorted(missing))}")
    if extra:
        raise ValueError(f"descriptor lists unobserved source(s): {', '.join(sorted(extra))}")
    assets = {}
    for source in sorted(observed):
        path, metadata = copies[source]
        try:
            assets[source] = {
                **_pin_copy(path, observed[source][0]),
                "recorded_metadata": metadata,
            }
        except OSError as exc:
            raise ValueError(f"{source}: could not read copy: {exc.strerror}") from exc
        except ValueError as exc:
            raise ValueError(f"{source}: {exc}") from exc
    return {
        "schema_version": 1,
        "device_id": device_id,
        "build_id": build_id,
        "observation_boundary": OBSERVATION_BOUNDARY,
        "assets": assets,
        "runs": [
            {"run_id": run_id, "asset_bytes_by_source": runs[run_id]}
            for run_id in sorted(runs)
        ],
    }


def main(argv=None):
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("descriptor", type=Path, help="copy descriptor JSON")
    parser.add_argument("exports", type=Path, nargs="+", help="probe JSONL export(s)")
    args = parser.parse_args(argv)
    try:
        manifest = build_manifest(args.descriptor, args.exports)
    except ValueError as exc:
        parser.exit(2, f"{parser.prog}: {exc}\n")
    sys.stdout.write(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
