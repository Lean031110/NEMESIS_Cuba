#!/usr/bin/env python3
"""Validate an asset-audit manifest against the source tree and the catalog."""
from __future__ import annotations

import argparse
import os
from collections import Counter, defaultdict

from audit_assets import (
    catalog_integrity,
    load_json,
    measure_image,
    parse_svg,
    sha256_file,
    unregistered_files,
)


def compare_resource(resource: dict, record: dict, errors: list[str]) -> None:
    path = resource.get("path")
    expected = {
        "name": record.get("name"),
        "category": record.get("category"),
        "format_declared": record.get("formato"),
        "dimensions_declared": record.get("dimensions"),
        "catalog_state": record.get("estado"),
        "provenance": record.get("procedencia"),
        "license": record.get("licencia"),
        "categories": record.get("categories", [record["category"]]),
        "notes": record.get("notas", ""),
    }
    for key, value in expected.items():
        if resource.get(key) != value:
            errors.append(f"{path}: {key} no coincide con el catalogo ({resource.get(key)!r} != {value!r})")


def validate(source: str, manifest: dict, catalog: dict, rules: dict) -> list[str]:
    errors: list[str] = []
    source = os.path.abspath(source)

    integrity = catalog_integrity(catalog)
    if not integrity["sha256_match"]:
        errors.append(f"catalog hash mismatch ({integrity['declared_sha256']} != {integrity['computed_sha256']})")
    if integrity["records"] != integrity["declared_total"]:
        errors.append(f"catalog total mismatch ({integrity['records']} != {integrity['declared_total']})")
    if integrity["duplicate_ids"] or integrity["duplicate_paths"]:
        errors.append(f"catalog duplicate ids/paths: {integrity['duplicate_ids']} / {integrity['duplicate_paths']}")

    records = catalog["recursos"]
    catalog_by_id = {record["id"]: record for record in records}
    catalog_by_path = {record["path"]: record for record in records}
    resources = manifest.get("resources") or []
    manifest_by_id = {resource.get("id"): resource for resource in resources}
    manifest_by_path = {resource.get("path"): resource for resource in resources}

    if len(manifest_by_id) != len(resources):
        errors.append("manifest tiene ids duplicados")
    if len(manifest_by_path) != len(resources):
        errors.append("manifest tiene rutas duplicadas")
    if set(manifest_by_id) != set(catalog_by_id):
        missing = sorted(set(catalog_by_id) - set(manifest_by_id))
        extra = sorted(set(manifest_by_id) - set(catalog_by_id))
        errors.append(f"ids del manifiesto no coinciden con el catalogo; faltan={missing[:5]} sobran={extra[:5]}")
    if set(manifest_by_path) != set(catalog_by_path):
        missing = sorted(set(catalog_by_path) - set(manifest_by_path))
        extra = sorted(set(manifest_by_path) - set(catalog_by_path))
        errors.append(f"rutas del manifiesto no coinciden con el catalogo; faltan={missing[:5]} sobran={extra[:5]}")

    provenance_map = rules.get("provenance_class_by_category") or {}
    allowed_classes = set((rules.get("provenance_policy") or {}).get("classes") or {})
    known_categories = {record["category"] for record in records}
    for category in sorted(known_categories - set(provenance_map)):
        errors.append(f"categoria sin clasificacion de procedencia explicita: {category}")

    approved_bad = []
    for resource in resources:
        path = resource.get("path")
        identifier = resource.get("id")
        record_by_id = catalog_by_id.get(identifier)
        record_by_path = catalog_by_path.get(path)
        if not record_by_id:
            errors.append(f"id no existe en el catalogo: {identifier}")
        if not record_by_path:
            errors.append(f"ruta no existe en el catalogo: {path}")
        if record_by_id and record_by_path and record_by_id is not record_by_path:
            errors.append(f"id/ruta cruzados: {identifier} -> {path}")
            continue
        record = record_by_id or record_by_path
        if not record:
            continue
        compare_resource(resource, record, errors)

        category = record["category"]
        expected_class = provenance_map.get(category)
        if expected_class is None:
            errors.append(f"categoria sin clase de procedencia: {category}")
        else:
            if resource.get("provenance_class") != expected_class:
                errors.append(
                    f"{path}: provenance_class {resource.get('provenance_class')!r} != {expected_class!r}"
                )
            if allowed_classes and expected_class not in allowed_classes:
                errors.append(f"{category}: clase de procedencia no permitida {expected_class!r}")

        full_path = os.path.join(source, path)
        if not os.path.isfile(full_path):
            errors.append(f"missing file: {path}")
            continue
        if resource.get("sha256") != sha256_file(full_path):
            errors.append(f"sha256 mismatch: {path}")
        if resource.get("size_bytes") != os.path.getsize(full_path):
            errors.append(f"size mismatch: {path}")

        if resource.get("dimensions_real"):
            try:
                measured = measure_image(full_path)
                if measured["size"] != resource["dimensions_real"]:
                    errors.append(f"dimensions mismatch: {path} {measured['size']} != {resource['dimensions_real']}")
                expected_image = (resource.get("checks") or {}).get("image") or {}
                if expected_image.get("ico"):
                    if expected_image["ico"].get("sizes") != measured.get("ico", {}).get("sizes"):
                        errors.append(f"ICO sizes mismatch: {path}")
                    decoded = [frame for frame in measured.get("ico", {}).get("decoded", []) if not frame.get("decoded")]
                    if decoded:
                        errors.append(f"ICO sizes no decodifican: {path} {decoded}")
                if expected_image.get("gif_frames_total") is not None:
                    if expected_image["gif_frames_total"] != measured.get("gif_frames_total"):
                        errors.append(f"GIF frame count mismatch: {path}")
                    bad_frames = [frame for frame in measured.get("gif_frames", []) if not frame.get("decoded")]
                    if bad_frames:
                        errors.append(f"GIF frames no decodifican: {path} {bad_frames}")
            except Exception as exc:
                errors.append(f"cannot re-read image {path}: {exc}")
        elif path.lower().endswith(".svg"):
            try:
                parsed = parse_svg(full_path)
                if (resource.get("checks") or {}).get("svg") != parsed:
                    errors.append(f"SVG metadata mismatch: {path}")
            except Exception as exc:
                errors.append(f"cannot re-read SVG {path}: {exc}")

        if resource.get("recommended_state") not in set(rules["allowed_states"]):
            errors.append(f"invalid recommended state: {path} -> {resource.get('recommended_state')}")
        if resource.get("distribution_ready") is not False:
            errors.append(f"distribution_ready debe ser false: {path}")
        if not resource.get("publication_blocker"):
            errors.append(f"falta publication_blocker: {path}")

        if resource.get("recommended_state") == "APPROVED":
            provenance = resource.get("provenance_class", "")
            license_status = resource.get("license_status", "")
            if provenance not in allowed_classes:
                approved_bad.append((path, provenance, license_status))
            if "unknown" in license_status or "third_party" in provenance:
                approved_bad.append((path, provenance, license_status))
    if approved_bad:
        errors.append(f"APPROVED resources without verified provenance/license: {approved_bad[:5]}")

    state_counts = Counter(resource["recommended_state"] for resource in resources)
    catalog_state_counts = Counter(resource["catalog_state"] for resource in resources)
    category_counts = Counter(resource["category"] for resource in resources)
    issue_counter = Counter(issue["code"] for resource in resources for issue in resource["issues"])
    provenance_counts = Counter(resource["provenance_class"] for resource in resources)

    totals = manifest.get("totals") or {}
    if totals.get("resources_reviewed") != len(resources):
        errors.append("totals.resources_reviewed does not match resources length")
    if totals.get("catalog_records") != len(records):
        errors.append("totals.catalog_records does not match catalog length")
    if totals.get("registered_resources") != len(records):
        errors.append("totals.registered_resources does not match catalog length")
    if dict(sorted(state_counts.items())) != totals.get("by_recommended_state"):
        errors.append(f"state counters differ: {dict(state_counts)} != {totals.get('by_recommended_state')}")
    if dict(sorted(catalog_state_counts.items())) != totals.get("by_catalog_state"):
        errors.append("catalog state counters differ from manifest")
    if dict(sorted(issue_counter.items())) != totals.get("issue_counts"):
        errors.append("issue counters differ from manifest")
    if dict(sorted(provenance_counts.items())) != totals.get("by_provenance_class"):
        errors.append("provenance counters differ from manifest")
    for category, total in category_counts.items():
        declared = (totals.get("by_category") or {}).get(category, {}).get("total")
        if declared != total:
            errors.append(f"category total mismatch for {category}: {declared} != {total}")
    if sum(item["total"] for item in (totals.get("by_category") or {}).values()) != len(resources):
        errors.append("by_category totals do not add up")
    if totals.get("total_bytes") != sum(resource.get("size_bytes") or 0 for resource in resources):
        errors.append("total_bytes does not match resources")

    registered_paths = {record["path"] for record in records}
    unexpected, exempt = unregistered_files(source, registered_paths, rules)
    expected_unregistered = {"unexpected": unexpected, "exempt": exempt}
    if manifest.get("unregistered") != expected_unregistered:
        errors.append("unregistered/exempt lists no coinciden con el arbol fuente")
    actual_files = 0
    for base in ("assets", "brand"):
        base_path = os.path.join(source, base)
        for _, _, filenames in os.walk(base_path):
            actual_files += len(filenames)
    expected_files = len(records) + len(unexpected) + len(exempt)
    if actual_files != expected_files:
        errors.append(f"files_on_disk {actual_files} != calculado {expected_files}")
    if totals.get("files_on_disk") != actual_files:
        errors.append("totals.files_on_disk does not match source tree")
    if totals.get("unregistered_files") != len(unexpected) + len(exempt):
        errors.append("totals.unregistered_files does not match source tree")
    if totals.get("unregistered_unexpected") != len(unexpected):
        errors.append("totals.unregistered_unexpected does not match source tree")
    if totals.get("unregistered_exempt") != len(exempt):
        errors.append("totals.unregistered_exempt does not match source tree")

    hash_index: dict[str, list[str]] = defaultdict(list)
    for resource in resources:
        if resource.get("sha256"):
            hash_index[resource["sha256"]].append(resource["path"])
    recomputed_groups = {
        (sha, tuple(sorted(paths))) for sha, paths in hash_index.items() if len(paths) > 1
    }
    declared_groups = {
        (group["sha256"], tuple(sorted(group["paths"]))) for group in manifest.get("duplicates") or []
    }
    if recomputed_groups != declared_groups:
        errors.append("duplicate groups no coinciden con los hashes del manifiesto")
    for group in manifest.get("duplicates") or []:
        for path in group["paths"]:
            resource = manifest_by_path.get(path)
            if resource and resource.get("recommended_state") == "APPROVED" and not group.get("allowlisted"):
                errors.append(f"non-allowlisted duplicate marked APPROVED: {path}")

    return sorted(set(errors))


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate an asset-audit manifest.")
    parser.add_argument("--source", required=True)
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--catalog", help="Catalog JSON (default: <source>/assets/catalog/ASSET_CATALOG.json)")
    parser.add_argument("--rules", default=os.path.join(os.path.dirname(__file__), "audit_rules.json"))
    args = parser.parse_args()

    rules = load_json(args.rules)
    manifest = load_json(args.manifest)
    catalog_path = args.catalog or os.path.join(args.source, "assets", "catalog", "ASSET_CATALOG.json")
    catalog = load_json(catalog_path)

    errors = validate(args.source, manifest, catalog, rules)
    if errors:
        print("VALIDATION FAILED")
        for error in errors:
            print(" -", error)
        return 1
    resources = manifest["resources"]
    state_counts = Counter(resource["recommended_state"] for resource in resources)
    print("VALIDATION PASS")
    print("resources:", len(resources))
    print("states:", dict(sorted(state_counts.items())))
    print("catalog hash:", "OK")
    print("provenance categories:", len(rules["provenance_class_by_category"]))
    print("duplicates:", len(manifest["duplicates"]), "allowlisted:", sum(1 for group in manifest["duplicates"] if group["allowlisted"]))
    print("unregistered unexpected:", len(manifest["unregistered"]["unexpected"]))
    print("unregistered exempt:", len(manifest["unregistered"]["exempt"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
