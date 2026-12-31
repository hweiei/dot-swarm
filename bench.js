// Same scripted calls for either reviewed native revision, no GitHub writes.
"use strict"
const assert=require("node:assert/strict"), fs=require("node:fs")
const {fake,configure,config,dispatch,pub,event}=require("./test_native.js")
function clean(){
  const db=fake()
  for(const key of Object.keys(db.current()))delete db.current()[key]
  return db
}
function job(i,node="blue"){
  const task_id="sample-"+i
  return {...dispatch.tasks[0],task_id,node,goal:"measure query "+i,question_key:"query-"+i,
    request_id:"rq-"+i.toString(16).padStart(20,"0")}
}
const bytes=x=>Buffer.byteLength(JSON.stringify(x))
async function bench(rounds=30,engine=configure,mode="warm"){
  const db=clean(),api=engine(config)
  const cache=new Map()
  const counts={rounds,mode,calls:0,bytes:0,returned:0}
  const call=async (op,args)=>{
    const r=await db.call(op,args)
    counts.calls++; counts.bytes+=bytes([op,args])+bytes(r)
    return r
  }
  const run=async o=>{
    const instance=mode==="warm"?api:engine(config,mode==="shared"?cache:undefined)
    const result=await instance.run(o,call)
    counts.returned+=bytes(result)
    return result
  }
  for(let i=1;i<=rounds;i++){
    const t=job(i),id=t.task_id
    const sent=await run({...dispatch,confirm:id,tasks:[t]})
    assert.ok((await run(event(db,sent.pr.number,t.node,id))).applied)
    const result=await run({...pub,actor:t.node,id,confirm:id})
    const pr=result.pr.number
    const receive=await run(event(db,pr,"main",id))
    assert.ok(receive.applied)
    const evidence_key=id+":"+receive.payload.git_observations.evidence_commit
    const main={id,confirm:id,apply:true,actor:"main"}
    await run({...main,mode:"record",task_finished:false,event_id:receive.verification.delivery_id,pr,
      decision:{evidence_key,decision:"review_only",reason:"replicated",formal_state_change:false,callback_received:true}})
    await run({...main,mode:"finish",evidence_key,reason:"review complete"})
    if(mode==="shared"){
      const inbox=await run({mode:"inbox"})
      assert.equal(inbox.total,i)
      assert.deepEqual(inbox.active,[])
      assert.deepEqual(inbox.problems,[])
      continue
    }
    const board=await run({mode:"status"})
    assert.equal(board.problems.length,0)
    assert.equal(board.rows.length,i)
    assert.ok(board.rows.every(row=>row.callback&&!row.occupied&&!row.unreviewed.length))
    assert.equal(db.prs.length,2*i)
  }
  if(mode==="shared"){
    const board=await engine(config,cache).run({mode:"status"},db.call)
    assert.ok(board.rows.length===rounds&&board.rows.every(r=>r.callback&&!r.occupied&&!r.unreviewed.length))
  }
  return {...counts,prs:db.prs.length}
}
module.exports={job,clean,bench}
if(require.main===module){
  const [n,source,mode]=process.argv.slice(2)
  const engine=source&&source!=="current"?require("node:vm").runInThisContext(fs.readFileSync(source,"utf8")):configure
  const rounds=Number(n||30)
  assert.ok(Number.isSafeInteger(rounds)&&rounds>0)
  bench(rounds,engine,mode).then(console.log).catch(e=>{console.error(e);process.exitCode=1})
}
