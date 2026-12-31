// Run from the private workspace. Reads committed Git files or an explicit snapshot only.
"use strict"
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm")
try{
  const [configFile,mode="status",arg,...flags]=process.argv.slice(2)
  if(!configFile)throw Error("expected local config file, status|task|prior, and optional --cached")
  const source=fs.readFileSync(path.join(__dirname,"swarm.js"),"utf8")
  const configure=vm.compileFunction("return ("+source+")",["require"])(require)
  const config=JSON.parse(fs.readFileSync(configFile,"utf8")), api=configure(config)
  const cached=[arg,...flags].includes("--cached")
  const view=cached?null:api.local()
  const board=cached?JSON.parse(fs.readFileSync(".swarm-cache/swarm.json","utf8")):view.board
  if(cached){
    if(board.repository!==config.repository||board.repository_id!==config.repository_id||
       board.base!==config.base||board.parent_commit!==config.baseline?.commit||board.parent_zip!==config.baseline?.zip_sha256||
       board.parent_source!==config.baseline?.source_sha256)throw Error("snapshot binding mismatch")
    board.source="cached snapshot"
    console.error("Cached, not live. Snapshot "+board.pin)
  }
  let out
  if(mode==="status")out=[arg,...flags].includes("--json")?board:api.summary(board)
  else if(mode==="task"&&arg)out=cached?board.tasks.find(x=>x.record.task_id===arg):api.brief(view,arg)
  else if(mode==="prior"&&arg)out=api.prior(board,arg)
  if(out==null)throw Error("unknown mode or task")
  console.log(typeof out==="string"?out:JSON.stringify(out,null,2))
  if(board.problems.length)process.exitCode=2
}catch(err){console.error("State unknown: "+err.message);process.exitCode=2}
