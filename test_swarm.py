"""No credentials or network. Exercise both state transitions and PR routing."""
import unittest
from unittest.mock import patch

from dot_swarm import (Hub, blob_id, change, deepcopy, digest, initial, json, Path, run)


def example(name):
    return json.loads((Path(__file__).parent / "examples" / (name + ".json")).read_text())


class Fake(Hub):
    def __init__(self):
        self.repo = "team/lab"
        self.base = "main"
        self.states = {"0" * 40: initial()}
        self.prs = {}
        self.refs = {}
        self.files = {}

    def head(self):
        return list(self.states)[-1]

    def load(self, pin):
        return deepcopy(self.states[pin])

    def save(self, pin, state):
        if pin != self.head():
            raise ValueError("stale")
        new = f"{len(self.states):040x}"
        self.states[new] = deepcopy(state)
        return new

    def evidence(self, data, pin):
        if data["path"] in self.files:
            return blob_id(self.files[data["path"]])
        return "c" * 40

    def commit_files(self, pin, files, message):
        self.files.update(files)
        return self.save(pin, self.load(pin))

    def advance(self, new):
        return new

    def commit(self, pin, path, value):
        head = digest(value)[:40]
        self.refs[head] = (pin, path, value)
        return head

    def read(self, pin, path):
        if pin in self.states:
            return self.load(pin)
        assert path == self.refs[pin][1]
        return self.refs[pin][2]

    def api(self, path, payload=None, method="POST"):
        if path.startswith("/git/trees/"):
            return dict(truncated=False, tree=[
                dict(path=p, sha=blob_id(s), mode="100644") for p, s in self.files.items()])
        if path == "/git/refs":
            self.tip = payload["sha"]
            return {}
        if path == "/pulls":
            number = len(self.prs) + 1
            self.prs[number] = dict(title=payload["title"], changed_files=1, merged=False,
                                    head=dict(repo=dict(full_name=self.repo), ref=payload["head"],
                                              sha=self.tip), base=dict(ref=self.base))
            return {"number": number}
        if path.startswith("/compare/"):
            return {"status": "ahead"}
        if path.startswith("/pulls/"):
            pr = self.prs[int(path.split("/")[2])]
            if path.endswith("/files"):
                return [dict(filename=self.refs[pr["head"]["sha"]][1], status="added")]
            return pr
        if path.startswith("/git/commits/"):
            if path.split("/")[-1] in self.states:
                return dict(tree=dict(sha="1" * 40))
            return dict(parents=[dict(sha=self.refs[path.split("/")[-1]][0])])
        raise AssertionError(path)


class Swarm(unittest.TestCase):
    def setUp(self):
        self.h = Fake()
        self.batch = example("dispatch")
        self.result = example("result")

    def send(self, op="dispatch", data=None):
        return run(self.h, op, self.batch if data is None else data, True)

    def test_end_to_end(self):
        self.send()
        event = example("receive")
        self.assertEqual(self.send("receive", event)["payload"], self.batch[1:])
        self.assertTrue(self.send("receive", event)["duplicate"])
        self.assertEqual(len(self.send("receive", dict(event, actor="amber"))["payload"]), 1)
        self.send("result", self.result)
        result = self.send("receive", dict(actor="main", pr=2, event="cb"))["payload"]
        self.assertEqual(result["blob"], "c" * 40)
        self.send("append", dict(self.result, commit="d" * 40))
        self.assertEqual(len(self.h.prs), 2)
        row = run(self.h, "status", None)["rows"][1]
        self.assertEqual(len(row["unreviewed"]), 2)
        for item in row["unreviewed"]:
            with self.assertRaises(ValueError):
                self.send("finish", example("finish"))
            self.send("review", dict(example("review"), evidence=item))
        self.assertTrue(run(self.h, "status", None)["rows"][1]["occupied"])
        self.send("finish", example("finish"))
        self.assertFalse(run(self.h, "status", None)["rows"][1]["occupied"])

    def test_preview(self):
        self.assertTrue(run(self.h, "dispatch", self.batch)["preview"])
        self.assertEqual(len(self.h.states), 1)

    def test_milestone_callback_and_review_are_separate(self):
        self.send()
        self.send("result", self.result)
        more = dict(self.result, commit="d" * 40, summary="Revised bounds")
        self.send("append", more)
        self.assertEqual(len(self.h.prs), 2)
        notice = dict(more, reason="Changes feasibility")
        for bad in [dict(notice, reason=" "), dict(notice, node="amber"),
                    dict(notice, commit=self.result["commit"])]:
            with self.assertRaises(ValueError):
                self.send("notify_supplement", bad)
        self.assertTrue(run(self.h, "notify_supplement", notice)["preview"])
        self.assertEqual(len(self.h.prs), 2)
        self.send("notify_supplement", notice)
        self.assertEqual(self.h.prs[2]["title"], self.h.prs[3]["title"])
        self.assertEqual(self.send("notify_supplement", notice)["status"], "already_recorded")
        self.assertEqual(len(self.h.prs), 3)
        first = self.send("receive", dict(pr=2, actor="main", event="first"))
        with self.assertRaises(ValueError):
            self.send("receive", dict(pr=3, actor="main", event="first"))
        next_event = dict(pr=3, actor="main", event="next")
        second = self.send("receive", next_event)
        self.assertTrue(self.send("receive", next_event)["duplicate"])
        self.assertEqual(second["payload"]["commit"], more["commit"])
        self.assertNotEqual(first["evidence"], second["evidence"])
        review = dict(example("review"), evidence=second["evidence"])
        with self.assertRaises(ValueError):
            self.send("review", dict(review, pr=2, event="first"))
        self.send("review", dict(review, pr=3, event="next"))
        row = run(self.h, "status", None)["rows"][1]
        self.assertTrue(row["occupied"])
        self.assertEqual(row["unreviewed"], [first["evidence"]])
        self.assertTrue(row["evidence"][1]["callback"])
        self.assertEqual(run(self.h, "prior", "revised")["matches"][0]["id"], more["id"])

    def test_lost_milestone_reply_then_newer_evidence(self):
        self.send()
        self.send("result", self.result)
        data = dict(self.result, commit="d" * 40, notify_reason="New result")
        with patch.object(self.h, "inspect", side_effect=TimeoutError):
            with self.assertRaises(TimeoutError):
                self.send("append", data)
        self.send("append", dict(self.result, commit="e" * 40))
        self.assertEqual(self.send("append", data)["status"], "uncertain")
        self.assertEqual(self.send("reconcile", {"pr": 3})["payload"]["commit"], "d" * 40)
        self.assertEqual(self.send("append", data)["pr"], 3)
        self.assertEqual(len(self.h.prs), 3)
        with self.assertRaises(ValueError):
            self.send("append", dict(data, summary="different"))

    def test_publish_bundle_recovery(self):
        self.send()
        data = dict(id=self.result["id"], node="blue", summary="measured",
                    files={"README.md": "results", "proof.py": "pass"})
        self.assertTrue(run(self.h, "publish", data)["preview"])
        for bad in [dict(data, files={"README.md": "a", "../x.txt": "b"}),
                    dict(data, baseline="e" * 40), dict(data, node="amber")]:
            with self.assertRaises(ValueError):
                self.send("publish", bad)
        self.assertFalse(self.h.files)
        with patch.object(self.h, "evidence", side_effect=TimeoutError):
            with self.assertRaises(TimeoutError):
                self.send("publish", data)
        self.assertEqual(len(self.h.files), 2)
        with self.assertRaises(ValueError):
            self.send("publish", dict(data, files={"README.md": "changed"}))
        published = self.send("publish", data)
        self.assertEqual(published["pr"], 2)
        self.assertEqual(published["payload"]["blob"], blob_id("results"))
        self.send("publish", dict(data, label="correction", notify_reason="Invalidates proof"))
        self.assertEqual(len(self.h.prs), 3)

    def test_route_binding(self):
        self.send()
        pr = self.h.prs[1]
        source = dict(repository=self.h.repo, action="opened", base="main", pr=1,
                      title=pr["title"], head=pr["head"]["sha"])
        event = dict(example("receive"), source=source)
        for field in source:
            with self.assertRaises(ValueError):
                self.send("receive", dict(event, source=dict(source, **{field: "bad"})))
        pr["merged"] = True
        with self.assertRaises(ValueError):
            self.send("receive", event)
        pr["merged"] = False
        self.send("receive", event)
        self.assertEqual([r["received"] for r in run(self.h, "status", None)["rows"]], [False, True])

    def test_replication_requires_explicit_reference(self):
        task = dict(self.batch[0], request_id="request-1")
        self.send("dispatch", [task])
        replica = dict(task, id="check", node="blue", follows=task["id"],
                       request_id="request-2", relation="replication")
        for bad in [dict(replica, relation="replacement"), dict(replica, baseline="b" * 40),
                    dict(replica, request_id="request-1")]:
            with self.assertRaises(ValueError):
                self.send("dispatch", [bad])
        self.send("dispatch", [replica])
        self.assertEqual(len(self.h.prs), 2)

    def test_reject_rewritten_snapshot(self):
        self.send()
        self.send("result", self.result)
        self.send("append", dict(self.result, commit="d" * 40, notify_reason="Data correction"))
        head = self.h.prs[3]["head"]["sha"]
        pin = self.h.refs[head][0]
        self.h.states[pin]["tasks"][self.result["id"]]["evidence"][1]["summary"] = "altered"
        with self.assertRaisesRegex(ValueError, "payload drift"):
            run(self.h, "inspect", {"pr": 3})

    def test_reviewed_supplement_stays_quiet(self):
        self.send()
        self.send("result", self.result)
        item = dict(self.result, commit="d" * 40)
        self.send("append", item)
        token = run(self.h, "status", None)["rows"][1]["unreviewed"][1]
        self.send("review", dict(example("review"), evidence=token))
        with self.assertRaisesRegex(ValueError, "already reviewed"):
            self.send("notify_supplement", dict(item, reason="too late"))
        self.assertEqual(len(self.h.prs), 2)

    def test_collision(self):
        self.send()
        for extra in [{}, {"id": "other"}, {"id": "other", "node": "green"}]:
            with self.assertRaises(ValueError):
                self.send("dispatch", [dict(self.batch[0], **extra)])

    def test_stale_writer(self):
        old = self.h.head()
        self.send()
        with self.assertRaises(ValueError):
            self.h.save(old, initial())

    def test_reply_lost(self):
        with patch.object(self.h, "inspect", side_effect=TimeoutError):
            with self.assertRaises(TimeoutError):
                self.send()
        with self.assertRaises(ValueError):
            self.send()
        self.assertEqual(len(self.h.prs), 1)
        self.assertEqual(self.send("reconcile", {"pr": 1})["pr"], 1)

    def test_wrong_route(self):
        self.send()
        with self.assertRaises(ValueError):
            self.send("receive", dict(example("receive"), actor="unknown"))
        self.h.prs[1]["head"]["repo"]["full_name"] = "fork/lab"
        with self.assertRaises(ValueError):
            self.send("inspect", {"pr": 1})

    def test_invalid_evidence(self):
        self.send()
        for extra in [dict(path="../bad"), dict(node="amber"), dict(commit="main")]:
            with self.assertRaises(ValueError):
                self.send("result", dict(self.result, **extra))

    def test_duplicate_result(self):
        self.send()
        self.send("result", self.result)
        for op in ["result", "append"]:
            with self.assertRaises(ValueError):
                self.send(op, self.result)

    def test_public_workspace(self):
        with patch.object(Hub, "api", return_value={"private": False}):
            with self.assertRaises(ValueError):
                Hub("team/lab")


if __name__ == "__main__":
    unittest.main()
