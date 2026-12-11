#!/usr/bin/env python3
"""Temporary contact sheets for the visual audit (not committed to the repo)."""
from __future__ import annotations

import argparse
import json
import math
import os
from typing import Any

from PIL import Image, ImageDraw


def checker(width: int, height: int, size: int = 8) -> Image.Image:
    image = Image.new("RGB", (width, height), (210, 210, 210))
    draw = ImageDraw.Draw(image)
    for y in range(0, height, size):
        for x in range(0, width, size):
            if (x // size + y // size) % 2:
                draw.rectangle([x, y, x + size - 1, y + size - 1], fill=(160, 160, 160))
    return image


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
            image = Image.open(os.path.join(source, item["path"])).convert("RGBA")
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


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate contact sheets per asset category.")
    parser.add_argument("--source", required=True)
    parser.add_argument("--catalog", help="Catalog JSON (default: <source>/assets/catalog/ASSET_CATALOG.json)")
    parser.add_argument("--out", default="asset-audit-sheets")
    parser.add_argument("--cell", type=int, default=150)
    parser.add_argument("--cols", type=int, default=8)
    parser.add_argument("--max-per-sheet", type=int, default=48)
    parser.add_argument("--zoom", type=int, default=1, help="Nearest-neighbour zoom applied before fitting the cell")
    parser.add_argument("--tile-3x3", action="store_true", help="Tile each image 3x3 to inspect seams")
    parser.add_argument("--categories", nargs="*", help="Only these category names")
    args = parser.parse_args()

    catalog_path = args.catalog or os.path.join(args.source, "assets", "catalog", "ASSET_CATALOG.json")
    with open(catalog_path, encoding="utf-8") as handle:
        catalog = json.load(handle)

    by_category: dict[str, list[dict[str, Any]]] = {}
    for record in catalog["recursos"]:
        if args.categories and record["category"] not in args.categories:
            continue
        if not record["path"].lower().endswith((".png", ".gif", ".ico")):
            continue
        by_category.setdefault(record["category"], []).append(record)

    os.makedirs(args.out, exist_ok=True)
    for category, items in sorted(by_category.items()):
        for start in range(0, len(items), args.max_per_sheet):
            chunk = items[start:start + args.max_per_sheet]
            suffix = f"-p{start // args.max_per_sheet + 1}" if len(items) > args.max_per_sheet else ""
            name = category.replace("/", "__") + suffix + ".png"
            make_sheet(chunk, args.source, os.path.join(args.out, name), args.cell, args.cols, args.zoom, args.tile_3x3)
            print(name, len(chunk))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
