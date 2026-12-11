#!/usr/bin/env python3
"""Validate an asset-audit manifest against the source tree and the catalog."""
from __future__ import annotations

import argparse
import json
import os
import sys
from collections import Counter

from audit_assets import catalog_integrity, load_json, measure_image, sha256_file


def fail(message: str, errors: list[str]) -> None:
    errors.append(message)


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
    errors: list[str] = []

    integrity = catalog_integrity(catalog)
    if not integrity["sha256_match"]:
        fail(f"catalog hash mismatch ({integrity['declared_sha256']} != {integrity['computed_sha256']})", errors)
    if integrity["records"] != integrity["declared_total"]:
        fail(f"catalog total mismatch ({integrity['records']} != {integrity['declared_total']})", errors)
    if integrity["duplicate_ids"] or integrity["duplicate_paths"]:
        fail(f"catalog duplicate ids/paths: {integrity['duplicate_ids']} / {integrity['duplicate_paths']}", errors)

    resources = manifest["resources"]
    if len(resources) != len(catalog["recursos"]):
        fail(f"manifest has {len(resources)} resources, catalog has {len(catalog['recursos'])}", errors)
    if manifest["totals"]["resources_reviewed"] != len(resources):
        fail("totals.resources_reviewed does not match resources length", errors)

    state_counts = Counter(resource["recommended_state"] for resource in resources)
    if dict(sorted(state_counts.items())) != manifest["totals"]["by_recommended_state"]:
        fail(f"state counters differ: {dict(state_counts)} != {manifest['totals']['by_recommended_state']}", errors)
    category_counts = Counter(resource["category"] for resource in resources)
    for category, total in category_counts.items():
        declared = manifest["totals"]["by_category"].get(category, {}).get("total")
        if declared != total:
            fail(f"category total mismatch for {category}: {declared} != {total}", errors)
    if sum(item["total"] for item in manifest["totals"]["by_category"].values()) != len(resources):
        fail("by_category totals do not add up", errors)

    issue_counter = Counter(issue["code"] for resource in resources for issue in resource["issues"])
    if dict(sorted(issue_counter.items())) != manifest["totals"]["issue_counts"]:
        fail("issue counters differ from manifest", errors)

    allowed = set(rules["allowed_states"])
    approved_bad = []
    for resource in resources:
        path = os.path.join(args.source, resource["path"])
        if not os.path.isfile(path):
            fail(f"missing file: {resource['path']}", errors)
            continue
        if resource["sha256"] != sha256_file(path):
            fail(f"sha256 mismatch: {resource['path']}", errors)
        if resource["size_bytes"] != os.path.getsize(path):
            fail(f"size mismatch: {resource['path']}", errors)
        if resource["recommended_state"] not in allowed:
            fail(f"invalid recommended state: {resource['path']} -> {resource['recommended_state']}", errors)
        if resource["dimensions_real"]:
            try:
                measured = measure_image(path)
                if measured["size"] != resource["dimensions_real"]:
                    fail(f"dimensions mismatch: {resource['path']} {measured['size']} != {resource['dimensions_real']}", errors)
            except Exception as exc:
                fail(f"cannot re-read image {resource['path']}: {exc}", errors)
        if resource["recommended_state"] == "APPROVED":
            provenance = resource.get("provenance_class", "")
            license_status = resource.get("license_status", "")
            if not provenance.startswith("original_"):
                approved_bad.append((resource["path"], provenance, license_status))
            if "unknown" in license_status or "third_party" in provenance:
                approved_bad.append((resource["path"], provenance, license_status))
    if approved_bad:
        fail(f"APPROVED resources without verified provenance/license: {approved_bad[:5]}", errors)

    for group in manifest["duplicates"]:
        if not group["allowlisted"]:
            approved = [resource["path"] for resource in resources if resource["path"] in group["paths"] and resource["recommended_state"] == "APPROVED"]
            if approved:
                fail(f"non-allowlisted duplicate marked APPROVED: {approved}", errors)

    if manifest["totals"]["unregistered_unexpected"]:
        fail(f"unregistered files not exempted: {manifest['unregistered']['unexpected']}", errors)

    if errors:
        print("VALIDATION FAILED")
        for error in errors:
            print(" -", error)
        return 1
    print("VALIDATION PASS")
    print("resources:", len(resources))
    print("states:", dict(sorted(state_counts.items())))
    print("catalog hash:", "OK")
    print("duplicates:", len(manifest["duplicates"]), "allowlisted:", sum(1 for group in manifest["duplicates"] if group["allowlisted"]))
    print("unregistered unexpected: 0")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
