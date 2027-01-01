#!/usr/bin/env python3
"""Export an integration stub in the real nemesis.asset-registry/1 format.

The stub contains only audit-approved visual images. Metadata (guides, tokens,
component metadata and atlas sidecars) is kept in a separate `metadata` array,
never inside `assets`. Status is always `review`; distribution remains blocked.
It is a proposal for PR #43; it does not modify that branch.
"""
from __future__ import annotations

import argparse
import collections
import hashlib
import json
import os
import re

from provenance_gate import PENDING, REQUIRED_EVIDENCE_FIELDS

LICENSE = {
    "id": "LicenseRef-Nemesis-Proprietary",
    "version": "1.0",
    "commercialUse": False,
    "modification": False,
    "redistribution": False,
    "attribution": False,
    "file": "LICENSE",
}
LICENSE_DECISION = {
    "status": "pending",
    "gate": "F0-003",
    "canonical_text": "LICENSE",
    "registry_license_ref": "LicenseRef-Nemesis-Proprietary",
    "discrepancy": (
        "El registro existente de main declara commercialUse=true y modification=true. "
        "LICENSE no concede una licencia general de uso, copia, modificacion o distribucion; "
        "el stub usa commercialUse=false y modification=false para no ampliar derechos."
    ),
    "action": "Decision pendiente del titular; esta auditoria no resuelve F0-003.",
}
IMAGE_SUFFIXES = (".png", ".gif", ".ico", ".svg")


def sha256_file(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    if not slug:
        raise SystemExit(f"no se puede convertir a kebab-case: {value!r}")
    return slug


def main() -> int:
    parser = argparse.ArgumentParser(description="Export an audit-approved registry stub.")
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--source", default=os.getcwd(), help="Checkout de la PR #2 para leer sidecars de atlas")
    parser.add_argument("--compat", default=os.path.join(os.path.dirname(__file__), "pipeline_compat.json"))
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    with open(args.manifest, encoding="utf-8") as handle:
        manifest = json.load(handle)
    with open(args.compat, encoding="utf-8") as handle:
        compat = json.load(handle)

    mapping = compat["registry_kind_by_category"]
    suffixes = tuple(compat.get("registry_sprite_sheet_suffixes") or ())
    metadata_categories = set(compat.get("registry_metadata_categories") or ())
    alias_paths = {"brand/logos/favicon.svg"}
    source_sha = manifest["source"]["head_sha"]
    repo = manifest["source"]["repository"]

    exported: dict[str, dict] = {}
    by_path: dict[str, dict] = {}
    metadata = []
    skipped = collections.Counter()
    collisions: list[tuple[str, str, str]] = []

    for resource in manifest["resources"]:
        category = resource["category"]
        path = resource["path"]
        if resource.get("distribution_ready") is not False:
            raise SystemExit(f"recurso con distribution_ready distinto de false: {path}")
        if resource["recommended_state"] != "APPROVED":
            skipped[resource["recommended_state"]] += 1
            continue
        if path in alias_paths:
            skipped["alias_excluded"] += 1
            continue
        if category not in mapping:
            raise SystemExit(f"categoria sin kind de registro: {category}")
        registry_kind = mapping[category]
        lower = path.lower()
        is_json = lower.endswith(".json")
        is_image = lower.endswith(IMAGE_SUFFIXES)
        if registry_kind == "excluded":
            skipped["excluded"] += 1
            continue
        if registry_kind == "metadata" or is_json or category in metadata_categories:
            metadata.append(
                {
                    "catalogId": resource["id"],
                    "category": category,
                    "path": path,
                    "sha256": resource["sha256"],
                    "reason": "metadato no visual; no se registra como imagen",
                    "relatedAssetId": None,
                }
            )
            skipped["metadata"] += 1
            continue
        if not is_image:
            skipped["non_image"] += 1
            continue

        asset_id = slugify(resource["id"])
        kind = "sprite-sheet" if registry_kind == "sprite-sheet" or lower.endswith(suffixes) else "image"
        if asset_id in exported:
            collisions.append((asset_id, exported[asset_id]["catalogId"], resource["id"]))
            continue
        origin_url = f"https://github.com/{repo}/blob/{source_sha}/{path}"
        entry = {
            "assetId": asset_id,
            "kind": kind,
            "author": "NÉMESIS CUBA",
            "originUrl": origin_url,
            "license": dict(LICENSE),
            "file": path,
            "sha256": resource["sha256"],
            "status": "review",
            "distributionReady": False,
            "provenanceEvidence": {
                "status": PENDING,
                "titular": "Proyecto (declarado, sin acreditacion individual)",
                "fuente_original": origin_url,
                "licencia": LICENSE["id"],
                "permiso_redistribucion": "No acreditado",
                "atribucion": "Por verificar",
                "sha256": resource["sha256"],
                "owner_signoff": False,
            },
            "note": (
                "Aprobado por la auditoria de assets para integracion interna; "
                "aprobacion del titular y licencia de distribucion pendientes (F0-003). "
                f"ID original del catalogo: {resource['id']}."
            ),
            "catalogId": resource["id"],
            "catalogCategory": category,
        }
        exported[asset_id] = entry
        by_path[path] = entry

    if collisions:
        raise SystemExit(f"colisiones de assetId tras kebab-case: {collisions[:5]}")

    for item in metadata:
        if not item["path"].lower().endswith(".json"):
            continue
        try:
            with open(os.path.join(args.source, item["path"]), encoding="utf-8") as handle:
                payload = json.load(handle)
        except (OSError, json.JSONDecodeError):
            payload = None
        image_name = ((payload or {}).get("meta") or {}).get("image")
        if not image_name:
            continue
        related_path = os.path.join(os.path.dirname(item["path"]), image_name).replace(os.sep, "/")
        related = by_path.get(related_path)
        if related:
            item["relatedAssetId"] = related["assetId"]

    payload = {
        "format": "nemesis.asset-registry/1",
        "version": "1.0.0",
        "source": {
            "repository": repo,
            "branch": manifest["source"]["branch"],
            "headSha": source_sha,
            "catalogVersion": manifest["source"]["catalog_version"],
            "catalogSha256": manifest["source"]["catalog_sha256"],
            "auditManifestSha256": sha256_file(args.manifest),
        },
        "distribution_ready": False,
        "distributionReady": False,
        "publication_blocker": "license_distribution_pending_F0-003",
        "provenanceGate": {
            "status": PENDING,
            "distributionReady": False,
            "required": list(REQUIRED_EVIDENCE_FIELDS),
            "rule": (
                "Ningun recurso pasa a distribucion sin titular, fuente original, licencia, "
                "permiso de redistribucion, atribucion y sha256 acreditados por recurso."
            ),
        },
        "licenseDecision": LICENSE_DECISION,
        "assets": sorted(exported.values(), key=lambda entry: (entry["kind"], entry["assetId"])),
        "metadata": sorted(metadata, key=lambda item: item["path"]),
        "counts": {
            "assets": len(exported),
            "by_kind": dict(sorted(collections.Counter(entry["kind"] for entry in exported.values()).items())),
            "metadata": len(metadata),
            "excluded": dict(sorted(skipped.items())),
        },
    }
    with open(args.out, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print("assets:", len(exported))
    print("by kind:", payload["counts"]["by_kind"])
    print("metadata:", len(metadata))
    print("excluded:", payload["counts"]["excluded"])
    print("output:", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
