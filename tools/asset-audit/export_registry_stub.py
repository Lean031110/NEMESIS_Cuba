#!/usr/bin/env python3
"""Export an integration stub in nemesis.asset-registry/1 format.

The stub contains only audit-approved resources. Status is always `review`,
never `approved`, and distribution remains blocked by the license gate.
It is a proposal for PR #43; it does not modify that branch.
"""
from __future__ import annotations

import argparse
import collections
import hashlib
import json
import os

LICENSE = {
    "id": "LicenseRef-Nemesis-Proprietary",
    "version": "1.0",
    "commercialUse": True,
    "modification": True,
    "redistribution": False,
    "attribution": False,
    "file": "LICENSE",
}
EXCLUDED_KINDS = {"archive-only", "qa-reference", "design-reference", "reference-only", "candidate-prefab-kit", "candidate-character-kit", "candidate-vehicle-kit"}


def sha256_file(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description="Export an audit-approved registry stub.")
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--compat", default=os.path.join(os.path.dirname(__file__), "pipeline_compat.json"))
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    with open(args.manifest, encoding="utf-8") as handle:
        manifest = json.load(handle)
    with open(args.compat, encoding="utf-8") as handle:
        compat = json.load(handle)
    mapping = compat["pr2_to_registry_kind"]
    exclude = {"brand/logos/favicon.svg"}
    source_sha = manifest["source"]["head_sha"]
    repo = manifest["source"]["repository"]

    entries = []
    skipped = collections.Counter()
    for resource in manifest["resources"]:
        if resource["recommended_state"] != "APPROVED":
            skipped[resource["recommended_state"]] += 1
            continue
        if resource["path"] in exclude:
            skipped["alias_excluded"] += 1
            continue
        kind = mapping.get(resource["category"])
        if resource["path"].lower().endswith(("-atlas.json", ".atlas.json")):
            kind = "sprite-atlas"
        if not kind or kind in EXCLUDED_KINDS:
            skipped["kind_excluded"] += 1
            continue
        entries.append(
            {
                "assetId": resource["id"],
                "kind": kind,
                "author": "NÉMESIS CUBA",
                "originUrl": f"https://github.com/{repo}/blob/{source_sha}/{resource['path']}",
                "license": dict(LICENSE),
                "file": resource["path"],
                "sha256": resource["sha256"],
                "status": "review",
                "note": "Aprobado por la auditoria de assets para integracion interna; aprobacion del titular y licencia de distribucion pendientes (F0-003).",
            }
        )

    payload = {
        "schema": "nemesis.asset-registry/1",
        "source": {
            "repository": repo,
            "branch": manifest["source"]["branch"],
            "head_sha": source_sha,
            "catalog_version": manifest["source"]["catalog_version"],
            "catalog_sha256": manifest["source"]["catalog_sha256"],
            "audit_manifest_sha256": sha256_file(args.manifest),
        },
        "status": "review",
        "distribution_ready": False,
        "publication_blocker": "license_distribution_pending_F0-003",
        "entries": sorted(entries, key=lambda entry: (entry["kind"], entry["assetId"])),
        "skipped": dict(sorted(skipped.items())),
    }
    with open(args.out, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print("entries:", len(entries))
    print("by kind:", dict(sorted(collections.Counter(entry["kind"] for entry in entries).items())))
    print("skipped:", dict(sorted(skipped.items())))
    print("output:", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
