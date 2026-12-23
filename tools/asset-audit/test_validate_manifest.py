#!/usr/bin/env python3
"""Negative tests for the hardened audit manifest validator."""
from __future__ import annotations

import argparse
import copy
import json
import os
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from PIL import Image

import audit_assets
import validate_manifest


class ManifestValidatorTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.mkdtemp(prefix="nemesis-audit-test-")
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.rules_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "audit_rules.json")
        with open(self.rules_path, encoding="utf-8") as handle:
            self.rules = json.load(handle)
        self.catalog = self._make_catalog()
        source = os.path.join(self.tmp, "source")
        os.makedirs(os.path.join(source, "assets", "catalog"), exist_ok=True)
        os.makedirs(os.path.join(source, "assets", "ui", "icons", "apps"), exist_ok=True)
        os.makedirs(os.path.join(source, "assets", "tilesets", "props"), exist_ok=True)
        os.makedirs(os.path.join(source, "brand"), exist_ok=True)
        for record in self.catalog["recursos"]:
            path = os.path.join(source, record["path"])
            os.makedirs(os.path.dirname(path), exist_ok=True)
            Image.new("RGBA", (16, 16), (40, 80, 120, 255)).save(path, "PNG")
        with open(os.path.join(source, "assets", "catalog", "ASSET_CATALOG.json"), "w", encoding="utf-8") as handle:
            json.dump(self.catalog, handle, ensure_ascii=False, indent=2)
        args = argparse.Namespace(
            source=source,
            catalog=None,
            rules=self.rules_path,
            out=os.path.join(self.tmp, "out"),
            source_branch="test",
            source_sha="0" * 40,
            base_branch="main",
            base_sha="0" * 40,
            pr=999,
        )
        self.source = source
        self.manifest = audit_assets.build_manifest(args)

    def _make_catalog(self) -> dict:
        records = [
            {
                "id": "TST-001",
                "name": "icono",
                "category": "ui/icon-app",
                "path": "assets/ui/icons/apps/icono-16.png",
                "formato": "PNG",
                "dimensions": "16x16",
                "estado": "IMPLEMENTATION_READY",
                "procedencia": "original",
                "licencia": "propietario (proyecto)",
                "notas": "",
            },
            {
                "id": "TST-002",
                "name": "prop",
                "category": "tilesets/props",
                "path": "assets/tilesets/props/prop-16.png",
                "formato": "PNG",
                "dimensions": "16x16",
                "estado": "IMPLEMENTATION_READY",
                "procedencia": "original",
                "licencia": "propietario (proyecto)",
                "notas": "",
            },
        ]
        canonical = json.dumps(records, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        import hashlib

        return {
            "version": "test",
            "total_recursos": len(records),
            "contenido_sha256": hashlib.sha256(canonical.encode("utf-8")).hexdigest(),
            "recursos": records,
        }

    def _errors(self, manifest: dict | None = None, rules: dict | None = None) -> list[str]:
        return validate_manifest.validate(
            self.source,
            manifest or self.manifest,
            self.catalog,
            rules or self.rules,
        )

    def test_baseline_is_valid(self) -> None:
        self.assertEqual(self._errors(), [])

    def test_rejects_changed_id(self) -> None:
        bad = copy.deepcopy(self.manifest)
        bad["resources"][0]["id"] = "TST-999"
        self.assertTrue(any("id no existe" in error for error in self._errors(bad)))

    def test_rejects_crossed_path(self) -> None:
        bad = copy.deepcopy(self.manifest)
        bad["resources"][0]["path"] = bad["resources"][1]["path"]
        self.assertTrue(any("cruzados" in error or "rutas" in error for error in self._errors(bad)))

    def test_rejects_duplicate_id(self) -> None:
        bad = copy.deepcopy(self.manifest)
        bad["resources"][1]["id"] = bad["resources"][0]["id"]
        self.assertTrue(any("duplicados" in error or "ids" in error for error in self._errors(bad)))

    def test_rejects_unclassified_category(self) -> None:
        rules = copy.deepcopy(self.rules)
        del rules["provenance_class_by_category"]["ui/icon-app"]
        self.assertTrue(any("sin clasificacion de procedencia" in error for error in self._errors(rules=rules)))

    def test_rejects_unexpected_file(self) -> None:
        shutil.copy(
            os.path.join(self.source, "assets", "tilesets", "props", "prop-16.png"),
            os.path.join(self.source, "assets", "tilesets", "props", "extra.png"),
        )
        self.assertTrue(any("unregistered" in error or "files_on_disk" in error for error in self._errors()))

    def test_rejects_changed_category(self) -> None:
        bad = copy.deepcopy(self.manifest)
        bad["resources"][0]["category"] = "tilesets/props"
        self.assertTrue(any("category no coincide" in error for error in self._errors(bad)))

    def test_rejects_distribution_ready_without_evidence(self) -> None:
        bad = copy.deepcopy(self.manifest)
        bad["resources"][0]["distribution_ready"] = True
        self.assertTrue(any("sin evidencia acreditada" in error for error in self._errors(bad)))

    def test_rejects_missing_owner_signoff(self) -> None:
        bad = copy.deepcopy(self.manifest)
        bad["resources"][0]["owner_signoff_required"] = False
        self.assertTrue(any("owner_signoff_required" in error for error in self._errors(bad)))

    def test_rejects_checks_hash_mismatch(self) -> None:
        bad = copy.deepcopy(self.manifest)
        bad["resources"][0]["checks"]["sha256"] = "0" * 64
        self.assertTrue(any("checks.sha256" in error for error in self._errors(bad)))

    def test_rejects_distribution_with_other_hash(self) -> None:
        bad = copy.deepcopy(self.manifest)
        resource = bad["resources"][0]
        resource["distribution_ready"] = True
        resource["provenance_evidence"] = {
            "titular": "Titular de prueba",
            "fuente_original": "https://example.invalid/a.png",
            "licencia": "CC0-1.0",
            "permiso_redistribucion": "concedido",
            "atribucion": "Prueba",
            "sha256": "0" * 64,
            "owner_signoff": True,
        }
        self.assertTrue(any("evidencia de otro hash" in error for error in self._errors(bad)))


class IcoTest(unittest.TestCase):
    def test_declared_sizes(self) -> None:
        self.assertEqual(
            audit_assets.parse_declared_ico_sizes("16/32/48"),
            {(16, 16), (32, 32), (48, 48)},
        )
        self.assertEqual(
            audit_assets.parse_declared_ico_sizes("16-256 multires"),
            {(16, 16), (32, 32), (64, 64), (128, 128), (256, 256)},
        )
        self.assertIsNone(audit_assets.parse_declared_ico_sizes("multires"))

    def test_incomplete_ico_is_flagged(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "favicon.ico")
            Image.new("RGBA", (16, 16), (40, 80, 120, 255)).save(path, "ICO", sizes=[(16, 16)])
            measured = audit_assets.measure_image(path)
            self.assertEqual(measured["ico"]["sizes"], [[16, 16]])
            issue = audit_assets.ico_size_issue("16/32/48", measured["ico"]["sizes"])
            self.assertIsNotNone(issue)
            self.assertEqual(issue["code"], "ICO_RESOLUTION_MISMATCH")
            self.assertIn("(32, 32)", issue["detail"])
            self.assertIn("(48, 48)", issue["detail"])


    def test_gif_frames_are_all_decoded(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "walk.gif")
            frames = [Image.new("RGBA", (16, 16), (40 + index, 80, 120, 255)) for index in range(3)]
            frames[0].save(path, save_all=True, append_images=frames[1:], duration=100, loop=0)
            stats = audit_assets.gif_frame_stats(path)
            self.assertEqual(len(stats), 3)
            self.assertTrue(all(frame["decoded"] for frame in stats))
            measured = audit_assets.measure_image(path)
            self.assertEqual(measured["gif_frames_total"], 3)
            self.assertEqual(len(measured["gif_frames"]), 3)

    def test_complete_ico_is_accepted(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "favicon.ico")
            Image.new("RGBA", (48, 48), (40, 80, 120, 255)).save(
                path, "ICO", sizes=[(16, 16), (32, 32), (48, 48)]
            )
            measured = audit_assets.measure_image(path)
            self.assertIsNone(audit_assets.ico_size_issue("16/32/48", measured["ico"]["sizes"]))
            self.assertTrue(all(frame["decoded"] for frame in measured["ico"]["decoded"]))


if __name__ == "__main__":
    unittest.main()
