"use strict"
// In-memory Git objects and PRs. No external API, filesystem writes or solver.
const assert=require("node:assert/strict"),{createHash}=require("node:crypto")
const configure=require("node:vm").runInThisContext(require("node:fs").readFileSync(__dirname+"/swarm.js","utf8"))
const repo="team/lab",base="main"
const D="independent-research/dotmail-coordinator/",M="independent-research/main-swarm/"
const h=s=>createHash("sha1").update(s).digest("hex"),blob=s=>h("blob "+Buffer.byteLength(s)+"\0"+s)
const id="trial-index", next="trial-check", qpath=D+"queue-v2.json"
const src="a".repeat(64),zip="b".repeat(64)
const config={repository:repo,repository_id:123456,base,aliases:{"amber":"a1","blue":"b2","green":"green"},
  baseline:{source_sha256:src,zip_sha256:zip}}
const {run,control}=configure(config)
const task={node:"amber",task_id:id,alias:"a1",goal:"historical test",acceptance:["trace"],
  result_path:"independent-research/swarm-amber/"+id+"-result.json",notify_title:"RESULT:a1 | "+id,
  deadline:"2099-01-01T23:30:00Z",parent_source_sha256:src,parent_zip_sha256:zip}
const q=JSON.stringify({tasks:[task]})
const model={...task,due:task.deadline,state:"issued",parent:{source_sha256:src,zip_sha256:zip}}
function fake(){
  const initial={"STATE.json":JSON.stringify({official:"test",baseline_zip:zip}),
    [D+"queue-v1.json"]:JSON.stringify({formal_parent:{zip_sha256:zip},tasks:[]}),
    [M+"callback-acceptance-v3.json"]:JSON.stringify({callbacks:[]}),
    [M+"dispatch-sample.json"]:JSON.stringify({version:"dot-main-dispatch-receipt/v1",pr:{number:32,head_sha:h("pr32"),title:"SWARM:a1 | test"},
      baseline:{zip_sha256:zip,source_sha256:src},queue:{commit:h("batch"),blob_sha:blob(q),path:qpath},task_records:[model]}),
    [qpath]:q}
  const db={tip:h("base"),fault:null,prs:[],branches:{},writes:0,refs:0,visibility:"private"}
  const objects={[db.tip]:initial}, parents={}
  db.advance=(edits={})=>{
    const old=db.tip
    db.tip=h("external"+old)
    objects[db.tip]={...objects[old],...edits}
    parents[db.tip]=old
  }
  db.current=()=>objects[db.tip]
  db.at=sha=>objects[sha];db.pr_files={}
  db.call=async(op,a)=>{
    if(op==="get_repo")return {repository_full_name:repo,visibility:db.visibility,id:123456,permissions:{push:true}}
    if(op==="fetch"){
      const suffix=a.url.split("/lab/")[1]
      if(suffix.startsWith("git/matching-refs/heads/")){
        const branch=suffix.slice("git/matching-refs/heads/".length)
        return {content:JSON.stringify(db.branches[branch]?[{ref:"refs/heads/"+branch,object:{sha:db.branches[branch]}}]:[])}
      }
      if(suffix.startsWith("pulls?"))return {content:JSON.stringify(db.prs.filter(x=>decodeURIComponent(suffix).endsWith(":"+x.head)))}
      if(suffix.startsWith("pulls/")){
        const pr=db.prs.find(x=>x.number===Number(suffix.split("/")[1]))
        const r={id:123456,full_name:repo}
        const file=Object.keys(objects[pr.head_sha]).find(p=>p.endsWith("-pointer.json"))
        const data=suffix.endsWith("/files")?[{filename:file,status:"added"}]:
          {...pr,user:{type:"User",login:"lead"},base:{ref:base,repo:r},head:{ref:pr.head,sha:pr.head_sha,repo:r}}
        return {content:JSON.stringify(data)}
      }
      if(suffix.startsWith("commits?"))return {content:JSON.stringify([{sha:db.tip}])}
      if(suffix.startsWith("git/commits/")){
        const sha=suffix.split("/")[2]
        return {content:JSON.stringify({sha,tree:{sha},parents:[{sha:parents[sha]}]})}
      }
      const tree=Object.entries(objects[suffix.split("/")[2].split("?")[0]]).map(([path,b])=>({path,type:"blob",mode:"100644",sha:blob(b),size:b.length}))
      return {content:JSON.stringify({truncated:db.fault==="truncated",tree})}
    }
    if(op==="fetch_file"){
      const content=objects[a.ref][a.path]
      return {sha:blob(content),content:db.fault==="corrupt"&&a.ref!==db.tip?"bad":content}
    }
    if(op==="search_prs")return {issues:db.fault==="hidden"?[]:db.prs}
    if(op==="list_pr_changed_filenames"){
      const pr=db.prs.find(x=>x.number===a.pr_number)
      return {filenames:db.pr_files[pr.number]??Object.keys(objects[pr.head_sha]).filter(x=>x.endsWith("-pointer.json"))}
    }
    if(op==="compare_commits")return {status:"ahead",behind_by:0,merge_base_commit:{sha:db.fault==="ancestry"?h("other"):a.base}}
    if(op==="get_pr_info")return db.prs.find(x=>x.number===a.pr_number)
    db.writes++
    if(op==="create_tree"){
      const sha=h("tree"+db.writes)
      const tree=objects[sha]={...objects[a.base_tree_sha]}
      for(const f of a.tree_elements){
        assert.ok(f.path.startsWith("independent-research/"))
        assert.equal(f.mode,"100644")
        tree[f.path]=f.content
      }
      return {sha}
    }
    if(op==="create_commit"){const sha=h("commit"+db.writes);objects[sha]=objects[a.tree_sha];parents[sha]=a.parent_sha;return {sha}}
    if(op==="update_ref"){
      assert.equal(a.force,false);assert.equal(a.branch_name,base)
      if(db.fault==="race"||db.tip!==a.expected_sha)return {success:false}
      db.tip=a.sha;db.refs++
      if(db.fault==="lost_receipt"&&db.refs===2)throw Error("receipt ack lost")
      return {success:true}
    }
    if(op==="create_branch"){
      if(db.fault==="before_branch")throw Error("interrupted")
      assert.ok(!db.branches[a.branch_name]);db.branches[a.branch_name]=a.sha
      if(db.fault==="after_branch")throw Error("lost branch reply")
      return {}
    }
    if(op==="create_pull_request"){
      const number=40+db.prs.length,head_sha=db.branches[a.head]
      assert.ok(head_sha)
      db.prs.push({...a,head_sha,number,issue_number:number,state:"open",merged:false,changed_files:1,head_repo_id:123456,head_repo_full_name:repo})
      if(db.onCreate)await db.onCreate(number)
      if(db.fault==="lost")throw Error("reply lost")
      return {number}
    }
    throw Error(op)
  }
  return db
}
const pub={mode:"publish",id,actor:"amber",confirm:id,apply:true,files:{"README.md":"example","test.py":"pass"},
 result:{result_status:"complete",task_finished:false,claim_kind:"prototype",measured_summary:"proof",runtime_legal_status:"offline",limitations:"scope",recommendation:"verify",reproduce:"python3 test.py"}}
const dispatch={mode:"dispatch",actor:"coordinator",confirm:next,apply:true,tasks:[{task_id:next,node:"blue",
 goal:"different",prompt:"test",deadline:"2099-01-01T23:45:00Z",budget:"one",question_key:"sample-key",
 request_id:"rq-"+"2".repeat(20),acceptance:["proof"],decision_boundary:"gain",scope:"authorized-inputs-only",relation:"independent"}]}
function event(db,number,actor="main",task_id=id){
  const pr=db.prs.find(x=>x.number===number)
  const policy={repository:repo,repository_id:123456,base,sender:"lead",actor,task_id,title:pr.title,allow_bound_head:true}
  const webhook={event_type:"pull_request",action:"opened",actor_is_bot:false,merged:false,
    actor_login:"lead",author_login:"lead",repository:repo,repository_id:123456,
    delivery_id:"11111111-2222-3333-4444-"+String(number).padStart(12,"0"),pull_request_number:number}
  return {mode:"receive",id:task_id,actor,confirm:task_id,pr:number,policy,webhook,apply:true}
}
function intake(row,inspection){
  const code="import json,sys; from intake import review_gate; print(json.dumps(review_gate(*json.load(sys.stdin))))"
  return JSON.parse(require("node:child_process").execFileSync("python3",["-B","-c",code],
    {cwd:__dirname,input:JSON.stringify([row,inspection]),encoding:"utf8"}))
}
async function tests(){
  assert.ok(!control("independent-research/swarm-amber/trial-index/raw.json"))
  // A native event may reach a worker before create_pull_request returns.
  const fresh=fake()
  for(const k of Object.keys(fresh.current()))delete fresh.current()[k]
  const invokeFresh=o=>run(o,fresh.call)
  assert.deepEqual((await invokeFresh()).rows,[])
  const batch={...dispatch,tasks:[dispatch.tasks[0],{...dispatch.tasks[0],node:"green",task_id:"trial-other",
    goal:"verify indices",question_key:"check-index",request_id:"rq-"+"3".repeat(20)}]}
  fresh.onCreate=async number=>{
    const early=await invokeFresh(event(fresh,number,"blue",next))
    assert.equal(early.payload.task_id,next)
    assert.equal(early.payload.node,"blue")
    assert.equal((await invokeFresh(event(fresh,number,"green","trial-other"))).payload.task_id,"trial-other")
  }
  assert.equal((await invokeFresh(batch)).status,"pr_verified")
  assert.equal(fresh.prs.length,1)
  assert.ok((await invokeFresh()).rows.every(x=>x.occupied&&x.task_delivery&&x.pr===40))
  fresh.onCreate=null
  // Local inspection uses committed files only, independent of the tool checkout.
  const fs=require("node:fs"),path=require("node:path"),cp=require("node:child_process")
  const tmp=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"swarm-check-"))
  try{
    const git=(...args)=>cp.execFileSync("git",args,{cwd:tmp})
    git("init","-q")
    for(const [file,body] of Object.entries(fresh.current())){
      const target=path.join(tmp,file)
      fs.mkdirSync(path.dirname(target),{recursive:true})
      fs.writeFileSync(target,body)
    }
    git("add","independent-research")
    git("-c","user.name=test","-c","user.email=test@example.invalid","commit","-qm","fixture")
    fs.writeFileSync(path.join(tmp,"config.json"),JSON.stringify(config))
    const local=(...args)=>cp.execFileSync(process.execPath,[path.join(__dirname,"native_cli.js"),"config.json",...args],
      {cwd:tmp,encoding:"utf8"})
    assert.equal(JSON.parse(local("status","--json")).rows.length,2)
    assert.equal(JSON.parse(local("task",next)).brief.node,"blue")
    assert.deepEqual(JSON.parse(local("prior","index")),[])
    const cache=path.join(tmp,".swarm-cache")
    fs.mkdirSync(cache)
    fs.writeFileSync(path.join(cache,"swarm.json"),JSON.stringify(await invokeFresh()))
    assert.equal(JSON.parse(local("status","--cached","--json")).source,"cached snapshot")
  }finally{fs.rmSync(tmp,{recursive:true,force:true})}
  fresh.advance({".swarm/ledger.json":"{}"})
  await assert.rejects(invokeFresh(),/existing single-ledger/)
  const v=fake(),act=o=>run(o,v.call)
  assert.equal((await act()).rows[0].state,"issued")
  assert.equal((await act({...pub,apply:false})).writes,0)
  assert.equal((await act({...dispatch,apply:false})).writes,0)
  for(const bad of [
    {actor:"green"},{confirm:next},{files:{"../README.md":"x"}},
    {files:{"README.md":"x","sealed/x.md":"bad"}},{files:{"README.md":"x","Solution.cpp":"x"}},
    {files:{"README.md":"ghp_"+"x".repeat(40)}},{result:{...pub.result,claim_kind:"online_ipc"}}]){
    await assert.rejects(act({...pub,...bad}))
  }
  await assert.rejects(act({...dispatch,tasks:[{...dispatch.tasks[0],node:"amber"}]}),/occupied/)
  v.visibility="public";await assert.rejects(act(),/private/);v.visibility="private"
  v.fault="truncated";await assert.rejects(act(),/incomplete/);v.fault=null
  assert.equal(v.writes,0)
  assert.equal((await act(dispatch)).status,"pr_verified")
  assert.equal((await act()).rows.find(r=>r.task_id===next).pr,40)
  await assert.rejects(act(dispatch),/duplicate/)
  const taskEvent=event(v,40,"blue",next)
  const preview=await act({...taskEvent,apply:false})
  assert.equal(preview.verification.mode,"bound_head")
  assert.ok(!preview.payload)
  await assert.rejects(act({...taskEvent,policy:{...taskEvent.policy,allow_bound_head:false}}))
  for(const patch of [{head:null},{head_sha:h("bad")},{author_login:"untrusted"},{actor_is_bot:true},{action:"closed"}])
    await assert.rejects(act({...taskEvent,webhook:{...taskEvent.webhook,...patch}}))
  taskEvent.webhook.head=v.prs[0].head_sha
  assert.equal((await act(taskEvent)).payload.task_id,next)
  assert.ok((await act(taskEvent)).duplicate)
  assert.equal((await act(pub)).status,"pr_verified")
  const observed=(await act()).rows.find(t=>t.task_id===id)
  assert.equal(observed.state,"in_progress");assert.equal(observed.callback,false)
  await assert.rejects(act(pub),/already/)
  const supplement={...pub,mode:"append",finding:"new result",label:"cert1"}
  assert.equal((await act(supplement)).status,"appended")
  assert.equal((await act(supplement)).status,"already_recorded")
  assert.equal((await act()).rows.find(t=>t.task_id===id).unreviewed.length,2)
  assert.equal(v.prs.length,2)
  const check=await act({mode:"inspect",id})
  assert.equal(check.receipt_updated,true)
  assert.equal(check.supplements.length,1)
  v.fault="ancestry"
  await assert.rejects(act({mode:"inspect",id}),/ancestry/)
  v.fault=null
  const recorded={mode:"record",apply:true,actor:"main",id,confirm:id,task_finished:false,event_id:event(v,41).webhook.delivery_id,pr:41,
    decision:{evidence_key:observed.evidence_key,decision:"review_only",reason:"index optimum 432123",formal_state_change:false,callback_received:true}}
  await assert.rejects(act(recorded),/registered/)
  assert.ok((await act(event(v,41))).applied)
  assert.equal(intake((await act()).rows.find(x=>x.task_id===id),await act({mode:"inspect",id})).callback_received,true)
  assert.equal((await act(recorded)).status,"recorded")
  assert.equal((await act(recorded)).status,"already_recorded")
  assert.equal((await act({mode:"prior",query:"432,123"}))[0].key,observed.evidence_key)
  const row=(await act()).rows.find(t=>t.task_id===id)
  assert.ok(row.occupied&&row.callback&&row.unreviewed.length===1)
  await act({...recorded,task_finished:false,decision:{...recorded.decision,callback_received:false,evidence_key:row.unreviewed[0]}})
  const close={mode:"finish",id,actor:"main",confirm:id,apply:true,reason:"verified done",evidence_key:observed.evidence_key}
  assert.equal((await act(close)).status,"closed")
  assert.equal((await act(close)).status,"already_closed")
  assert.equal((await act()).rows.find(t=>t.task_id===id).occupied,false)
  for(const [o,kind,actor,task_id] of [[pub,"result","amber",id],[dispatch,"dispatch","coordinator",next]]){
    for(const fault of ["lost","lost_receipt","corrupt","race"]){
      const db=fake(), invoke=x=>run(x,db.call)
      db.fault=fault
      if(fault==="corrupt"||fault==="race"){
        await assert.rejects(invoke(o));assert.equal(db.refs,0);assert.equal(db.prs.length,0);continue
      }
      if(fault==="lost_receipt"&&kind==="dispatch")continue
      if(fault==="lost_receipt")await assert.rejects(invoke(o),/receipt ack lost/)
      else assert.equal((await invoke(o)).status,"send_uncertain")
      const recover={mode:"reconcile",id:task_id,kind,actor,confirm:task_id,apply:true}
      if(fault==="lost"){
        db.fault="hidden";assert.equal((await invoke(recover)).status,"send_uncertain")
      }
      db.fault=null
      assert.equal((await invoke(recover)).status,"pr_verified")
      assert.equal((await invoke(recover)).status,"already_recorded")
      assert.equal(db.prs.length,1)
    }
  }
  // Independent proof milestones must wake on the same native title, without
  // conflating the first result, ordinary append, or another evidence commit.
  const follow=fake(), go=o=>run(o,follow.call)
  await go(pub)
  const primary=(await go()).rows[0].evidence_key
  const plain={...pub,mode:"append",finding:"separate decisive proof",label:"stage2"}
  const appended=await go(plain), ec=appended.evidence_commit
  assert.equal(follow.prs.length,1)
  const notice={mode:"notify_supplement",id,actor:"amber",confirm:id,apply:true,evidence_commit:ec,reason:"Changes choice of representation"}
  const writes=follow.writes
  assert.equal((await go({...notice,apply:false})).writes,0)
  await assert.rejects(go({...notice,actor:"blue"}),/actor/)
  assert.equal(follow.writes,writes)
  const sent=await go(notice)
  assert.equal(sent.status,"pr_verified");assert.equal(follow.prs.length,2)
  assert.equal(follow.prs[0].title,follow.prs[1].title)
  assert.equal((await go(notice)).status,"already_recorded")
  assert.equal(follow.prs.length,2)
  const c0=await go({mode:"inspect",id,pr:40}), c1=await go({mode:"inspect",id,pr:41})
  assert.equal(c0.supplemental_milestone,false)
  assert.equal(c1.supplemental_milestone,true)
  assert.equal(c1.git_observations.evidence_key,id+":"+ec)
  assert.equal(c1.receipt.evidence_commit,primary.split(":")[1])
  assert.equal(c1.git_observations.supplement.commit,ec)
  const st=(await go()).rows[0]
  assert.equal(st.unreviewed.length,2);assert.equal(st.result_pr,40)
  assert.equal(st.supplements[0].result_pr,41);assert.equal(st.supplements[0].callback,false)
  const review={mode:"record",apply:true,actor:"main",confirm:id,id,pr:41,event_id:event(follow,41).webhook.delivery_id,task_finished:false,
    decision:{evidence_key:id+":"+ec,decision:"review_only",reason:"review separate new proof",formal_state_change:false,callback_received:true}}
  await go(event(follow,41))
  assert.equal(intake((await go()).rows[0],await go({mode:"inspect",id,pr:41})).result_status,"milestone")
  await assert.rejects(go({...review,pr:40}),/different evidence/)
  await assert.rejects(go({...review,task_finished:true}),/not task completion/)
  assert.equal((await go(review)).status,"recorded")
  assert.equal((await go(review)).status,"already_recorded")
  const reviewed=(await go()).rows[0]
  assert.equal(reviewed.occupied,true);assert.equal(reviewed.supplements[0].callback,true)
  assert.equal(reviewed.supplements[0].notification,"callback_recorded")
  assert.equal((await go(notice)).status,"already_recorded")
  // An uncertain send is recovered by its original immutable receipt even
  // if another ordinary append has changed the canonical receipt since then.
  follow.fault="lost"
  const auto=await go({...plain,label:"stage3",finding:"strong constructive result",notify_reason:"A second mathematical mechanism now works"})
  assert.equal(auto.status,"send_uncertain")
  assert.equal(follow.prs.length,3)
  const ec2=auto.evidence_key.split(":")[1]
  follow.fault=null
  await go({...plain,label:"quiet",finding:"routine detail"})
  const resume={...notice,evidence_commit:ec2,reason:"A second mathematical mechanism now works"}
  follow.fault="hidden"
  assert.equal((await go(resume)).status,"send_uncertain")
  follow.fault=null
  assert.equal((await go({...resume,pr:42})).status,"pr_verified")
  assert.equal((await go(resume)).status,"already_recorded")
  assert.equal(follow.prs.length,3)
  assert.equal((await go({mode:"inspect",id,pr:42})).git_observations.evidence_key,id+":"+ec2)
  await assert.rejects(go({...review,pr:42,decision:{...review.decision,evidence_key:id+":"+ec2}}),/registered delivery|duplicate native event/)
  assert.equal((await go()).rows[0].occupied,true)
  const duo=fake(), run2=o=>run(o,duo.call)
  await run2(pub)
  const app2=await run2(plain)
  const slot={...notice,evidence_commit:app2.evidence_commit}
  const both=await Promise.allSettled([run2(slot),run2(slot)])
  assert.ok(both.some(x=>x.status==="fulfilled"))
  assert.equal(duo.prs.length,2)
  // A legacy compact Markdown binds the evidence path through the exact
  // archived receipt (not mutable PR body or today's receipt).
  const compact=fake(), callCompact=o=>run(o,compact.call)
  await callCompact(pub)
  const pr=compact.prs[0], entries=compact.at(pr.head_sha)
  const pointerName=Object.keys(entries).find(x=>x.endsWith("-pointer.json"))
  const ptr=JSON.parse(entries[pointerName]);delete entries[pointerName]
  const md="independent-research/swarm-amber/notifications/"+id+".md"
  const actual="# "+pr.title+"\n\nNotification only. Do not merge. Actual evidence: "+ptr.evidence_commit+
    "\n\nReceipt: "+ptr.receipt_path+" ("+ptr.receipt_commit+").\n"
  entries[md]=actual;compact.pr_files[pr.number]=[md]
  const inspected=await callCompact({mode:"inspect",id,pr:40})
  assert.equal(inspected.git_observations.evidence_commit,ptr.evidence_commit)
  assert.equal(inspected.git_observations.evidence_path,ptr.evidence_path)
  assert.equal(inspected.git_observations.receipt_blob,ptr.receipt_blob)
  entries[md]=actual.replace(ptr.evidence_commit,"f".repeat(40))
  await assert.rejects(callCompact({mode:"inspect",id,pr:40}),/evidence mismatch/)
  entries[md]=actual.replace(ptr.receipt_path,"independent-research/swarm-blue/wrong.json")
  await assert.rejects(callCompact({mode:"inspect",id,pr:40}),/invalid compact/)
  const race=fake()
  const all=await Promise.allSettled([run(pub,race.call),run(pub,race.call)])
  assert.equal(all.filter(r=>r.status==="fulfilled").length,1)
  assert.equal(race.prs.length,1)
  const bad=fake();bad.current()[qpath]+=" "
  await assert.rejects(run({},bad.call),/queue changed/)
  console.log("OK: dispatch, evidence, PR, append, review, recovery, competing publishers, checks. Mock I/O only.")
}
module.exports={fake,configure,config,dispatch,pub,event,id,next,blob}
if(require.main===module)tests().catch(e=>{console.error(e);process.exitCode=1})
