#!/usr/bin/env python3
"""Generate a metadata-only rights dossier per audited asset.

The dossier lists, for every resource, the six facts required by the
distribution gate (titular, fuente original, licencia, permiso de
redistribución, atribución y sha256), its approval state and a missing-items
report. It never reads, copies or publishes asset binaries and it always keeps
distribution blocked.
"""
from __future__ import annotations

import argparse
import collections
import csv
import hashlib
import io
import json
from pathlib import Path
from urllib.parse import quote

from provenance_gate import PENDING, REQUIRED_EVIDENCE_FIELDS, SHA256_RE

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_MANIFEST = ROOT / "docs" / "art" / "asset-audit-2026-12-11.manifest.json"
DEFAULT_JSON = ROOT / "docs" / "art" / "rights-dossier-2026-12-22.json"
DEFAULT_CSV = ROOT / "docs" / "art" / "rights-dossier-2026-12-22.missing.csv"
EXCLUDED = {"UI-MISC-025", "UI-MISC-026", "UI-MISC-027", "UI-MISC-028"}
PLACEHOLDERS = {"", "no acreditado", "por verificar", "sin acreditar", "no acreditada"}
CSV_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def safe_cell(value: object) -> str:
    """Neutralise spreadsheet formula injection in CSV exports."""
    text = "" if value is None else str(value)
    if text.lstrip().startswith(CSV_FORMULA_PREFIXES):
        return "'" + text
    return text


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _accredited(value: object) -> bool:
    return isinstance(value, str) and value.strip().lower() not in PLACEHOLDERS


def _safe_relative_path(path: object) -> bool:
    if not isinstance(path, str) or not path:
        return False
    candidate = Path(path)
    return not candidate.is_absolute() and ".." not in candidate.parts and "\\" not in path


def build_entry(resource: dict, source: dict) -> dict:
    resource_id = resource.get("id", "<resource>")
    path = resource.get("path")
    if not _safe_relative_path(path):
        raise ValueError(f"ruta no segura en el expediente: {resource_id}")
    digest = resource.get("sha256")
    if not isinstance(digest, str) or not SHA256_RE.match(digest):
        raise ValueError(f"sha256 ausente o invalido: {resource_id}")
    checks = resource.get("checks") or {}
    if checks.get("sha256") not in (None, digest):
        raise ValueError(f"checks.sha256 no coincide: {resource_id}")

    evidence = resource.get("provenance_evidence") or {}
    repo = source["repository"]
    source_sha = source["head_sha"]
    source_url = f"https://github.com/{repo}/blob/{source_sha}/{quote(path)}"
    declared_holder = (
        "Proyecto (declarado, sin acreditación individual)"
        if resource.get("license_class") == "original_project_proprietary"
        else "Sin acreditar"
    )

    accredited: dict[str, object] = {}
    for field in ("titular", "fuente_original", "licencia", "permiso_redistribucion", "atribucion"):
        value = evidence.get(field)
        accredited[field] = value if _accredited(value) else None
    accredited["sha256"] = digest if evidence.get("sha256") in (None, digest) else None

    missing = [field for field in REQUIRED_EVIDENCE_FIELDS if accredited.get(field) is None]
    excluded = resource_id in EXCLUDED or resource.get("recommended_state") != "APPROVED"
    if excluded:
        approval_state = "EXCLUIDO_TECNICO"
    elif missing:
        approval_state = PENDING
    elif evidence.get("owner_signoff") is not True:
        approval_state = "PENDIENTE_FIRMA_TITULAR"
    else:
        approval_state = "VALIDADO"
    if resource.get("distribution_ready") is True and approval_state != "VALIDADO":
        raise ValueError(f"distribution_ready=true sin expediente completo: {resource_id}")

    entry = {
        "id": resource_id,
        "name": resource.get("name"),
        "path": path,
        "sha256": digest,
        "titular": accredited["titular"],
        "fuente_original": accredited["fuente_original"],
        "licencia": accredited["licencia"],
        "permiso_redistribucion": accredited["permiso_redistribucion"],
        "atribucion": accredited["atribucion"],
        "hash_acreditado": accredited["sha256"] is not None,
        "owner_signoff": evidence.get("owner_signoff") is True,
        "distribution_ready": False if approval_state != "VALIDADO" else bool(resource.get("distribution_ready")),
        "estado_aprobacion": approval_state,
        "faltantes": missing,
        "declarado": {
            "fuente": source_url,
            "procedencia": resource.get("provenance"),
            "licencia": resource.get("license"),
            "titular_estimado": declared_holder,
            "dictamen_tecnico": resource.get("recommended_state"),
            "bloqueo": resource.get("publication_blocker"),
        },
    }
    return entry


def dossier_payload(manifest: dict) -> tuple[dict, str]:
    source = manifest.get("source") or {}
    for key in ("repository", "head_sha"):
        if not source.get(key):
            raise ValueError(f"fuente del manifiesto incompleta: falta {key}")
    resources = manifest.get("resources") or []
    if not resources:
        raise ValueError("el manifiesto no contiene recursos")
    entries = sorted((build_entry(resource, source) for resource in resources), key=lambda row: row["id"])
    ids = [entry["id"] for entry in entries]
    if len(ids) != len(set(ids)):
        raise ValueError("ids duplicados en el expediente")

    missing_by_field = collections.Counter()
    for entry in entries:
        for field in entry["faltantes"]:
            missing_by_field[field] += 1
    states = collections.Counter(entry["estado_aprobacion"] for entry in entries)
    accredited = sum(1 for entry in entries if not entry["faltantes"])
    distribution_ready = any(entry["estado_aprobacion"] == "VALIDADO" and entry["distribution_ready"] for entry in entries)

    payload = {
        "schema": "nemesis.asset-rights-dossier/1",
        "audit_date": manifest.get("audit_date"),
        "source": {
            "repository": source["repository"],
            "branch": source.get("branch"),
            "head_sha": source["head_sha"],
        },
        "policy": {
            "status": PENDING,
            "distribution_ready": distribution_ready,
            "distributionReady": distribution_ready,
            "binaries_included": False,
            "required_fields": list(REQUIRED_EVIDENCE_FIELDS),
            "rule": (
                "Ningun recurso pasa a distribucion sin titular, fuente original, licencia, "
                "permiso de redistribucion, atribucion y sha256 acreditados por recurso."
            ),
        },
        "totals": {
            "resources": len(entries),
            "accredited": accredited,
            "pending": sum(1 for entry in entries if entry["estado_aprobacion"] == PENDING),
            "pending_owner_signoff": states.get("PENDIENTE_FIRMA_TITULAR", 0),
            "excluded_technical": states.get("EXCLUIDO_TECNICO", 0),
            "validated": states.get("VALIDADO", 0),
        },
        "missing_by_field": dict(sorted(missing_by_field.items())),
        "resources": entries,
    }
    buffer = io.StringIO()
    csv_writer = csv.writer(buffer, lineterminator="\n")
    csv_writer.writerow(["id", "path", "sha256", "estado_aprobacion", "faltantes"])
    for entry in entries:
        if not entry["faltantes"]:
            continue
        csv_writer.writerow(
            [
                safe_cell(entry["id"]),
                safe_cell(entry["path"]),
                entry["sha256"],
                safe_cell(entry["estado_aprobacion"]),
                safe_cell(";".join(entry["faltantes"])),
            ]
        )
    return payload, buffer.getvalue()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", default=str(DEFAULT_MANIFEST))
    parser.add_argument("--out-json", default=str(DEFAULT_JSON))
    parser.add_argument("--out-missing-csv", default=str(DEFAULT_CSV))
    parser.add_argument("--check", action="store_true", help="Comprueba sin escribir")
    args = parser.parse_args()

    manifest_path = Path(args.manifest)
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    payload, missing_csv = dossier_payload(manifest)
    payload["manifest_sha256"] = sha256_file(manifest_path)
    json_text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    json_bytes = json_text.encode("utf-8")
    csv_bytes = missing_csv.encode("utf-8")

    out_json = Path(args.out_json)
    out_csv = Path(args.out_missing_csv)
    if args.check:
        if not out_json.is_file() or out_json.read_bytes() != json_bytes:
            raise SystemExit("El expediente de derechos no coincide con el manifiesto")
        if not out_csv.is_file() or out_csv.read_bytes() != csv_bytes:
            raise SystemExit("El informe de faltantes no coincide con el manifiesto")
        print("rights dossier: PASS")
        return 0

    out_json.write_bytes(json_bytes)
    out_csv.write_bytes(csv_bytes)
    print("resources:", payload["totals"]["resources"])
    print("validated:", payload["totals"]["validated"])
    print("pending:", payload["totals"]["pending"])
    print("excluded:", payload["totals"]["excluded_technical"])
    print("json:", out_json)
    print("missing csv:", out_csv)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
