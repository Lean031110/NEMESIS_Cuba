#!/usr/bin/env python3
"""Provenance gate for asset audits and registry stubs.

No resource may be marked for distribution until six facts are accredited per
resource and bound to its SHA-256: titular, fuente original, licencia, permiso de
redistribución, atribución y hash. A technical audit approval is not a license.
"""
from __future__ import annotations

import re

REQUIRED_EVIDENCE_FIELDS = (
    "titular",
    "fuente_original",
    "licencia",
    "permiso_redistribucion",
    "atribucion",
    "sha256",
)
PENDING = "PENDING_SOURCE_VALIDATION"
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")


def _nonempty(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())


def resource_gate_errors(resource: dict) -> list[str]:
    """Validate hash/signoff metadata and block unaccredited distribution claims."""
    path = resource.get("path") or resource.get("id") or "<resource>"
    errors: list[str] = []
    sha = resource.get("sha256")
    if not isinstance(sha, str) or not SHA256_RE.match(sha):
        errors.append(f"{path}: sha256 ausente o invalido")
    if path is not None and resource.get("file") and not _nonempty(resource.get("file")):
        errors.append(f"{path}: file vacio")

    checks = resource.get("checks") or {}
    if "sha256" in checks and checks.get("sha256") != sha:
        errors.append(f"{path}: checks.sha256 no coincide con sha256")
    if "size_bytes" in checks and checks.get("size_bytes") != resource.get("size_bytes"):
        errors.append(f"{path}: checks.size_bytes no coincide con size_bytes")

    if resource.get("owner_signoff_required") is not True:
        errors.append(f"{path}: owner_signoff_required debe ser true")

    if resource.get("distribution_ready") is not False:
        evidence = resource.get("provenance_evidence") or {}
        missing = [field for field in REQUIRED_EVIDENCE_FIELDS if not _nonempty(evidence.get(field))]
        if missing:
            errors.append(
                f"{path}: distribution_ready=true sin evidencia acreditada: faltan {', '.join(missing)}"
            )
        elif evidence.get("sha256") != sha:
            errors.append(f"{path}: distribution_ready=true con evidencia de otro hash")
        elif evidence.get("owner_signoff") is not True:
            errors.append(f"{path}: distribution_ready=true sin firma del titular")
    return errors


def stub_gate_errors(payload: dict) -> list[str]:
    """Validate the registry stub keeps distribution blocked and evidence explicit."""
    errors: list[str] = []
    if payload.get("distribution_ready") is not False:
        errors.append("stub: distribution_ready debe ser false")
    if "distributionReady" in payload and payload.get("distributionReady") is not False:
        errors.append("stub: distributionReady debe ser false")
    gate = payload.get("provenanceGate") or {}
    if gate.get("status") != PENDING:
        errors.append(f"stub: provenanceGate.status debe ser {PENDING}")
    if not isinstance(gate.get("required"), list) or set(REQUIRED_EVIDENCE_FIELDS) - set(gate.get("required", [])):
        errors.append("stub: provenanceGate.required incompleto")
    if gate.get("distributionReady") is not False:
        errors.append("stub: provenanceGate.distributionReady debe ser false")
    for asset in payload.get("assets") or []:
        asset_id = asset.get("assetId", "<asset>")
        if asset.get("status") != "review":
            errors.append(f"{asset_id}: status debe ser review")
        license_info = asset.get("license") or {}
        if license_info.get("redistribution") is not False:
            errors.append(f"{asset_id}: license.redistribution debe ser false")
        if asset.get("distributionReady") is not False:
            errors.append(f"{asset_id}: distributionReady debe ser false")
        evidence = asset.get("provenanceEvidence") or {}
        if evidence.get("status") != PENDING:
            errors.append(f"{asset_id}: provenanceEvidence.status debe ser {PENDING}")
        for field in REQUIRED_EVIDENCE_FIELDS:
            if field not in evidence:
                errors.append(f"{asset_id}: falta provenanceEvidence.{field}")
        if evidence.get("sha256") != asset.get("sha256"):
            errors.append(f"{asset_id}: provenanceEvidence.sha256 no coincide")
    return errors
