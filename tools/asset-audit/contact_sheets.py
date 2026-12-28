#!/usr/bin/env python3
"""Temporary contact sheets for the visual audit (not committed to the repo).

Covers raster images, every GIF frame, every embedded ICO size and SVG
rasterization. The output manifest records what was actually inspected.
"""
from __future__ import annotations

import argparse
import io
import json
import math
import os
from typing import Any

from PIL import Image, ImageDraw

try:
    import cairosvg
except ImportError:  # pragma: no cover - optional dependency
    cairosvg = None


def checker(width: int, height: int, size: int = 8) -> Image.Image:
    image = Image.new("RGB", (width, height), (210, 210, 210))
    draw = ImageDraw.Draw(image)
    for y in range(0, height, size):
        for x in range(0, width, size):
            if (x // size + y // size) % 2:
                draw.rectangle([x, y, x + size - 1, y + size - 1], fill=(160, 160, 160))
    return image


def rasterize_svg(path: str, width: int = 512) -> Image.Image:
    if cairosvg is None:
        raise RuntimeError("cairosvg no esta instalado; no se puede rasterizar SVG")
    data = cairosvg.svg2png(url=path, output_width=width)
    return Image.open(io.BytesIO(data)).convert("RGBA")


def preview_image(path: str, frame: int | None = None) -> Image.Image:
    lower = path.lower()
    if lower.endswith(".svg"):
        return rasterize_svg(path)
    with Image.open(path) as image:
        if image.format == "GIF":
            image.seek(frame or 0)
            image.load()
        elif image.format == "ICO":
            sizes = sorted(image.ico.sizes(), key=lambda size: size[0] * size[1])
            if sizes:
                image.size = sizes[-1]
                image.load()
        return image.convert("RGBA")


def make_sheet(items: list[dict[str, Any]], source: str, output: str, cell: int, cols: int, zoom: int, tile3: bool) -> None:
    rows = math.ceil(len(items) / cols) if items else 0
    width = cols * (cell + 8) + 8
    height = rows * (cell + 22) + 8
    sheet = Image.new("RGB", (width, height), (28, 28, 32))
    draw = ImageDraw.Draw(sheet)
    for index, item in enumerate(items):
        x = 8 + (index % cols) * (cell + 8)
        y = 8 + (index // cols) * (cell + 22)
        try:
            image = preview_image(os.path.join(source, item["path"]))
            if tile3:
                tile = Image.new("RGBA", (image.width * 3, image.height * 3))
                for ty in range(3):
                    for tx in range(3):
                        tile.paste(image, (tx * image.width, ty * image.height))
                image = tile
            if zoom > 1:
                image = image.resize((image.width * zoom, image.height * zoom), Image.NEAREST)
            image.thumbnail((cell, cell), Image.NEAREST)
            background = checker(image.width, image.height)
            background.paste(image, (0, 0), image)
            sheet.paste(background, (x + (cell - image.width) // 2, y + (cell - image.height) // 2))
        except Exception:
            draw.text((x + 4, y + 4), "ERROR", fill=(255, 80, 80))
        draw.text((x, y + cell + 2), os.path.basename(item["path"])[:26], fill=(230, 230, 230))
    sheet.save(output)


def make_gif_sheet(path: str, output: str, cell: int, max_frames: int) -> dict[str, Any]:
    with Image.open(path) as image:
        total = getattr(image, "n_frames", 1)
        indices = list(range(total))
        if total > max_frames:
            step = max(1, total // max_frames)
            indices = list(range(0, total, step))[:max_frames]
        frames = []
        errors = []
        for index in indices:
            try:
                image.seek(index)
                image.load()
                frames.append((index, image.convert("RGBA").copy(), image.info.get("duration")))
            except Exception as exc:  # pragma: no cover - corrupt frame
                errors.append({"frame": index, "error": str(exc)})
    cols = min(8, max(1, len(frames)))
    rows = math.ceil(len(frames) / cols) if frames else 0
    width = cols * (cell + 8) + 8
    height = rows * (cell + 22) + 8
    sheet = Image.new("RGB", (width, height), (28, 28, 32))
    draw = ImageDraw.Draw(sheet)
    for index, (frame_index, frame, duration) in enumerate(frames):
        x = 8 + (index % cols) * (cell + 8)
        y = 8 + (index // cols) * (cell + 22)
        frame.thumbnail((cell, cell), Image.NEAREST)
        background = checker(frame.width, frame.height)
        background.paste(frame, (0, 0), frame)
        sheet.paste(background, (x + (cell - frame.width) // 2, y + (cell - frame.height) // 2))
        label = f"f{frame_index} {duration or '?'}ms"
        draw.text((x, y + cell + 2), label[:26], fill=(230, 230, 230))
    sheet.save(output)
    return {"path": path, "frames_total": total, "frames_shown": len(frames), "errors": errors}


def make_ico_sheet(path: str, output: str, cell: int) -> dict[str, Any]:
    with Image.open(path) as image:
        sizes = sorted(image.ico.sizes(), key=lambda size: size[0] * size[1])
        frames = []
        errors = []
        for size in sizes:
            try:
                image.size = size
                image.load()
                frames.append((size, image.convert("RGBA").copy()))
            except Exception as exc:  # pragma: no cover - corrupt ICO entry
                errors.append({"size": list(size), "error": str(exc)})
    cols = min(8, max(1, len(frames)))
    rows = math.ceil(len(frames) / cols) if frames else 0
    width = cols * (cell + 8) + 8
    height = rows * (cell + 22) + 8
    sheet = Image.new("RGB", (width, height), (28, 28, 32))
    draw = ImageDraw.Draw(sheet)
    for index, (size, frame) in enumerate(frames):
        x = 8 + (index % cols) * (cell + 8)
        y = 8 + (index // cols) * (cell + 22)
        frame.thumbnail((cell, cell), Image.NEAREST)
        background = checker(frame.width, frame.height)
        background.paste(frame, (0, 0), frame)
        sheet.paste(background, (x + (cell - frame.width) // 2, y + (cell - frame.height) // 2))
        draw.text((x, y + cell + 2), f"{size[0]}x{size[1]}", fill=(230, 230, 230))
    sheet.save(output)
    return {"path": path, "sizes": [list(size) for size, _ in frames], "errors": errors}


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate contact sheets per asset category.")
    parser.add_argument("--source", required=True)
    parser.add_argument("--catalog", help="Catalog JSON (default: <source>/assets/catalog/ASSET_CATALOG.json)")
    parser.add_argument("--out", default="asset-audit-sheets")
    parser.add_argument("--cell", type=int, default=150)
    parser.add_argument("--cols", type=int, default=8)
    parser.add_argument("--max-per-sheet", type=int, default=48)
    parser.add_argument("--max-gif-frames", type=int, default=64)
    parser.add_argument("--zoom", type=int, default=1, help="Nearest-neighbour zoom applied before fitting the cell")
    parser.add_argument("--tile-3x3", action="store_true", help="Tile each image 3x3 to inspect seams")
    parser.add_argument("--categories", nargs="*", help="Only these category names")
    parser.add_argument("--no-gif-frames", action="store_true", help="Skip per-GIF all-frame sheets")
    parser.add_argument("--no-ico-sizes", action="store_true", help="Skip per-ICO size sheets")
    parser.add_argument("--svg-width", type=int, default=512, help="Raster width for SVG previews")
    args = parser.parse_args()

    catalog_path = args.catalog or os.path.join(args.source, "assets", "catalog", "ASSET_CATALOG.json")
    with open(catalog_path, encoding="utf-8") as handle:
        catalog = json.load(handle)

    records = [
        record
        for record in catalog["recursos"]
        if not args.categories or record["category"] in args.categories
    ]
    by_category: dict[str, list[dict[str, Any]]] = {}
    for record in records:
        if record["path"].lower().endswith((".png", ".gif", ".ico", ".svg")):
            by_category.setdefault(record["category"], []).append(record)

    os.makedirs(args.out, exist_ok=True)
    report: dict[str, Any] = {
        "source": os.path.abspath(args.source),
        "svg": {"records": 0, "rasterized": 0, "errors": []},
        "gif": {"records": 0, "frames_total": 0, "sheets": 0, "errors": []},
        "ico": {"records": 0, "sheets": 0, "errors": []},
        "categories": {},
    }

    for category, items in sorted(by_category.items()):
        report["categories"][category] = len(items)
        for start in range(0, len(items), args.max_per_sheet):
            chunk = items[start:start + args.max_per_sheet]
            suffix = f"-p{start // args.max_per_sheet + 1}" if len(items) > args.max_per_sheet else ""
            name = category.replace("/", "__") + suffix + ".png"
            make_sheet(chunk, args.source, os.path.join(args.out, name), args.cell, args.cols, args.zoom, args.tile_3x3)
            print(name, len(chunk))

    # SVG coverage: the category sheets already include rasterized SVGs; this is
    # the explicit count plus any rasterization error.
    for record in records:
        if not record["path"].lower().endswith(".svg"):
            continue
        report["svg"]["records"] += 1
        try:
            image = rasterize_svg(os.path.join(args.source, record["path"]), args.svg_width)
            report["svg"]["rasterized"] += 1
            image.close()
        except Exception as exc:
            report["svg"]["errors"].append({"path": record["path"], "error": str(exc)})

    # GIF coverage: every frame is decoded, and each GIF gets its own sheet.
    if not args.no_gif_frames:
        for record in records:
            if not record["path"].lower().endswith(".gif"):
                continue
            report["gif"]["records"] += 1
            stem = os.path.splitext(os.path.basename(record["path"]))[0]
            name = f"gif__{record['category'].replace('/', '__')}__{stem}.png"
            try:
                info = make_gif_sheet(
                    os.path.join(args.source, record["path"]),
                    os.path.join(args.out, name),
                    args.cell,
                    args.max_gif_frames,
                )
                report["gif"]["frames_total"] += info["frames_total"]
                report["gif"]["sheets"] += 1
                if info["frames_shown"] < info["frames_total"]:
                    report["gif"]["errors"].append(
                        {"path": record["path"], "note": f"muestra {info['frames_shown']} de {info['frames_total']} frames"}
                    )
                if info["errors"]:
                    report["gif"]["errors"].append({"path": record["path"], "errors": info["errors"]})
            except Exception as exc:
                report["gif"]["errors"].append({"path": record["path"], "error": str(exc)})

    # ICO coverage: every embedded size is extracted and shown.
    if not args.no_ico_sizes:
        for record in records:
            if not record["path"].lower().endswith(".ico"):
                continue
            report["ico"]["records"] += 1
            stem = os.path.splitext(os.path.basename(record["path"]))[0]
            name = f"ico__{record['category'].replace('/', '__')}__{stem}.png"
            try:
                info = make_ico_sheet(os.path.join(args.source, record["path"]), os.path.join(args.out, name), args.cell)
                report["ico"]["sheets"] += 1
                if info["errors"]:
                    report["ico"]["errors"].append({"path": record["path"], "errors": info["errors"]})
            except Exception as exc:
                report["ico"]["errors"].append({"path": record["path"], "error": str(exc)})

    report_path = os.path.join(args.out, "contact-sheets-manifest.json")
    with open(report_path, "w", encoding="utf-8") as handle:
        json.dump(report, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print("SVG:", report["svg"])
    print("GIF:", {key: report["gif"][key] for key in ("records", "frames_total", "sheets")})
    print("ICO:", {key: report["ico"][key] for key in ("records", "sheets")})
    print("manifest:", report_path)
    if report["svg"]["errors"] or report["gif"]["errors"] or report["ico"]["errors"]:
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
