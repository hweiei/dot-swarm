// Synthetic GitHub service. No login, installed packages or network required.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const {execFileSync} = require('node:child_process')
const swarm = eval(fs.readFileSync('connector.js', 'utf8'))
const repo = 'team/lab'
const origin = {full_name:repo, id:123456}
let interrupt = false
const read = name => JSON.parse(fs.readFileSync('examples/' + name + '.json'))
const commits = {}, trees = {}, branches = {}, prs = []
let i = 1
const oid = () => (i++).toString(16).padStart(40, '0')
let head = oid()
commits[head] = {tree:{sha:oid()}}
trees[commits[head].tree.sha] = {}
async function mock(name, a) {
  if (name === 'get_repo') return {id:'123456',visibility:'private', repository_full_name:repo, default_branch:'main'}
  if (name === 'create_tree') {
    if (interrupt && a.tree_elements[0].path.startsWith('.signals/result-')) {
      interrupt = false
      throw Error('test interruption after reservation')
    }
    const sha = oid()
    trees[sha] = {...trees[a.base_tree_sha],
      ...Object.fromEntries(a.tree_elements.map(f => [f.path, f.content]))}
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
    const number = prs.push({head:{sha:branches[a.head],ref:a.head,repo:origin},
      number:prs.length+1, state:'open', user:{login:'example-lead',type:'User'},
      title:a.title, base:{ref:a.base,repo:origin}, changed_files:1, merged:false})
    return {number}
  }
  if (name === 'fetch_file') {
    assert.match(a.ref, /^[0-9a-f]{40}$/)
    assert.equal(a.encoding, 'base64')
    const raw = trees[commits[a.ref].tree.sha][a.path]
    const content = Buffer.from(raw).toString('base64')
    return {content,sha:blob(raw),encoding:'base64'}
  }
  assert.equal(name, 'fetch')
  const path = a.url.split(repo + '/')[1]
  const send = x => ({content:JSON.stringify(x)})
  if (path === 'git/ref/heads/main') return send({object:{sha:head}})
  if (path.startsWith('git/commits/')) return send(commits[path.slice(12)])
  if (path.startsWith('git/trees/')) {
    if (path.endsWith('?recursive=1')) return send({tree:[], truncated:false})
    const t = trees[path.slice(10)]
    return send({tree:t['.swarm/ledger.json'] ? [{path:'.swarm'}] : [], truncated:false})
  }
  if (path.startsWith('compare/')) return send({status:'ahead'})
  assert.ok(!path.startsWith('contents/'), 'file reads must use fetch_file')
  if (path.startsWith('git/matching-refs/heads/')) return send([])
  if (path.startsWith('pulls?state=all&head=')) return send([])
  const pr = prs[Number(path.split('/')[1])-1]
  if (path.endsWith('/files'))
    return send([{filename:'.signals/' + pr.head.ref.split('/')[1] + '.json',status:'added'}])
  return send(pr)
}
const text = read('result').summary
const blob = text => require('node:crypto').createHash('sha1')
  .update('blob ' + Buffer.byteLength(text) + '\0' + text).digest('hex')
const oidBlob = blob(text)
global.tools = {exec_command: async ({cmd}) => ({exit_code:0,output:execFileSync('sh',['-c',cmd]).toString()})}
const run = (action,data,apply=true,policy) => swarm({repo,action,data,apply,policy}, mock)
const receive = (pr,actor,apply=true) => {
  const policy = {...read('policy'),actor,title:prs[pr-1].title,allow_bound_head:true}
  const webhook = {...read('receive').webhook, pull_request_number:String(pr),
    delivery_id:'00000000-0000-4000-8000-00000000000'+pr}
  return run('receive',{pr,actor,webhook},apply,policy)
}
async function test() {
  const big = [{...read('dispatch')[0], prompt:'测'.repeat(3200)}]
  const before = head
  await assert.rejects(run('dispatch',big), /dispatch replay too large before write/)
  assert.equal(head,before)
  await run('dispatch', read('dispatch'), false)
  assert.equal(prs.length, 0)
  await run('dispatch', read('dispatch'))
  await assert.rejects(run('receive',read('receive'),false,read('policy')), /delivery ID/)
  const check = await receive(1,'blue',false)
  assert.equal(check.verification.mode,'bound_head')
  assert.ok(!check.payload)
  assert.equal((await receive(1,'blue')).payload[0].node, 'blue')
  assert.equal((await receive(1,'blue')).duplicate,true)
  const {id,node,summary} = read('result')
  interrupt = true
  await assert.rejects(run('publish', {id,node,summary,files:{'README.md':summary,'proof.txt':'proof'}}),
                       /test interruption/)
  const board = await run('status',null,false)
  const data = {id,node,pin:board.pin,evidence:board.rows[1].unreviewed[0]}
  assert.equal((await run('resume_result',data,false)).preview,true)
  assert.equal(prs.length,1)
  assert.equal((await run('resume_result',data)).pr,2)
  const first = await receive(2,'main')
  assert.equal(first.evidence,data.evidence)
  await run('review',{id,evidence:first.evidence,pr:2,event:first.event,
                      decision:'verify',reason:'Checked first result'})
  assert.equal((await run('inspect',{pr:2},false)).payload.blob,oidBlob)
  assert.equal(prs.length,2)
  const extra = await mock('create_tree', {base_tree_sha:commits[head].tree.sha,
    tree_elements:[{path:read('result').path,content:'second observation'}]})
  const revision = await mock('create_commit',{tree_sha:extra.sha,parent_sha:head})
  await mock('update_ref',{expected_sha:head,sha:revision.sha,force:false})
  const more = {...read('result'),commit:head,notify_reason:'Changes the decision'}
  await run('append',more)
  assert.equal(prs.length,3)
  assert.equal(prs[1].title,prs[2].title)
  const received = await receive(3,'main')
  assert.equal(received.payload.commit,more.commit)
  assert.equal(received.kind,'supplemental_milestone')
  assert.equal((await run('append',more)).status,'already_recorded')
  assert.equal(prs.length,3)
  await run('review',{id,evidence:received.evidence,pr:3,event:received.event,
                      decision:'retain',reason:'Retain new evidence'})
  await run('finish',read('finish'))
  const row = (await run('status',null,false)).rows[1]
  assert.equal(row.occupied,false)
  assert.ok(row.evidence.every(e => e.reviewed && e.callback_mode==='bound_head'))
  console.log('Connector round trip OK')
}
test().catch(e => {console.error(e); process.exitCode=1})
