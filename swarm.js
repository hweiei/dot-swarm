/* Dot Swarm native connector. Evaluate the reviewed expression, then call
   configure(localConfig).run(options). No Python or polling required.
   Only local configuration and trusted host events convey authority. */
(function configure(config,localCache){
"use strict"
const {repository:REPO,repository_id,base:BASE,aliases,baseline={},legacy_roots={}}=config
const RID=String(repository_id)
const I="independent-research/", C=I+"dotmail-coordinator/", M=I+"main-swarm/"
const alias=Object.assign(Object.create(null),aliases),nodes=Object.keys(alias)
const idRe=/^[a-zA-Z0-9][a-zA-Z0-9-]{0,39}$/, sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x)
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x)
const need=(x,m)=>{if(!x)throw Error(m)}
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
const str=x=>typeof x==="string"&&x.trim().length>0
const json=x=>JSON.stringify(x,null,2)+"\n"
need(/^[\w.-]+\/[\w.-]+$/.test(REPO)&&!REPO.includes("..")&&Number.isSafeInteger(repository_id)&&repository_id>0&&
  /^[\w.-]+(?:\/[\w.-]+)*$/.test(BASE)&&!BASE.includes(".."),"invalid local repository binding")
need(nodes.length&&nodes.every(n=>[n,alias[n]].every(a=>typeof a==="string"&&/^[a-z0-9][a-z0-9-]{0,38}$/.test(a)&&
  !["main","coordinator"].includes(a))&&nodes.every(m=>m===n||![m,alias[m]].includes(alias[n]))),"ambiguous routes")
// Ordinary work binds to the dispatch snapshot. Projects can pin a Git revision
// or require an exact source/archive pair. Never invent a digest for a chat.
const validParent=b=>!!b&&(has(b,"commit")?
  sha(b.commit)&&!b.source_sha256&&!b.zip_sha256:hash(b.source_sha256)&&hash(b.zip_sha256))
const auto=Object.keys(baseline).length===0
need(auto||validParent(baseline),"verify baseline source and archive or commit")
const sameParent=(a,b)=>validParent(a)&&validParent(b)&&a.commit===b.commit&&
  a.source_sha256===b.source_sha256&&a.zip_sha256===b.zip_sha256
const current=b=>auto?sha(b.commit):sameParent(b,baseline)
const parentOf=x=>x.parent_commit?{commit:x.parent_commit}:
  {source_sha256:x.parent_source_sha256,zip_sha256:x.parent_zip_sha256}
const ledger=".swarm/ledger.json",archive=C+"legacy.json"
const cacheByHost=new WeakMap()

const roots=t=>[I+"swarm-"+t.node+"/"+t.task_id+"/",
  ...(legacy_roots[t.node]||[]).map(p=>{
    need(safe(p.replace("{id}",t.task_id))&&p.endsWith("{id}")&&p.startsWith(I),"invalid legacy prefix")
    return p.replace("{id}",t.task_id)+"/"
  })]
const receipt=(t,n=t.node)=>I+"swarm-"+n+"/"+t.task_id+"-result.json"
const notify=t=>"RESULT:"+alias[t.node]+" | "+t.task_id
const resultHits=(v,t,commit)=>v.prs.filter(p=>p.title===notify(t)&&String(p.body||"").split(/\r?\n/).some(l=>/^\s*(?:[-*]\s*)?Evidence commit\b/i.test(l)&&l.includes(commit)))
const suppOutbox=(t,commit)=>I+"swarm-"+t.node+"/outbox/supplement-"+t.task_id+"-"+commit
const dTitle=ts=>ts.map(t=>"SWARM:"+alias[t.node]).join(" ")+" | "+ts.map(t=>t.task_id).join(" ")
const safe=p=>typeof p==="string"&&p.split("/").every(x=>/^[a-zA-Z0-9_][\w.-]*$/.test(x)&&!/(?:^|[._-])(sealed|private|credentials)(?:[0-9._-]|$)/i.test(x))
const node=n=>nodes.find(x=>n===x||n===alias[x])
const control=p=>{
  if(p===archive||p===ledger)return true
  if(!p.startsWith(I))return false
  const path=p.slice(I.length)
  if(/^(?:main-swarm\/(?:dispatch-[\w-]+|callbacks-[\w-]+|callback-acceptance-v\d+|(?:decisions|finished|events|cancelled)\/[\w-]+)|dotmail-coordinator\/(?:queue-v[12]|batches\/[\w-]+))\.json$/.test(path))return true
  const [dir,...rest]=path.split("/")
  if(dir!=="dotmail-coordinator"&&!(dir.startsWith("swarm-")&&node(dir.slice(6))))return false
  return /^(?:outbox\/(?:dispatch|result|supplement)-[\w-]+-(?:intent|sent)|[\w-]+-result)\.json$/.test(rest.join("/"))
}
const textFile=(p,b)=>{
  need(safe(p)&&str(b)&&b.length<=300000&&!/\0|-----BEGIN [^-]*PRIVATE KEY|github_pat_|gh[pousr]_[\w]{30,}|sk-[\w-]{42,}|authorization:\s*bearer\s|https?:\/\/[^/\s:]+:[^/\s]+@|AKIA[A-Z0-9]{16}/i.test(b),"unsafe file "+p)
  if(p.endsWith(".json"))JSON.parse(b)
}
function checkTask(t){
  need(t&&idRe.test(t.task_id)&&nodes.includes(t.node)&&str(t.goal),"invalid assignment")
  need(t.alias===alias[t.node]&&t.notify_title===notify(t)&&t.result_path===receipt(t),"wrong routing "+t.task_id)
  need(validParent(t.parent),"missing baseline")
}
function normalized(x){
  const t={...x,parent:parentOf(x),
    due:x.deadline,state:"issued"}
  delete t.prompt
  return t
}
function evidenceOK(t,r){
  need(r?.task_id===t.task_id&&node(r.node)===t.node&&sha(r.evidence_commit),"receipt assignment mismatch")
  need(safe(r.evidence_path)&&roots(t).some(x=>r.evidence_path.startsWith(x)),"evidence outside task")
  if(r.baseline_commit||r.protocol==="dot-swarm-result/v2"&&t.parent.commit)
    need(r.baseline_commit===t.parent.commit,"revision mismatch")
  if(r.baseline_source_sha256)need(r.baseline_source_sha256===t.parent.source_sha256,"source mismatch")
  if(r.baseline_zip_sha256)need(r.baseline_zip_sha256===t.parent.zip_sha256,"ZIP mismatch")
  if(r.receipt_path)need([receipt(t),receipt(t,t.alias)].includes(r.receipt_path),"wrong receipt path")
}
function available(board){
  need(!board.problems.length,"inspect ledger: "+board.problems.join(", "))
}
// The old file stays in place. A seal binds its final blob. No old event or
// receipt can become a new assignment. An old writer advancing it freezes writes.
function legacyInfo(x){
  const object=v=>v&&typeof v==="object"&&!Array.isArray(v)
  need(x?.version===1&&[x.tasks,x.notices,x.events].every(object),"unknown legacy ledger")
  const active=[],unresolved=[]
  for(const [id,t] of Object.entries(x.tasks)){
    need(idRe.test(id)&&id===t?.brief?.id&&str(t.brief.node)&&Array.isArray(t.reviews)&&
      Array.isArray(t.evidence)&&typeof t.finished==="boolean","invalid legacy assignment")
    need(t.evidence.every(e=>e.id===id&&e.node===t.brief.node&&sha(e.commit)&&str(e.path))&&
      t.reviews.every(r=>r.id===id&&hash(r.evidence)&&str(r.reason)),"invalid legacy receipt")
    if(!t.finished||t.evidence.length!==new Set(t.reviews.map(r=>r.evidence)).size||
       t.reviews.length!==t.evidence.length)active.push(id)
  }
  for(const [key,n] of Object.entries(x.notices)){
    need(Array.isArray(n.ids)&&n.ids.length&&n.ids.every(id=>has(x.tasks,id)),"unbound legacy notice")
    if(!Number.isSafeInteger(n.pr)||n.pr<=0||(n.bind_head&&!sha(x.signal_heads?.[key])))unresolved.push(key)
  }
  return {count:Object.keys(x.tasks).length,active,unresolved,ready:!active.length&&!unresolved.length}
}
async function legacyRead(api,o){
  const pin=o.pin||await api.head()
  need(sha(pin),"invalid legacy snapshot")
  const blobs=await api.inventory(pin),blob=blobs[ledger]
  need(sha(blob),"no legacy file")
  const x=JSON.parse(await api.controlText(pin,ledger,blob)),info=legacyInfo(x)
  if(o.mode==="legacy"){
    need(!o.apply,"legacy is read-only")
    if(o.id){
      need(has(x.tasks,o.id),"unknown legacy task")
      const notices=Object.fromEntries(Object.entries(x.notices).filter(([,n])=>n.ids.includes(o.id)))
      const related=entries=>Object.fromEntries(Object.entries(entries||{}).filter(([k])=>has(notices,k.split("/")[0])))
      return {pin,blob,task:x.tasks[o.id],notices,events:related(x.events),proofs:related(x.event_proofs),
        heads:related(x.signal_heads)}
    }
    return {pin,blob,...info}
  }
  if(blobs[archive]){
    const saved=JSON.parse(await api.controlText(pin,archive,blobs[archive]))
    need(saved.blob===blob&&sha(saved.pin),"legacy ledger changed; inspect both histories")
    return {status:"already_recorded",...saved}
  }
  need(!Object.keys(blobs).some(k=>k.startsWith(I)),"mixed workspace: inspect separately")
  if(!o.apply)return {pin,blob,...info,writes:0}
  guard(o,"main",blob)
  need(o.expected_pin===pin&&info.ready&&o.writers_stopped===true,"drain and freeze original writers first")
  const seal={pin,blob,count:info.count}
  return {status:"archived",commit:await commit(api,pin,{[archive]:json(seal)},"Index closed legacy history"),...seal}
}
function project({pin,files,blobs,prs=[],source}){
  const problems=[], tasks=new Map(), decisions=new Map(), observed=new Set()
  const get=p=>{need(has(files,p),"missing "+p);return files[p]}
  const record=(x,pr,batch,options={})=>{
    checkTask(x)
    need(!tasks.has(x.task_id),"duplicate task "+x.task_id)
    tasks.set(x.task_id,{...x,pr,batch,...options})
  }
  const old=files[C+"queue-v1.json"]??{tasks:[]}
  const stored=files[M+"callback-acceptance-v3.json"]?.callbacks??[]
  const state={baseline_zip:baseline.zip_sha256,official:config.reference,official_score:config.score}
  const first=Object.entries(files).find(([k,v])=>k.startsWith(M+"dispatch-")&&v.baseline?.zip_sha256===old.formal_parent?.zip_sha256&&v.baseline)?.[1]??{baseline}
  if(old.tasks.length)need(first.baseline.zip_sha256===old.formal_parent.zip_sha256,"old baseline mismatch")
  for(const x of old.tasks){
    const t={task_id:x.id,node:x.node,goal:x.goal,due:x.due,alias:alias[x.node],
      parent:{zip_sha256:first.baseline.zip_sha256,source_sha256:first.baseline.source_sha256}}
    record({...t,result_path:receipt(t),notify_title:notify(t)},null,"legacy")
  }
  const ingest=(a,historical=false)=>{
    need(a.task_id&&sha(a.evidence_commit),"incomplete main record")
    const key=a.task_id+":"+a.evidence_commit
    if(a.native_event_id){
      need(!observed.has(a.native_event_id)||decisions.get(key)?.event===a.native_event_id,"conflicting event identity")
      observed.add(a.native_event_id)
    }
    if(a.decision?.evidence_key===key&&a.decision?.decision){
      const prior=decisions.get(key)
      need(!prior||prior.decision===a.decision.decision,"conflicting review "+key)
      decisions.set(key,{event:a.native_event_id,decision:a.decision.decision,callback:a.decision.callback_received===true,case:a.case,reference:a.reference,
        released:historical||a.task_finished===true,reason:a.decision.reason,pr:a.pr})
    }
  }
  stored.forEach(a=>ingest(a,true))
  const sent=new Set()
  for(const [p,d] of Object.entries(files)){
    if(p.startsWith(M+"dispatch-")){
      need(d.version==="dot-main-dispatch-receipt/v1"&&sha(d.queue?.commit)&&sha(d.pr?.head_sha)&&
        Number.isInteger(d.pr.number)&&d.pr.number>0&&sha(d.queue.blob_sha),"bad dispatch "+p)
      const q=get(d.queue.path)
      need(blobs[d.queue.path]===d.queue.blob_sha,"queue changed "+d.queue.path)
      need(q.tasks.length===d.task_records.length&&q.tasks.length>0,"incomplete dispatch")
      const title=d.pr.title.split(" | ")[0].split(" ")
      need(title.length===q.tasks.length&&new Set(title).size===q.tasks.length,"ambiguous dispatch title")
      for(const t of d.task_records){
        const x=q.tasks.find(y=>y.task_id===t.task_id)
        need(x&&x.node===t.node&&x.goal===t.goal&&x.deadline===t.due&&sameParent(parentOf(x),t.parent)&&x.notify_title===t.notify_title&&x.result_path===t.result_path
          &&x.alias===t.alias&&x.question_key===t.question_key&&x.request_id===t.request_id&&
          title.includes("SWARM:"+t.alias),"dispatch drift "+t.task_id)
        record(t,d.pr.number,d.queue.path,{queue_commit:d.queue.commit})
      }
      sent.add(d.queue.path)
    }else if(p.startsWith(M+"callbacks-")){
      need(d.version==="dot-main-callback-review/v1"&&Array.isArray(d.actual_callbacks),"unexpected callback log "+p)
      for(const a of d.actual_callbacks){
        need(a.checks?.native_event_root_observed&&a.checks?.ancestry&&a.checks?.assigned&&a.native_event_id&&
          a.gate?.evidence_key===a.decision?.evidence_key,"missing main review checks")
        const info=d.scientific_metadata?.[a.task_id]
        ingest({...a,case:info?.case,reference:info?.older_reference})
      }
    }else if(p.startsWith(M+"decisions/"))ingest(d)
    else if(p.startsWith(M+"callback-acceptance-v")&&p!==M+"callback-acceptance-v3.json"){
      for(const a of d.callbacks||[])ingest(a)
    }
  }
  for(const [p,q] of Object.entries(files))if(p.startsWith(C+"batches/")&&!sent.has(p)){
    for(const x of q.tasks)record(normalized(x),null,p,{pending:true})
  }
  const rows=[]
  for(const t of tasks.values()){
    const paths=[...new Set([receipt(t),receipt(t,t.alias)])].filter(p=>has(files,p))
    const evidence=roots(t).map(r=>r+"README.md").find(p=>has(blobs,p))
    const row={...t,state:t.pending?"send_pending":"issued",result:null,notification:"unobserved",
      reports:!!evidence,evidence_path:evidence||null,callback:false,decision:null,occupied:true,executor:null}
    row.current_parent=current(t.parent)
    try{
      need(paths.length<=1,"conflicting receipts")
      if(paths.length){
        const r=files[paths[0]]
        evidenceOK(t,r)
        need(sha(blobs[r.evidence_path]),"missing evidence file")
        const key=t.task_id+":"+r.evidence_commit, d=decisions.get(key)
        const hits=resultHits({prs},t,r.evidence_commit)
        const ongoing=r.task_finished===false||r.continues===true||!!r.milestone||/RESEARCH_CONTINUES/i.test(r.status||"")
        const extra=(r.additional_evidence||[]).map(a=>{
          need(sha(a.commit)&&safe(a.path)&&roots(t).some(x=>a.path.startsWith(x))&&has(blobs,a.path)&&str(a.finding),"bad supplement")
          const evidence_key=t.task_id+":"+a.commit, sd=decisions.get(evidence_key)
          const shits=resultHits({prs},t,a.commit)
          const signed=files[suppOutbox(t,a.commit)+"-sent.json"]
          const intent=files[suppOutbox(t,a.commit)+"-intent.json"]
          if(signed)need(signed.evidence_key===evidence_key,"supplement binding changed")
          if(shits.length>1)problems.push(evidence_key+" has duplicate notifications")
          return {...a,evidence_key,reviewed:decisions.has(evidence_key),callback:!!sd?.callback,
            notification:sd?.callback?"callback_recorded":shits.length>1?"check_duplicates":shits.length?"pr_seen":signed?"pr_verified":intent?"send_uncertain":"unnotified",
            result_pr:sd?.pr??shits[0]?.issue_number??signed?.pr?.number??null}
        })
        need(new Set([key,...extra.map(a=>a.evidence_key)]).size===extra.length+1,"duplicate supplement")
        const done=[key,...extra.map(a=>a.evidence_key)].some(k=>decisions.get(k)?.released)
        const outbox=I+"swarm-"+t.node+"/outbox/result-"+t.task_id
        const signed=files[outbox+"-sent.json"]
        if(signed)need(signed.evidence_key===key,"result binding changed")
        Object.assign(row,{result:r.result_status||r.status,receipt_path:paths[0],evidence_key:key,
          supplements:extra,unreviewed:[key,...extra.map(a=>a.evidence_key)].filter(k=>!decisions.has(k)),
          evidence_path:r.evidence_path,executor:r.executor??r.source_main??r.model_self_report??null,
          notification:d?.callback?"callback_recorded":hits.length>1?"check_duplicates":hits.length?"pr_seen":signed?"pr_verified":files[outbox+"-intent.json"]?"send_uncertain":"receipt_only",
          result_pr:d?.pr??hits[0]?.issue_number??signed?.pr?.number??null,callback:!!d?.callback,decision:d?.decision??null,
          reason:d?.reason??null,claim:r.claim_kind??null,origin:r.origin??null,
          state:done?"completed":ongoing?"in_progress":d?"reviewed_busy":"received",
          occupied:!done})
        if(hits.length>1)problems.push(t.task_id+" has duplicate PRs")
      }else if(evidence)row.state="evidence_seen"
    }catch(e){row.state="inspect";problems.push(t.task_id+" "+e.message)}
    if(t.pending){
      const id=files[t.batch].tasks[0].task_id
      row.reconcile_id=id
      if(files[C+"outbox/dispatch-"+id+"-intent.json"])row.state="send_uncertain"
    }
    const close=files[M+"finished/"+t.task_id+".json"]
    if(close){
      need(close.task_id===t.task_id&&close.node===t.node&&close.evidence_key===row.evidence_key&&
        str(close.reason)&&row.unreviewed?.length===0,"conflicting close for "+t.task_id)
      row.state="completed";row.occupied=false;row.close_reason=close.reason
    }
    const cancel=files[M+"cancelled/"+t.task_id+".json"]
    if(cancel){
      need(!paths.length&&!close&&cancel.node===t.node&&cancel.task_id===t.task_id&&
        cancel.batch_blob===blobs[t.batch]&&sha(cancel.batch_blob)&&str(cancel.reason),"conflicting cancellation")
      row.state="cancelled";row.occupied=false;row.close_reason=cancel.reason
    }
    row.task_delivery=files[eventPath(t.task_id)]??null
    if(row.evidence_key){
      for(const part of [row,...row.supplements]){
        const delivery=files[eventPath(t.task_id,part.evidence_key.split(":")[1])]
        if(delivery){
          part.delivery=delivery
          part.callback=true
          part.result_pr=part.delivery.pr
          part.notification="callback_recorded"
        }
      }
    }
    rows.push(row)
  }
  for(const n of nodes)if(rows.filter(t=>t.occupied&&t.node===n).length>1)problems.push(n+" has multiple assignments")
  for(const p of Object.keys(files)){
    const match=p.match(/\/([a-zA-Z0-9-]+)-result\.json$/)
    if(match&&p.startsWith(I+"swarm-")&&p.split("/").length===3&&!tasks.has(match[1])&&files[p].result_status!=="REAL_EVENT_RECEIVED")problems.push("unbound "+p)
  }
  const history=[...decisions].map(([key,d])=>{
    const t=tasks.get(key.split(":")[0])
    need(t,"unknown reviewed task")
    return {key,question:t.question_key||t.goal,case:d.case,reference:d.reference,decision:d.decision,reason:d.reason,pr:d.pr}
  })
  const legacy=files[ledger]
  if(legacy){
    const seal=files[archive]
    need(seal&&seal.blob===blobs[ledger]&&sha(seal.pin),"existing single-ledger workspace: preview migrate")
    const info=legacyInfo(legacy)
    need(info.ready,"legacy ledger is still active")
    for(const [id,entry] of Object.entries(legacy.tasks)){
      need(!tasks.has(id),"legacy task id reused")
      for(const r of entry.reviews)history.push({key:id+":"+r.evidence,question:entry.brief.question,
        decision:r.decision,reason:r.reason,pr:r.pr,legacy:true})
    }
  }else need(!files[archive],"legacy ledger missing")
  return {pin,source,history,legacy_count:legacy?Object.keys(legacy.tasks).length:0,
    parent_commit:baseline.commit,repository:REPO,repository_id,base:BASE,parent_source:baseline.source_sha256,official:state.official,official_score:state.official_score,
    parent_zip:state.baseline_zip,problems,rows,seen_notifications:[...observed],seen_evidence:[...decisions.keys()]}
}
// A single bounded read. GitHub HEAD and PR search observations are deliberately separate.
async function collect(api, pin,search=false){
  pin=pin||await api.head()
  need(sha(pin),"bad revision")
  const [blobs,prs]=await Promise.all([api.inventory(pin),search?api.prs(search):[]])
  need(!has(blobs,ledger)||has(blobs,archive),"existing single-ledger workspace: preview migrate")
  const files=Object.create(null)
  const names=Object.keys(blobs).filter(control).sort()
  if(!names.length&&Object.keys(blobs).some(p=>p.startsWith(I)))throw Error("unknown research workspace")
  for(const path of Object.keys(blobs)){
    const n=/^independent-research\/swarm-([\w-]+)\//.exec(path)
    if(n&&/(-result|-(?:sent|intent))\.json$/.test(path))need(node(n[1]),"restore original alias map first")
  }
  for(let j=0;j<names.length;j+=6)await Promise.all(names.slice(j,j+6).map(async p=>{
    const content=await api.controlText(pin,p,blobs[p])
    files[p]=JSON.parse(content)
  }))
  const view={pin,files,blobs,prs,source:api.source}
  return {...view,board:project(view)}
}
function lookup(view,id){
  const t=view.board.rows.find(r=>r.task_id===id)
  need(t,"missing dispatch "+id)
  return t
}
function brief(view,id){
  if(has(view.files[ledger]?.tasks||{},id))return {legacy:true,record:view.files[ledger].tasks[id],
    archive:view.files[archive],identity_verified_by_model:false}
  const t=lookup(view,id)
  const source=view.files[t.batch]?.tasks.find(x=>x.task_id===id)
  return {record:t,brief:source??view.files[C+"queue-v1.json"].tasks.find(x=>x.id===id),
    receipt:view.files[t.receipt_path]??null,identity_verified_by_model:false}
}
// Search verified main decisions, never arbitrary worktree files or sealed data.
function prior(board,query){
  const norm=s=>String(s).toLowerCase().replace(/(\d),(?=\d{3}\b)/g,"$1")
  const terms=[...new Set(norm(query).match(/[a-z0-9_-]{3,}|[\u4e00-\u9fff]{2,}/g)||[])]
  return board.history.map(h=>{
    const line=norm([h.question,h.reason,h.case,h.reference,h.key].join(" "))
    return {...h,hits:terms.filter(x=>line.includes(x))}
  }).filter(h=>h.hits.length).sort((a,b)=>b.hits.length-a.hits.length).slice(0,8)
}
function prepare(view,opts){
  available(view.board)
  const tasks=opts.tasks
  need(Array.isArray(tasks)&&tasks.length>0&&tasks.length<=Math.min(12,nodes.length),"one brief per node")
  const busy=view.board.rows.filter(r=>r.occupied)
  const past=Object.values(view.files[ledger]?.tasks||{}).map(x=>x.brief)
  const ids=new Set([...view.board.rows.map(t=>t.task_id),...past.map(x=>x.id)])
  const requests=new Set([...view.board.rows,...past].map(t=>t.request_id).filter(Boolean))
  const source=baseline.source_sha256
  if(opts.verified_source||opts.verified_zip)need(opts.verified_source===source&&opts.verified_zip===view.board.parent_zip,"verify new parent first")
  const list=[]
  for(const x of tasks){
    const parent=auto?(x.relation==="replication"?lookup(view,x.related_task).parent:{commit:view.pin}):baseline
    if(x.parent)need(sameParent(x.parent,parent),"stale request baseline")
    need(typeof x.task_id==="string"&&typeof x.node==="string","string assignment identifiers required")
    const t={...x,alias:alias[x.node],result_path:receipt(x),notify_title:notify(x),
      ...(parent.commit?{parent_commit:parent.commit}:{parent_source_sha256:source,parent_zip_sha256:view.board.parent_zip}),
      strong_parent_score:view.board.official_score}
    const n=normalized(t)
    need(!["parent_source_sha256","parent_zip_sha256","parent_commit","pending","occupied","receipt_path","evidence_key","pr","batch","task_delivery"].some(k=>has(x,k)),
      "reserved assignment fields")
    checkTask(n)
    need(!ids.has(n.task_id)&&!requests.has(n.request_id),"duplicate id or request")
    need(/^[a-z0-9-]{4,80}$/.test(n.question_key||"")&&/^rq-[a-f0-9]{20}$/.test(n.request_id||""),"bind main request and question")
    need(str(t.prompt)&&str(t.budget)&&str(t.decision_boundary)&&Array.isArray(t.acceptance)&&t.acceptance.length&&
      t.acceptance.every(str)&&t.scope==="authorized-inputs-only","incomplete brief or scope")
    need(/(Z|[+-]\d\d:\d\d)$/.test(t.deadline)&&Date.parse(t.deadline)>Date.now(),"invalid checkpoint")
    need(["independent","followup","replication","replacement"].includes(t.relation),"declare relation")
    if(t.relation==="independent")need(!x.related_task,"unexpected predecessor")
    if(t.relation!=="independent"){
      const parent=lookup(view,t.related_task)
      if(t.relation==="replication"){
        need(parent.current_parent&&parent.question_key===n.question_key,"replicate same question and baseline")
        if(auto){
          need(!x.parent||sameParent(x.parent,parent.parent),"replication baseline mismatch")
          t.parent_commit=parent.parent.commit
          if(x.parent)t.parent=parent.parent
        }
      }
      if(t.relation==="replacement")need(!parent.occupied,"close existing task explicitly first")
    }
    for(const a of [...busy,...list]){
      need(n.node!==a.node,"node occupied "+n.node)
      const same=n.question_key===a.question_key||n.goal.trim().toLowerCase()===a.goal.trim().toLowerCase()
      need(!same||(t.relation==="replication"&&t.related_task===a.task_id),"duplicate active hypothesis")
    }
    ids.add(n.task_id);requests.add(n.request_id);list.push(t)
  }
  need(dTitle(list).length<=230,"split long titles")
  return {protocol:"dot-swarm-queue/v2",created_at:new Date().toISOString(),tasks:list}
}
function transport(call){
  const gh=(name,a={})=>call(name,{repository_full_name:REPO,...a})
  const get=async suffix=>JSON.parse((await call("fetch",{url:"https://api.github.com/repos/"+REPO+"/"+suffix})).content)
  // A trusted, private host may retain immutable record bodies across calls.
  // Never reuse a cached head, permission, PR, live event or mutable path.
  const indexKey="dot-swarm/"+RID+"/index/"+BASE
  let cache=cacheByHost.get(call)
  if(!cache){cache={texts:new Map()};cacheByHost.set(call,cache)}
  return {
    source:"github",gh,
    async controlText(pin,path,oid){
      need(sha(oid),"unverified control blob")
      if(!cache.texts.has(oid)){
        const key="dot-swarm/"+RID+"/"+oid
        const saved=localCache?.get(key)
        if(str(saved))return saved
        const entry=await this.read(pin,path)
        need(entry.sha===oid&&!entry.git_lfs_pointer&&str(entry.content),"wrong Git blob "+path)
        if(cache.texts.size>=4096)cache.texts.delete(cache.texts.keys().next().value)
        cache.texts.set(oid,entry.content)
        localCache?.set(key,entry.content)
      }
      return cache.texts.get(oid)
    },
    advanced(parent,pin,changes){
      if(cache.pin===parent){
        cache.pin=pin;cache.derived=true
        cache.index=Object.assign(Object.create(null),cache.index,changes)
        localCache?.set(indexKey,{pin,blobs:{...cache.index}})
      }
    },
    refs:branch=>get("git/matching-refs/heads/"+branch),
    previous:branch=>get("pulls?state=all&head="+encodeURIComponent(REPO.split("/")[0]+":"+branch)),
    pull:n=>get("pulls/"+n),changes:n=>get("pulls/"+n+"/files"),
    parents:async head=>(await get("git/commits/"+head)).parents,
    async head(){return (await get("commits?sha="+encodeURIComponent(BASE)+"&per_page=1"))[0].sha},
    files:pr_number=>call("list_pr_changed_filenames",{repo_full_name:REPO,pr_number}),
    async ancestor(base,head){
      if(base===head)return
      const c=await call("compare_commits",{repo_full_name:REPO,base,head})
      need(c.merge_base_commit?.sha===base&&c.status==="ahead"&&c.behind_by===0,"unconfirmed Git ancestry")
    },
    async treeId(pin){
      const x=await get("git/commits/"+pin)
      need(x.sha===pin&&sha(x.tree?.sha),"unverified parent tree")
      return x.tree.sha
    },
    async inventory(pin){
      if(cache.pin===pin&&cache.derived)return {...cache.index}
      const old=localCache?.get(indexKey)
      if(old?.pin===pin&&old.blobs){
        cache.pin=pin;cache.index={...old.blobs}
        return {...cache.index}
      }
      const x=await get("git/trees/"+pin+"?recursive=1")
      need(x.truncated===false,"incomplete branch tree")
      const all=Object.create(null)
      for(const f of x.tree){
        if(f.path.startsWith(I))need(f.type==="tree"||(f.type==="blob"&&f.mode==="100644"),"unexpected research tree entry")
        if(f.type!=="blob")continue
        if(control(f.path))need(f.mode==="100644"&&f.size<=1000000,"invalid record file")
        all[f.path]=f.sha
      }
      cache.pin=pin
      cache.derived=false
      cache.index=all
      localCache?.set(indexKey,{pin,blobs:{...all}})
      return {...all}
    },
    read:(ref,path)=>gh("fetch_file",{path,ref}),
    async prs(search){
      const filter=typeof search==="string"&&idRe.test(search)?' in:title "'+search+'"':""
      const r=await gh("search_prs",{query:"base:"+BASE+filter,sort:"created",state:"all",topn:100})
      return r.issues
    }
  }
}
async function invoke(name,args){
  const r=await tools["mcp__codex_apps__github_"+name](args)
  need(!r.isError,name+" rejected; verify before any retry")
  const x=r.structuredContent??(r.content?.[0]?.text?JSON.parse(r.content[0].text):r)
  const out=x.structuredContent??x
  need(!out.error,name+" failed; inspect current head")
  return out
}
async function commit(api,pin,entries,message,advance=true){
  const paths=Object.keys(entries)
  need(sha(pin)&&paths.length>0&&paths.length<=100,"empty or oversized batch")
  let size=0
  const tree_elements=paths.map(path=>{
    const content=entries[path]
    need(path.startsWith(I),"independent research only")
    textFile(path,content);size+=content.length
    return {path,content,type:"blob",mode:"100644"}
  })
  need(size<=1500000,"split large evidence, no raw archives")
  const current=await api.head()
  need(current===pin,"remote advanced; reload snapshot")
  const tree=await api.gh("create_tree",{base_tree_sha:await api.treeId(pin),tree_elements})
  need(sha(tree.sha),"tree not created")
  const c=await api.gh("create_commit",{tree_sha:tree.sha,parent_sha:pin,message})
  need(sha(c.sha),"commit not created")
  const changes=Object.create(null)
  for(let i=0;i<paths.length;i+=5)await Promise.all(paths.slice(i,i+5).map(async p=>{
    const x=await api.read(c.sha,p)
    changes[p]=x.sha
    need(x.content===entries[p]&&sha(x.sha),"remote verification failed "+p)
  }))
  if(advance){
    const r=await api.gh("update_ref",{branch_name:BASE,expected_sha:pin,force:false,sha:c.sha})
    need(r.success===true&&await api.head()===c.sha,"head not confirmed; reconcile before retry")
    api.advanced(pin,c.sha,changes)
  }
  return c.sha
}
function guard(opts,actor,id){
  // An assertion by the authenticated outer coordinator, never a field read from a PR.
  need(opts.apply===true&&opts.actor===actor&&opts.confirm===id,"explicit actor and task confirmation required")
}
function packet(view,o){
  const t=lookup(view,o.id), r=o.result
  need(t.occupied&&!t.pending&&(t.current_parent||(r?.result_status==="blocked"&&r.claim_kind==="blocked"))&&!t.receipt_path,"closed, stale, unissued or already reported")
  const dir=roots(t)[0]
  const entries=Object.create(null)
  for(const [p,b] of Object.entries(o.files||{})){
    need(safe(p)&&/\.(md|py|cpp|hpp|h|cc|json|csv|txt)$/.test(p)&&!/(^|\/)(solution\.cpp|state\.json|.*-result\.json)$/i.test(p),"unsafe evidence member")
    textFile(p,b)
    entries[dir+p]=b
  }
  need(has(entries,dir+"README.md")&&Object.keys(entries).length<=100,"include README.md")
  need(r&&["theory","counterexample","fixed_prefix","prototype","online_ipc","negative","blocked"].includes(r.claim_kind),"state claim tier")
  need(["complete","negative","blocked"].includes(r.result_status)&&typeof r.task_finished==="boolean","state task disposition")
  need([r.measured_summary,r.runtime_legal_status,r.limitations,r.recommendation,r.reproduce].every(str),"missing evidence or reproduction")
  if(r.claim_kind==="online_ipc"||r.claim_kind==="fixed_prefix"){
    need(hash(r.input_sha256)&&hash(r.prefix_sha256)&&str(r.control)&&str(r.first_difference),"input, prefix, control and first difference required")
  }
  if(r.origin)need(r.origin.pr===t.pr&&["native","manual","restore","unknown"].includes(r.origin.channel),"invalid task origin")
  const body={protocol:"dot-swarm-result/v2",task_id:o.id,node:t.node,receipt_path:receipt(t),
    ...(t.parent.commit?{baseline_commit:t.parent.commit}:
      {baseline_source_sha256:t.parent.source_sha256,baseline_zip_sha256:t.parent.zip_sha256}),evidence_path:dir+"README.md"}
  for(const k of ["claim_kind","result_status","task_finished","measured_summary","runtime_legal_status","limitations",
    "recommendation","reproduce","origin","executor","input_sha256","prefix_sha256","control","first_difference","measurements","related_evidence"])
    if(has(r,k))body[k]=r[k]
  textFile(receipt(t),json(body))
  return {t,entries,body}
}
// Durable receipt and create intent are separate operations. Only the writer that
// wins the intent CAS may attempt create. A lost reply is recovered by inspection.
function planned(view,id,kind){
  need(idRe.test(id)&&["dispatch","result"].includes(kind),"bad outbox key")
  const dispatch=kind==="dispatch", t=lookup(view,id)
  const key=kind+"-"+id
  let folder=I+"swarm-"+t.node+"/",title=notify(t),src=t.receipt_path
  if(dispatch){
    need(t.batch===C+"batches/"+id+".json","not a managed batch")
    src=t.batch;folder=C;title=dTitle(view.files[src].tasks)
  }else{
    need(src&&view.files[src].protocol==="dot-swarm-result/v2"&&view.files[src].outbox===key,"not a managed receipt")
  }
  const base=folder+"outbox/"+key
  return {id,kind,src,folder,title,key,branch:"dot-swarm/native-"+key,pointer:base+"-pointer.json",
    mark:base+"-intent.json",done:dispatch?M+"dispatch-"+id+".json":base+"-sent.json"}
}
// The prepared record allows branch recovery. Only the writer advancing it to
// attempting may call create_pull_request. A lost reply is observation-only.
async function openOnce(api,pin,mark,proof,branch,title,body,resuming){
  const prepared={...proof,stage:"prepared",branch,title,body}
  if(resuming){
    need(proof.stage==="prepared"&&proof.branch===branch&&proof.title===title&&proof.body===body,
      "different prepared notification")
    const matches=await api.refs(branch)
    need(Array.isArray(matches),"branch listing unavailable")
    const refs=matches.filter(r=>r.ref==="refs/heads/"+branch)
    need(refs.length<=1,"ambiguous branch")
    if(refs.length)need(refs[0].ref==="refs/heads/"+branch&&refs[0].object.sha===proof.head,"unexpected branch")
    else await api.gh("create_branch",{branch_name:branch,sha:proof.head})
    const existing=await api.previous(branch)
    need(Array.isArray(existing)&&!existing.length,"check existing PR before recovery")
  }else{
    pin=await commit(api,pin,{[mark]:json(prepared)},"Prepare "+branch)
    await api.gh("create_branch",{branch_name:branch,sha:proof.head})
  }
  const sending={...proof,stage:"attempting"}
  delete sending.body
  await commit(api,pin,{[mark]:json(sending)},"Claim one notification for "+branch)
  const opened=await api.gh("create_pull_request",{base:BASE,head:branch,title,body,draft:false})
  const number=opened.number??opened.pr_number??opened.pull_request?.number
  need(Number.isSafeInteger(number)&&number>0,"unknown PR number")
  return api.gh("get_pr_info",{pr_number:number})
}
async function deliver(api,v,o,kind){
  const id=o.id, d=planned(v,id,kind), t=lookup(v,id), dispatch=kind==="dispatch"
  const actor=dispatch?"coordinator":t.node
  const payload=v.files[d.src], item=v.blobs[d.src]
  if(v.blobs[d.done])return {status:"already_recorded",record:(await api.read(v.pin,d.done)).content}
  const existing=dispatch?v.prs.filter(x=>x.title===d.title):resultHits(v,t,payload.evidence_commit)
  need(existing.length<=1,"conflicting notifications")
  let intent=null
  if(v.blobs[d.mark]){
    intent=JSON.parse((await api.read(v.pin,d.mark)).content)
    need(intent.key===d.key&&intent.blob===item&&sha(intent.head)&&sha(intent.pin),"conflicting send journal")
  }
  if(dispatch&&(!intent||intent.stage==="prepared"))need(payload.tasks.every(x=>{
    const row=lookup(v,x.task_id)
    return row.occupied&&row.current_parent
  }),"cancelled or stale batch cannot be sent")
  if(!o.apply)return {...d,status:intent?.stage==="prepared"?"resume_prepared":intent?"inspect_existing":existing.length?"review_external":"ready",writes:0}
  guard(o,actor,id)
  let pr
  if(intent?.stage==="prepared"&&!existing.length&&!o.pr){
    pr=await openOnce(api,v.pin,d.mark,intent,d.branch,d.title,intent.body,true)
  }else if(intent){
    const number=o.pr??existing[0]?.issue_number
    if(!number)return {status:"send_uncertain",branch:d.branch,action:"lookup exact PR; never resend"}
    need(Number.isInteger(number)&&number>0,"bad PR number")
    pr=await api.gh("get_pr_info",{pr_number:number})
  }else{
    need(!existing.length,"existing notification; verify manually without resending")
    const pointer=dispatch?{queue_commit:v.pin,queue_path:d.src,queue_blob:item,tasks:payload.tasks.map(x=>x.task_id)}:
      {task_id:id,node:t.node,evidence_commit:payload.evidence_commit,evidence_path:payload.evidence_path,
       receipt_commit:v.pin,receipt_path:d.src,receipt_blob:item}
    const body=dispatch?
      "Assigned research tasks in https://github.com/"+REPO+"/blob/"+v.pin+"/"+d.src+
      "\nUse only the task for your authorized alias. Reuse the current researcher. No duplicate work or ACK. No merge.":
      "Task "+id+"\nEvidence commit: "+payload.evidence_commit+"\nEvidence path: "+payload.evidence_path+
      "\nReceipt commit: "+v.pin+"\nReceipt path: "+d.src+"\n"+payload.measured_summary.slice(0,500)+
      "\nLimitations: "+payload.limitations.slice(0,350)+"\nPointer only. Do not merge."
    const head=await commit(api,v.pin,{[d.pointer]:json(pointer)},"Pointer for "+d.key,false)
    intent={key:d.key,blob:item,pin:v.pin,head}
    try{
      pr=await openOnce(api,v.pin,d.mark,intent,d.branch,d.title,body,false)
    }catch(e){return {status:"send_uncertain",branch:d.branch,action:"reconcile; do not resend",detail:e.message}}
  }
  need(pr.title===d.title&&pr.base===BASE&&pr.head===d.branch&&pr.head_sha===intent.head&&
    pr.head_repo_full_name===REPO&&String(pr.head_repo_id)===RID&&pr.changed_files===1&&!pr.merged&&pr.state==="open","PR identity or pointer mismatch")
  const ptr=JSON.parse((await api.read(intent.head,d.pointer)).content)
  need(dispatch?ptr.queue_commit===intent.pin&&ptr.queue_blob===item&&ptr.queue_path===d.src:
    ptr.receipt_commit===intent.pin&&ptr.receipt_blob===item&&ptr.task_id===id&&ptr.evidence_commit===payload.evidence_commit,
    "pointer mismatch")
  const memo={number:pr.number,title:pr.title,created_at:pr.created_at,head_sha:pr.head_sha,
    base_sha:pr.base_sha,state:pr.state,url:pr.url}
  const saved=dispatch?{version:"dot-main-dispatch-receipt/v1",pr:memo,
    queue:{commit:intent.pin,blob_sha:item,path:d.src},task_records:payload.tasks.map(normalized),
    delivery_status:"issued, execution unconfirmed"}:{pr:memo,evidence_key:t.evidence_key,callback_received:false}
  const now=await api.head(), blobs=await api.inventory(now)
  need(blobs[d.src]===item&&has(blobs,d.mark),"ledger changed")
  if(!has(blobs,d.done)){
    try{await commit(api,now,{[d.done]:json(saved)},"Bind "+d.key+" to PR #"+pr.number)}
    catch(e){return {status:"send_uncertain",pr:memo,action:"reconcile; do not resend",detail:e.message}}
  }
  else need(JSON.parse((await api.read(now,d.done)).content).pr.head_sha===pr.head_sha,"receipt conflict")
  return {status:"pr_verified",pr:memo,callback_observed:false}
}
async function publish(api,v,o){
  const {t,entries,body}=packet(v,o), path=receipt(t)
  need(!v.prs.some(x=>x.title===notify(t)),"notification already exists")
  const delta=Object.create(null)
  for(const [p,b] of Object.entries(entries)){
    if(!v.blobs[p])delta[p]=b
    else need((await api.read(v.pin,p)).content===b,"immutable artifact conflict "+p)
  }
  if(!o.apply)return {status:"preview",title:notify(t),target:path,files:Object.keys(entries),writes:0}
  guard(o,t.node,t.task_id)
  const evidence_commit=Object.keys(delta).length?
    await commit(api,v.pin,delta,"Publish research bundle "+t.task_id):v.pin
  const record={...body,evidence_commit,outbox:"result-"+t.task_id}
  await commit(api,evidence_commit,{[path]:json(record)},"Record reproducible result "+t.task_id)
  return deliver(api,await collect(api,undefined,o.id),o,"result")
}
async function dispatch(api,v,o){
  if(baseline.commit)await api.ancestor(baseline.commit,v.pin)
  const q=prepare(v,o),id=q.tasks[0].task_id,path=C+"batches/"+id+".json"
  need(!v.blobs[path]&&!v.prs.some(x=>x.title===dTitle(q.tasks)),"batch already exists")
  textFile(path,json(q))
  if(!o.apply)return {status:"preview",path,queue:q,title:dTitle(q.tasks),writes:0,
    history:q.tasks.map(t=>({id:t.task_id,matches:prior(v.board,[t.question_key,t.goal,...t.prior_terms||[]].join(" "))}))}
  guard(o,"coordinator",id)
  await commit(api,v.pin,{[path]:json(q)},"Reserve main assignments "+id)
  return deliver(api,await collect(api,undefined,id),{...o,id},"dispatch")
}
async function append(api,v,o){
  const t=lookup(v,o.id), r=v.files[t.receipt_path]
  need(t.occupied&&r&&str(o.finding)&&/^[A-Za-z0-9][\w-]{0,63}$/.test(o.label),"active task and supplement label required")
  if(has(o,"notify_reason"))need(str(o.notify_reason)&&o.notify_reason.length<=2000,"state decision impact before notifying")
  need(v.files[I+"swarm-"+t.node+"/outbox/result-"+o.id+"-sent.json"]||
    !r.outbox,"reconcile primary receipt before appending")
  const folder=roots(t)[0]+"supplements/"+o.label+"/", path=folder+"README.md"
  const entries=Object.create(null)
  for(const [name,content] of Object.entries(o.files||{})){
    need(safe(name)&&/\.(md|py|cpp|hpp|h|cc|json|csv|txt)$/.test(name)&&!/(^|\/)(solution\.cpp|state\.json|.*-result\.json)$/i.test(name),"bad supplement file")
    textFile(name,content)
    entries[folder+name]=content
  }
  need(has(entries,path),"include README.md")
  const delta=Object.create(null)
  for(const [p,b] of Object.entries(entries)){
    if(v.blobs[p])need((await api.read(v.pin,p)).content===b,"supplement file conflict")
    else delta[p]=b
  }
  const old=t.supplements.find(a=>a.path===path)
  if(old){
    need(old.finding===o.finding&&!Object.keys(delta).length,"supplement conflict")
    if(o.notify_reason)return notifySupplement(api,v,{...o,evidence_commit:old.commit,reason:o.notify_reason})
    return {status:"already_recorded",commit:old.commit,evidence_key:o.id+":"+old.commit}
  }
  if(!o.apply)return {status:"preview",path,notification_requested:!!o.notify_reason,writes:0}
  guard(o,t.node,o.id)
  const head=Object.keys(delta).length?await commit(api,v.pin,delta,"Evidence supplement "+o.id):v.pin
  const more=[...r.additional_evidence||[],{commit:head,path,finding:o.finding}]
  const saved=await commit(api,head,{[t.receipt_path]:json({...r,additional_evidence:more})},"Append evidence to "+o.id)
  if(o.notify_reason)return notifySupplement(api,await collect(api,undefined,o.id),{...o,evidence_commit:head,reason:o.notify_reason})
  return {status:"appended",commit:saved,evidence_commit:head,evidence_key:o.id+":"+head,notification_created:false}
}
// Important follow-on evidence gets its own immutable pointer and outbox.
// Same native title, different evidence commit; no PR for ordinary progress.
async function notifySupplement(api,v,o){
  const t=lookup(v,o.id), a=t.supplements?.find(x=>x.commit===o.evidence_commit)
  need(a&&sha(o.evidence_commit)&&str(o.reason)&&o.reason.length<=2000&&t.receipt_path,"exact supplemental evidence and decision impact required")
  const key=a.evidence_key, base=suppOutbox(t,a.commit), mark=base+"-intent.json", done=base+"-sent.json",
    pointer=base+"-pointer.json", branch="dot-swarm/native-supplement-"+t.task_id+"-"+a.commit, title=notify(t)
  const existing=resultHits(v,t,a.commit)
  need(existing.length<=1,"conflicting supplemental notifications")
  const sent=v.files[done], intent=v.files[mark]
  if(sent){
    need(sent.evidence_key===key,"supplement send binding changed")
    return {status:"already_recorded",evidence_key:key,pr:sent.pr}
  }
  if(intent)need(intent.evidence_key===key&&sha(intent.head)&&sha(intent.receipt_commit)&&sha(intent.receipt_blob)&&sha(intent.evidence_blob)&&intent.evidence_path===a.path,"conflicting supplement journal")
  else need(t.occupied&&t.current_parent&&!t.pending&&t.result_pr>0&&!a.reviewed,"active unreviewed supplement after primary notice required")
  if(!o.apply)return {status:intent?.stage==="prepared"?"resume_prepared":intent?"inspect_existing":existing.length?"review_external":"ready",
    title,evidence_key:key,writes:0,notification_kind:"supplemental_milestone"}
  guard(o,t.node,t.task_id)
  let pr, proof=intent
  if(intent?.stage==="prepared"&&!existing.length&&!o.pr){
    need(t.occupied&&t.current_parent&&!a.reviewed,"inactive supplement")
    pr=await openOnce(api,v.pin,mark,intent,branch,title,intent.body,true)
  }else if(intent){
    const number=o.pr??existing[0]?.issue_number
    if(!number)return {status:"send_uncertain",evidence_key:key,action:"lookup exact PR; never resend"}
    need(Number.isInteger(number)&&number>0,"bad PR number")
    pr=await api.gh("get_pr_info",{pr_number:number})
  }else{
    need(!existing.length,"existing supplement notice; verify without resending")
    await api.ancestor(a.commit,v.pin)
    const e=await api.read(a.commit,a.path)
    need(sha(e.sha),"supplement evidence missing")
    const payload={kind:"supplemental_milestone",task_id:t.task_id,node:t.node,evidence_key:key,
      evidence_commit:a.commit,evidence_path:a.path,evidence_blob:e.sha,
      receipt_commit:v.pin,receipt_path:t.receipt_path,receipt_blob:v.blobs[t.receipt_path],importance:o.reason}
    const head=await commit(api,v.pin,{[pointer]:json(payload)},"Pointer for supplemental milestone "+key,false)
    proof={evidence_key:key,head,receipt_commit:v.pin,receipt_blob:payload.receipt_blob,
      evidence_blob:e.sha,evidence_path:a.path}
    try{
      const body="Supplemental milestone; research task continues.\nTask "+t.task_id+"\nEvidence commit: "+a.commit+
        "\nEvidence path: "+a.path+"\nReceipt commit: "+payload.receipt_commit+"\nReceipt path: "+t.receipt_path+
        "\nEvidence key: "+key+"\nDecision impact: "+o.reason+"\nPointer only. Do not merge."
      pr=await openOnce(api,v.pin,mark,proof,branch,title,body,false)
    }catch(e){return {status:"send_uncertain",evidence_key:key,action:"reconcile; do not resend",detail:e.message}}
  }
  need(pr.title===title&&pr.base===BASE&&pr.head===branch&&pr.head_sha===proof.head&&pr.head_repo_full_name===REPO&&
    String(pr.head_repo_id)===RID&&pr.changed_files===1&&!pr.merged&&pr.state==="open","supplement PR identity mismatch")
  const checked=await inspect(api,v,{id:t.task_id,pr:pr.number})
  need(checked.supplemental_milestone&&checked.git_observations.evidence_key===key&&
    checked.git_observations.receipt_commit===proof.receipt_commit&&checked.git_observations.receipt_blob===proof.receipt_blob&&
    checked.git_observations.evidence_blob===proof.evidence_blob,"supplement pointer mismatch")
  const memo={number:pr.number,title:pr.title,head_sha:pr.head_sha,created_at:pr.created_at}
  const saved={pr:memo,evidence_key:key,callback_received:false}
  const now=await api.head(),blobs=await api.inventory(now)
  need(has(blobs,mark),"supplement intent missing")
  if(!has(blobs,done)){
    try{await commit(api,now,{[done]:json(saved)},"Bind supplemental milestone "+key+" to PR #"+pr.number)}
    catch(e){return {status:"send_uncertain",evidence_key:key,pr:memo,action:"reconcile; do not resend",detail:e.message}}
  }
  else need(JSON.parse((await api.read(now,done)).content).pr.head_sha===pr.head_sha,"supplement send conflict")
  return {status:"pr_verified",evidence_key:key,pr:memo,callback_observed:false,notification_kind:"supplemental_milestone"}
}
async function inspect(api,v,o){
  const t=lookup(v,o.id), number=o.pr??t.result_pr
  need(Number.isInteger(number)&&t.receipt_path,"need exact result PR and registered task receipt")
  const [pr,change]=await Promise.all([api.gh("get_pr_info",{pr_number:number}),api.files(number)])
  const name=change.filenames[0]
  need(pr.title===notify(t)&&pr.base===BASE&&pr.head_repo_full_name===REPO&&String(pr.head_repo_id)===RID&&
    sha(pr.head_sha)&&pr.changed_files===1&&change.filenames.length===1&&!pr.merged&&safe(name)&&
    [t.node,t.alias].some(n=>name.startsWith(I+"swarm-"+n+"/"))&&name.includes(t.task_id)&&/\.(md|json)$/.test(name),
    "unexpected pointer or PR identity")
  const pointer=await api.read(pr.head_sha,name)
  let x
  if(name.endsWith(".json"))x=JSON.parse(pointer.content)
  else{
    // Legacy senders used Markdown. Require the immutable pointer itself, not the editable PR body.
    const field=label=>pointer.content.split("\n").find(l=>l.startsWith("- "+label+": "))?.split(": ")[1].trim()
    need(pointer.content.split("\n")[0]==="# "+notify(t),"invalid historical pointer")
    if(field("Evidence commit")){
      x={task_id:t.task_id,node:t.node,evidence_commit:field("Evidence commit"),evidence_path:field("Evidence path"),
        receipt_commit:field("Receipt commit"),receipt_path:field("Receipt path")}
    }else{
      // A compact legacy pointer names the original receipt and
      // evidence commit; resolve the missing evidence path from that immutable
      // receipt, never from the editable PR body or latest receipt.
      const e=/^Notification only\. Do not merge\. Actual evidence: ([a-f0-9]{40})$/m.exec(pointer.content)
      const r=/^Receipt: (independent-research\/[^\s]+\.json) \(([a-f0-9]{40})\)\.$/m.exec(pointer.content)
      need(e&&r&&r[1]===t.receipt_path,"invalid compact historical receipt pointer")
      const pinned=await api.read(r[2],r[1]), actual=JSON.parse(pinned.content)
      evidenceOK(t,actual)
      need(sha(pinned.sha)&&actual.evidence_commit===e[1],"compact pointer evidence mismatch")
      x={task_id:t.task_id,node:t.node,evidence_commit:e[1],evidence_path:actual.evidence_path,
        receipt_commit:r[2],receipt_path:r[1],receipt_blob:pinned.sha}
    }
  }
  evidenceOK(t,x)
  const supplement=x.kind==="supplemental_milestone", evidence_key=t.task_id+":"+x.evidence_commit
  const outbox=supplement?suppOutbox(t,x.evidence_commit):I+"swarm-"+t.node+"/outbox/result-"+o.id
  const bound=v.files[outbox+"-intent.json"]
  if(bound)need(bound.head===pr.head_sha,"head differs from send intent")
  const extra=supplement?t.supplements.find(a=>a.evidence_key===evidence_key&&a.path===x.evidence_path):null
  need(x.receipt_path===t.receipt_path&&sha(x.receipt_commit)&&
    (supplement?extra&&x.evidence_key===evidence_key&&sha(x.evidence_blob)&&sha(x.receipt_blob)&&str(x.importance):
      t.evidence_key===evidence_key),"wrong receipt pointer")
  const [e,r]=await Promise.all([api.read(x.evidence_commit,x.evidence_path),api.read(x.receipt_commit,x.receipt_path),
    api.ancestor(x.evidence_commit,x.receipt_commit),api.ancestor(x.receipt_commit,v.pin)])
  const original=JSON.parse(r.content)
  evidenceOK(t,original)
  need(sha(r.sha)&&sha(e.sha)&&(!x.receipt_blob||r.sha===x.receipt_blob),"pointer and immutable receipt disagree")
  if(supplement){
    const bound=(original.additional_evidence||[]).filter(a=>a.commit===extra.commit&&a.path===extra.path&&a.finding===extra.finding)
    need(bound.length===1&&e.sha===x.evidence_blob,"supplement absent from immutable receipt or incorrect blob")
  }else need(original.evidence_commit===x.evidence_commit&&original.evidence_path===x.evidence_path,"primary pointer mismatch")
  const supplements=[]
  for(const a of t.supplements){
    const [f]=await Promise.all([api.read(a.commit,a.path),api.ancestor(a.commit,v.pin)])
    need(sha(f.sha),"invalid supplement")
    supplements.push({...a,blob:f.sha})
  }
  return {snapshot:v.pin,pr:number,head:pr.head_sha,created_at:pr.created_at,title:pr.title,
    pointer:{path:name,blob:pointer.sha},receipt:original,
    git_observations:{receipt_path:x.receipt_path,receipt_commit:x.receipt_commit,receipt_blob:r.sha,receipt_commit_on_private_branch:true,
      evidence_commit:x.evidence_commit,evidence_path:x.evidence_path,evidence_blob:e.sha,commit_on_private_branch:true,
      authorized_evidence_prefixes:roots(t).map(s=>s.slice(0,-1)),
      ...(supplement?{supplemental_milestone:true,evidence_key,
        supplement:{commit:extra.commit,path:extra.path,finding:extra.finding}}:{})},
    supplemental_milestone:supplement,supplements,receipt_updated:v.blobs[x.receipt_path]!==r.sha,
    scope:"Git pointer and ancestry only. Native delivery, executor, build and scientific claims require separate evidence."}
}
// Event authenticity is supplied by the host. A repository file is never an event.
const eventPath=(id,commit)=>M+"events/"+id+"-"+(commit||"task")+".json"
async function receive(api,v,o){
  const {policy:p,webhook:e,pr:number,actor}=o
  const reusable=p?.scope==="workspace"
  need(!p?.scope||reusable||p.scope==="task","unknown policy scope")
  let id=o.id
  if(reusable){
    need(!has(p,"title")&&!has(p,"task_id")&&nodes.includes(p.node)&&
      (actor==="main"||actor===p.node)&&Number.isSafeInteger(number)&&number>0,"ambiguous workspace policy")
    const live=await api.pull(number)
    const matches=v.board.rows.filter(r=>r.node===p.node&&(actor==="main"?
      notify(r)===live.title:v.files[r.batch]?.tasks&&dTitle(v.files[r.batch].tasks)===live.title))
    need(matches.length===1&&(!id||id===matches[0].task_id),"unknown workspace route")
    id=matches[0].task_id
  }
  const t=lookup(v,id)
  const result=actor==="main", batch=v.files[t.batch], first=batch?.tasks?.[0]?.task_id
  need(p&&e&&p.repository===REPO&&p.repository_id===repository_id&&p.base===BASE&&
    p.actor===actor&&(reusable||p.task_id===id)&&str(p.sender)&&Number.isSafeInteger(number)&&number>0,"local policy required")
  need(result||actor===t.node,"wrong recipient")
  const allowed="event_type action delivery_id repository repository_id actor_is_bot actor_login author_login pull_request_number merged comment_id head head_sha title base".split(" ")
  need(Object.keys(e).every(k=>allowed.includes(k))&&e.event_type==="pull_request"&&e.action==="opened"&&
    e.actor_is_bot===false&&e.merged===false&&e.comment_id==null&&e.repository===REPO&&e.repository_id===repository_id&&
    [number,String(number)].includes(e.pull_request_number)&&e.actor_login===p.sender&&e.author_login===p.sender&&
    typeof e.delivery_id==="string"&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(e.delivery_id)&&
    /[1-9a-f]/.test(e.delivery_id),"invalid host event")
  const title=result?notify(t):dTitle(batch.tasks)
  need((reusable||title===p.title)&&(!has(e,"title")||e.title===title)&&(!has(e,"base")||e.base===BASE),"event route mismatch")
  const check=async()=>{
    const pr=await api.pull(number)
    need(pr.number===number&&pr.state==="open"&&pr.merged===false&&pr.changed_files===1&&pr.title===title&&
      pr.base.ref===BASE&&[pr.head,pr.base].every(r=>r.repo.id===repository_id&&r.repo.full_name===REPO)&&
      pr.user.type==="User"&&pr.user.login===p.sender&&sha(pr.head.sha),"unexpected live PR")
    return pr.head
  }
  const live=await check()
  let intent,commit,path,branch,payload
  if(result){
    const checked=await inspect(api,v,{...o,id})
    need(checked.head===live.sha,"PR changed during inspection")
    commit=checked.git_observations.evidence_commit
    const extra=checked.supplemental_milestone
    const outbox=extra?suppOutbox(t,commit):I+"swarm-"+t.node+"/outbox/result-"+id
    intent=v.files[outbox+"-intent.json"]
    path=outbox+"-pointer.json"
    branch="dot-swarm/native-"+(extra?"supplement-"+id+"-"+commit:"result-"+id)
    need(checked.pointer.path===path&&intent&&checked.git_observations.receipt_commit===(extra?intent.receipt_commit:intent.pin)&&
      checked.git_observations.receipt_blob===(extra?intent.receipt_blob:intent.blob),"unbound receipt")
    payload=checked
  }else{
    const d=planned(v,first,"dispatch")
    intent=v.files[d.mark];path=d.pointer;branch=d.branch
    need(intent&&intent.key===d.key&&intent.blob===v.blobs[t.batch]&&sha(intent.pin)&&(!t.pr||t.pr===number),"unbound dispatch")
    const pointer=JSON.parse((await api.read(live.sha,path)).content)
    need(pointer.queue_commit===intent.pin&&pointer.queue_path===t.batch&&pointer.queue_blob===intent.blob&&
      json(pointer.tasks)===json(batch.tasks.map(x=>x.task_id))&&(await api.read(intent.pin,t.batch)).sha===intent.blob,"queue mismatch")
    await api.ancestor(intent.pin,v.pin)
    payload=brief(v,id).brief
  }
  need(live.ref===branch&&intent.head===live.sha,"head differs from send intent")
  const changed=await api.changes(number), parents=await api.parents(live.sha)
  need(changed.length===1&&changed[0].filename===path&&changed[0].status==="added"&&
    parents.length===1&&parents[0].sha===(intent.pin??intent.receipt_commit),"unexpected pointer commit")
  need(intent.stage!=="prepared","notification has not been claimed")
  const supplied=["head","head_sha"].filter(k=>has(e,k))
  need(supplied.length?supplied.every(k=>e[k]===live.sha):p.allow_bound_head===true,"event head mismatch or unavailable")
  const again=await check()
  need(again.sha===live.sha&&again.ref===live.ref,"PR changed during verification")
  const target=eventPath(id,commit)
  const proof={task_id:id,actor,pr:number,delivery_id:e.delivery_id,head:live.sha,sender:p.sender,
    mode:supplied.length?"event_head":"bound_head",evidence_commit:commit??null}
  const existing=v.files[target]
  if(existing){
    need(existing.pr===number&&existing.head===live.sha&&existing.actor===actor,"conflicting delivery")
    return {duplicate:true,applied:false}
  }
  need(!v.board.seen_notifications.includes(e.delivery_id)&&!Object.entries(v.files).some(([k,x])=>
    k.startsWith(M+"events/")&&x.actor===actor&&x.delivery_id===e.delivery_id),"reused delivery")
  if(!result)need(t.occupied&&t.current_parent,"stale task")
  if(!o.apply)return {verification:proof,writes:0}
  guard(o,actor,id)
  const saved=await commitEvent(api,v.pin,target,proof)
  return {verification:proof,applied:true,commit:saved,payload}
}
function commitEvent(api,pin,path,proof){
  return commit(api,pin,{[path]:json(proof)},"Register "+proof.actor+" delivery for "+proof.task_id)
}
async function record(api,v,o){
  const t=lookup(v,o.id), d=o.decision
  need(t.evidence_key&&[t.evidence_key,...t.supplements.map(a=>a.evidence_key)].includes(d?.evidence_key)&&str(d.reason)&&d.formal_state_change===false,
    "main decision must match reviewed evidence")
  need(["keep_negative","reject_candidate","review_only","verify_when_authorized","adopt_research_candidate"].includes(d.decision),
    "unknown research decision")
  need(typeof o.task_finished==="boolean","explicit close or continue")
  need(typeof d.callback_received==="boolean"&&d.decision!=="adopt_research_candidate","adoption stays with main record_decision only")
  if(d.callback_received){
    need(str(o.event_id)&&Number.isInteger(o.pr),"actual event and exact PR required")
    const checked=await inspect(api,v,o)
    need(t.task_id+":"+checked.git_observations.evidence_commit===d.evidence_key,"event refers to different evidence")
    const proof=v.files[eventPath(o.id,checked.git_observations.evidence_commit)]
    need(proof&&proof.delivery_id===o.event_id&&proof.pr===o.pr&&proof.head===checked.head&&proof.actor==="main","registered delivery required")
  }
  if(o.task_finished)need(d.evidence_key===t.evidence_key,"supplement is not task completion; use finish after review")
  const data={task_id:o.id,evidence_commit:d.evidence_key.split(":")[1],decision:d,task_finished:o.task_finished,
    native_event_id:d.callback_received?o.event_id:null,pr:o.pr??null,case:o.case,reference:o.reference}
  const path=M+"decisions/"+o.id+"-"+data.evidence_commit+".json"
  if(v.blobs[path]){
    need((await api.read(v.pin,path)).content===json(data),"immutable decision conflict")
    return {status:"already_recorded",path}
  }
  need(!v.board.seen_evidence.includes(d.evidence_key),"already reviewed")
  if(data.native_event_id)need(!v.board.seen_notifications.includes(data.native_event_id),"duplicate native event")
  if(o.task_finished)need(t.unreviewed.length===1,"review other supplements first")
  if(!o.apply)return {status:"preview",path,data,writes:0}
  guard(o,"main",o.id)
  return {status:"recorded",commit:await commit(api,v.pin,{[path]:json(data)},"Record main research decision "+o.id)}
}
function summary(board){
  const lines=[["Dot Swarm",board.source,board.pin,board.official,board.official_score].filter(x=>x!=null).join(" | ")]
  for(const r of board.rows)lines.push([r.task_id,r.alias,r.state,r.pr?"#"+r.pr:"legacy/pending",
    r.notification+(r.result_pr?" #"+r.result_pr:""),r.decision||"-",r.occupied?"reserved":"released",r.unreviewed?.length?"unreviewed="+r.unreviewed.length:"",r.goal].join("  "))
  if(board.problems.length)lines.push("INSPECT: "+board.problems.join(" | "))
  lines.push("Snapshot only. GitHub PR, native delivery and main review are separate facts.")
  return lines.join("\n")
}
async function save(view,dir){
  need(/^[a-zA-Z0-9_][\w-]*$/.test(dir),"invalid checkout directory")
  const data={...view.board,summary:summary(view.board),tasks:view.board.rows.map(t=>brief(view,t.task_id))}
  const value=JSON.stringify(data)
  need(value.length<=3000000,"snapshot too large")
  const staged=await tools.exec_command({cmd:"test ! -L "+dir+" && cd "+dir+" && test ! -L .swarm-cache && mkdir -p -m 700 .swarm-cache && mktemp .swarm-cache/swarm.XXXXXXXXXX"})
  const tmp=staged.output.trim()
  need(staged.exit_code===0&&/^\.swarm-cache\/swarm\.[a-zA-Z0-9]+$/.test(tmp),"cannot stage snapshot")
  for(let i=0;i<value.length;){
    let j=Math.min(i+20000,value.length)
    if(j<value.length&&/[\uD800-\uDBFF]/.test(value[j-1]))j--
    const piece=value.slice(i,j).replace(/'/g,"'\\''")
    const res=await tools.exec_command({cmd:"cd "+dir+" && printf '%s' '"+piece+"' >>"+tmp})
    need(res.exit_code===0,"failed staging snapshot")
    i=j
  }
  const cmd="cd "+dir+" && python3 -IB - <<'PY'\n"+
    "import pathlib,os,json\np=pathlib.Path('"+tmp+"')\n"+
    "if json.loads(p.read_bytes())['pin']!='"+view.pin+"':raise ValueError('snapshot changed')\n"+
    "os.replace(p,'.swarm-cache/swarm.json')\nPY"
  const x=await tools.exec_command({cmd})
  need(x.exit_code===0,"failed to save snapshot; use remote status directly")
}
async function run(o={},call=invoke){
  const api=transport(call), mode=o.mode||"status"
  const repo=await api.gh("get_repo")
  need(repo.visibility==="private"&&repo.repository_full_name===REPO&&String(repo.id)===RID&&
    (!o.apply||repo.permissions?.push),"private repository check failed")
  need(!(o.pin&&o.apply),"cannot publish from historical snapshot")
  if(mode==="probe"){
    need(!o.apply,"probe is read-only")
    const pin=await api.head(),index=await api.inventory(pin)
    const legacy=has(index,ledger),sealed=has(index,archive)
    let workspace=legacy&&!sealed?"legacy":Object.keys(index).some(control)?"native":
      Object.keys(index).some(p=>p.startsWith(I))?"unknown":"uninitialized"
    if(sealed&&!legacy||legacy&&!sealed&&Object.keys(index).some(p=>p.startsWith(I)))workspace="mixed"
    return {pin,workspace,repository:REPO,base:BASE,repository_id,contents_push:repo.permissions?.push===true,
      pr_write:"unverified",native_delivery:"unverified"}
  }
  if(mode==="migrate"||mode==="legacy")return legacyRead(api,o)
  const filter=mode==="dispatch"?o.tasks?.[0]?.task_id:
    ["publish","reconcile","notify_supplement","append"].includes(mode)?o.id:o.search===true
  const v=await collect(api,o.pin,filter)
  if(mode==="inbox"){
    const {pin,problems,rows,legacy_count}=v.board
    return {pin,problems,legacy_count,total:rows.length,active:rows.filter(t=>t.occupied||t.unreviewed?.length)
      .map(t=>({id:t.task_id,node:t.node,state:t.state,pr:t.pr,received:!!t.task_delivery,
        current_parent:t.current_parent,result_pr:t.result_pr,callback:t.callback,notification:t.notification,
        unreviewed:t.unreviewed,reconcile_id:t.reconcile_id}))}
  }
  if(mode==="status"){
    if(o.dir)await save(v,o.dir)
    return v.board
  }
  if(mode==="task")return brief(v,o.id)
  if(mode==="summary")return summary(v.board)
  if(mode==="prior"){need(str(o.query),"query required");return prior(v.board,o.query)}
  if(mode==="inspect")return inspect(api,v,o)
  available(v.board)
  if(mode==="receive")return receive(api,v,o)
  if(mode==="publish")return publish(api,v,o)
  if(mode==="dispatch")return dispatch(api,v,o)
  if(mode==="reconcile")return deliver(api,v,o,o.kind)
  if(mode==="cancel"){
    const t=lookup(v,o.id),path=M+"cancelled/"+o.id+".json"
    if(t.state==="cancelled")return {status:"already_cancelled"}
    need(t.occupied&&!t.receipt_path&&!t.unreviewed&&sha(v.blobs[t.batch])&&str(o.reason),
      "only unreplied assignments can be cancelled; review published results first")
    if(!o.apply)return {status:"preview",path,state:t.state,delivery:t.task_delivery,
      evidence_seen:t.reports,reason:o.reason,writes:0}
    guard(o,"main",o.id)
    const note={task_id:o.id,node:t.node,reason:o.reason,batch_blob:v.blobs[t.batch]}
    return {status:"cancelled",commit:await commit(api,v.pin,{[path]:json(note)},"Release assignment "+o.id)}
  }
  if(mode==="finish"){
    const t=lookup(v,o.id)
    need(t.evidence_key===o.evidence_key&&t.unreviewed?.length===0&&str(o.reason),"review remaining evidence before closing")
    if(!t.occupied)return {status:"already_closed"}
    const path=M+"finished/"+o.id+".json"
    if(!o.apply)return {status:"preview",path,writes:0}
    guard(o,"main",o.id)
    return {status:"closed",commit:await commit(api,v.pin,{[path]:json({task_id:o.id,node:t.node,
      evidence_key:t.evidence_key,reason:o.reason})},"Record research task completion "+o.id)}
  }
  if(mode==="append")return append(api,v,o)
  if(mode==="notify_supplement")return notifySupplement(api,v,o)
  if(mode==="record")return record(api,v,o)
  throw Error("unknown operation")
}
function local(){
  const fs=require("node:fs"), cp=require("node:child_process")
  const git=(...args)=>cp.execFileSync("git",args,{cwd:process.cwd(),encoding:"utf8",env:{...process.env,GIT_NO_LAZY_FETCH:"1"}})
  const pin=git("rev-parse","HEAD").trim(),blobs=Object.create(null),files=Object.create(null)
  need(sha(pin),"no local Git snapshot")
  for(const item of git("ls-tree","-rz",pin,"--",".swarm/ledger.json","independent-research").split("\0")){
    const m=/^100644 blob ([a-f0-9]{40})\t(.+)$/.exec(item)
    if(!m){need(!item,"unsupported local Git entry");continue}
    blobs[m[2]]=m[1]
    if(control(m[2]))files[m[2]]=JSON.parse(git("cat-file","blob",m[1]))
  }

  need(Object.keys(files).length,"no local native ledger found")
  const v={pin,blobs,files,source:"local committed Git (no live PR search)"}
  v.board=project(v)
  return v
}
return {run,project,collect,prepare,packet,summary,control,transport,local,lookup,brief,prior}
})
