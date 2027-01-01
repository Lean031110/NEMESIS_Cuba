#!/usr/bin/env python3
"""Negative tests for the provenance/distribution gate on the registry stub."""
from __future__ import annotations

import copy
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from provenance_gate import stub_gate_errors

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
STUB = os.path.join(ROOT, "docs", "art", "asset-registry-stub-2026-12-11.json")


class RegistryGateTest(unittest.TestCase):
    def setUp(self) -> None:
        with open(STUB, encoding="utf-8") as handle:
            self.stub = json.load(handle)

    def test_baseline_stub_is_blocked(self) -> None:
        self.assertEqual(stub_gate_errors(self.stub), [])
        self.assertEqual(self.stub["distribution_ready"], False)
        self.assertEqual(self.stub["distributionReady"], False)
        self.assertEqual(self.stub["provenanceGate"]["status"], "PENDING_SOURCE_VALIDATION")
        for asset in self.stub["assets"]:
            evidence = asset["provenanceEvidence"]
            self.assertEqual(evidence["status"], "PENDING_SOURCE_VALIDATION")
            self.assertEqual(evidence["sha256"], asset["sha256"])
            self.assertIs(evidence["owner_signoff"], False)

    def test_rejects_distribution_ready_true(self) -> None:
        bad = copy.deepcopy(self.stub)
        bad["distribution_ready"] = True
        self.assertTrue(any("distribution_ready" in error for error in stub_gate_errors(bad)))
        bad = copy.deepcopy(self.stub)
        bad["distributionReady"] = True
        self.assertTrue(any("distributionReady" in error for error in stub_gate_errors(bad)))

    def test_rejects_asset_distribution_ready_true(self) -> None:
        bad = copy.deepcopy(self.stub)
        bad["assets"][0]["distributionReady"] = True
        self.assertTrue(any("distributionReady" in error for error in stub_gate_errors(bad)))

    def test_rejects_asset_without_full_evidence(self) -> None:
        bad = copy.deepcopy(self.stub)
        del bad["assets"][0]["provenanceEvidence"]["titular"]
        self.assertTrue(any("provenanceEvidence.titular" in error for error in stub_gate_errors(bad)))

    def test_rejects_evidence_hash_mismatch(self) -> None:
        bad = copy.deepcopy(self.stub)
        bad["assets"][0]["provenanceEvidence"]["sha256"] = "0" * 64
        self.assertTrue(any("provenanceEvidence.sha256" in error for error in stub_gate_errors(bad)))

    def test_rejects_redistribution_enabled_without_evidence(self) -> None:
        bad = copy.deepcopy(self.stub)
        bad["assets"][0]["license"]["redistribution"] = True
        self.assertTrue(any("license.redistribution" in error for error in stub_gate_errors(bad)))


if __name__ == "__main__":
    unittest.main()
