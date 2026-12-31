"""No credentials or network. Exercise both state transitions and PR routing."""
import unittest
from unittest.mock import patch

from dot_swarm import (Hub, change, deepcopy, digest, initial, json, Path, run)


def example(name):
    return json.loads((Path(__file__).parent / "examples" / (name + ".json")).read_text())


class Fake(Hub):
    def __init__(self):
        self.repo = "team/lab"
        self.base = "main"
        self.states = {"0" * 40: initial()}
        self.prs = {}
        self.refs = {}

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
        return "c" * 40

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
        if path == "/git/refs":
            self.tip = payload["sha"]
            return {}
        if path == "/pulls":
            number = len(self.prs) + 1
            self.prs[number] = dict(title=payload["title"], changed_files=1,
                                    head=dict(repo=dict(full_name=self.repo), ref=payload["head"],
                                              sha=self.tip), base=dict(ref=self.base))
            return {"number": number}
        if path.startswith("/pulls/"):
            pr = self.prs[int(path.split("/")[2])]
            if path.endswith("/files"):
                return [dict(filename=self.refs[pr["head"]["sha"]][1], status="added")]
            return pr
        if path.startswith("/git/commits/"):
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
