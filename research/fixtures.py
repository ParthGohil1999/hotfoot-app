#!/usr/bin/env python3
"""Generate deterministic, original text/vision/RAG pilot fixtures."""

import argparse
import hashlib
import json
import struct
import zlib
from pathlib import Path


def png_chunk(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))


def square_png(color: tuple[int, int, int]) -> bytes:
    side, inset = 128, 32
    gray = bytes((205, 205, 205))
    background = b"\0" + gray * side
    square = b"\0" + gray * inset + bytes(color) * (side - 2 * inset) + gray * inset
    pixels = background * inset + square * (side - 2 * inset) + background * inset
    return (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", struct.pack(">IIBBBBB", side, side, 8, 2, 0, 0, 0))
        + png_chunk(b"IDAT", zlib.compress(pixels, 0))
        + png_chunk(b"IEND", b"")
    )


def write_fixtures(directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    entries = []
    for label, color in [("blue", (25, 55, 230)), ("red", (220, 25, 35))]:
        name = f"square-{label}.png"
        data = square_png(color)
        (directory / name).write_bytes(data)
        entries.append({
            "id": f"color-{label}", "file": name, "sha256": hashlib.sha256(data).hexdigest(),
            "prompt": "What color is the square at the center? Reply with one color word.",
            "answer": label, "width": 128, "height": 128,
        })
    document = b"The Alder classroom has a green rain gauge. Its calibration label is N7.\n"
    (directory / "alder.txt").write_bytes(document)
    manifest = {
        "status": "pilot_only",
        "vision": entries,
        "text": [
            {"id": "arith-01", "prompt": "What is 17 plus 26? Reply with the number only.", "answer": "43"},
        ],
        "rag": [{
            "id": "alder-v1", "file": "alder.txt", "sha256": hashlib.sha256(document).hexdigest(),
            "prompt": "According to the local Alder classroom document, what is the calibration label? Reply with the label only.",
            "answer": "N7", "relevant_document": "alder.txt",
        }],
    }
    (directory / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    # Select file-backed probes by the actual bytes, never by the claimed color.
    # Speech and retrieval rules need the operator's clip and corpus-ID mapping.
    rubric = {
        "schema_version": 1,
        "rubric_id": "wingman-smoke-v1",
        "fixtures": [
            {"workload": "text", "fixture_id": item["id"], "answer": item["answer"]}
            for item in manifest["text"]
        ] + [
            {"workload": "vision", "sha256": item["sha256"], "answer": item["answer"]}
            for item in entries
        ],
    }
    (directory / "rubric.json").write_text(json.dumps(rubric, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    write_fixtures(parser.parse_args().directory)
