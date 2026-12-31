"""Dot Swarm | small, trusted teams using GitHub PRs as notifications."""
import argparse
import base64
import hashlib
import json
import re
import subprocess
from copy import deepcopy
from pathlib import Path

LEDGER = ".swarm/ledger.json"
ID = r"[a-z0-9][a-z0-9-]{0,39}"
SHA = r"[0-9a-f]{40}"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def dump(data):
    return json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def digest(data):
    return hashlib.sha256(dump(data).encode()).hexdigest()


def initial():
    return {"version": 1, "tasks": {}, "notices": {}, "events": {}}


def evidence_key(item):
    return item["id"] + ":" + item["commit"]


def result_notice(item, first):
    # The routing title stays stable. Each milestone has its own outbox.
    key = "result-" + item["id"]
    return key if first else key + "-" + item["commit"]


def prior(state, query):
    """Return reviewed observations only, including closed assignments."""
    terms = set(re.findall(r"[\w-]+", query.casefold()))
    hits = []
    for task in state["tasks"].values():
        brief = task["brief"]
        evidence = {digest(e): e for e in task["evidence"]}
        for review in task["reviews"]:
            item = evidence[review["evidence"]]
            fields = (brief["question"], item["summary"], review["reason"], brief["id"])
            line = " ".join(fields).casefold()
            matched = sorted(t for t in terms if t in line)
            if matched:
                hits.append(dict(id=brief["id"], baseline=brief["baseline"], question=brief["question"],
                                 summary=item["summary"], decision=review["decision"],
                                 reason=review["reason"], evidence=review["evidence"], hits=matched))
    return sorted(hits, key=lambda x: -len(x["hits"]))[:8]


def supplement(state, data):
    task = state["tasks"][data["id"]]
    require(task["brief"]["node"] == data["node"], "wrong node")
    matches = [e for e in task["evidence"] if e["commit"] == data["commit"]]
    require(len(matches) == 1 and matches[0] != task["evidence"][0],
            "expected one supplemental evidence commit")
    reason = data.get("reason")
    require(isinstance(reason, str) and reason.strip() and len(reason) <= 2000,
            "describe the decision impact")
    return matches[0]


def change(old, action, data):
    """Pure transitions. Failure never mutates the input snapshot."""
    state = deepcopy(old)
    tasks = state["tasks"]
    notice = None
    if action == "dispatch":
        require(isinstance(data, list) and 0 < len(data) <= 12, "expected 1–12 assignments")
        for item in data:
            for k in ("id", "node", "question", "prompt", "budget", "acceptance"):
                require(isinstance(item.get(k), str) and item[k].strip(), f"missing {k}")
            for k in ("id", "node", "question"):
                require(re.fullmatch(ID, item[k]), f"invalid {k}")
            require(item["node"] != "main", "reserved node")
            key = item["id"]
            require(key not in tasks, "duplicate task")
            require(re.fullmatch(SHA, item["baseline"]), "pin a full baseline commit")
            relation = item.get("relation", "followup" if "follows" in item else "independent")
            require(relation in ("independent", "followup", "replacement", "replication"),
                    "invalid task relation")
            if relation != "independent" or "follows" in item:
                require(item.get("follows") in tasks, "unknown predecessor")
                parent = tasks[item["follows"]]
                if relation == "replacement":
                    require(parent["finished"], "close the original task first")
                if relation == "replication":
                    require(all(item[k] == parent["brief"][k] for k in ("question", "baseline")),
                            "replication needs the same question and baseline")
            if "request_id" in item:
                require(isinstance(item["request_id"], str) and item["request_id"].strip()
                        and all(o["brief"].get("request_id") != item["request_id"]
                                for o in tasks.values()), "duplicate or empty request")
            for other in tasks.values():
                if other["finished"]:
                    continue
                brief = other["brief"]
                require(item["node"] != brief["node"], "node occupied")
                require(item["question"] != brief["question"] or
                        (relation == "replication" and item["follows"] == brief["id"]),
                        "duplicate active question")
            tasks[key] = dict(brief=item, evidence=[], reviews=[], finished=False)
        notice = "task-" + digest(data)[:24]
        title = " ".join("SWARM:" + x["node"] for x in data)
        ids = [x["id"] for x in data]
        title += " | " + " ".join(ids)
        require(len(title) <= 230, "split the batch")
    else:
        key = data["id"]
        task = tasks[key]
        require(not task["finished"], "task closed")
        evidence = task["evidence"]
        if action == "notify_supplement":
            item = supplement(state, data)
            notice = result_notice(item, False)
            require(notice not in state["notices"], "notification already reserved")
            require("pr" in state["notices"][result_notice(item, True)],
                    "reconcile the first result before notifying")
            require(not any(r["evidence"] == digest(item) for r in task["reviews"]),
                    "already reviewed")
            state["notices"][notice] = dict(
                title="RESULT:" + data["node"] + " | " + key, ids=[key],
                payload=digest(item), evidence_key=evidence_key(item),
                kind="supplemental_milestone", reason=data["reason"])
        elif action in ("result", "append"):
            require(task["brief"]["node"] == data["node"], "wrong node")
            require(data.get("baseline", task["brief"]["baseline"]) == task["brief"]["baseline"],
                    "wrong baseline")
            require(bool(evidence) == (action == "append"), "check result vs append")
            require(re.fullmatch(SHA, data["commit"]), "pin a full evidence commit")
            path = data["path"]
            require(re.fullmatch(r"[\w./-]+", path) and
                    all(p not in ("", ".", "..") for p in path.split("/")), "unsafe path")
            require(data["summary"].strip(), "empty result")
            require(path.startswith("results/" + data["node"] + "/"), "outside node directory")
            require(not any(x["commit"] == data["commit"] for x in evidence), "already published")
            if "notify_reason" in data:
                require(action == "append", "first result already notifies")
                data = data.copy()
                reason = data.pop("notify_reason")
                evidence.append(data)
                return change(state, "notify_supplement", dict(data, reason=reason))
            evidence.append(data)
            if action == "result":
                notice = result_notice(data, True)
                title = "RESULT:" + data["node"] + " | " + key
                ids = [key]
        elif action == "review":
            require(data["evidence"] in map(digest, evidence), "unknown evidence")
            require(data["evidence"] not in [r["evidence"] for r in task["reviews"]],
                    "already reviewed")
            require(data["decision"] in ("verify", "retain", "reject", "integrate")
                    and data["reason"].strip(), "missing decision or reason")
            if "event" in data or "pr" in data:
                require(isinstance(data.get("event"), str) and data["event"].strip() and
                        type(data.get("pr")) is int and any(
                            n.startswith("result-") and info["ids"] == [key] and
                            info.get("pr") == data["pr"] and info["payload"] == data["evidence"]
                            and state["events"].get(n + "/main") == data["event"]
                            for n, info in state["notices"].items()),
                        "event does not match this evidence")
            task["reviews"].append(data)
        elif action == "finish":
            require(data["reason"].strip(), "give a reason")
            require(len(evidence) == len(task["reviews"]), "unreviewed evidence")
            task["finished"] = True
            task["reason"] = data["reason"]
        else:
            raise ValueError("unknown operation")
    if notice and action != "notify_supplement":
        state["notices"][notice] = dict(title=title, ids=ids, payload=digest(data))
    require(len(dump(state).encode()) < 700000, "archive this ledger before continuing")
    return state, notice


def board(state):
    for key, t in state["tasks"].items():
        reviewed = {r["evidence"] for r in t["reviews"]}
        pending = [digest(x) for x in t["evidence"] if digest(x) not in reviewed]
        notices = {n: a for n, a in state["notices"].items() if key in a["ids"]}
        task_stamp = next((n + "/" + t["brief"]["node"] for n in notices
                           if n.startswith("task-")), None)
        proofs = state.get("event_proofs", {})
        results = {a["payload"]: (n, a) for n, a in notices.items() if n.startswith("result-")}
        items = []
        for item in t["evidence"]:
            token = digest(item)
            name, notice = results.get(token, ("", {}))
            items.append(dict(evidence=token, evidence_key=evidence_key(item),
                              reviewed=token in reviewed, notification=name or None,
                              bound_head=state.get("signal_heads", {}).get(name),
                              callback_mode=proofs.get(name + "/main", {}).get("mode"),
                              pr=notice.get("pr"), callback=name + "/main" in state["events"]))
        yield dict(id=key, node=t["brief"]["node"], question=t["brief"]["question"],
                   received=task_stamp in state["events"], evidence=items,
                   receive_mode=proofs.get(task_stamp, {}).get("mode"),
                   occupied=not t["finished"], unreviewed=pending,
                   notifications={n: a.get("pr", "uncertain") for n, a in notices.items()})


def verify_delivery(hub, number, data, policy, pr, bound):
    """Check an authenticated, normalized host event against LOCAL policy and GitHub.
    JSON shape checks cannot authenticate a delivery. Never source policy from the PR.
    """
    require(isinstance(policy, dict) and isinstance(data.get("webhook"), dict),
            "receive requires local policy and authenticated webhook")
    e = data["webhook"]
    require(set(data) == {"actor", "pr", "webhook"}, "ambiguous receive input")
    require(set(e) <= {"event_type", "action", "delivery_id", "repository", "repository_id",
                       "actor_is_bot", "actor_login", "author_login", "pull_request_number",
                       "merged", "comment_id", "head", "head_sha", "title", "base"},
            "unknown webhook fields; review host mapping")
    require(e.get("event_type") == "pull_request" and e.get("action") == "opened"
            and e.get("actor_is_bot") is False and e.get("merged") is False
            and e.get("comment_id") is None, "expected human PR opened")
    event = e.get("delivery_id")
    require(isinstance(event, str) and re.fullmatch(
        r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}", event)
        and event.replace("-", "").strip("0"), "expected GitHub delivery ID")
    n = e.get("pull_request_number")
    require(type(data["pr"]) is int and number > 0 and type(n) in (int, str)
            and str(n) == str(number) and pr.get("number") == number
            and pr.get("state") == "open", "expected matching open PR")
    rid = policy.get("repository_id")
    require(type(rid) is int and rid > 0 and type(e.get("repository_id")) is int
            and rid == hub.repo_id == e["repository_id"]
            and hub.repo == policy.get("repository") == e.get("repository")
            and hub.base == policy.get("base") == pr["base"]["ref"]
            and all(x["repo"]["id"] == rid and x["repo"]["full_name"] == hub.repo
                    for x in (pr["base"], pr["head"])), "repository or base mismatch")
    sender = policy.get("sender")
    require(isinstance(sender, str) and sender and e.get("actor_login") == sender
            and e.get("author_login") == sender == pr["user"]["login"]
            and pr["user"].get("type") == "User"
            and data["actor"] == policy.get("actor")
            and pr["title"] == policy.get("title"), "unauthorized route")
    require(e.get("title", pr["title"]) == pr["title"]
            and e.get("base", hub.base) == hub.base, "event route mismatch")
    live = pr["head"]["sha"]
    require(re.fullmatch(SHA, live), "expected complete live head")
    proof = dict(pr=number, live_head=live, repository_id=rid, sender=sender)
    supplied = [e[k] for k in ("head", "head_sha") if k in e]
    if supplied:
        require(all(x == live for x in supplied), "event head mismatch")
        proof.update(mode="event_head", event_head=supplied[0])
    else:
        require(policy.get("allow_bound_head") is True, "original event head required")
        require(bound == live, "no pre-published binding; inspect only")
        proof.update(mode="bound_head", bound_head=bound)
    return event, proof


class Hub:
    """Authenticated transport. Use a dedicated private coordination repository."""
    def __init__(self, repo):
        require(re.fullmatch(r"[\w.-]+/[\w.-]+", repo) and
                ".." not in repo, "expected owner/repo")
        self.repo = repo
        meta = self.api("")
        require(meta["private"] and meta["full_name"].lower() == repo.lower(),
                "use a private workspace repository")
        self.repo_id = int(meta["id"])
        self.base = meta["default_branch"]
        require(re.fullmatch(r"[\w.-]+", self.base), "use a simple default branch")

    def api(self, path, payload=None, method="POST"):
        args = ["gh", "api", "--hostname", "github.com", "repos/" + self.repo + path]
        if payload is not None:
            args += ["-X", method, "--input", "-"]
        out = subprocess.run(args, input=dump(payload) if payload is not None else None,
                             capture_output=True, text=True, timeout=45)
        require(out.returncode == 0, "GitHub request failed at " + path +
                ". Reload status before retrying. Reconcile uncertain sends.")
        return json.loads(out.stdout)

    def head(self):
        return self.api("/git/ref/heads/" + self.base)["object"]["sha"]

    def read(self, pin, path):
        info = self.api(f"/contents/{path}?ref={pin}")
        require(info["type"] == "file" and info["encoding"] == "base64", "expected small file")
        raw = base64.b64decode("".join(info["content"].split()), validate=True).decode("utf-8")
        require(info["sha"] == blob_id(raw), "Git blob mismatch")
        return json.loads(raw)

    def load(self, pin):
        tree = self.api("/git/commits/" + pin)["tree"]["sha"]
        root = self.api("/git/trees/" + tree)
        require(not root["truncated"], "incomplete root")
        if not any(x["path"] == ".swarm" for x in root["tree"]):
            require(not any(x["path"] == "independent-research" for x in root["tree"]),
                    "possible native workspace detected; check swarm.js before writing")
            return initial()
        state = self.read(pin, LEDGER)
        require(state["version"] == 1, "unknown version")
        return state

    def commit_files(self, pin, files, message):
        tree = self.api("/git/commits/" + pin)["tree"]["sha"]
        new = self.api("/git/trees", dict(base_tree=tree, tree=[
            dict(path=p, mode="100644", type="blob", content=s) for p, s in files.items()]))
        return self.api("/git/commits", dict(message=message,
                        tree=new["sha"], parents=[pin]))["sha"]

    def commit(self, pin, path, value):
        return self.commit_files(pin, {path: dump(value)}, "dot-swarm " + path)

    def advance(self, new):
        # Sibling commits cannot fast-forward each other. Losing writers reload.
        self.api("/git/refs/heads/" + self.base, dict(sha=new, force=False), "PATCH")
        return new

    def save(self, pin, state):
        return self.advance(self.commit(pin, LEDGER, state))

    def bundle(self, pin, folder, files, apply):
        root = self.api("/git/commits/" + pin)["tree"]["sha"]
        tree = self.api("/git/trees/" + root + "?recursive=1")
        require(not tree["truncated"], "incomplete repository tree")
        existing = {}
        for entry in tree["tree"]:
            path = entry["path"]
            if folder.startswith(path + "/") or path == folder:
                require(entry["type"] == "tree", "invalid evidence directory")
            if path.startswith(folder + "/"):
                require(entry["mode"] == "100644", "unexpected file type")
                existing[path] = entry["sha"]
        if existing:
            require(existing == {p: blob_id(s) for p, s in files.items()}, "bundle conflict")
            return pin
        if apply:
            return self.advance(self.commit_files(pin, files, "dot-swarm evidence " + folder))

    def evidence(self, data, pin):
        sha = data["commit"]
        require(self.api(f"/compare/{sha}...{pin}")["status"] in ("ahead", "identical"),
                "evidence outside default branch history")
        info = self.api("/contents/" + data["path"] + "?ref=" + sha)
        require(isinstance(info, dict) and info["type"] == "file", "missing evidence")
        return info["sha"]

    def notify(self, pin, key, state):
        item = state["notices"][key]
        branch = "dot-swarm/" + key
        head = self.commit(pin, ".signals/" + key + ".json", {"pin": pin, "key": key})
        # Commit the expected notification head to main before opening the PR.
        # The signal's parent remains the reservation. Never synthesize an event head.
        bound = deepcopy(state)
        bound.setdefault("signal_heads", {})[key] = head
        require(len(dump(bound).encode()) < 700000, "archive this ledger before continuing")
        self.save(pin, bound)
        self.api("/git/refs", dict(ref="refs/heads/" + branch, sha=head))
        body = f"Review the pinned [ledger](https://github.com/{self.repo}/blob/{pin}/{LEDGER}). Do not merge."
        return self.api("/pulls", dict(base=self.base, head=branch,
                                       title=item["title"], body=body))["number"]

    def inspect(self, number, state, current, *, delivery=None, policy=None):
        pr = self.api(f"/pulls/{int(number)}")
        head = pr["head"]
        require(head["repo"]["full_name"] == self.repo and
                pr["base"]["ref"] == self.base and pr["merged"] is False, "unexpected origin")
        key = head["ref"].removeprefix("dot-swarm/")
        item = state["notices"][key]
        bound = state.get("signal_heads", {}).get(key)
        if item.get("bind_head") or bound is not None:
            require(item.get("bind_head") is True and bound == head["sha"],
                    "head differs from pre-published binding")
        require(head["ref"] == "dot-swarm/" + key and pr["title"] == item["title"]
                and pr["changed_files"] == 1, "mismatched route")
        require(item.get("pr", number) == number, "conflicting PR")
        path = ".signals/" + key + ".json"
        files = self.api(f"/pulls/{number}/files")
        require(len(files) == 1 and files[0]["filename"] == path and
                files[0]["status"] == "added", "unexpected change")
        signal = self.read(head["sha"], path)
        pin = signal["pin"]
        require(re.fullmatch(SHA, pin) and signal["key"] == key, "invalid pointer")
        require([p["sha"] for p in self.api("/git/commits/" + head["sha"])["parents"]]
                == [pin], "unexpected parent")
        require(self.api(f"/compare/{pin}...{current}")["status"] in ("ahead", "identical"),
                "ledger pointer outside default branch")
        snapshot = self.read(pin, LEDGER)
        original = snapshot["notices"][key]
        require(original == {k: v for k, v in item.items() if k != "pr"}, "notice drift")
        def resolve(ledger):
            tasks = [ledger["tasks"][i] for i in item["ids"]]
            if key.startswith("task-"):
                return [t["brief"] for t in tasks]
            evidence = tasks[0]["evidence"]
            if item.get("kind") == "supplemental_milestone":
                matches = [e for e in evidence[1:] if evidence_key(e) == item["evidence_key"]]
                require(len(matches) == 1 and result_notice(matches[0], False) == key,
                        "supplement missing or ambiguous")
                return matches[0]
            return evidence[0]

        data = resolve(snapshot)
        require(digest(data) == item["payload"] == digest(resolve(state)), "payload drift")
        if key.startswith("result-"):
            require(self.evidence(data, pin) == data["blob"], "evidence drift")
        checked = None
        if delivery is not None:
            checked = verify_delivery(self, number, delivery, policy, pr, bound)
            # Re-read mutable PR fields after pointer, snapshot and evidence lookups.
            latest = self.api(f"/pulls/{int(number)}")
            require(latest["merged"] is False and latest["changed_files"] == 1
                    and latest["head"]["ref"] == head["ref"]
                    and latest["head"]["sha"] == head["sha"]
                    and verify_delivery(self, number, delivery, policy, latest, bound) == checked,
                    "PR changed during verification")
        return key, data, checked


def blob_id(text):
    raw = text.encode("utf-8")
    return hashlib.sha1(b"blob %d\0" % len(raw) + raw).hexdigest()


def publish(hub, pin, state, data, apply):
    """Save a new, immutable directory, then register its pinned README."""
    files = data["files"]
    require(isinstance(files, dict) and "README.md" in files and len(files) <= 100,
            "include README.md and up to 99 supporting files")
    require(all(re.fullmatch(r"[\w-][\w.-]*\.(md|txt|json|csv|py|cpp|cc|hpp|h)", k)
                and isinstance(v, str) for k, v in files.items()), "expected flat text files")
    require(files["README.md"].strip() and sum(len(s) for s in files.values()) <= 1500000,
            "empty README or oversized bundle")
    for name, text in files.items():
        require(not re.search(r"\x00|-----BEGIN [^-]*PRIVATE KEY|github_pat_|gh[pousr]_\w{30,}|"
                              r"sk-[\w-]{42,}|authorization:\s*bearer\s|https?://[^/\s:]+:[^/\s]+@|"
                              r"AKIA[A-Z0-9]{16}", text, re.I), "unsafe evidence file " + name)
        if name.endswith(".json"):
            json.loads(text)
    label = data.get("label", "first")
    require(re.fullmatch(ID, label), "invalid bundle label")
    folder = f'results/{data["node"]}/{data["id"]}/{label}'
    task = state["tasks"][data["id"]]
    action = "result" if label == "first" else "append"
    receipt = {k: v for k, v in data.items() if k not in ("files", "label")}
    receipt.update(path=folder + "/README.md", commit="0" * 40, blob=blob_id(files["README.md"]))
    require(not any(e["path"] == receipt["path"] for e in task["evidence"]),
            "bundle already registered, check status")
    change(state, action, receipt)  # Validate the whole operation before writing any files.
    paths = {folder + "/" + k: v for k, v in files.items()}
    head = hub.bundle(pin, folder, paths, apply)
    if not apply:
        return dict(preview=True, files=list(paths), notify=action == "result" or "notify_reason" in data)
    receipt["commit"] = head
    result = run(hub, action, receipt, True)
    return dict(result, evidence_commit=head, path=receipt["path"])


def resume_result(hub, pin, state, data, apply):
    """Finish a first result interrupted between reservation and head binding."""
    require(set(data) == {"id", "node", "evidence", "pin"} and data["pin"] == pin,
            "expected current reservation pin, id, node and evidence digest")
    task_id, node = data["id"], data["node"]
    require(re.fullmatch(ID, task_id) and re.fullmatch(ID, node), "invalid task or node")
    task = state["tasks"][task_id]
    require(task["brief"]["node"] == node and not task["finished"] and
            len(task["evidence"]) == 1 and not task["reviews"], "expected one pending result")
    evidence = task["evidence"][0]
    key = "result-" + task_id
    notice = state["notices"].get(key)
    require(evidence["id"] == task_id and evidence["node"] == node
            and evidence["path"].startswith("results/" + node + "/")
            and digest(evidence) == data["evidence"]
            and notice == dict(title=f"RESULT:{node} | {task_id}", ids=[task_id],
                               payload=data["evidence"], bind_head=True),
            "expected matching unsent first result")
    require(key not in state.get("signal_heads", {}) and key + "/main" not in state["events"]
            and key + "/main" not in state.get("event_proofs", {}), "already bound or received")
    parents = hub.api("/git/commits/" + pin)["parents"]
    require(len(parents) == 1, "expected a single reservation parent")
    prior = hub.load(parents[0]["sha"])
    expected, original_key = change(prior, "result", evidence)
    expected["notices"][original_key]["bind_head"] = True
    require(original_key == key and expected == state, "tip is not the original reservation")
    require(hub.evidence(evidence, pin) == evidence["blob"], "evidence drift")
    branch = "dot-swarm/" + key
    owner = hub.repo.split("/")[0]
    require(hub.api("/git/matching-refs/heads/" + branch) == [], "branch exists or ambiguous")
    require(hub.api(f"/pulls?state=all&head={owner}%3Adot-swarm%2F{key}") == [],
            "check existing PR and reconcile")
    if not apply:
        return dict(preview=True, pin=pin, key=key, branch=branch, notice=notice)
    # notify first advances the default branch from this exact parent.
    number = hub.notify(pin, key, state)
    return run(hub, "reconcile", {"pr": number}, True)


def run(hub, action, data, apply=False, *, policy=None):
    pin = hub.head()
    state = hub.load(pin)
    if action == "status":
        return {"pin": pin, "rows": list(board(state))}
    if action == "task":
        return state["tasks"][data]
    if action == "prior":
        return {"pin": pin, "matches": prior(state, data)}
    if action == "resume_result":
        return resume_result(hub, pin, state, data, apply)
    if action == "publish":
        return publish(hub, pin, state, data, apply)
    if action in ("inspect", "reconcile", "receive"):
        number = int(data["pr"])
        delivery = data if action == "receive" else None
        key, payload, checked = hub.inspect(number, state, pin, delivery=delivery, policy=policy)
        record = state["notices"][key]
        result = {"key": key, "payload": payload, "pr": number}
        if record.get("bind_head"):
            result["bound_head"] = state["signal_heads"][key]
        if key.startswith("result-"):
            result.update(evidence=record["payload"], evidence_key=evidence_key(payload),
                          kind=record.get("kind", "result"), reason=record.get("reason"))
        if action == "inspect":
            return result
        if action == "receive":
            actor = data["actor"]
            route = ("main" if key.startswith("result-") else
                     {item["node"] for item in payload})
            require(actor == route if isinstance(route, str) else actor in route,
                    "wrong recipient")
            if isinstance(route, set):
                result["payload"] = [t for t in payload if t["node"] == actor]
            event, proof = checked
            selected = result["payload"] if actor != "main" else [payload]
            require(len(selected) == 1 and selected[0]["id"] == policy.get("task_id"),
                    "task outside local authorization")
            result["verification"] = proof
            result["event"] = event
            stamp = key + "/" + actor
            if stamp in state["events"]:
                return {"duplicate": True, "key": key}
            require(not any(k.endswith("/" + actor) and v == event
                            for k, v in state["events"].items()), "reused event")
            if actor != "main":
                require(not state["tasks"][result["payload"][0]["id"]]["finished"],
                        "stale task")
            state["events"][stamp] = event
            state.setdefault("event_proofs", {})[stamp] = proof
            require(len(dump(state).encode()) < 700000, "archive this ledger before continuing")
            if not apply:
                result.pop("payload")  # Preview cannot start work.
        elif "pr" in record:
            return result
        record["pr"] = number
        if apply:
            hub.save(pin, state)
        return dict(result, applied=apply)

    if action == "notify_supplement" or (action == "append" and "notify_reason" in data):
        key = result_notice(data, False)
        if key in state["notices"]:
            request = data if action == "notify_supplement" else dict(data, reason=data["notify_reason"])
            item = supplement(state, request)
            notice = state["notices"][key]
            require(notice["reason"] == request["reason"] and notice["payload"] == digest(item),
                    "conflicting notification")
            if action == "append":
                proposed = {k: v for k, v in data.items() if k != "notify_reason"}
                require(dict(proposed, blob=item["blob"]) == item, "conflicting evidence")
            return dict(key=key, pr=notice.get("pr"), evidence=notice["payload"],
                        status="already_recorded" if "pr" in notice else "uncertain")
        if action == "notify_supplement":
            item = supplement(state, data)
            require(hub.evidence(item, pin) == item["blob"], "evidence drift")
    if action in ("append", "result"):
        change(state, action, data)
        data = dict(data)
        actual = hub.evidence(data, pin)
        require(data.get("blob", actual) == actual, "evidence blob mismatch")
        data["blob"] = actual
    new, key = change(state, action, data)
    if not apply:
        preview = dict(preview=True, pin=pin, notice=new["notices"].get(key), rows=list(board(new)))
        if action == "dispatch":
            preview["prior"] = {t["id"]: prior(state, t["question"]) for t in data}
        return preview
    if key is not None:
        new["notices"][key]["bind_head"] = True
        probe = deepcopy(new)
        probe.setdefault("signal_heads", {})[key] = "0" * 40
        require(len(dump(probe).encode()) < 700000, "archive this ledger before continuing")
    reserved = hub.save(pin, new)
    if key is None:
        return {"commit": reserved}
    # Never send twice. A lost reply leaves a durable reservation.
    number = hub.notify(reserved, key, new)
    return run(hub, "reconcile", {"pr": number}, True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("dispatch publish result append notify_supplement inspect "
                                          "receive reconcile resume_result review finish status task prior demo").split())
    parser.add_argument("input", nargs="?", help="JSON file, task ID, or PR number")
    parser.add_argument("--policy", help="local receive policy JSON, separate from webhook input")
    parser.add_argument("--repo", help="private owner/repo")
    parser.add_argument("--apply", action="store_true", help="actually write to GitHub")
    args = parser.parse_args()
    if args.action == "demo":
        state = initial()
        for op in ("dispatch", "result", "review", "finish"):
            data = json.loads((Path(__file__).parent / "examples" / (op + ".json")).read_text())
            state, key = change(state, op, data)
            if key:
                print(state["notices"][key]["title"])
            print(op, [(row["id"], row["occupied"], len(row["unreviewed"])) for row in board(state)])
        return
    require(args.repo, "pass --repo owner/name")
    data = args.input
    if args.action in ("inspect", "reconcile"):
        data = {"pr": int(data)}
    elif args.action not in ("status", "task", "prior"):
        data = json.loads(Path(data).read_text(encoding="utf-8"))
    policy = json.loads(Path(args.policy).read_text(encoding="utf-8")) if args.policy else None
    print(dump(run(Hub(args.repo), args.action, data, args.apply, policy=policy)))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, AttributeError, OSError, subprocess.TimeoutExpired) as exc:
        raise SystemExit(f"dot-swarm: {exc}") from exc
