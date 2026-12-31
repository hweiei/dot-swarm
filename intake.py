"""Pure main-researcher checks for native Dot Swarm. No network or writes."""
import hashlib
import json
import re
from datetime import datetime, timedelta


def need(ok, reason):
    if not ok:
        raise ValueError(reason)


def sha(value, size=64):
    return isinstance(value, str) and bool(re.fullmatch("[a-f0-9]{%d}" % size, value))


def iso(value):
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    need(stamp.tzinfo is not None, "timestamp must have timezone")
    return stamp


def request(config, board, *, node, question_key, goal, acceptance, budget,
            decision_boundary, relation="independent", related_task=None):
    """Stable proposal. The coordinator adds task_id, prompt and deadline."""
    need(node in config["aliases"] and not board["problems"], "unknown node or conflicting ledger")
    need(re.fullmatch(r"[a-z0-9-]{4,80}", question_key), "semantic question key required")
    parent = config.get("baseline") or {"commit": board["pin"]}
    if "commit" in parent:
        need(sha(parent["commit"], 40) and parent["commit"] == (board.get("parent_commit") or board["pin"]),
             "verify Git baseline first")
    else:
        need(sha(parent["zip_sha256"]) and sha(parent["source_sha256"]) and
             parent["zip_sha256"] == board["parent_zip"] and
             parent["source_sha256"] == board.get("parent_source", parent["source_sha256"]),
             "verify baseline first")
    need(isinstance(acceptance, list) and acceptance and all(isinstance(s, str) and s.strip()
         for s in [goal, budget, decision_boundary, *acceptance]), "incomplete request")
    need(relation in ("independent", "followup", "replication", "replacement"), "relation")
    tasks = {t["task_id"]: t for t in board["rows"]}
    if relation != "independent":
        need(related_task in tasks, "unknown predecessor")
        previous = tasks[related_task]
        if relation == "replacement":
            need(previous["occupied"] is False, "close original first")
        if relation == "replication":
            if not config.get("baseline") and previous.get("current_parent"):
                parent = previous["parent"]
            need(previous["question_key"] == question_key and previous["parent"] == parent,
                 "replication requires the original question and baseline")
    else:
        need(related_task is None, "unexpected predecessor")
    for row in tasks.values():
        if row.get("occupied") is not False:
            need(row["node"] != node, "already assigned")
            same = (row.get("question_key") == question_key or
                    row["goal"].casefold().split() == goal.casefold().split())
            need(not same or (relation == "replication" and related_task == row["task_id"]),
                 "same hypothesis already running")
    item = dict(node=node, question_key=question_key, goal=goal, parent=parent,
                scope="authorized-inputs-only", budget=budget, acceptance=acceptance,
                decision_boundary=decision_boundary, relation=relation)
    if related_task:
        item["related_task"] = related_task
    encoded = json.dumps(item, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()
    item["request_id"] = "rq-" + hashlib.sha256(encoded).hexdigest()[:20]
    return item


def review_gate(row, inspection, *, audit=False):
    """Use trusted status and inspect output from one snapshot, never PR text."""
    proof, receipt = inspection["git_observations"], inspection["receipt"]
    task = row["task_id"]
    commit = proof["evidence_commit"]
    key = task + ":" + commit
    need(sha(commit, 40) and sha(proof["receipt_commit"], 40) and
         sha(proof["receipt_blob"], 40) and sha(proof["evidence_blob"], 40) and
         proof["receipt_commit_on_private_branch"] is True and
         proof["commit_on_private_branch"] is True, "unverified ancestry or identity")
    need(receipt["task_id"] == task and receipt["node"] in (row["node"], row["alias"])
         and proof["receipt_path"] == row["receipt_path"], "assignment mismatch")
    if "commit" in row["parent"]:
        need(receipt["baseline_commit"] == row["parent"]["commit"], "wrong Git baseline")
    else:
        need(receipt["baseline_source_sha256"] == row["parent"]["source_sha256"] and
             receipt["baseline_zip_sha256"] == row["parent"]["zip_sha256"], "wrong parent")
    path = proof["evidence_path"]
    need(all(p not in ("", ".", "..") for p in path.split("/")) and
         any(path.startswith(prefix.rstrip("/") + "/") for prefix in proof["authorized_evidence_prefixes"]),
         "evidence outside assigned path")
    status = receipt["result_status"]
    need(status in ("complete", "negative", "blocked") and all(receipt.get(f) for f in
         ("limitations", "recommendation", "reproduce", "measured_summary", "runtime_legal_status")),
         "incomplete research receipt")
    item = row
    if inspection["supplemental_milestone"]:
        extra = proof["supplement"]
        need(extra["commit"] == commit and extra["path"] == path and extra["finding"].strip()
             and proof["evidence_key"] == key and receipt["additional_evidence"].count(extra) == 1,
             "supplement differs from immutable receipt")
        matches = [s for s in row["supplements"] if s["evidence_key"] == key]
        need(len(matches) == 1, "unknown supplement")
        item = matches[0]
        status = "milestone"
    else:
        need(receipt["evidence_commit"] == commit and receipt["evidence_path"] == path,
             "primary proof mismatch")
        if receipt["task_finished"] is not True:
            status = "milestone"
    need(item["evidence_key"] == key and key in row["unreviewed"], "wrong or reviewed evidence")
    event = item.get("delivery")
    if event:
        need(event["pr"] == inspection["pr"] and event["head"] == inspection["head"] and
             event["actor"] == "main" and event["task_id"] == task and event["delivery_id"] and
             event["evidence_commit"] == commit, "event mismatch")
    else:
        need(audit is True, "no registered callback")
    return dict(evidence_key=key, parent=row["parent"], result_status=status,
                callback_received=bool(event), executor_verified=False,
                claim_kind=receipt["claim_kind"], current_parent=row["current_parent"])


def record_decision(gate, kind, reason, main_proof=None, paused=True):
    """A local candidate decision never edits a project or submits a result."""
    need(kind in ("keep_negative", "reject_candidate", "review_only", "verify_when_authorized",
                  "adopt_research_candidate") and reason.strip(), "decision reason/type")
    if kind == "adopt_research_candidate":
        p = main_proof or {}
        need(paused is False and gate["result_status"] == "complete" and
             gate["claim_kind"] not in ("negative", "blocked") and gate["callback_received"] and
             gate["current_parent"], "paused, stale, unfinished or unconfirmed candidate")
        need(all(p.get(k) is True for k in ("same_environment", "same_budget",
             "independent_verification", "runtime_safe")) and sha(p.get("candidate_sha256"))
             and p.get("current_parent") == gate["parent"] and
             p.get("evidence_key") == gate["evidence_key"], "independent main proof required")
    return dict(evidence_key=gate["evidence_key"], decision=kind, reason=reason,
                callback_received=gate["callback_received"], formal_state_change=False)


def callback_observation(now, observed, configured_max=-1):
    """Count actual deliveries. A scheduled-run setting is not an admission rule."""
    need(type(configured_max) is int and configured_max >= -1, "invalid configuration")
    end = iso(now)
    times = {}
    for item in observed:
        uid, at = item["id"], iso(item["at"])
        need(isinstance(uid, str) and uid and times.get(uid, at) == at, "ambiguous event")
        times[uid] = at
    used = sum(end - timedelta(hours=1) < at <= end for at in times.values())
    return dict(observed=used, exceeds_setting=0 <= configured_max < used,
                local_reject=False, future_delivery_guarantee=False)
