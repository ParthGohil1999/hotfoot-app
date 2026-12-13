"""Export the two explanatory schematics as vector PDFs.

The layouts follow research/figures/*.mmd. They are not plots of pilot
measurements. Matplotlib embeds the font in the PDF (fonttype 42).
"""

from pathlib import Path

import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

OUT = Path(__file__).resolve().parent
INK = "#1F3A5F"
MUTED = "#5C5346"
PAPER = "#F7F5F1"
CARD = "#E4EAF2"
WARM = "#F3EFE6"


def box(ax, x, y, w, h, text, face, size=8.5):
    patch = FancyBboxPatch(
        (x, y),
        w,
        h,
        boxstyle="round,pad=0.02,rounding_size=0.08",
        facecolor=face,
        edgecolor=INK,
        linewidth=1.1,
    )
    ax.add_patch(patch)
    ax.text(
        x + w / 2,
        y + h / 2,
        text,
        ha="center",
        va="center",
        fontsize=size,
        color="#1A1A1A",
        linespacing=1.25,
    )
    return x + w / 2, y + h / 2


def region(ax, x, y, w, h, title):
    ax.add_patch(
        FancyBboxPatch(
            (x, y),
            w,
            h,
            boxstyle="round,pad=0.02,rounding_size=0.1",
            facecolor="none",
            edgecolor=INK,
            linewidth=1.3,
        )
    )
    ax.text(x + 0.15, y + h - 0.28, title, ha="left", va="center", fontsize=11, color=INK)


def arrow(ax, start, end, text="", style="-"):
    patch = FancyArrowPatch(
        start,
        end,
        arrowstyle="-|>",
        mutation_scale=11,
        linewidth=1.05,
        color=INK if style == "-" else MUTED,
        linestyle=style,
        connectionstyle="arc3,rad=0",
        shrinkA=2,
        shrinkB=2,
    )
    ax.add_patch(patch)
    if text:
        mx = (start[0] + end[0]) / 2
        my = (start[1] + end[1]) / 2
        ax.text(mx, my + 0.12, text, ha="center", va="bottom", fontsize=7.5, color=MUTED)


def hline(ax, x1, x2, y, text="", dashed=False, dy=0.14):
    color = MUTED if dashed else INK
    style = (0, (3, 2)) if dashed else "-"
    ax.add_patch(
        FancyArrowPatch(
            (x1, y),
            (x2, y),
            arrowstyle="-|>",
            mutation_scale=11,
            linewidth=1.05,
            color=color,
            linestyle=style,
            shrinkA=1,
            shrinkB=1,
        )
    )
    if text:
        ax.text((x1 + x2) / 2, y + dy, text, ha="center", va="bottom", fontsize=7.4, color=MUTED)


def figure_boundaries(path: Path):
    fig, ax = plt.subplots(figsize=(18.4, 9.6))
    ax.set_xlim(0, 18.4)
    ax.set_ylim(0, 9.6)
    ax.axis("off")
    fig.patch.set_facecolor("white")
    region(ax, 0.25, 0.35, 12.05, 8.95, "Handset")
    ax.text(13.15, 9.15, "Outside the handset", ha="left", va="center", fontsize=11, color=INK)

    def cell(x, y, w, h, text, face=CARD):
        return box(ax, x, y, w, h, text, face)

    spine_x, spine_w = 5.05, 3.7
    left_x, left_w = 0.45, 3.2
    side_x, side_w = 9.9, 2.15
    right_x, right_w = 13.2, 4.85
    row = {"launch": 7.7, "task": 6.15, "route": 4.4, "exec": 2.45, "present": 0.7}
    h = 1.05

    cell(spine_x, row["launch"], spine_w, h, "App launch:\nidentity and onboarding gates")
    cell(spine_x, row["task"], spine_w, h, "Text, photo, or voice task")
    cell(spine_x, row["route"], spine_w, h, "Model and tool routing")
    cell(left_x, row["route"], left_w, h, "SQLite / SQLCipher\nlocal records and retrieval")
    cell(spine_x, row["exec"], spine_w, h, "ExecuTorch runtime:\ngeneration, embeddings, STT or TTS")
    cell(side_x, row["exec"], side_w, h, "Provisioned model\nand auxiliary files")
    cell(spine_x, row["present"], spine_w, h, "Render answer or play audio")
    cell(side_x, row["present"], side_w, h, "Workflow\nmanagement")

    cell(right_x, row["launch"], right_w, h, "Firebase identity and workflow sync", WARM)
    cell(right_x, row["task"], right_w, h, "Authenticated capability drafting\nmay call Gemini", WARM)
    cell(right_x, row["route"] + 0.55, right_w, 0.85, "Optional MCP companion, local network", WARM)
    cell(right_x, row["route"] - 0.35, right_w, 0.8, "Network search and connectors", WARM)
    cell(right_x, row["exec"], right_w, h, "Model asset hosts", WARM)
    cell(right_x, row["present"], right_w, h, "Firebase workflow sync", WARM)

    spine_c = spine_x + spine_w / 2
    arrow(ax, (spine_c, row["launch"]), (spine_c, row["task"] + h))
    arrow(ax, (spine_c, row["task"]), (spine_c, row["route"] + h))
    arrow(ax, (spine_c, row["route"]), (spine_c, row["exec"] + h))
    arrow(ax, (spine_c, row["exec"]), (spine_c, row["present"] + h))

    mid = row["route"] + h / 2
    hline(ax, left_x + left_w, spine_x, mid + 0.16, "Retrieval")
    hline(ax, spine_x, left_x + left_w, mid - 0.16)
    hline(ax, side_x, spine_x + spine_w, row["exec"] + 0.72, "Load assets")

    hline(ax, spine_x + spine_w, right_x, row["launch"] + h / 2, "Identity path", dashed=True)
    hline(ax, spine_x + spine_w, right_x, row["task"] + h / 2, "Capability creation", dashed=True)
    hline(ax, spine_x + spine_w, right_x, row["route"] + 0.95, "LAN tool call", dashed=True)
    hline(ax, spine_x + spine_w, right_x, row["route"] + 0.05, "Network tools", dashed=True, dy=-0.32)
    hline(ax, right_x, side_x + side_w, row["exec"] + 0.28, "Provisioning", dashed=True, dy=-0.32)
    hline(ax, side_x + side_w, right_x, row["present"] + h / 2, "Workflow sync", dashed=True)

    fig.savefig(path, format="pdf")
    fig.savefig(path.with_suffix(".png"), dpi=120)
    plt.close(fig)


def chain(ax, labels, x, y, w, h, gap, face):
    centers = []
    for i, label in enumerate(labels):
        cx, cy = box(ax, x, y + i * (h + gap), w, h, label, face)
        centers.append((cx, cy, y + i * (h + gap), h))
    for i in range(len(centers) - 1):
        arrow(ax, (centers[i][0], centers[i][2] + centers[i][3]), (centers[i + 1][0], centers[i + 1][2]))
    return centers


def figure_deployment(path: Path):
    fig, ax = plt.subplots(figsize=(16.4, 7.5))
    ax.set_xlim(0, 16.4)
    ax.set_ylim(0, 7.5)
    ax.axis("off")
    fig.patch.set_facecolor("white")
    region(ax, 0.25, 3.9, 15.9, 3.3, "Cactus v2.0.1 — historical design, August 2026")
    region(ax, 0.25, 0.25, 15.9, 3.4, "ExecuTorch 0.9.3 — later source snapshot, December 2026")

    cactus = [
        "Upstream\ncheckpoint",
        "CQ conversion and packaging\ndocumented upstream",
        "Required runnable bundle\nnot recovered",
        "Swift/Kotlin bridge\nto C API",
    ]
    centers = []
    x0 = 0.5
    w, h, gap = 3.55, 1.2, 0.28
    y = 5.25
    for i, label in enumerate(cactus):
        cx, cy = box(ax, x0 + i * (w + gap), y, w, h, label, CARD)
        centers.append((cx, cy, x0 + i * (w + gap)))
    for i in range(2):
        arrow(ax, (centers[i][2] + w, centers[i][1]), (centers[i + 1][2], centers[i][1]))
    arrow(ax, (centers[2][2] + w, centers[2][1]), (centers[3][2], centers[3][1]), style=(0, (3, 2)))
    marker = box(ax, centers[2][2], 4.15, w, 0.7, "Starter install code wrote a marker, not weights", WARM)
    arrow(ax, (marker[0], 4.85), (centers[2][0], 5.15), style=(0, (1, 1.4)))

    current = [
        "torch.export",
        "Lower and partition\nfor a target backend",
        "Serialize .pte and\npackage auxiliary assets",
        "Catalog fetches\npre-exported variants",
        "React Native binding\ninvokes the runtime",
    ]
    w2, h2, gap2 = 2.95, 1.25, 0.22
    y2 = 1.15
    prev = None
    for i, label in enumerate(current):
        cx, cy = box(ax, 0.45 + i * (w2 + gap2), y2, w2, h2, label, CARD)
        if prev is not None:
            arrow(ax, (prev[0] + w2 / 2, prev[1]), (cx - w2 / 2, cy))
        prev = (cx, cy)

    fig.savefig(path, format="pdf")
    fig.savefig(path.with_suffix(".png"), dpi=120)
    plt.close(fig)


def main():
    plt.rcParams["pdf.fonttype"] = 42
    plt.rcParams["font.family"] = "DejaVu Sans"
    figure_boundaries(OUT / "Figure_1.pdf")
    figure_deployment(OUT / "Figure_2.pdf")


if __name__ == "__main__":
    main()
