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
            if "follows" in item:
                require(item["follows"] in tasks, "unknown predecessor")
            for other in tasks.values():
                if other["finished"]:
                    continue
                brief = other["brief"]
                require(item["node"] != brief["node"], "node occupied")
                require(item["question"] != brief["question"], "duplicate active question")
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
        if action in ("result", "append"):
            require(task["brief"]["node"] == data["node"], "wrong node")
            require(bool(evidence) == (action == "append"), "check result vs append")
            require(re.fullmatch(SHA, data["commit"]), "pin a full evidence commit")
            path = data["path"]
            require(re.fullmatch(r"[\w./-]+", path) and
                    all(p not in ("", ".", "..") for p in path.split("/")), "unsafe path")
            require(data["summary"].strip(), "empty result")
            require(not any(x["commit"] == data["commit"] and x["path"] == path
                            for x in evidence), "already published")
            evidence.append(data)
            if action == "result":
                notice = "result-" + key
                title = "RESULT:" + data["node"] + " | " + key
                ids = [key]
        elif action == "review":
            require(data["evidence"] in map(digest, evidence), "unknown evidence")
            require(data["evidence"] not in [r["evidence"] for r in task["reviews"]],
                    "already reviewed")
            require(data["decision"] in ("verify", "retain", "reject", "integrate")
                    and data["reason"].strip(), "missing decision or reason")
            task["reviews"].append(data)
        elif action == "finish":
            require(data["reason"].strip(), "give a reason")
            require(len(evidence) == len(task["reviews"]), "unreviewed evidence")
            task["finished"] = True
            task["reason"] = data["reason"]
        else:
            raise ValueError("unknown operation")
    if notice:
        state["notices"][notice] = dict(title=title, ids=ids, payload=digest(data))
    require(len(dump(state).encode()) < 700000, "archive this ledger before continuing")
    return state, notice


def board(state):
    for key, t in state["tasks"].items():
        reviewed = {r["evidence"] for r in t["reviews"]}
        pending = [digest(x) for x in t["evidence"] if digest(x) not in reviewed]
        yield dict(id=key, node=t["brief"]["node"], question=t["brief"]["question"],
                   occupied=not t["finished"], unreviewed=pending,
                   notifications={n: a.get("pr", "uncertain") for n, a in
                                  state["notices"].items() if key in a["ids"]})


class Hub:
    """Authenticated transport. Use a dedicated private coordination repository."""
    def __init__(self, repo):
        require(re.fullmatch(r"[\w.-]+/[\w.-]+", repo) and
                ".." not in repo, "expected owner/repo")
        self.repo = repo
        meta = self.api("")
        require(meta["private"] and meta["full_name"].lower() == repo.lower(),
                "use a private workspace repository")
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
        return json.loads(base64.b64decode(info["content"]))

    def load(self, pin):
        tree = self.api("/git/commits/" + pin)["tree"]["sha"]
        root = self.api("/git/trees/" + tree)
        require(not root["truncated"], "incomplete root")
        if not any(x["path"] == ".swarm" for x in root["tree"]):
            return initial()
        state = self.read(pin, LEDGER)
        require(state["version"] == 1, "unknown version")
        return state

    def commit(self, pin, path, value):
        tree = self.api("/git/commits/" + pin)["tree"]["sha"]
        new = self.api("/git/trees", dict(base_tree=tree, tree=[
            dict(path=path, mode="100644", type="blob", content=dump(value))]))
        return self.api("/git/commits", dict(message="dot-swarm " + path,
                        tree=new["sha"], parents=[pin]))["sha"]

    def save(self, pin, state):
        new = self.commit(pin, LEDGER, state)
        # Sibling commits cannot fast-forward each other. Losing writers reload.
        self.api("/git/refs/heads/" + self.base, dict(sha=new, force=False), "PATCH")
        return new

    def evidence(self, data, pin):
        sha = data["commit"]
        require(self.api(f"/compare/{sha}...{pin}")["status"] in ("ahead", "identical"),
                "evidence outside default branch history")
        info = self.api("/contents/" + data["path"] + "?ref=" + sha)
        require(isinstance(info, dict) and info["type"] == "file", "missing evidence")
        return info["sha"]

    def notify(self, pin, key, item):
        branch = "dot-swarm/" + key
        head = self.commit(pin, ".signals/" + key + ".json", {"pin": pin, "key": key})
        self.api("/git/refs", dict(ref="refs/heads/" + branch, sha=head))
        body = f"Review the pinned [ledger](https://github.com/{self.repo}/blob/{pin}/{LEDGER}). Do not merge."
        return self.api("/pulls", dict(base=self.base, head=branch,
                                       title=item["title"], body=body))["number"]

    def inspect(self, number, state):
        pr = self.api(f"/pulls/{int(number)}")
        head = pr["head"]
        require(head["repo"]["full_name"] == self.repo and
                pr["base"]["ref"] == self.base, "unexpected origin")
        key = head["ref"].removeprefix("dot-swarm/")
        item = state["notices"][key]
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
        original = self.read(pin, LEDGER)["notices"][key]
        require(original == {k: v for k, v in item.items() if k != "pr"}, "notice drift")
        tasks = [state["tasks"][i] for i in item["ids"]]
        data = ([t["brief"] for t in tasks] if key.startswith("task-")
                else tasks[0]["evidence"][0])
        require(digest(data) == item["payload"], "payload drift")
        require(key.startswith("task-") or self.evidence(data, pin) == data["blob"],
                "evidence drift")
        return key, data


def run(hub, action, data, apply=False):
    pin = hub.head()
    state = hub.load(pin)
    if action == "status":
        return {"pin": pin, "rows": list(board(state))}
    if action == "task":
        return state["tasks"][data]
    if action in ("inspect", "reconcile", "receive"):
        number = int(data["pr"])
        key, payload = hub.inspect(number, state)
        record = state["notices"][key]
        result = {"key": key, "payload": payload, "pr": number}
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
            event = data["event"]
            require(isinstance(event, str) and event.strip(), "real event id required")
            stamp = key + "/" + actor
            if stamp in state["events"]:
                return {"duplicate": True, "key": key}
            require(not any(k.endswith("/" + actor) and v == event
                            for k, v in state["events"].items()), "reused event")
            if actor != "main":
                require(not state["tasks"][result["payload"][0]["id"]]["finished"],
                        "stale task")
            state["events"][stamp] = event
        elif "pr" in record:
            return result
        record["pr"] = number
        if apply:
            hub.save(pin, state)
        return dict(result, applied=apply)

    if action in ("append", "result"):
        change(state, action, data)
        data = dict(data)
        data["blob"] = hub.evidence(data, pin)
    new, key = change(state, action, data)
    if not apply:
        return {"preview": True, "pin": pin, "notice": new["notices"].get(key),
                "rows": list(board(new))}
    reserved = hub.save(pin, new)
    if key is None:
        return {"commit": reserved}
    # Never send twice. A lost reply leaves a durable reservation.
    number = hub.notify(reserved, key, new["notices"][key])
    return run(hub, "reconcile", {"pr": number}, True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices="dispatch result append inspect receive reconcile review finish status task demo".split())
    parser.add_argument("input", nargs="?", help="JSON file, task ID, or PR number")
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
    elif args.action not in ("status", "task"):
        data = json.loads(Path(data).read_text(encoding="utf-8"))
    print(dump(run(Hub(args.repo), args.action, data, args.apply)))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, AttributeError, OSError, subprocess.TimeoutExpired) as exc:
        raise SystemExit(f"dot-swarm: {exc}") from exc
