// Isolated regression scenarios. No credentials, external events or network.
"use strict"
const assert=require("node:assert/strict")
const {configure,config,dispatch,pub,event}=require("./test_native.js")
const {job,clean}=require("./bench.js")
const {transport}=require("./gh.js")
const chat={...config,aliases:{blue:"blue",amber:"amber"}}
delete chat.baseline
const send=(...tasks)=>({...dispatch,confirm:tasks[0].task_id,tasks})
const report=t=>({...pub,id:t.task_id,actor:t.node,confirm:t.task_id})
const end=t=>({mode:"cancel",id:t.task_id,confirm:t.task_id,actor:"main",apply:true,reason:"assignment withdrawn"})
const live=(db,config=chat)=>{
  const api=configure(config)
  return o=>api.run(o,db.call)
}
function ongoing(db,n,t,actor=t.node){
  const input=event(db,n,actor,t.task_id)
  delete input.id
  delete input.policy.title
  delete input.policy.task_id
  Object.assign(input.policy,{scope:"workspace",node:t.node})
  return input
}
async function reconnect(){
  const db=clean(),go=live(db),a=job(1),b=job(2)
  assert.equal((await go({mode:"inbox"})).total,0)
  assert.equal((await go({...send(a),apply:false})).queue.tasks[0].parent_commit,db.tip)
  await go(send(a))
  const first=ongoing(db,40,a)
  const wrong={...first,policy:{...first.policy,sender:"someone-else"}}
  await assert.rejects(go(wrong))
  assert.equal((await go({...first,apply:false})).verification.task_id,a.task_id)
  assert.ok((await go(first)).applied)
  await assert.rejects(go({...end(a),actor:"blue"}))
  await assert.rejects(go(send(b)),/occupied/)
  assert.equal((await go(end(a))).status,"cancelled")
  assert.equal((await go(end(a))).status,"already_cancelled")
  assert.ok((await go(first)).duplicate)
  await assert.rejects(go(report(a)),/closed/)
  const replacement={...b,relation:"replacement",related_task:a.task_id}
  await go(send(replacement))
  const incoming=ongoing(db,41,b)
  assert.deepEqual(first.policy,incoming.policy)
  assert.ok((await live(db)(incoming)).applied)
  assert.ok((await go(incoming)).duplicate)
  await go(report(b))
  await assert.rejects(go(end(b)))
  await go({...report(b),mode:"append",label:"stage",finding:"new",notify_reason:"changes priority"})
  for(const n of [43,42]){
    const msg=ongoing(db,n,b,"main")
    assert.ok((await go(msg)).applied)
    assert.ok((await go(msg)).duplicate)
  }
  const board=await live(db)({mode:"inbox"})
  assert.equal(board.active.length,1)
  assert.equal(board.active[0].unreviewed.length,2)
  const c=job(3,"amber")
  await go(send(c));await go(end(c))
  await assert.rejects(go(ongoing(db,44,c)),/stale/)
}
async function interruption(){
  for(const fault of ["before_branch","after_branch"]){
    const db=clean(),go=live(db),t=job(4)
    db.fault=fault
    assert.equal((await go(send(t))).status,"send_uncertain")
    assert.equal(db.prs.length,0)
    db.advance({"notes.md":"other writer"})
    db.fault=null
    const retry={...dispatch,mode:"reconcile",kind:"dispatch",confirm:t.task_id,id:t.task_id}
    assert.equal((await go({...retry,apply:false})).status,"resume_prepared")
    assert.equal((await go(retry)).status,"pr_verified")
    assert.equal((await go(retry)).status,"already_recorded")
    assert.equal(db.prs.length,1)
    db.fault=fault
    assert.equal((await go(report(t))).status,"send_uncertain")
    db.advance({"notes.md":"independent change"});db.fault=null
    const resume={...retry,actor:t.node,kind:"result"}
    assert.equal((await live(db)(resume)).status,"pr_verified")
    assert.equal(db.prs.length,2)
    db.fault=fault
    const extra={...report(t),mode:"append",label:"new",finding:"evidence",notify_reason:"new proof"}
    const info=await go(extra)
    assert.equal(info.status,"send_uncertain")
    db.fault=null
    await go({...report(t),mode:"append",label:"quiet",finding:"later"})
    const note={...resume,mode:"notify_supplement",reason:extra.notify_reason,evidence_commit:info.evidence_key.split(":")[1]}
    assert.equal((await go(note)).status,"pr_verified")
    assert.equal(db.prs.length,3)
  }
  // Another writer commits after the receipt but before the notification.
  const db=clean(),t=job(5),go=live(db)
  await go(send(t)); db.refs=0; db.fault="lost_receipt"
  await assert.rejects(go(report(t)),/receipt ack lost/)
  db.fault=null
  await go(send(job(6,"amber")))
  const retry={...report(t),mode:"reconcile",kind:"result"}
  assert.equal((await live(db)(retry)).status,"pr_verified")
  assert.equal(db.prs.length,3)
}
async function race(){
  const db=clean(),go=live(db),a=job(7),b=job(8,"amber")
  await go(send(a,b))
  const concurrent=async items=>{
    const rs=await Promise.allSettled(items.map(go))
    for(const [i,r] of rs.entries()){
      if(r.status==="rejected"){
        assert.match(r.reason.message,/advanced|confirmed/)
        await go(items[i])
      }
    }
  }
  await concurrent([ongoing(db,40,a),ongoing(db,40,b)])
  await concurrent([report(a),report(b)])
  assert.equal(db.prs.length,3)
  const board=await live(db)({})
  assert.ok(board.rows.every(t=>t.task_delivery&&t.result_pr&&t.occupied))
  await concurrent(board.rows.map(row=>ongoing(db,row.result_pr,row.node===a.node?a:b,"main")))
  assert.ok((await go({})).rows.every(t=>t.callback))
}
async function baseline(){
  const db=clean(),t=job(9),b=job(10,"amber")
  await live(db,config)(send(t,b))
  const go=live(db,{...config,baseline:{commit:db.tip}})
  await assert.rejects(go(report(t)),/stale/)
  await go({...report(t),result:{...pub.result,result_status:"blocked",claim_kind:"blocked",task_finished:true}})
  assert.equal((await go({mode:"task",id:t.task_id})).record.current_parent,false)
  assert.equal((await go(end(b))).status,"cancelled")
}
async function migration(){
  const db=clean(),go=live(db)
  const key=".swarm/ledger.json",old={version:1,notices:{old:{ids:["former"],pr:1}},events:{old:"synthetic"},
    tasks:{former:{brief:{id:"former",node:"blue",question:"cache"},finished:false,
      evidence:[{id:"former",node:"blue",path:"results/blue/example.md",commit:"a".repeat(40)}],
      reviews:[{id:"former",reason:"trace",decision:"retain",evidence:"b".repeat(64)}]}}}
  const setup=()=>db.advance({[key]:JSON.stringify(old)})
  setup()
  const migrate=async()=>{
    const p=await go({mode:"migrate"})
    return go({mode:"migrate",apply:true,confirm:p.blob,expected_pin:p.pin,actor:"main",writers_stopped:true})
  }
  await assert.rejects(go(send(job(11))),/single-ledger/)
  await assert.rejects(migrate(),/drain/)
  old.tasks.former.finished=true;delete old.notices.old.pr;setup()
  await assert.rejects(migrate(),/drain/)
  old.notices.old.pr=1;setup()
  assert.equal(db.writes,0)
  assert.equal((await migrate()).status,"archived")
  assert.equal((await migrate()).status,"already_recorded")
  assert.equal((await go({mode:"task",id:"former"})).record.reviews.length,1)
  assert.ok((await go({mode:"legacy",id:"former"})).events.old)
  assert.equal((await go({mode:"prior",query:"cache"}))[0].decision,"retain")
  await assert.rejects(go(send({...job(12),task_id:"former"})),/duplicate/)
  await go(send(job(12)))
  assert.equal(db.current()[key],JSON.stringify(old))
  old.tasks.former.finished=false;setup()
  await assert.rejects(go(send(job(13))),/single-ledger/)
}
async function unavailable(){
  const db=clean(),api=configure(chat)
  const limited=async (op,args)=>op==="get_repo"?{...await db.call(op,args),permissions:{push:false}}:db.call(op,args)
  await assert.rejects(api.run(send(job(1)),limited),/private/)
  await assert.rejects(api.run({},async()=>{throw Error("unavailable")}),/unavailable/)
  assert.equal(db.writes,0)
  const go=live(db),t=job(14)
  await go(send(t))
  const msg=ongoing(db,40,t)
  delete msg.webhook
  await assert.rejects(go(msg),/policy/)
  assert.equal((await go({mode:"inbox"})).active[0].received,false)
  assert.equal((await go({mode:"task",id:t.task_id})).brief.task_id,t.task_id)
}
async function adapter(){
  const paths=[]
  const cli=transport(chat.repository,(path,method,input)=>{
    paths.push(path)
    if(path.endsWith("/main"))return {object:{sha:input?.sha||"start"}}
    if(path.includes("/contents/"))return {type:"file",encoding:"base64",sha:"oid",content:"YQ=="}
    throw Error("unexpected call")
  })
  const params={repository_full_name:chat.repository,branch_name:"main",force:false,expected_sha:"start",sha:"next"}
  assert.ok((await cli("update_ref",params)).success)
  assert.equal((await cli("fetch_file",{...params,path:"demo.md",ref:"end"})).content,"a")
  await assert.rejects(cli("update_ref",{...params,force:true}))
  assert.equal(paths.length,3)
}
async function examples(){
  const read=name=>require("./examples/"+name+".json")
  const db=clean(),go=live(db,read("chat"))
  assert.deepEqual((await go({mode:"probe"})).workspace,"uninitialized")
  assert.equal(db.writes,0)
  const order=read("dispatch"), t=order.tasks[0],id=t.task_id
  const sendTask=await go(send(t))
  assert.equal((await go({mode:"probe"})).workspace,"native")
  const incoming={...read("receive"),mode:"receive",pr:sendTask.pr.number,policy:{...read("policy"),sender:"lead"}}
  const authentic=event(db,incoming.pr,t.node,id)
  incoming.webhook={...authentic.webhook,head:db.prs[0].head_sha}
  const check=await go(incoming)
  assert.equal(check.verification.mode,"event_head")
  assert.deepEqual((await go({...incoming,apply:true,confirm:id})).payload.prompt,t.prompt)
  const saved=await go({...report(t),...read("result")})
  const result=ongoing(db,saved.pr.number,t,"main")
  result.policy={...read("workspace-policy"),sender:"lead",allow_bound_head:true}
  const got=await go(result)
  const evidence_key=id+":"+got.payload.git_observations.evidence_commit
  const main={apply:true,actor:"main",confirm:id}
  const rev=read("review")
  await go({...rev,...main,mode:"record",decision:{...rev.decision,evidence_key},pr:saved.pr.number,event_id:got.verification.delivery_id})
  await go({...read("finish"),...main,mode:"finish",evidence_key})
  assert.deepEqual((await go({mode:"inbox"})).active,[])
  assert.equal(db.prs.length,2)
}
;(async()=>{
  for(const test of [examples,reconnect,interruption,race,baseline,migration,unavailable,adapter]){
    await test(); console.log("OK",test.name)
  }
})().catch(e=>{console.error(e);process.exitCode=1})
