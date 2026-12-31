// Reviewed local Dot Swarm adapter. The host provides tools or injects a call function.
(async function swarm(options, invoke, execute) {
  const {repo, action, data, policy, apply = false} = options
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || repo.includes("..")) throw Error("bad repo")
  const call = invoke || (async (name, args) => {
    const r = await tools["mcp__codex_apps__github_" + name](args)
    if (r.isError || !r.structuredContent) throw Error(name + " failed; reload status")
    return r.structuredContent
  })
  const gh = (name, args = {}) => call(name, {repository_full_name: repo, ...args})
  const replies = []
  let base, expected, tree
  async function handle({path, payload: p, method}) {
    if (method === "GET") {
      if (path === "") {
        const meta = await gh("get_repo")
        base = meta.default_branch
        return {id:meta.id, private: meta.visibility === "private",
                full_name: meta.repository_full_name || meta.full_name, default_branch: base}
      }
      if (action === "resume_result" && (path.startsWith("/git/matching-refs/heads/dot-swarm/result-")
          || path.startsWith("/pulls?state=all&head="))) {
        const {content} = await call("fetch", {url: "https://api.github.com/repos/" + repo + path})
        const records = JSON.parse(content)
        if (!Array.isArray(records)) throw Error("cannot verify branch or PR history")
        return records.length ? [true] : []
      }
      if (!/^\/(git\/(ref\/heads|commits|trees)|contents|compare|pulls)\//.test(path))
        throw Error("unexpected lookup")
      // Generic fetch can unwrap file URLs. Always request a pinned blob.
      if (path.startsWith("/contents/")) {
        const m = /^([^?#]+)\?ref=([a-f0-9]{40})$/.exec(path.slice(10))
        if (!m) throw Error("expected a pinned file")
        const x = await gh("fetch_file", {path:m[1], ref:m[2], encoding:"base64"})
        if (x.encoding !== "base64" || typeof x.content !== "string" || x.git_lfs_pointer ||
            !/^[a-f0-9]{40}$/.test(x.sha)) throw Error("expected a small Git file")
        const file = {type:"file", sha:x.sha}
        if (!/^\.(swarm|signals)\//.test(m[1])) return file
        return {...file, encoding:x.encoding, content:x.content}
      }
      const {content} = await call("fetch", {url: "https://api.github.com/repos/" + repo + path})
      const x = JSON.parse(content)
      if (path === "/git/ref/heads/" + base) {
        expected = x.object.sha
        return {object: {sha: expected}}
      }
      if (path.startsWith("/git/trees/")) {
        const folder = path.endsWith("?recursive=1")
          ? "results/" + data.node + "/" + data.id + "/" + (data.label ?? "first") : ".swarm"
        return {truncated: x.truncated, tree: x.tree.filter(f =>
          f.path === "independent-research" || f.path === folder || folder.startsWith(f.path + "/") || f.path.startsWith(folder + "/"))}
      }
      if (path.startsWith("/compare/")) return {status: x.status}
      if (path.startsWith("/git/commits/")) return {parents:x.parents, tree:x.tree}
      if (path.endsWith("/files")) return x.map(f => ({filename:f.filename, status:f.status}))
      const ref = r => ({ref:r.ref, repo:{id:r.repo.id, full_name:r.repo.full_name}})
      return {head:{...ref(x.head), sha:x.head.sha}, base:ref(x.base),
              number:x.number, user:{login:x.user.login, type:x.user.type}, state:x.state,
              title:x.title, changed_files:x.changed_files, merged:x.merged}
    }
    if (apply !== true || !expected) throw Error("write refused")
    if (path === "/git/trees") {
      // Dispatch replays both the updated ledger and its pinned snapshot.
      // Reject a known overflow before the reservation, branch or PR exists.
      // This is a lower bound, not a guarantee under concurrent writes.
      if (!tree && !execute && action === "dispatch") {
        const ledger = p.tree.find(f => f.path === ".swarm/ledger.json")
        if (ledger) {
          const bytes = encodeURIComponent(ledger.content).replace(/%[0-9A-F]{2}/g, "_").length
          const current = JSON.stringify({repo,action,data,apply,replies}).length
          if (current + 8 * Math.ceil(bytes / 3) > 30000)
            throw Error("dispatch replay too large before write; split the batch or use the CLI")
        }
      }
      tree = await gh("create_tree", {base_tree_sha:p.base_tree, tree_elements:p.tree})
      return {sha:tree.sha}
    }
    if (path === "/git/commits" && tree?.sha === p.tree && p.parents[0] === expected) {
      const c = await gh("create_commit", {tree_sha:p.tree, parent_sha:expected, message:p.message})
      return {sha:c.sha}
    }
    if (path === "/git/refs/heads/" + base && p.force === false) {
      const r = await gh("update_ref", {branch_name:base, expected_sha:expected, sha:p.sha, force:false})
      if (!r.success) throw Error("ref not confirmed")
      expected = p.sha
      return {}
    }
    if (path === "/git/refs" && p.ref.startsWith("refs/heads/dot-swarm/")) {
      await gh("create_branch", {branch_name:p.ref.slice(11), sha:p.sha})
      return {}
    }
    if (path === "/pulls" && p.base === base && p.head.startsWith("dot-swarm/")) {
      const x = await gh("create_pull_request", p)
      const number = x.number ?? x.pr_number ?? x.pull_request?.number
      if (!Number.isInteger(number)) throw Error("uncertain notification")
      return {number}
    }
    throw Error("unknown operation")
  }
  // Re-run pure Python with the exact prior responses, emitting only the next request.
  // No saved transcript, no credential forwarding, no auto-retry on transport errors.
  const step = execute || (async input => {
    const q = JSON.stringify(input).replaceAll("'", "'\\''")
    if (q.length > 30000) throw Error("connector payload too large; use the CLI")
    const r = await tools.exec_command({cmd:"printf %s '" + q + "' | python3 -B bridge.py",
                                       max_output_tokens:18000})
    if (r.exit_code !== 0) throw Error("bridge.py failed; inspect the ledger before retrying")
    return JSON.parse(r.output)
  })
  for (let i=0; i<64; i++) {
    const x = await step({repo, action, data, policy, apply, replies})
    if ("refused" in x) throw Error("receive refused: " + x.refused)
    if ("result" in x) return x.result
    replies.push({key:x.key, value:await handle(x.request)})
  }
  throw Error("step limit; inspect the ledger")
})
