#!/usr/bin/env python3
"""Tests for the metadata-only rights dossier generator."""
from __future__ import annotations

import copy
import csv
import io
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from rights_dossier import build_entry, dossier_payload, safe_cell

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MANIFEST = os.path.join(ROOT, "docs", "art", "asset-audit-2026-12-11.manifest.json")


class RightsDossierTest(unittest.TestCase):
    def setUp(self) -> None:
        with open(MANIFEST, encoding="utf-8") as handle:
            self.manifest = json.load(handle)

    def _approved(self) -> dict:
        return copy.deepcopy(next(r for r in self.manifest["resources"] if r["recommended_state"] == "APPROVED"))

    def test_baseline_dossier_has_every_resource_pending(self) -> None:
        payload, missing_csv = dossier_payload(self.manifest)
        self.assertEqual(payload["totals"]["resources"], 844)
        self.assertEqual(payload["totals"]["validated"], 0)
        self.assertEqual(payload["totals"]["accredited"], 0)
        self.assertIs(payload["policy"]["distributionReady"], False)
        self.assertIs(payload["policy"]["distribution_ready"], False)
        self.assertIs(payload["policy"]["binaries_included"], False)
        for entry in payload["resources"]:
            self.assertIn(entry["estado_aprobacion"], {"PENDING_SOURCE_VALIDATION", "EXCLUIDO_TECNICO"})
            self.assertIs(entry["distribution_ready"], False)
            for field in ("titular", "fuente_original", "licencia", "permiso_redistribucion", "atribucion"):
                self.assertIn(field, entry)
                self.assertIsNone(entry[field])
            self.assertRegex(entry["sha256"], r"^[0-9a-f]{64}$")
            self.assertFalse(entry["path"].startswith("/"))
        self.assertEqual(payload["missing_by_field"]["titular"], 844)
        rows = list(csv.DictReader(io.StringIO(missing_csv)))
        self.assertEqual(len(rows), 844)
        self.assertNotIn("sha256", rows[0]["faltantes"].split(";"))

    def test_complete_evidence_marks_entry_validated(self) -> None:
        resource = self._approved()
        resource["provenance_evidence"] = {
            "titular": "Titular verificado",
            "fuente_original": "https://example.test/original.png",
            "licencia": "CC-BY-4.0",
            "permiso_redistribucion": "Autorizacion escrita 2026-12-22",
            "atribucion": "Atribucion requerida",
            "sha256": resource["sha256"],
            "owner_signoff": True,
        }
        entry = build_entry(resource, self.manifest["source"])
        self.assertEqual(entry["estado_aprobacion"], "VALIDADO")
        self.assertEqual(entry["faltantes"], [])
        self.assertEqual(entry["titular"], "Titular verificado")

    def test_placeholder_evidence_is_not_accredited(self) -> None:
        resource = self._approved()
        resource["provenance_evidence"] = {
            "titular": "Sin acreditar",
            "fuente_original": "https://example.test/original.png",
            "licencia": "Por verificar",
            "permiso_redistribucion": "No acreditado",
            "atribucion": "Por verificar",
            "sha256": resource["sha256"],
        }
        entry = build_entry(resource, self.manifest["source"])
        self.assertIsNone(entry["titular"])
        self.assertIn("titular", entry["faltantes"])
        self.assertEqual(entry["estado_aprobacion"], "PENDING_SOURCE_VALIDATION")

    def test_rejects_distribution_ready_without_full_evidence(self) -> None:
        manifest = copy.deepcopy(self.manifest)
        resource = next(r for r in manifest["resources"] if r["recommended_state"] == "APPROVED")
        resource["distribution_ready"] = True
        with self.assertRaises(ValueError):
            dossier_payload(manifest)

    def test_rejects_unsafe_paths(self) -> None:
        resource = self._approved()
        resource["path"] = "/etc/passwd"
        with self.assertRaises(ValueError):
            build_entry(resource, self.manifest["source"])
        resource["path"] = "../secret.png"
        with self.assertRaises(ValueError):
            build_entry(resource, self.manifest["source"])

    def test_csv_cells_are_formula_safe(self) -> None:
        for value in ("=CMD()", "+1", "-2", "@SUM(A1)"):
            self.assertTrue(safe_cell(value).startswith("'"))
        self.assertEqual(safe_cell("normal"), "normal")


if __name__ == "__main__":
    unittest.main()
