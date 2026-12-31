# Dot Swarm technical reference

[English overview and setup prompt](english.md) · [中文操作手册](cli.md)

These commands are for maintainers operating the toolkit manually. For assisted setup, start with [two ordinary chats](english.md#chats) or [a lead Dot](english.md#start).

## Try it offline

Use Python 3.10+ from the repository root. No packages or credentials are needed.

```sh
python3 dot_swarm.py demo
python3 -m unittest -v
node test_connector.js  # optional, Node 18+
```

## Connect a team manually

Use a separate initialized **private** repository with a simple default branch such as main. All writers must be trusted. Authenticate GitHub CLI with contents and pull request write access. The runtime must allow non-forced updates to the ledger branch.

Copy the [sample files](../examples/) to a local directory. Replace the synthetic SHA values, briefs, budgets and evidence references. Preview commands first. Add `--apply` to perform writes.

```sh
repo=OWNER/PRIVATE_WORKSPACE
python3 dot_swarm.py status --repo "$repo"
python3 dot_swarm.py dispatch local/dispatch.json --repo "$repo"
python3 dot_swarm.py inspect 1 --repo "$repo"
python3 dot_swarm.py receive local/receive.json --policy local/policy.json --repo "$repo"
python3 dot_swarm.py task cache-02 --repo "$repo"
python3 dot_swarm.py result local/result.json --repo "$repo"
python3 dot_swarm.py review local/review.json --repo "$repo"
python3 dot_swarm.py finish local/finish.json --repo "$repo"
```

Configure PR opened events in the agent host. Match whole tokens such as `SWARM:blue` for workers and the `RESULT:` prefix for the coordinator. Verify the sender, repository, target branch and head against trusted event metadata. Only record real event IDs. Without an event source use manual inspection. The toolkit does not start agents or install listeners.

Workers commit evidence to the private default branch before publishing. Use a fresh commit per finding under `results/<node>/`. Ordinary `append` calls stay quiet. Copy each unreviewed digest from status into the review file. Decisions are verify, retain, reject or integrate. Finish releases a worker. No action automatically runs a payload or merges a PR.

## Evidence and follow-up work

Upgrade participants together before sending milestone PRs. Existing ledgers remain readable.

- Use `prior` with a query string to retrieve reviewed work. Dispatch previews include prior matches. An optional `request_id` must be unique. Use `relation` to declare independent, followup, replication or replacement. Link the last three via `follows`. Replication uses the same question and baseline on a free worker. Close a task before replacing it.
- To submit files directly, use `publish` with id, node, summary and a files map including README.md. Use a fresh label for each supplement. Each folder holds up to 100 flat text files totaling at most 1.5 million characters. The connector has a smaller input limit. For files already committed, use result or append instead.
- On append or a supplemental publish, set `notify_reason` only when the finding changes a decision. To notify about a previously recorded, unreviewed supplement, use `notify_supplement` with id, node, commit and reason. The initial result PR must already be recorded.
- The same title can signal different commits. Inspect by PR number. Status tracks task receipt and each finding’s PR, callback and review separately. A review may include both pr and event to bind a recorded callback to the exact evidence.
## Verified receipt

Upgrade both ends and their saved listener instructions together. The old event-only and source-only inputs are no longer accepted. Existing ledgers remain readable. A local [policy](../examples/policy.json) pins the authorized repository name and numeric ID, sender, base, role, task ID and exact title. Keep it separate from the [event input](../examples/receive.json). For a result set the local actor to `main` and authorize the worker's GitHub account. The sample delivery ID is intentionally invalid.

Pass the complete, authenticated, normalized host event as `data.webhook`, the integer PR number as `data.pr`, and the local role as `data.actor`. The sender and author must be the authorized human account. The host authenticates the event. Never copy a delivery ID from a repository, chat or run record. Without a trusted event use only inspect or task.

- In `event_head` mode every supplied head or head_sha must match the live PR and any binding. Unknown fields and conflicting or empty SHAs fail verification. Never remove a field to change modes.
- If both fields are absent, the default is refusal. With explicit prior approval set `allow_bound_head` to true. The sender must have recorded the pointer commit in `signal_heads` before opening the PR. In `bound_head` mode the current head must match that binding. This does not establish the missing event SHA or rule out interim changes. Never backfill an old notification.

Preview receive before applying. The preview omits the payload. In the JavaScript adapter use `swarm({repo, action:"receive", data, policy})` then repeat with `apply:true` only after checking verification and authority. Start work only on a new, successfully recorded receipt. Verify the real delivery IDs in `events` and both corresponding records in `event_proofs`. Status exposes `receive_mode` and `callback_mode`.

## Recover an interrupted dispatch

A failed send can leave an uncertain reservation. Find the original branch and PR, then run `reconcile` with its actual number and `--apply`. Never blindly resend. Git history stores the ledger and private artifacts. Keep secrets out of both. The tool checks file identity, not scientific validity or runtime liveness.

### First result interrupted before binding

Confirm the original publisher has stopped. Inspect the task, status, notification branch and all PRs including closed ones. If a PR exists, inspect it and reconcile a missing receipt. If a binding or branch exists without a PR, keep the reservation and investigate. Never repeat publish just because a search returned no matches.

For the narrower case of an unbound first result, fill in [resume_result.json](../examples/resume_result.json) with the original task and node, the current default-branch pin and the unreviewed evidence digest. The tool reconstructs the reservation from its parent. It refuses a moved tip, an existing binding, branch or PR, changed evidence, or an already reviewed finding. Use the same action name and data in the connector. Only apply after checking the preview and confirming permission to finish the original send.

```sh
python3 dot_swarm.py resume_result local/resume_result.json --repo "$repo"
python3 dot_swarm.py resume_result local/resume_result.json --repo "$repo" --apply
```

The new recovery command has been tested with simulated failures. Any new interruption requires another inspection. The connector limits serialized replay input to 30,000 characters per step. For larger workspaces use the matching CLI version.
