// Reviewed local Dot Swarm adapter. The host provides tools or injects a call function.
(async function swarm(options, invoke, execute) {
  const {repo, action, data, apply = false} = options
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
        return {private: meta.visibility === "private",
                full_name: meta.repository_full_name || meta.full_name, default_branch: base}
      }
      if (!/^\/(git\/(ref\/heads|commits|trees)|contents|compare|pulls)\//.test(path))
        throw Error("unexpected lookup")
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
          f.path === folder || folder.startsWith(f.path + "/") || f.path.startsWith(folder + "/"))}
      }
      if (path.startsWith("/compare/")) return {status: x.status}
      if (path.startsWith("/contents/")) {
        if (!/^\/contents\/\.(swarm|signals)\//.test(path)) return {sha:x.sha, type:x.type}
        return {type:x.type, encoding:x.encoding, content:x.content}
      }
      if (path.startsWith("/git/commits/")) return {parents:x.parents, tree:x.tree}
      if (path.endsWith("/files")) return x.map(f => ({filename:f.filename, status:f.status}))
      return {head:{sha:x.head.sha, ref:x.head.ref, repo:{full_name:x.head.repo.full_name}},
              base:{ref:x.base.ref}, title:x.title, changed_files:x.changed_files, merged:x.merged}
    }
    if (apply !== true || !expected) throw Error("write refused")
    if (path === "/git/trees") {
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
    const x = await step({repo, action, data, apply, replies})
    if ("result" in x) return x.result
    replies.push({key:x.key, value:await handle(x.request)})
  }
  throw Error("step limit; inspect the ledger")
})
