"""Summarize local schema-v1 trial logs: analyze.py LOG [...] --out-dir DIR.

Writes summary.json and SVG reports where observations support them. Use "-" for stdin.
Egress fields are passive observations from an owned test network; this tool
does not collect traffic or make network requests.
"""

import argparse
from collections import Counter, defaultdict
from contextlib import nullcontext
import json
import math
from pathlib import Path
import random
import sys
from tempfile import TemporaryDirectory
import xml.etree.ElementTree as ET


ENUMS = {
    "track": ("runtime", "app"),
    "workload": ("text", "vision", "voice", "rag", "stt", "tts", "embedding"),
    "condition": (
        "warm", "process_cold", "sustained", "offline_relaunch", "offline_reboot",
        "missing_assets", "unrestorable_session", "dropout", "first_install", "degraded",
    ),
    "network": ("offline", "online", "degraded", "dropout"),
    "outcome": ("ok", "wrong", "timeout", "error", "fallback", "blocked"),
}
IDENTIFIERS = ("run_id", "session_id", "device_id", "build_id", "fixture_id", "model_id")
COUNT_METRICS = (
    "native_token_count", "peak_memory_bytes", "idle_memory_bytes",
    "egress_attempts", "egress_bytes",
)
NUMBER_METRICS = (
    "js_first_chunk_ms", "native_ttft_ms", "native_decode_ms",
    "model_load_ms", "prefill_ms", "first_render_ms", "retrieval_ms", "audio_seconds",
    "gross_energy_j", "idle_energy_j", "temp_c",
)
GROUP_FIELDS = ("device_id", "build_id", "model_id", "track", "workload", "condition", "network")
COMPARISON_FIELDS = (
    "device_id", "build_id", "model_id", "workload", "fixture_id", "condition", "network",
)
TAILS = {"p95": (0.95, 40), "p99": (0.99, 200)}
EMPTY_MESSAGE = "No device results: no attempted trials were provided."


def _label(value, field):
    if not isinstance(value, str) or not value.strip() or any(
        ord(char) < 32 or 0xD800 <= ord(char) <= 0xDFFF or ord(char) in (0xFFFE, 0xFFFF)
        for char in value
    ):
        raise ValueError(f"{field} must be a nonempty string without control or invalid Unicode characters")
    return value


def _number(value, field, *, integer=False, signed=False):
    if value is None:
        return value
    allowed = (int,) if integer else (int, float)
    if type(value) not in allowed:
        raise ValueError(f"{field} must be {'an integer' if integer else 'a number'} or null")
    try:
        finite = math.isfinite(value)
    except OverflowError:
        finite = False
    if not finite or (not signed and value < 0):
        requirement = "finite" if signed else "finite and nonnegative"
        raise ValueError(f"{field} must be {requirement}")
    return value if integer else float(value or 0)


def _trace_metrics(trace, eligible):
    """Derive study endpoints from a complete, eligible steady-clock trace."""
    if not isinstance(trace, dict):
        raise ValueError("native_trace must be an object or null")
    if type(trace.get("version")) is not int or trace["version"] != 1 or trace.get("clock") != "steady_clock":
        raise ValueError("native_trace requires version 1 and steady_clock")
    for field in ("prefill_start_us", "prefill_end_us", "completed", "truncated", "tokens"):
        if field not in trace:
            raise ValueError(f"native_trace.{field} is missing")
    if type(trace["completed"]) is not bool or type(trace["truncated"]) is not bool:
        raise ValueError("native_trace completion and truncation flags must be booleans")
    if not isinstance(trace["tokens"], list):
        raise ValueError("native_trace.tokens must be a list")
    start = _number(trace["prefill_start_us"], "native_trace.prefill_start_us", integer=True)
    end = _number(trace["prefill_end_us"], "native_trace.prefill_end_us", integer=True)
    if end is not None and (start is None or end < start):
        raise ValueError("native_trace prefill markers are out of order")
    if trace["completed"] and end is None:
        raise ValueError("a completed native_trace requires prefill markers")
    previous = end
    tokens = []
    for event in trace["tokens"]:
        if not isinstance(event, dict) or type(event.get("eos")) is not bool:
            raise ValueError("native_trace token events require an EOS flag")
        token = _number(event.get("id"), "native_trace token ID", integer=True)
        stamp = _number(event.get("at_us"), "native_trace token time", integer=True)
        if token is None or stamp is None or previous is None or stamp < previous:
            raise ValueError("native_trace token events are missing values or out of order")
        previous = stamp
        if not event["eos"]:
            tokens.append(stamp)
    valid = eligible and trace["completed"] and not trace["truncated"]
    return {
        "native_token_count": len(tokens) if valid else None,
        "prefill_ms": (end - start) / 1000 if valid else None,
        "native_ttft_ms": tokens[0] / 1000 if valid and tokens else None,
        "native_decode_ms": (
            (tokens[-1] - tokens[0]) / 1000
            if valid and len(tokens) > 1 and tokens[-1] > tokens[0] else None
        ),
    }


def validate(row):
    """Return recognized, normalized v1 fields, raising ValueError on an invalid row."""
    if not isinstance(row, dict):
        raise ValueError("expected a JSON object")
    for field in ("schema_version", *IDENTIFIERS, "pair_id", *ENUMS, "latency_ms"):
        if field not in row:
            raise ValueError(f"missing required field {field}")
    if type(row["schema_version"]) is not int or row["schema_version"] != 1:
        raise ValueError("schema_version must be the integer 1")
    trial = {"schema_version": 1}
    for field in IDENTIFIERS:
        trial[field] = _label(row[field], field)
    trial["pair_id"] = None if row["pair_id"] is None else _label(row["pair_id"], "pair_id")
    for field, choices in ENUMS.items():
        if row[field] not in choices:
            raise ValueError(f"{field} must be one of: {', '.join(choices)}")
        trial[field] = row[field]
    trial["latency_ms"] = _number(row["latency_ms"], "latency_ms")
    for field in COUNT_METRICS:
        trial[field] = _number(row.get(field), field, integer=True)
    for field in NUMBER_METRICS:
        trial[field] = _number(row.get(field), field, signed=field == "temp_c")
    if row.get("native_trace") is not None:
        for field, measured in _trace_metrics(row["native_trace"], trial["outcome"] in ("ok", "wrong")).items():
            reported = trial[field]
            if reported is not None and reported != measured:
                raise ValueError(f"{field} conflicts with native_trace")
            trial[field] = measured
    thermal = row.get("thermal_state")
    trial["thermal_state"] = None if thermal is None else _label(thermal, "thermal_state")
    quality = row.get("quality_pass")
    if quality is not None and type(quality) is not bool:
        raise ValueError("quality_pass must be a boolean or null")
    trial["quality_pass"] = quality
    return trial


def _invalid_constant(value):
    raise ValueError(f"{value} is not valid JSON")


def load_trials(sources):
    """Read (source name, lines) pairs; run_id must be unique across all sources."""
    trials = []
    seen = {}
    for source, lines in sources:
        for line_no, line in enumerate(lines, start=1):
            if not line.strip():
                continue
            location = f"{source}:{line_no}"
            try:
                row = validate(json.loads(line, parse_constant=_invalid_constant))
                run_id = row["run_id"]
                if run_id in seen:
                    raise ValueError(f"duplicate run_id {run_id!r} (first seen at {seen[run_id]})")
            except ValueError as exc:
                raise ValueError(f"{location}: {exc}") from exc
            seen[run_id] = location
            trials.append(row)
    return trials


def _percentile(ordered, fraction):
    position = (len(ordered) - 1) * fraction
    lower = int(position)
    remainder = position - lower
    if not remainder:
        return ordered[lower]
    lo, hi = ordered[lower], ordered[lower + 1]
    if lo == hi:
        return lo
    return lo * (1 - remainder) + hi * remainder


def distribution(values):
    ordered = sorted(value for value in values if value is not None)
    stats = dict.fromkeys(("median", "q1", "q3", "iqr"))
    stats["n"] = len(ordered)
    if ordered:
        q1, median, q3 = (_percentile(ordered, p) for p in (0.25, 0.5, 0.75))
        iqr = q3 - q1
        stats.update(q1=q1, median=median, q3=q3, iqr=None if iqr == math.inf else iqr)
        for name, (fraction, minimum) in TAILS.items():
            if len(ordered) >= minimum:
                stats[name] = _percentile(ordered, fraction)
    return stats


def _qualified(row):
    return row["outcome"] == "ok" and row["quality_pass"] is True


def _difference(row, left, right):
    if row[left] is not None and row[right] is not None:
        return row[left] - row[right]
    return None


def _egress(rows, field):
    metrics = [row[field] for row in rows]
    stats = distribution(metrics)
    stats.update(
        missing=len(rows) - stats["n"],
        observed_zero=sum(value == 0 for value in metrics),
        observed_nonzero=sum(value is not None and value > 0 for value in metrics),
    )
    return stats


def _session_bootstrap(samples, statistic, config):
    """Resample whole sessions within a phone/cell, never individual attempts."""
    clusters = [list(samples[key]) for key in sorted(samples)]
    n = len(clusters)
    if not config or n < config[1]:
        return None
    replicates, _, seed = config
    rng = random.Random(seed)
    estimates = sorted(
        statistic([sample for _ in range(n) for sample in clusters[rng.randrange(n)]])
        for _ in range(replicates)
    )
    lower, upper = _percentile(estimates, 0.025), _percentile(estimates, 0.975)
    if lower == upper:
        return None  # Do not publish a point-width interval for a degenerate sample.
    return {
        "lower": lower, "upper": upper,
        "level": 0.95, "sessions": n, "replicates": replicates,
    }


def _native_decode_tps(row):
    count, duration = row["native_token_count"], row["native_decode_ms"]
    if row["outcome"] != "ok" or count is None or count < 2 or not duration:
        return None
    rate = (count - 1) / duration * 1000
    return rate if math.isfinite(rate) else None


def _summarize_group(key, rows, bootstrap):
    ok = [row for row in rows if row["outcome"] == "ok"]
    qualified = [row for row in ok if _qualified(row)]
    completion = defaultdict(list)
    for row in rows:
        completion[row["session_id"]].append(_qualified(row))
    outcomes = Counter(row["outcome"] for row in rows)
    thermal = Counter(row["thermal_state"] for row in rows if row["thermal_state"] is not None)
    optional = {
        field: distribution(row[field] for row in rows)
        for field in (*COUNT_METRICS, *NUMBER_METRICS)
        if field not in ("egress_attempts", "egress_bytes")
    }
    optional["net_energy_j"] = distribution(
        _difference(row, "gross_energy_j", "idle_energy_j") for row in rows
    )
    optional["relative_peak_memory_bytes"] = distribution(
        _difference(row, "peak_memory_bytes", "idle_memory_bytes") for row in rows
    )
    optional["native_decode_tps"] = distribution(_native_decode_tps(row) for row in rows)
    return {
        **dict(zip(GROUP_FIELDS, key)),
        "attempts": len(rows),
        "outcomes": {outcome: outcomes[outcome] for outcome in ENUMS["outcome"]},
        "qualified_successes": len(qualified),
        "qualified_completion": {
            "rate": len(qualified) / len(rows),
            "sessions": len(completion),
            "session_clustered_ci": _session_bootstrap(completion, lambda x: sum(x) / len(x), bootstrap),
        },
        "ok_quality_failed": sum(row["quality_pass"] is False for row in ok),
        "ok_quality_inconclusive": sum(row["quality_pass"] is None for row in ok),
        "latency_ms": distribution(row["latency_ms"] for row in ok),
        "qualified_latency_ms": distribution(row["latency_ms"] for row in qualified),
        "optional_metrics": optional,
        "thermal_state": {"observed": dict(thermal), "missing": len(rows) - sum(thermal.values())},
        "egress_attempts": _egress(rows, "egress_attempts"),
        "egress_bytes": _egress(rows, "egress_bytes"),
    }


def _paired(trials, bootstrap):
    candidates = defaultdict(lambda: defaultdict(list))
    for row in trials:
        if row["pair_id"] is not None:
            key = tuple(row[field] for field in COMPARISON_FIELDS) + (row["session_id"], row["pair_id"])
            candidates[key][row["track"]].append(row)

    pair_counts = defaultdict(Counter)
    completions = defaultdict(Counter)
    deltas = defaultdict(lambda: defaultdict(list))
    for key, tracks in candidates.items():
        comparison = key[:-2]
        app, runtime = tracks["app"], tracks["runtime"]
        counts = pair_counts[comparison]
        if len(app) > 1 or len(runtime) > 1:
            counts["ambiguous"] += 1
        elif not app or not runtime:
            counts["unmatched"] += 1
        else:
            app_ok, runtime_ok = _qualified(app[0]), _qualified(runtime[0])
            completions[comparison][
                "both" if app_ok and runtime_ok else "app_only" if app_ok else "runtime_only" if runtime_ok else "neither"
            ] += 1
            if app_ok and runtime_ok and all(row["latency_ms"] is not None for row in (app[0], runtime[0])):
                counts["usable"] += 1
                deltas[comparison][key[-2]].append(app[0]["latency_ms"] - runtime[0]["latency_ms"])
            else:
                counts["unusable"] += 1

    result = []
    for key, counts in sorted(pair_counts.items()):
        sessions = deltas[key]
        differences = [delta for values in sessions.values() for delta in values]
        result.append({
            **dict(zip(COMPARISON_FIELDS, key)),
            "pair_counts": {status: counts[status] for status in ("usable", "unmatched", "ambiguous", "unusable")},
            "paired_qualified_completion": {
                status: completions[key][status] for status in ("both", "app_only", "runtime_only", "neither")
            },
            "app_slower": sum(delta > 0 for delta in differences),
            "app_faster": sum(delta < 0 for delta in differences),
            "equal": sum(delta == 0 for delta in differences),
            "app_minus_runtime_latency_ms": distribution(differences),
            "usable_sessions": len(sessions),
            "median_session_clustered_ci_ms": _session_bootstrap(
                sessions, lambda x: _percentile(sorted(x), 0.5), bootstrap,
            ),
        })
    return result


def summarize(trials, *, bootstrap=None):
    groups = defaultdict(list)
    for row in trials:
        groups[tuple(row[field] for field in GROUP_FIELDS)].append(row)
    return {
        "schema_version": 1,
        "status": "ok" if trials else "no_device_results",
        "message": None if trials else EMPTY_MESSAGE,
        "attempts": len(trials),
        "attempts_without_pair_id": sum(row["pair_id"] is None for row in trials),
        "definitions": {
            "qualified_success": "Outcome ok and quality_pass true; missing/null quality is inconclusive.",
            "latency_ms": "Measured latency on outcome ok, including failed or inconclusive quality.",
            "qualified_latency_ms": "Measured latency on qualified successes only.",
            "optional_metrics": "Observed values across all attempts, including failures; n counts observations.",
            "egress": "Passive observations on an owned test network; missing is not zero.",
            "net_energy_j": "Gross minus idle energy, only when both were observed; can be negative.",
            "paired_latency": "App minus runtime latency. Both must be qualified and timed; exactly one row per track and match key.",
            "native_decode_tps": "(native_token_count - 1) / (native_decode_ms / 1000) on outcome-ok rows with at least two eligible tokens and positive native elapsed time.",
            "native_trace": (
                "When a raw trace is attached, recompute native timing from ordered steady-clock marks; "
                "reject inconsistent fields. Incomplete, truncated or ineligible traces do not supply timing."
            ),
            "session_clustered_ci": (
                "Optional 95% percentile bootstrap within a handset and cell, resampling whole sessions; "
                "requires the specified minimum of independent sessions; degenerate intervals are not reported. "
                "Does not quantify hardware-population uncertainty."
            ),
            "bootstrap": dict(zip(("replicates", "minimum_sessions", "seed"), bootstrap)) if bootstrap else None,
            "percentiles": "Linear interpolation at (n - 1) × fraction. IQR is Q3 minus Q1.",
            "tail_minimum_n": {name: minimum for name, (_, minimum) in TAILS.items()},
        },
        "groups": [_summarize_group(key, rows, bootstrap) for key, rows in sorted(groups.items())],
        "paired": _paired(trials, bootstrap),
    }


def latency_svg(summary):
    """Render group medians without substituting zero for missing observations."""
    groups = summary["groups"]
    if not groups:
        return None
    labels = [
        " / ".join(group[field] for field in GROUP_FIELDS)
        for group in groups
    ]
    x, plot_width = 28, 510
    width = max(880, max(len(label) for label in labels) * 11 + 2 * x)
    height = 120 + 57 * len(groups)
    metric = "qualified_latency_ms"
    scale = max((group[metric]["q3"] or 0 for group in groups), default=0)
    root = ET.Element("svg", {
        "xmlns": "http://www.w3.org/2000/svg", "role": "img", "aria-labelledby": "title desc",
        "viewBox": f"0 0 {width} {height}", "font-family": "system-ui, sans-serif",
    })
    ET.SubElement(root, "title", id="title").text = "Median latency by trial group (ms)"
    ET.SubElement(root, "desc", id="desc").text = (
        "Median and interquartile range of qualified latency. Labels show device, build, model, "
        "track, workload, condition and network. Missing medians have no mark."
    )
    ET.SubElement(root, "rect", width="100%", height="100%", fill="white")

    def text(y, label, size="13", *, at=x, color="#172033"):
        ET.SubElement(root, "text", x=str(at), y=str(y), fill=color, **{"font-size": size}).text = label

    text(32, "Median latency by trial group (ms)", "22")
    text(55, "Timed qualified completions only. Dot: median. Line: interquartile range.")
    text(76, "Device / build / model / track / workload / condition / network", color="#435168")
    if any(group[metric]["n"] for group in groups):
        for fraction in ((0, 0.25, 0.5, 0.75, 1) if scale > 0 else (0,)):
            tick = x + fraction * plot_width
            ET.SubElement(root, "line", {
                "x1": str(tick), "x2": str(tick), "y1": "105", "y2": str(height - 12),
                "stroke": "#e0e6ee",
            })
            text(100, f"{fraction * scale:.3g}", "11", at=tick)

    for index, (group, label) in enumerate(zip(groups, labels)):
        y = 124 + 57 * index
        text(y, label)
        stats = group[metric]
        median = stats["median"]
        if median is not None:
            def at(value):
                return str(x + value / scale * plot_width if scale else x)

            ET.SubElement(root, "line", {
                "x1": at(stats["q1"]), "x2": at(stats["q3"]), "y1": str(y + 13), "y2": str(y + 13),
                "stroke": "#2458ab", "stroke-width": "3",
            })
            ET.SubElement(root, "circle", cx=at(median), cy=str(y + 13), r="4", fill="#2458ab")
        measured = f"{median:.4g} ms (n={stats['n']})" if median is not None else "No measured qualified latency (n=0)"
        text(
            y + 18, f"{measured} | {group['qualified_successes']}/{group['attempts']} qualified",
            "12", at=x + plot_width + 16,
        )
    ET.indent(root)
    return ET.tostring(root, encoding="unicode", xml_declaration=True) + "\n"


def completion_svg(summary):
    """Render an observed completion grid; a missing cell is not a failed task."""
    app = [group for group in summary["groups"] if group["track"] == "app"]
    if not app:
        return None
    fields = ("device_id", "build_id", "model_id", "workload")
    keys = sorted({tuple(group[field] for field in fields) for group in app})
    conditions = sorted({(group["condition"], group["network"]) for group in app})
    matrix = {
        (tuple(group[field] for field in fields), (group["condition"], group["network"])): group
        for group in app
    }
    labels = [" / ".join(key) for key in keys]
    left = max(300, max(map(len, labels)) * 9 + 35)
    cell_width = max(150, max(len(c) for c, _ in conditions) * 9 + 30)
    width, height = left + cell_width * len(conditions) + 32, 148 + 34 * len(keys)
    root = ET.Element("svg", {
        "xmlns": "http://www.w3.org/2000/svg", "role": "img", "aria-labelledby": "title desc",
        "viewBox": f"0 0 {width} {height}", "font-family": "system-ui, sans-serif",
    })
    ET.SubElement(root, "title", id="title").text = "Qualified app completion by network and provisioning condition"
    ET.SubElement(root, "desc", id="desc").text = (
        "Each observed cell shows qualified completions over attempted tasks. A dash means no attempts recorded."
    )
    ET.SubElement(root, "rect", width="100%", height="100%", fill="white")

    def text(x, y, label, size="13", anchor="start"):
        ET.SubElement(root, "text", x=str(x), y=str(y), fill="#172033", **{
            "font-size": size, "text-anchor": anchor,
        }).text = label

    text(20, 32, "Qualified app completion", "22")
    text(20, 55, "Qualified / attempted tasks. A dash means no attempts recorded.")
    text(20, 105, "Device / build / model / workload")
    for column, (condition, network) in enumerate(conditions):
        x = left + (column + 0.5) * cell_width
        text(x, 92, condition.replace("_", " "), anchor="middle")
        text(x, 111, network, anchor="middle")
    for row, (key, label) in enumerate(zip(keys, labels)):
        y = 124 + row * 34
        text(20, y + 20, label)
        for column, condition in enumerate(conditions):
            x = left + column * cell_width
            group = matrix.get((key, condition))
            label = "—" if group is None else f"{group['qualified_successes']}/{group['attempts']}"
            fill = "#f4f4f4" if group is None else "#f5e3d6" if not group["qualified_successes"] else "#d7e9f8"
            ET.SubElement(root, "rect", x=str(x + 2), y=str(y), width=str(cell_width - 4), height="28", fill=fill)
            text(x + cell_width / 2, y + 20, label, anchor="middle")
    ET.indent(root)
    return ET.tostring(root, encoding="unicode", xml_declaration=True) + "\n"


def paired_latency_svg(summary):
    """Signed paired differences among usable pairs, with an explicit zero line."""
    metric = "app_minus_runtime_latency_ms"
    pairs = [pair for pair in summary["paired"] if pair[metric]["n"]]
    if not pairs:
        return None
    labels = [" / ".join(pair[field] for field in COMPARISON_FIELDS) for pair in pairs]
    x, plot_width = 28, 520
    width = max(1040, max(map(len, labels)) * 11 + 2 * x)
    height = 134 + 58 * len(pairs)
    scale = max(abs(pair[metric][quantile]) for pair in pairs for quantile in ("q1", "q3"))
    root = ET.Element("svg", {
        "xmlns": "http://www.w3.org/2000/svg", "role": "img", "aria-labelledby": "title desc",
        "viewBox": f"0 0 {width} {height}", "font-family": "system-ui, sans-serif",
    })
    ET.SubElement(root, "title", id="title").text = "Matched latency difference (app minus runtime)"
    ET.SubElement(root, "desc", id="desc").text = (
        "Only usable pairs are shown. Negative differences favor the app. A dot is the median; the horizontal line is the IQR."
    )
    ET.SubElement(root, "rect", width="100%", height="100%", fill="white")

    def at(value):
        return x + plot_width * (0.5 + 0.5 * (value / scale if scale else 0))

    def text(x_at, y, label, size="13"):
        ET.SubElement(root, "text", x=str(x_at), y=str(y), fill="#172033", **{"font-size": size}).text = label

    text(x, 32, "Matched latency: app minus runtime (ms)", "22")
    text(x, 54, "Qualified and timed on both tracks. Median and IQR. Left of zero: faster app endpoint.")
    text(x, 76, "Device / build / model / task / fixture / condition / network")
    for fraction in ((-1, -0.5, 0, 0.5, 1) if scale > 0 else (0,)):
        mark = str(at(fraction * scale))
        ET.SubElement(root, "line", {
            "x1": mark, "x2": mark, "y1": "105", "y2": str(height - 12),
            "stroke": "#8292a8" if fraction == 0 else "#e0e6ee",
        })
        text(float(mark), 101, f"{fraction * scale:.3g}", "11")

    for index, (pair, label) in enumerate(zip(pairs, labels)):
        y = 124 + index * 58
        text(x, y, label)
        stats = pair[metric]
        ET.SubElement(root, "line", {
            "x1": str(at(stats["q1"])), "x2": str(at(stats["q3"])),
            "y1": str(y + 13), "y2": str(y + 13), "stroke": "#2458ab", "stroke-width": "3",
        })
        ET.SubElement(
            root, "circle", cx=str(at(stats["median"])), cy=str(y + 13), r="4", fill="#2458ab",
        )
        text(x + plot_width + 16, y + 18,
             f"{stats['median']:.4g} ms (n={stats['n']}, sessions={pair['usable_sessions']})", "12")
    ET.indent(root)
    return ET.tostring(root, encoding="unicode", xml_declaration=True) + "\n"


def _inputs(paths):
    for name in paths:
        with nullcontext(sys.stdin) if name == "-" else Path(name).open(encoding="utf-8") as lines:
            yield ("stdin" if name == "-" else name), lines


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("inputs", nargs="+", metavar="LOG", help="UTF-8 NDJSON files (or - for stdin)")
    parser.add_argument("--out-dir", "--output-dir", required=True, type=Path, help="directory for report files")
    parser.add_argument(
        "--bootstrap", type=int, default=0, metavar="REPLICATES",
        help="enable session-clustered intervals with this many resamples (0 disables them)",
    )
    parser.add_argument("--minimum-sessions", type=int, default=10)
    parser.add_argument("--seed", type=int, default=0)
    args = parser.parse_args(argv)
    if args.bootstrap != 0 and args.bootstrap < 1000:
        parser.error("--bootstrap must be 0 or at least 1000")
    if args.minimum_sessions < 2:
        parser.error("--minimum-sessions must be at least 2")
    bootstrap = (args.bootstrap, args.minimum_sessions, args.seed) if args.bootstrap else None
    if args.inputs.count("-") > 1:
        parser.error("stdin may only be specified once")
    summary_path = args.out_dir / "summary.json"
    charts = {
        args.out_dir / "latency.svg": latency_svg,
        args.out_dir / "completion.svg": completion_svg,
        args.out_dir / "paired-latency.svg": paired_latency_svg,
    }
    try:
        input_paths = {Path(name).resolve() for name in args.inputs if name != "-"}
        paths = (summary_path, *charts)
        if input_paths & {path.resolve() for path in paths}:
            parser.error("report paths must not overwrite an input file")
        for path in paths:
            if path.is_dir():
                parser.error(f"report path is a directory: {path}")
        summary = summarize(load_trials(_inputs(args.inputs)), bootstrap=bootstrap)
        report = json.dumps(summary, indent=2, sort_keys=True, allow_nan=False) + "\n"
        reports = {summary_path: report, **{path: render(summary) for path, render in charts.items()}}
        args.out_dir.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=args.out_dir) as staging:
            for path, contents in reports.items():
                if contents is not None:
                    (Path(staging) / path.name).write_text(contents, encoding="utf-8")
            for path in (*charts, summary_path):
                if reports[path] is None:
                    path.unlink(missing_ok=True)
                else:
                    (Path(staging) / path.name).replace(path)
    except (OSError, ValueError) as exc:
        parser.exit(2, f"{parser.prog}: {exc}\n")
    print(summary["message"] or f"Summarized {summary['attempts']} attempted trials.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
