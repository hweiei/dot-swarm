# Operator reference

Use the same [JavaScript core](../swarm.js) for ordinary chats and Dots. Pin one reviewed version on all ends. Users can start with [two chats](english.md#chats). The host must deliver trusted GitHub PR-opened events to existing sessions for automatic wake-up.

## Try it offline

Run `node test_workflow.js` and `node bench.js 30` with Node 18+. No GitHub writes or credentials are involved. See [validation](validation.md) for measured limits.

## Operation

Use [chat.json](../examples/chat.json) with real private repository metadata. Without a fixed project baseline each task pins its dispatch snapshot. A project may supply a verified Git commit or a [source and archive pair](../examples/native.json). Run `node gh.js local/config.json probe` and then `node gh.js local/config.json inbox` with an authenticated GitHub CLI. A tool host can call configure(config).run(options) directly.

Use `node gh.js CONFIG MODE INPUT.json` for previews. Writes require a separate --apply flag, the correct actor and the task ID as confirm. Only the coordinator dispatches, workers publish their own findings and the lead reviews and closes each task. One notification PR adds one immutable pointer. Never merge it. Keep trusted event policy separate from the message. For receive, put policy in the local configuration. Bind each sender to one repository, branch, node and role. Only explicitly authorized workspace policies can span tasks. See the [operation table and recovery procedures](cli.md).

## Upgrade

If probe reports legacy, inspect legacy and preview migrate. Keep the [previous release](https://github.com/hweiei/dot-swarm/tree/4d49bd444e1b9737a5771677a4e996cf98f5f061) for in-flight work. Finish outstanding reviews and reconcile uncertain sends. Stop all old writers first. An authorized migration binds the unchanged ledger by commit and blob. Never reset the workspace. Old notifications do not grant new permissions. When a send is uncertain, use the original PR number to reconcile. Do not resend.
