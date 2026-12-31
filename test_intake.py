import json
import unittest
from pathlib import Path
from intake import request, review_gate, record_decision, callback_observation


class Intake(unittest.TestCase):
    def setUp(self):
        self.cfg = json.loads((Path(__file__).parent / "examples/native.json").read_text())
        self.parent = self.cfg["baseline"]
        self.board = dict(problems=[], parent_zip=self.parent["zip_sha256"], rows=[])
        self.params = dict(node="amber", question_key="index-cost", goal="Measure cost",
                           acceptance=["timings"], budget="5 min", decision_boundary="faster")

    def test_stable_request(self):
        def make(**kw):
            return request(self.cfg, self.board, **{**self.params, **kw})
        first = make()
        self.assertEqual(first, make())
        self.assertNotEqual(first["request_id"], make(budget="10 min")["request_id"])
        self.board["rows"] = [dict(first, task_id="original", occupied=True)]
        with self.assertRaises(ValueError):
            make()
        with self.assertRaises(ValueError):
            make(node="blue")
        self.assertEqual(make(node="blue", relation="replication",
                              related_task="original")["node"], "blue")

    def test_no_quota_inference(self):
        obs = [dict(id=str(i), at=f"2025-01-01T01:0{i}:00Z") for i in range(3)]
        result = callback_observation("2025-01-01T01:15:00Z", obs + obs, 2)
        self.assertTrue(result["exceeds_setting"])
        self.assertEqual(result["observed"], 3)
        self.assertFalse(result["local_reject"])
        with self.assertRaises(ValueError):
            callback_observation("2025-01-01T01:15:00Z", obs + [dict(obs[0], id="1")])

    def test_candidate_requires_independent_proof(self):
        key = "trial:" + "c" * 40
        gate = dict(evidence_key=key, callback_received=True, current_parent=True,
                    result_status="complete", parent=self.parent, claim_kind="prototype")
        proof = dict(same_environment=True, independent_verification=True, runtime_safe=True,
                     same_budget=True, candidate_sha256="d"*64, current_parent=self.parent,
                     evidence_key=key)
        def adopt(g, p, paused=False):
            return record_decision(g, "adopt_research_candidate", "verified", p, paused)
        for change in [dict(callback_received=False), dict(result_status="milestone"),
                       dict(current_parent=False), dict(result_status="negative")]:
            with self.assertRaises(ValueError):
                adopt(dict(gate, **change), proof)
        with self.assertRaises(ValueError):
            adopt(gate, proof, True)
        with self.assertRaises(ValueError):
            adopt(gate, dict(proof, same_budget=False))
        self.assertFalse(adopt(gate, proof)["formal_state_change"])

    def test_ledger_compatibility(self):
        from dot_swarm import Hub, initial, publish
        hub = Hub.__new__(Hub)
        hub.api = lambda path: ({"tree": {"sha": "f"*40}} if "commits" in path else
                                {"truncated": False, "tree": [{"path": "independent-research"}]})
        with self.assertRaisesRegex(ValueError, "native workspace"):
            hub.load("e"*40)
        with self.assertRaisesRegex(ValueError, "unsafe evidence"):
            publish(hub, None, initial(), {"files": {"README.md": "ghp_"+"x"*40}}, False)
