// Synthetic GitHub service. No login, installed packages or network required.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const {execFileSync} = require('node:child_process')
const swarm = eval(fs.readFileSync('connector.js', 'utf8'))
const repo = 'team/lab'
const read = name => JSON.parse(fs.readFileSync('examples/' + name + '.json'))
const commits = {}, trees = {}, branches = {}, prs = []
let i = 1
const oid = () => (i++).toString(16).padStart(40, '0')
let head = oid()
commits[head] = {tree:{sha:oid()}}
trees[commits[head].tree.sha] = {}
async function mock(name, a) {
  if (name === 'get_repo') return {visibility:'private', repository_full_name:repo, default_branch:'main'}
  if (name === 'create_tree') {
    const sha = oid()
    const f = a.tree_elements[0]
    trees[sha] = {...trees[a.base_tree_sha], [f.path]:f.content}
    return {sha}
  }
  if (name === 'create_commit') {
    const sha = oid()
    commits[sha] = {tree:{sha:a.tree_sha}, parents:[{sha:a.parent_sha}]}
    return {sha}
  }
  if (name === 'update_ref') {
    assert.equal(a.expected_sha, head)
    assert.equal(a.force, false)
    head = a.sha
    return {success:true}
  }
  if (name === 'create_branch') {
    branches[a.branch_name] = a.sha
    return {}
  }
  if (name === 'create_pull_request') {
    const number = prs.push({head:{sha:branches[a.head],ref:a.head,repo:{full_name:repo}},
                           title:a.title, base:{ref:a.base}, changed_files:1})
    return {number}
  }
  assert.equal(name, 'fetch')
  const path = a.url.split(repo + '/')[1]
  const send = x => ({content:JSON.stringify(x)})
  if (path === 'git/ref/heads/main') return send({object:{sha:head}})
  if (path.startsWith('git/commits/')) return send(commits[path.slice(12)])
  if (path.startsWith('git/trees/')) {
    const t = trees[path.slice(10)]
    return send({tree:t['.swarm/ledger.json'] ? [{path:'.swarm'}] : [], truncated:false})
  }
  if (path.startsWith('compare/')) return send({status:'ahead'})
  if (path.startsWith('contents/')) {
    const [f, pin] = path.slice(9).split('?ref=')
    if (f.startsWith('results/')) return send({sha:oidBlob, type:'file'})
    const content = Buffer.from(trees[commits[pin].tree.sha][f]).toString('base64')
    return send({content, type:'file', encoding:'base64'})
  }
  const pr = prs[Number(path.split('/')[1])-1]
  if (path.endsWith('/files'))
    return send([{filename:'.signals/' + pr.head.ref.split('/')[1] + '.json',status:'added'}])
  return send(pr)
}
const oidBlob = oid()
global.tools = {exec_command: async ({cmd}) => ({exit_code:0,output:execFileSync('sh',['-c',cmd]).toString()})}
const run = (action,data,apply=true) => swarm({repo,action,data,apply}, mock)
async function test() {
  await run('dispatch', read('dispatch'), false)
  assert.equal(prs.length, 0)
  await run('dispatch', read('dispatch'))
  assert.equal((await run('receive',read('receive'))).payload[0].node, 'blue')
  await run('result', read('result'))
  assert.equal((await run('inspect',{pr:2},false)).payload.blob,oidBlob)
  assert.equal(prs.length,2)
  console.log('Connector round trip OK')
}
test().catch(e => {console.error(e); process.exitCode=1})
