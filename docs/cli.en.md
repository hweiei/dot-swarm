# Dot Swarm technical reference

[English overview and setup prompt](english.md) · [中文操作手册](cli.md)

These commands are for maintainers operating the toolkit manually. For assisted setup, [send the setup prompt to your lead Dot](english.md#start).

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
python3 dot_swarm.py receive local/receive.json --repo "$repo"
python3 dot_swarm.py task cache-02 --repo "$repo"
python3 dot_swarm.py result local/result.json --repo "$repo"
python3 dot_swarm.py review local/review.json --repo "$repo"
python3 dot_swarm.py finish local/finish.json --repo "$repo"
```

Configure PR opened events in the agent host. Match whole tokens such as `SWARM:blue` for workers and the `RESULT:` prefix for the coordinator. Verify the sender, repository, target branch and head against trusted event metadata. Only record real event IDs. Without an event source use manual inspection. The toolkit does not start agents or install listeners.

Workers commit evidence to the private default branch before publishing. Use `append` for additional evidence without a new PR. Copy each unreviewed digest from status into the review file. Decisions are verify, retain, reject or integrate. Finish releases a worker. No action automatically runs a payload or merges a PR.

## Recover an interrupted dispatch

A failed send can leave an uncertain reservation. Find the original branch and PR, then run `reconcile` with its actual number and `--apply`. Never blindly resend. Git history stores the ledger and private artifacts. Keep secrets out of both. The tool checks file identity, not scientific validity or runtime liveness.
