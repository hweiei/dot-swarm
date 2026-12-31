"""No credentials or network. Exercise both state transitions and PR routing."""
import unittest
from unittest.mock import patch

from dot_swarm import (Hub, blob_id, change, deepcopy, digest, initial, json, Path, run)


def example(name):
    return json.loads((Path(__file__).parent / "examples" / (name + ".json")).read_text())


class Fake(Hub):
    def __init__(self):
        self.repo = "team/lab"
        self.repo_id = 123456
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
            origin = dict(full_name=self.repo, id=self.repo_id)
            self.prs[number] = dict(number=number, state="open",
                                    user=dict(login="example-lead", type="User"),
                                    title=payload["title"], changed_files=1, merged=False,
                                    head=dict(repo=origin, ref=payload["head"],
                                              sha=self.tip), base=dict(ref=self.base, repo=origin.copy()))
            return {"number": number}
        if path.startswith(("/git/matching-refs/", "/pulls?")):
            return []
        if path.startswith("/compare/"):
            return {"status": "ahead"}
        if path.startswith("/pulls/"):
            pr = self.prs[int(path.split("/")[2])]
            if path.endswith("/files"):
                return [dict(filename=self.refs[pr["head"]["sha"]][1], status="added")]
            return pr
        if path.startswith("/git/commits/"):
            if path.split("/")[-1] in self.states:
                return dict(tree=dict(sha="1" * 40),
                            parents=[dict(sha=f"{int(path.split('/')[-1], 16)-1:040x}")])
            return dict(parents=[dict(sha=self.refs[path.split("/")[-1]][0])])
        raise AssertionError(path)


class Swarm(unittest.TestCase):
    def setUp(self):
        self.h = Fake()
        self.batch = example("dispatch")
        self.result = example("result")

    def send(self, op="dispatch", data=None):
        return run(self.h, op, self.batch if data is None else data, True)

    def delivery(self, pr=1, actor="blue", serial=None):
        sample = example("receive")
        sample.update(actor=actor, pr=pr)
        sample["webhook"].update(pull_request_number=str(pr),
                                 delivery_id=f"00000000-0000-4000-8000-{serial or pr:012x}")
        return sample

    def receive(self, data, apply=True, **overrides):
        policy = example("policy")
        policy.update(actor=data["actor"], task_id="cache-01" if data["actor"] == "amber" else "cache-02",
                      title=policy["title"] if data["pr"] == 1 else "RESULT:blue | cache-02",
                      allow_bound_head=True)
        policy.update(overrides)
        return run(self.h, "receive", data, apply, policy=policy)

    def test_end_to_end(self):
        self.send()
        event = self.delivery()
        self.assertEqual(self.receive(event)["payload"], self.batch[1:])
        self.assertTrue(self.receive(event)["duplicate"])
        self.assertEqual(len(self.receive(dict(event, actor="amber"))["payload"]), 1)
        self.send("result", self.result)
        result = self.receive(self.delivery(2, "main"))["payload"]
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
        first = self.receive(self.delivery(2, "main"))
        with self.assertRaises(ValueError):
            self.receive(self.delivery(3, "main", 2))
        next_event = self.delivery(3, "main")
        second = self.receive(next_event)
        self.assertTrue(self.receive(next_event)["duplicate"])
        self.assertEqual(second["payload"]["commit"], more["commit"])
        self.assertNotEqual(first["evidence"], second["evidence"])
        review = dict(example("review"), evidence=second["evidence"])
        with self.assertRaises(ValueError):
            self.send("review", dict(review, pr=2, event=first["event"]))
        self.send("review", dict(review, pr=3, event=second["event"]))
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

    def test_head_pinned_before_pr(self):
        call = self.h.api
        def checked(path, payload=None, method="POST"):
            if path == "/pulls":
                key = payload["head"].split("/")[1]
                self.assertEqual(self.h.load(self.h.head())["signal_heads"][key], self.h.tip)
            return call(path, payload, method)
        with patch.object(self.h, "api", side_effect=checked):
            self.send()
            self.send("result", self.result)
        for n in (1, 2):
            pr = self.h.prs[n]
            live = pr["head"]["sha"]
            self.assertEqual(self.send("inspect", {"pr": n})["bound_head"], live)
            # A different commit with identical file and parent must fail.
            other = str(n) * 40
            self.h.refs[other] = self.h.refs[live]
            pr["head"]["sha"] = other
            with self.assertRaisesRegex(ValueError, "pre-published binding"):
                self.send("inspect", {"pr": n})
            pr["head"]["sha"] = live
        self.assertEqual(self.receive(self.delivery())["payload"], self.batch[1:])

    def test_failed_binding_prevents_pr(self):
        save = self.h.save
        def race(pin, state):
            if "signal_heads" in state:
                raise ValueError("stale")
            return save(pin, state)
        with patch.object(self.h, "save", side_effect=race):
            with self.assertRaisesRegex(ValueError, "stale"):
                self.send()
        self.assertFalse(self.h.prs)
        self.assertTrue(run(self.h, "status", None)["rows"][0]["occupied"])

    def test_route_binding(self):
        self.send()
        pr = self.h.prs[1]
        data = self.delivery()
        head = pr["head"]["sha"]
        with self.assertRaises(ValueError):
            self.receive(data, allow_bound_head=False)
        with self.assertRaises(ValueError):
            run(self.h, "receive", data, True)
        for override in [dict(sender="other"), dict(repository_id=123), dict(actor="amber"),
                         dict(task_id="cache-01"), dict(base="dev"), dict(title="wrong")]:
            with self.assertRaises(ValueError):
                self.receive(data, **override)
        for field, bad in dict(action="closed", event_type="push", merged=True, actor_is_bot=True,
                               repository="other/lab", repository_id=1, author_login="other",
                               actor_login="other", delivery_id="fake", comment_id=1,
                               pull_request_number="2", head=None, head_sha="", extra="unknown",
                               title="other", base="dev").items():
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.receive(dict(data, webhook=dict(data["webhook"], **{field: bad})))
        data["webhook"]["head"] = head
        data["webhook"]["head_sha"] = "f" * 40
        with self.assertRaises(ValueError):
            self.receive(data)
        data["webhook"]["head_sha"] = head
        for field, val in [("merged", True), ("state", "closed"), ("user", dict(login="example-lead", type="Bot"))]:
            with patch.dict(pr, {field: val}), self.assertRaises(ValueError):
                self.receive(data)
        preview = self.receive(data, apply=False, allow_bound_head=False)
        self.assertNotIn("payload", preview)
        self.assertFalse(self.h.load(self.h.head())["events"])
        self.assertEqual(self.receive(data)["verification"]["mode"], "event_head")
        rows = run(self.h, "status", None)["rows"]
        self.assertEqual([r["received"] for r in rows], [False, True])
        self.assertEqual(rows[1]["receive_mode"], "event_head")

    def test_live_head_change_during_receive(self):
        self.send()
        api = self.h.api
        calls = 0
        def mutate(path, *args):
            nonlocal calls
            result = deepcopy(api(path, *args))
            if path == "/pulls/1":
                calls += 1
                if calls == 2:
                    result["head"]["sha"] = "f" * 40
            return result
        with patch.object(self.h, "api", side_effect=mutate), self.assertRaises(ValueError):
            self.receive(self.delivery())
        self.assertFalse(self.h.load(self.h.head())["events"])

    def test_no_retroactive_binding(self):
        self.send()
        state = self.h.states[self.h.head()]
        key = next(iter(state["notices"]))
        snap = self.h.states[self.h.refs[self.h.tip][0]]
        del snap["notices"][key]["bind_head"]
        with self.assertRaisesRegex(ValueError, "notice drift"):
            self.receive(self.delivery())
        del state["notices"][key]["bind_head"]
        del state["signal_heads"][key]
        self.assertEqual(self.send("inspect", {"pr": 1})["key"], key)
        with self.assertRaisesRegex(ValueError, "no pre-published"):
            self.receive(self.delivery())

    def reserve_result(self):
        self.send()
        with patch.object(self.h, "notify", side_effect=TimeoutError), self.assertRaises(TimeoutError):
            self.send("result", self.result)
        board = run(self.h, "status", None)
        return dict(id="cache-02", node="blue", pin=board["pin"],
                    evidence=board["rows"][1]["unreviewed"][0])

    def test_resume_only_first_unsent_result(self):
        data = self.reserve_result()
        for bad in [dict(data, node="amber"), dict(data, pin="0"*40), dict(data, evidence="x")]:
            with self.assertRaises(ValueError):
                self.send("resume_result", bad)
        self.assertTrue(run(self.h, "resume_result", data)["preview"])
        self.assertEqual(len(self.h.prs), 1)
        self.assertEqual(self.send("resume_result", data)["pr"], 2)
        with self.assertRaises(ValueError):
            self.send("resume_result", data)
        self.assertEqual(len(self.h.prs), 2)
        result = self.receive(self.delivery(2, "main"))
        self.assertEqual(result["verification"]["mode"], "bound_head")
        self.assertEqual(result["evidence"], data["evidence"])

    def test_resume_rejects_bound_or_changed_evidence(self):
        data = self.reserve_result()
        with patch.object(self.h, "evidence", return_value="e"*40):
            with self.assertRaisesRegex(ValueError, "evidence drift"):
                self.send("resume_result", data)
        api = self.h.api
        def failure(path, *args):
            if path == "/git/refs":
                raise TimeoutError
            return api(path, *args)
        with patch.object(self.h, "api", side_effect=failure), self.assertRaises(TimeoutError):
            self.send("resume_result", data)
        with self.assertRaisesRegex(ValueError, "already bound"):
            self.send("resume_result", dict(data, pin=self.h.head()))
        self.assertEqual(len(self.h.prs), 1)

    def test_resume_refuses_remote_history_or_moved_tip(self):
        data = self.reserve_result()
        api = self.h.api
        for prefix in ("/git/matching-refs/", "/pulls?"):
            def exists(path, *args):
                return [True] if path.startswith(prefix) else api(path, *args)
            with patch.object(self.h, "api", side_effect=exists), self.assertRaises(ValueError):
                self.send("resume_result", data)
        pin = self.h.save(data["pin"], self.h.load(data["pin"]))
        with self.assertRaises(ValueError):
            self.send("resume_result", dict(data, pin=pin))
        self.assertEqual(len(self.h.prs), 1)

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
            self.receive(self.delivery(actor="unknown"))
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
