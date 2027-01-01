#!/usr/bin/env python3
"""Independent audit of the NEMESIS CUBA visual asset pack (PR #2).

The tool reads a read-only checkout of the art branch, opens every catalogued
file, measures it, and writes a reproducible manifest. It never writes to the
source tree.
"""
from __future__ import annotations

import argparse
import collections
import csv
import fnmatch
import hashlib
import json
import os
import re
import struct
import sys
import xml.etree.ElementTree as ET
from typing import Any

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    sys.exit("Pillow is required: python3 -m pip install pillow")


IMAGE_EXTENSIONS = (".png", ".gif", ".ico")
ATLAS_CATEGORIES = {"sprites/player", "sprites/player-layers", "sprites/npc", "sprites/vehiculos", "sprites/emotes", "metadata/atlas"}
RANK = {"APPROVED": 0, "PENDIENTE": 1, "CORREGIR": 2, "RECREAR": 3, "RECHAZADO": 4}
ISSUE_ESCALATION = {
    "MISSING_FILE": "RECHAZADO",
    "UNREADABLE": "RECHAZADO",
    "FORMAT_MISMATCH": "RECHAZADO",
    "DUPLICATE_NOT_ALLOWLISTED": "RECHAZADO",
    "FULLY_TRANSPARENT": "RECREAR",
    "NPC_RECOLOR": "RECREAR",
    "DUPLICATE_ANIMATION": "CORREGIR",
    "DUPLICATE_ACTION_FRAME": "CORREGIR",
    "WALK_CYCLE_INCOMPLETE": "CORREGIR",
    "ATLAS_NO_ANIMATIONS": "CORREGIR",
    "ATLAS_EMPTY_FRAME": "CORREGIR",
    "ATLAS_META_MISMATCH": "CORREGIR",
    "ATLAS_FRAME_OUT_OF_BOUNDS": "CORREGIR",
    "ATLAS_MISSING_IMAGE": "CORREGIR",
    "ICO_RESOLUTION_MISMATCH": "CORREGIR",
    "ICO_SIZE_UNREADABLE": "CORREGIR",
    "GIF_FRAME_UNREADABLE": "CORREGIR",
    "DIMENSION_CONVENTION": "CORREGIR",
    "DIMENSION_MISMATCH": "CORREGIR",
    "MAGENTA_PIXELS": "CORREGIR",
    "FILE_TOO_LARGE": "CORREGIR",
}
INFO_ISSUES = {
    "MISSING_DIMENSIONS",
    "SPARSE_ALPHA",
    "ALL_SEMITRANSPARENT",
    "DUPLICATE_ALLOWLISTED",
    "VARIABLE_FRAME_SIZES",
    "CATEGORY_INCONSISTENT",
    "SVG_SCALE_FACTOR",
    "GIF_PREVIEW",
}


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_json(path: str) -> Any:
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def parse_declared_dimensions(value: str | None) -> tuple[int, int] | None:
    if not value:
        return None
    text = value.strip().lower()
    if text in {"na", "-", ""}:
        return None
    if "(" in text:
        text = text.split("(", 1)[0].strip()
    if "multires" in text or "/" in text or "por glifo" in text:
        return None
    if "x" not in text:
        return None
    left, right = text.split("x", 1)
    try:
        return int(left), int(right)
    except ValueError:
        return None


def parse_ico(path: str) -> dict[str, Any]:
    with open(path, "rb") as handle:
        header = handle.read(6)
    if len(header) < 6:
        return {"count": 0, "sizes": []}
    _, kind, count = struct.unpack("<HHH", header)
    sizes = []
    with open(path, "rb") as handle:
        handle.seek(6)
        for _ in range(count):
            entry = handle.read(16)
            if len(entry) < 16:
                break
            width, height = entry[0], entry[1]
            sizes.append([width or 256, height or 256])
    return {"count": count, "type": kind, "sizes": sizes}


def parse_declared_ico_sizes(value: str | None) -> set[tuple[int, int]] | None:
    if not value:
        return None
    text = value.strip().lower()
    numbers = [int(number) for number in re.findall(r"\d+", text)]
    if "/" in text and len(numbers) >= 2:
        return {(number, number) for number in numbers}
    if "-" in text and len(numbers) >= 2:
        start, end = numbers[0], numbers[1]
        sizes = set()
        side = start
        while side <= end:
            sizes.add((side, side))
            side *= 2
        sizes.add((end, end))
        return sizes
    if "x" in text and len(numbers) >= 2:
        return {(numbers[0], numbers[1])}
    if "multires" in text:
        return None
    return None


def ico_size_issue(declared: str | None, actual_sizes: list[list[int]]) -> dict[str, Any] | None:
    expected = parse_declared_ico_sizes(declared)
    actual = {(int(width), int(height)) for width, height in actual_sizes}
    if expected:
        missing = sorted(expected - actual)
        if missing:
            return {
                "code": "ICO_RESOLUTION_MISMATCH",
                "detail": f"declara {declared}; faltan {missing}; real {sorted(actual)}",
            }
        return None
    text = (declared or "").lower()
    if "multires" in text and len(actual) <= 1:
        return {
            "code": "ICO_RESOLUTION_MISMATCH",
            "detail": f"declara multiresolucion; real {sorted(actual)}",
        }
    return None


def gif_frame_stats(path: str) -> list[dict[str, Any]]:
    frames = []
    with Image.open(path) as image:
        total = getattr(image, "n_frames", 1)
        for index in range(total):
            try:
                image.seek(index)
                image.load()
                rgba = image.convert("RGBA")
                frames.append(
                    {
                        "index": index,
                        "size": list(rgba.size),
                        "duration_ms": image.info.get("duration"),
                        "alpha": alpha_stats(rgba),
                        "magenta_pixels": magenta_pixels(rgba),
                        "decoded": True,
                    }
                )
            except Exception as exc:  # pragma: no cover - corrupt frame
                frames.append({"index": index, "decoded": False, "error": str(exc)})
    return frames


def ico_frame_stats(path: str, sizes: list[list[int]]) -> list[dict[str, Any]]:
    frames = []
    for width, height in sizes:
        try:
            with Image.open(path) as image:
                image.size = (width, height)
                image.load()
                rgba = image.convert("RGBA")
                frames.append(
                    {
                        "size": [width, height],
                        "alpha": alpha_stats(rgba),
                        "magenta_pixels": magenta_pixels(rgba),
                        "decoded": True,
                    }
                )
        except Exception as exc:  # pragma: no cover - corrupt ICO entry
            frames.append({"size": [width, height], "decoded": False, "error": str(exc)})
    return frames


def parse_svg(path: str) -> dict[str, Any]:
    root = ET.parse(path).getroot()
    view_box = root.get("viewBox")
    box = None
    if view_box:
        try:
            box = [float(part) for part in view_box.replace(",", " ").split()]
        except ValueError:
            box = None
    return {
        "viewBox": box,
        "width": root.get("width"),
        "height": root.get("height"),
    }


def alpha_stats(image: Image.Image) -> dict[str, Any]:
    rgba = image.convert("RGBA")
    histogram = rgba.getchannel("A").histogram()
    total = rgba.width * rgba.height
    zero = histogram[0]
    opaque = histogram[255]
    semi = total - zero - opaque
    return {
        "pixels": total,
        "zero_fraction": round(zero / total, 6) if total else 0.0,
        "semi_fraction": round(semi / total, 6) if total else 0.0,
        "opaque_fraction": round(opaque / total, 6) if total else 0.0,
        "nonzero_pixels": total - zero,
    }


def magenta_pixels(image: Image.Image) -> int:
    rgb = image.convert("RGB")
    colors = rgb.getcolors(maxcolors=rgb.width * rgb.height + 1)
    if colors is None:
        return 0
    return sum(count for count, color in colors if color == (255, 0, 255))


def measure_image(path: str) -> dict[str, Any]:
    with Image.open(path) as image:
        info = {
            "format": image.format,
            "size": list(image.size),
            "mode": image.mode,
            "frames": getattr(image, "n_frames", 1),
            "alpha": alpha_stats(image),
            "magenta_pixels": magenta_pixels(image) if image.format == "PNG" else 0,
        }
        if image.format == "ICO":
            info["ico"] = parse_ico(path)
            info["ico"]["decoded"] = ico_frame_stats(path, info["ico"]["sizes"])
        if image.format == "GIF":
            info["gif_frames_total"] = getattr(image, "n_frames", 1)
            info["gif_frames"] = gif_frame_stats(path)
    return info


def frame_hash(image: Image.Image, frame: dict[str, Any]) -> str:
    box = (frame["x"], frame["y"], frame["x"] + frame["w"], frame["y"] + frame["h"])
    return sha256_bytes(image.crop(box).tobytes())


def parse_atlas(path: str, source_root: str) -> dict[str, Any]:
    data = load_json(path)
    result: dict[str, Any] = {"path": os.path.relpath(path, source_root), "is_atlas": "frames" in data}
    if not result["is_atlas"]:
        return result
    frames = data.get("frames") or {}
    meta = data.get("meta") or {}
    animations = data.get("animations") or {}
    result.update(
        {
            "image": meta.get("image"),
            "declared_size": meta.get("size"),
            "frame_count": len(frames),
            "animation_count": len(animations),
            "animations": sorted(animations.keys()),
        }
    )
    image_name = meta.get("image")
    if not image_name:
        result["missing_image"] = True
        return result
    image_path = os.path.join(os.path.dirname(path), image_name)
    if not os.path.exists(image_path):
        result["missing_image"] = True
        return result
    with Image.open(image_path) as image:
        rgba = image.convert("RGBA")
        result["image_size"] = list(rgba.size)
        if meta.get("size") and [meta["size"].get("w"), meta["size"].get("h")] != list(rgba.size):
            result["meta_size_mismatch"] = True
        sizes = set()
        out_of_bounds = []
        empty = []
        for name, entry in frames.items():
            frame = entry.get("frame") or {}
            width, height = frame.get("w"), frame.get("h")
            sizes.add((width, height))
            if any(key not in frame for key in ("x", "y", "w", "h")):
                out_of_bounds.append(name)
                continue
            if frame["x"] < 0 or frame["y"] < 0 or frame["x"] + width > rgba.width or frame["y"] + height > rgba.height:
                out_of_bounds.append(name)
                continue
            crop = rgba.crop((frame["x"], frame["y"], frame["x"] + width, frame["y"] + height))
            if crop.getchannel("A").getbbox() is None:
                empty.append(name)
        if len(sizes) > 1:
            result["variable_frame_sizes"] = sorted(sizes)
        if out_of_bounds:
            result["frames_out_of_bounds"] = out_of_bounds
        if empty:
            result["empty_frames"] = empty
        frame_hashes = {name: frame_hash(rgba, entry["frame"]) for name, entry in frames.items() if "frame" in entry}
        result["frame_hashes"] = frame_hashes
        result["animation_frames"] = {name: list(names) for name, names in animations.items()}
    return result


def atlas_issues(atlas: dict[str, Any], category: str) -> list[dict[str, Any]]:
    issues = []
    if not atlas.get("is_atlas"):
        return issues
    if atlas.get("missing_image"):
        issues.append({"code": "ATLAS_MISSING_IMAGE", "detail": "meta.image ausente o inexistente"})
        return issues
    if atlas.get("meta_size_mismatch"):
        issues.append({"code": "ATLAS_META_MISMATCH", "detail": f"meta.size {atlas.get('declared_size')} != imagen {atlas.get('image_size')}"})
    if atlas.get("frames_out_of_bounds"):
        issues.append({"code": "ATLAS_FRAME_OUT_OF_BOUNDS", "detail": ", ".join(atlas["frames_out_of_bounds"][:8])})
    if atlas.get("empty_frames"):
        issues.append({"code": "ATLAS_EMPTY_FRAME", "detail": ", ".join(atlas["empty_frames"][:8])})
    if atlas.get("variable_frame_sizes"):
        issues.append({"code": "VARIABLE_FRAME_SIZES", "detail": f"{atlas['variable_frame_sizes']}"})
    hashes = atlas.get("frame_hashes") or {}
    animation_frames = atlas.get("animation_frames") or {}
    if category == "sprites/player-layers" and atlas.get("frame_count") and not animation_frames:
        issues.append({"code": "ATLAS_NO_ANIMATIONS", "detail": f"{atlas['frame_count']} frames sin animaciones declaradas"})
    sequence_seen: dict[tuple[str, ...], str] = {}
    for name, names in animation_frames.items():
        sequence = tuple(hashes.get(frame, "") for frame in names)
        if not sequence or not all(sequence):
            continue
        if sequence in sequence_seen:
            other = sequence_seen[sequence]
            issues.append({"code": "DUPLICATE_ANIMATION", "detail": f"{name} == {other}"})
        else:
            sequence_seen[sequence] = name
        if "walk" in name and len(names) >= 4 and len(set(sequence)) < 3:
            issues.append({"code": "WALK_CYCLE_INCOMPLETE", "detail": f"{name}: {len(set(sequence))} frames unicos de {len(names)}"})
    return issues


def convention_issues(record: dict[str, Any], image: dict[str, Any], rules: dict[str, Any]) -> list[dict[str, Any]]:
    convention = rules.get("dimension_conventions", {}).get(record["category"])
    if not convention or not image.get("size"):
        return []
    width, height = image["size"]
    if "frame" in convention:
        frame_w, frame_h = convention["frame"]
        if width % frame_w or height % frame_h:
            return [{"code": "DIMENSION_CONVENTION", "detail": f"{width}x{height} no es multiple de {frame_w}x{frame_h}"}]
    if "tile" in convention and not convention.get("allow_sheets"):
        tile_w, tile_h = convention["tile"]
        if (width, height) != (tile_w, tile_h):
            return [{"code": "DIMENSION_CONVENTION", "detail": f"{width}x{height} != tile {tile_w}x{tile_h}"}]
    if "sizes" in convention and [width, height] not in convention["sizes"]:
        return [{"code": "DIMENSION_CONVENTION", "detail": f"{width}x{height} fuera de {convention['sizes']}"}]
    return []


def find_override(path: str, rules: dict[str, Any]) -> dict[str, Any] | None:
    for override in rules.get("overrides", []):
        if fnmatch.fnmatch(path, override["glob"]):
            return override
    return None


def recommend(base: str, issues: list[dict[str, Any]], override: dict[str, Any] | None) -> tuple[str, str]:
    state = base
    reason = ""
    if override:
        state = override["state"]
        reason = override.get("reason", "Excepcion documentada.")
    for issue in issues:
        target = ISSUE_ESCALATION.get(issue["code"])
        if target and RANK[target] > RANK[state]:
            state = target
            if not reason:
                reason = issue["detail"]
    if not reason:
        reason = "Sin incidencias tecnicas; ver nota visual de la categoria."
    return state, reason


def unregistered_files(source_root: str, registered: set[str], rules: dict[str, Any]) -> tuple[list[str], list[dict[str, str]]]:
    exemptions = rules.get("unregistered_exemptions", [])
    unexpected = []
    exempt = []
    for base in ("assets", "brand"):
        base_path = os.path.join(source_root, base)
        for dirpath, _, filenames in os.walk(base_path):
            for name in filenames:
                rel = os.path.relpath(os.path.join(dirpath, name), source_root).replace(os.sep, "/")
                if rel in registered:
                    continue
                match = next((item for item in exemptions if fnmatch.fnmatch(rel, item["glob"])), None)
                if match:
                    exempt.append({"path": rel, "reason": match["reason"]})
                else:
                    unexpected.append(rel)
    return sorted(unexpected), sorted(exempt, key=lambda item: item["path"])


def catalog_integrity(catalog: dict[str, Any]) -> dict[str, Any]:
    records = catalog.get("recursos", [])
    canonical = json.dumps(records, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    computed = sha256_bytes(canonical.encode("utf-8"))
    ids = [record.get("id") for record in records]
    paths = [record.get("path") for record in records]
    return {
        "declared_total": catalog.get("total_recursos"),
        "records": len(records),
        "unique_ids": len(set(ids)),
        "unique_paths": len(set(paths)),
        "declared_sha256": catalog.get("contenido_sha256"),
        "computed_sha256": computed,
        "sha256_match": computed == catalog.get("contenido_sha256"),
        "duplicate_ids": sorted({value for value in ids if ids.count(value) > 1}),
        "duplicate_paths": sorted({value for value in paths if paths.count(value) > 1}),
    }


def provenance_class(category: str, rules: dict[str, Any]) -> str:
    mapping = rules.get("provenance_class_by_category") or {}
    if category not in mapping:
        raise SystemExit(f"catalogo sin clasificacion de procedencia explicita: {category}")
    value = mapping[category]
    allowed = set((rules.get("provenance_policy") or {}).get("classes") or {})
    if allowed and value not in allowed:
        raise SystemExit(f"clase de procedencia desconocida para {category}: {value}")
    return value


def build_manifest(args: argparse.Namespace) -> dict[str, Any]:
    source_root = os.path.abspath(args.source)
    rules = load_json(args.rules)
    catalog_path = args.catalog or os.path.join(source_root, "assets", "catalog", "ASSET_CATALOG.json")
    catalog = load_json(catalog_path)
    records = catalog["recursos"]
    integrity = catalog_integrity(catalog)

    resources = []
    hash_index: dict[str, list[str]] = collections.defaultdict(list)
    total_size = 0
    for record in records:
        rel_path = record["path"]
        path = os.path.join(source_root, rel_path)
        issues: list[dict[str, Any]] = []
        checks: dict[str, Any] = {}
        image: dict[str, Any] = {}
        atlas: dict[str, Any] = {}
        sha = None
        size = None
        exists = os.path.isfile(path)
        checks["exists"] = exists
        if not exists:
            issues.append({"code": "MISSING_FILE", "detail": rel_path})
        else:
            size = os.path.getsize(path)
            total_size += size
            sha = sha256_file(path)
            checks["size_bytes"] = size
            checks["sha256"] = sha
            hash_index[sha].append(rel_path)
            lower = rel_path.lower()
            if lower.endswith(IMAGE_EXTENSIONS):
                try:
                    image = measure_image(path)
                    checks["image"] = image
                    if record.get("formato") not in {image["format"], "JSON+PNG"}:
                        issues.append({"code": "FORMAT_MISMATCH", "detail": f"declarado {record.get('formato')} real {image['format']}"})
                    declared = parse_declared_dimensions(record.get("dimensions"))
                    if declared and image["format"] in {"PNG", "GIF"} and tuple(image["size"]) != declared:
                        issues.append({"code": "DIMENSION_MISMATCH", "detail": f"declarado {declared} real {tuple(image['size'])}"})
                    if image.get("magenta_pixels"):
                        issues.append({"code": "MAGENTA_PIXELS", "detail": str(image["magenta_pixels"])})
                    alpha = image["alpha"]
                    if alpha["zero_fraction"] >= 0.999999:
                        issues.append({"code": "FULLY_TRANSPARENT", "detail": "0 pixeles visibles"})
                    elif 0 < alpha["nonzero_pixels"] and alpha["zero_fraction"] > 0 and (alpha["nonzero_pixels"] / alpha["pixels"]) < rules["limits"]["sparse_alpha_fraction"]:
                        issues.append({"code": "SPARSE_ALPHA", "detail": f"{alpha['nonzero_pixels']} px visibles de {alpha['pixels']}"})
                    if record["category"] == "brand/material" and alpha["zero_fraction"] == 0 and alpha["opaque_fraction"] == 0:
                        issues.append({"code": "ALL_SEMITRANSPARENT", "detail": "todas las muestras semitransparentes"})
                    if image["format"] == "ICO":
                        ico_issue = ico_size_issue(record.get("dimensions"), image["ico"]["sizes"])
                        if ico_issue:
                            issues.append(ico_issue)
                        undecoded = [frame["size"] for frame in image["ico"].get("decoded", []) if not frame.get("decoded")]
                        if undecoded:
                            issues.append({"code": "ICO_SIZE_UNREADABLE", "detail": f"no decodifican {undecoded}"})
                    if image["format"] == "GIF":
                        undecoded = [frame["index"] for frame in image.get("gif_frames", []) if not frame.get("decoded")]
                        if undecoded:
                            issues.append({"code": "GIF_FRAME_UNREADABLE", "detail": f"frames no decodificados: {undecoded}"})
                    issues.extend(convention_issues(record, image, rules))
                except Exception as exc:  # pragma: no cover - corrupt file
                    issues.append({"code": "UNREADABLE", "detail": str(exc)})
            elif lower.endswith(".svg"):
                try:
                    checks["svg"] = parse_svg(path)
                    if not checks["svg"]["viewBox"]:
                        issues.append({"code": "UNREADABLE", "detail": "SVG sin viewBox"})
                except Exception as exc:
                    issues.append({"code": "UNREADABLE", "detail": str(exc)})
            elif lower.endswith(".json"):
                try:
                    payload = load_json(path)
                    checks["json_ok"] = True
                    if "frames" in payload:
                        atlas = parse_atlas(path, source_root)
                        checks["atlas"] = {key: value for key, value in atlas.items() if key not in {"frame_hashes", "animation_frames"}}
                        issues.extend(atlas_issues(atlas, record["category"]))
                except Exception as exc:
                    issues.append({"code": "UNREADABLE", "detail": str(exc)})
            if size > rules["limits"]["max_file_bytes"]:
                issues.append({"code": "FILE_TOO_LARGE", "detail": f"{size} bytes"})
        if not record.get("dimensions"):
            issues.append({"code": "MISSING_DIMENSIONS", "detail": "campo dimensions ausente"})
        resources.append(
            {
                "id": record["id"],
                "name": record["name"],
                "category": record["category"],
                "categories": record.get("categories", [record["category"]]),
                "path": rel_path,
                "format_declared": record.get("formato"),
                "format_real": image.get("format") if image else ("SVG" if rel_path.lower().endswith(".svg") else ("JSON" if rel_path.lower().endswith(".json") else None)),
                "dimensions_declared": record.get("dimensions"),
                "dimensions_real": image.get("size") if image else None,
                "size_bytes": size,
                "sha256": sha,
                "catalog_state": record.get("estado"),
                "provenance": record.get("procedencia"),
                "license": record.get("licencia"),
                "provenance_class": provenance_class(record["category"], rules),
                "license_status": "proprietary_project_distribution_license_pending",
                "license_class": "original_project_proprietary",
                "distribution_ready": False,
                "publication_blocker": "license_distribution_pending_F0-003",
                "owner_signoff_required": True,
                "provenance_evidence": {
                    "status": "PENDING_SOURCE_VALIDATION",
                    "titular": None,
                    "fuente_original": None,
                    "licencia": record.get("licencia"),
                    "permiso_redistribucion": None,
                    "atribucion": None,
                    "sha256": sha,
                    "owner_signoff": False,
                },
                "intended_use": rules["category_policy"].get(record["category"], {}).get("intended_use", "No declarado"),
                "visual_note": rules["category_policy"].get(record["category"], {}).get("visual_note", ""),
                "notes": record.get("notas", ""),
                "issues": issues,
                "checks": checks,
                "recommended_state": None,
                "state_reason": None,
                "_atlas": atlas,
            }
        )

    # Exact duplicate detection with declared alias allowlist.
    allowlist = {frozenset((item["a"], item["b"])): item["reason"] for item in rules.get("duplicate_allowlist", [])}
    duplicate_groups = []
    for sha, paths in hash_index.items():
        if len(paths) < 2:
            continue
        allowed = frozenset(paths) in allowlist
        duplicate_groups.append({"sha256": sha, "paths": sorted(paths), "allowlisted": allowed, "reason": allowlist.get(frozenset(paths), "")})
        for path in paths:
            resource = next(item for item in resources if item["path"] == path)
            resource["issues"].append(
                {
                    "code": "DUPLICATE_ALLOWLISTED" if allowed else "DUPLICATE_NOT_ALLOWLISTED",
                    "detail": ", ".join(sorted(other for other in paths if other != path)),
                }
            )

    # NPC silhouette analysis: identical alpha masks prove pure palette swaps.
    npc_sheets = [
        item
        for item in resources
        if item["category"] in {"sprites/npc", "samples/personajes"}
        and item["path"].lower().endswith("-sheet.png")
        and "npc-" in os.path.basename(item["path"])
    ]
    silhouette_groups: dict[str, list[str]] = collections.defaultdict(list)
    for resource in npc_sheets:
        path = os.path.join(source_root, resource["path"])
        try:
            with Image.open(path) as image:
                mask_hash = sha256_bytes(image.convert("RGBA").getchannel("A").tobytes())
            resource["checks"]["silhouette_sha256"] = mask_hash
            silhouette_groups[mask_hash].append(resource["path"])
        except Exception:
            continue
    for mask_hash, paths in silhouette_groups.items():
        if len(paths) < 2:
            continue
        for path in paths:
            resource = next(item for item in resources if item["path"] == path)
            others = sorted(other for other in paths if other != path)
            resource["issues"].append({"code": "NPC_RECOLOR", "detail": f"silueta identica a {', '.join(others)}"})
            base = os.path.basename(path).replace("-sheet.png", "")
            for related in resources:
                if related["path"].endswith(f"/{base}-atlas.json"):
                    related["issues"].append({"code": "NPC_RECOLOR", "detail": f"atlas acoplado a sprite recoloreado ({path})"})

    # Cross-atlas duplicate animations and single-frame reuse for player actions.
    player_frame_owner: dict[str, set[str]] = collections.defaultdict(set)
    for resource in resources:
        atlas = resource.get("_atlas") or {}
        for name, names in (atlas.get("animation_frames") or {}).items():
            if name.startswith("player-"):
                for frame_name in names:
                    frame_value = (atlas.get("frame_hashes") or {}).get(frame_name)
                    if frame_value:
                        player_frame_owner[frame_value].add(name)
    for resource in resources:
        atlas = resource.get("_atlas") or {}
        for name, names in (atlas.get("animation_frames") or {}).items():
            if not name.startswith("player-") or len(names) != 1:
                continue
            frame_value = (atlas.get("frame_hashes") or {}).get(names[0])
            owners = player_frame_owner.get(frame_value, set()) - {name}
            if owners:
                resource["issues"].append({"code": "DUPLICATE_ACTION_FRAME", "detail": f"{name} reutiliza un frame de {', '.join(sorted(owners))}"})

    # Category consistency: NPC atlases stored under metadata/atlas.
    for resource in resources:
        if resource["category"] == "metadata/atlas" and "npc-" in resource["path"]:
            resource["issues"].append({"code": "CATEGORY_INCONSISTENT", "detail": "atlas de NPC clasificado como metadata/atlas en lugar de sprites/npc"})
        if resource["format_real"] == "GIF":
            resource["issues"].append({"code": "GIF_PREVIEW", "detail": "GIF de previsualizacion de muestra"})
        if resource["format_real"] == "SVG" and resource["checks"].get("svg", {}).get("viewBox"):
            view = resource["checks"]["svg"]["viewBox"]
            declared = parse_declared_dimensions(resource["dimensions_declared"])
            if declared and view[2] and view[3]:
                if view[2] != declared[0] or view[3] != declared[1]:
                    resource["issues"].append({"code": "SVG_SCALE_FACTOR", "detail": f"viewBox {view[2]}x{view[3]} frente a declarado {declared[0]}x{declared[1]}"})

    # Final recommendation.
    for resource in resources:
        policy = rules["category_policy"].get(resource["category"])
        if not policy:
            raise SystemExit(f"catalogo sin politica de estado explicita: {resource['category']}")
        override = find_override(resource["path"], rules)
        state, reason = recommend(policy["base_state"], resource["issues"], override)
        resource["recommended_state"] = state
        resource["state_reason"] = reason
        resource.pop("_atlas", None)
        resource["issues"].sort(key=lambda item: (item["code"], item["detail"]))

    unexpected_unregistered, exempt_unregistered = unregistered_files(source_root, {record["path"] for record in records}, rules)
    by_state = collections.Counter(resource["recommended_state"] for resource in resources)
    by_catalog_state = collections.Counter(resource["catalog_state"] for resource in resources)
    by_provenance = collections.Counter(resource["provenance_class"] for resource in resources)
    by_category: dict[str, dict[str, Any]] = {}
    for resource in resources:
        bucket = by_category.setdefault(
            resource["category"],
            {"total": 0, "APPROVED": 0, "CORREGIR": 0, "RECREAR": 0, "RECHAZADO": 0, "PENDIENTE": 0},
        )
        bucket["total"] += 1
        bucket[resource["recommended_state"]] += 1
    issue_counts = collections.Counter(issue["code"] for resource in resources for issue in resource["issues"])

    return {
        "schema": "nemesis.asset-audit/1",
        "audit_date": rules["audit_date"],
        "source": {
            "repository": "Lean031110/NEMESIS_Cuba",
            "branch": args.source_branch,
            "head_sha": args.source_sha,
            "catalog_path": "assets/catalog/ASSET_CATALOG.json",
            "catalog_version": catalog.get("version"),
            "catalog_sha256": integrity["computed_sha256"],
        },
        "base": {"branch": args.base_branch, "sha": args.base_sha, "pull_request": args.pr},
        "policy": {
            "allowed_states": rules["allowed_states"],
            "state_rank": rules["state_rank"],
            "max_file_bytes": rules["limits"]["max_file_bytes"],
            "sparse_alpha_fraction": rules["limits"]["sparse_alpha_fraction"],
            "owner_signoff_required": True,
            "note": "APPROVED significa apto para integracion segun esta auditoria; la aprobacion final del titular sigue siendo obligatoria.",
        },
        "totals": {
            "catalog_records": len(records),
            "resources_reviewed": len(resources),
            "files_on_disk": len(records) + len(unexpected_unregistered) + len(exempt_unregistered),
            "registered_resources": len(records),
            "unregistered_files": len(unexpected_unregistered) + len(exempt_unregistered),
            "unregistered_unexpected": len(unexpected_unregistered),
            "unregistered_exempt": len(exempt_unregistered),
            "total_bytes": total_size,
            "by_recommended_state": dict(sorted(by_state.items())),
            "by_catalog_state": dict(sorted(by_catalog_state.items())),
            "by_provenance_class": dict(sorted(by_provenance.items())),
            "by_category": dict(sorted(by_category.items())),
            "issue_counts": dict(sorted(issue_counts.items())),
        },
        "catalog_integrity": integrity,
        "duplicates": duplicate_groups,
        "unregistered": {"unexpected": unexpected_unregistered, "exempt": exempt_unregistered},
        "resources": resources,
    }


def write_csv(manifest: dict[str, Any], path: str) -> None:
    columns = [
        "id", "category", "path", "format_declared", "format_real", "dimensions_declared",
        "dimensions_real", "size_bytes", "sha256", "catalog_state", "recommended_state",
        "issues", "state_reason", "intended_use", "provenance", "license_status",
    ]
    with open(path, "w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns, lineterminator="\n")
        writer.writeheader()
        for resource in manifest["resources"]:
            row = {key: resource.get(key) for key in columns}
            row["dimensions_real"] = "x".join(map(str, resource["dimensions_real"])) if resource.get("dimensions_real") else ""
            row["issues"] = ";".join(issue["code"] for issue in resource["issues"])
            writer.writerow(row)


def main() -> int:
    parser = argparse.ArgumentParser(description="Audit the NEMESIS CUBA PR #2 asset pack.")
    parser.add_argument("--source", required=True, help="Read-only checkout/extract of the art branch")
    parser.add_argument("--catalog", help="Catalog JSON (default: <source>/assets/catalog/ASSET_CATALOG.json)")
    parser.add_argument("--rules", default=os.path.join(os.path.dirname(__file__), "audit_rules.json"))
    parser.add_argument("--out", default="asset-audit-out")
    parser.add_argument("--source-branch", default="art/visual-foundation-pack-2026-12-04")
    parser.add_argument("--source-sha", default="dd7a20eecf0f1a7c3f4e100f7b2f18c7df2e2785")
    parser.add_argument("--base-branch", default="main")
    parser.add_argument("--base-sha", default="d93bb5a0e27cca015977f7b5478de839dc830225")
    parser.add_argument("--pr", type=int, default=2)
    args = parser.parse_args()

    manifest = build_manifest(args)
    os.makedirs(args.out, exist_ok=True)
    stem = f"asset-audit-{manifest['audit_date']}"
    manifest_path = os.path.join(args.out, f"{stem}.manifest.json")
    csv_path = os.path.join(args.out, f"{stem}.csv")
    summary_path = os.path.join(args.out, f"{stem}.summary.json")
    with open(manifest_path, "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, ensure_ascii=False, indent=2, sort_keys=False)
        handle.write("\n")
    write_csv(manifest, csv_path)
    with open(summary_path, "w", encoding="utf-8") as handle:
        json.dump({"source": manifest["source"], "base": manifest["base"], "totals": manifest["totals"], "catalog_integrity": manifest["catalog_integrity"], "duplicates": manifest["duplicates"], "unregistered": manifest["unregistered"]}, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    totals = manifest["totals"]
    print("recursos revisados:", totals["resources_reviewed"])
    print("estados recomendados:", totals["by_recommended_state"])
    print("integridad catalogo:", "OK" if manifest["catalog_integrity"]["sha256_match"] else "FALLA")
    print("duplicados exactos:", len(manifest["duplicates"]))
    print("no registrados inesperados:", totals["unregistered_unexpected"])
    print("manifiesto:", manifest_path)
    print("csv:", csv_path)
    print("resumen:", summary_path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
