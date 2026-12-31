// GitHub CLI transport for the same reviewed expression used in a tool host.
// No dispatch, ledger or event decisions live in this adapter.
"use strict"
const fs=require("node:fs"), path=require("node:path"), vm=require("node:vm")
const {execFileSync}=require("node:child_process")
function rest(endpoint,method="GET",data){
  const args=["api","--hostname","github.com","-X",method,endpoint]
  if(data)args.push("--input","-")
  const output=execFileSync("gh",args,{input:data?JSON.stringify(data):undefined,
    encoding:"utf8",maxBuffer:64*1024*1024,timeout:60000})
  return JSON.parse(output)
}
function transport(repo,request=rest){
  const root="repos/"+repo, url="https://api.github.com/"+root+"/"
  return async (op,a)=>{
    if(op==="fetch"){
      if(!a.url.startsWith(url))throw Error("unexpected repository")
      return {content:JSON.stringify(await request(a.url.slice("https://api.github.com/".length)))}
    }
    if((a.repo_full_name||a.repository_full_name)!==repo)throw Error("wrong repository")
    const get=p=>request(root+p)
    const post=(p,data)=>request(root+p,"POST",data)
    switch(op){
      case "get_repo":{
        const x=await get("")
        return {...x,repository_full_name:x.full_name}
      }
      case "fetch_file":{
        const name=a.path.split("/").map(encodeURIComponent).join("/")
        const f=await get("/contents/"+name+"?ref="+a.ref)
        if(f.type!=="file"||f.encoding!=="base64")throw Error("small Git file required")
        return {sha:f.sha,content:Buffer.from(f.content,"base64").toString("utf8")}
      }
      case "search_prs":{
        const q=encodeURIComponent("repo:"+repo+" is:pr "+a.query)
        const x=await request("search/issues?q="+q+"&sort=created&order=desc&per_page=100")
        if(x.incomplete_results)throw Error("incomplete PR search")
        return {issues:x.items.map(p=>({title:p.title,body:p.body,issue_number:p.number}))}
      }
      case "list_pr_changed_filenames":
        return {filenames:(await get("/pulls/"+a.pr_number+"/files")).map(x=>x.filename)}
      case "get_pr_info":{
        const x=await get("/pulls/"+a.pr_number)
        return {...x,base:x.base.ref,head:x.head.ref,head_sha:x.head.sha,base_sha:x.base.sha,
          head_repo_id:x.head.repo?.id,head_repo_full_name:x.head.repo?.full_name,url:x.html_url}
      }
      case "compare_commits":return get("/compare/"+a.base+"..."+a.head)
      case "create_tree":return post("/git/trees",{base_tree:a.base_tree_sha,tree:a.tree_elements})
      case "create_commit":return post("/git/commits",{tree:a.tree_sha,parents:[a.parent_sha],message:a.message})
      case "create_branch":return post("/git/refs",{ref:"refs/heads/"+a.branch_name,sha:a.sha})
      case "create_pull_request":return post("/pulls",{base:a.base,head:a.head,title:a.title,body:a.body,draft:false})
      case "update_ref":{
        const ref="/git/ref/heads/"+a.branch_name
        if(a.force!==false||(await get(ref)).object.sha!==a.expected_sha)throw Error("branch changed")
        const r=await request(root+"/git/refs/heads/"+a.branch_name,"PATCH",{sha:a.sha,force:false})
        return {success:r.object.sha===a.sha}
      }
      default:throw Error("unsupported GitHub operation")
    }
  }
}
module.exports={transport}
if(require.main===module)(async()=>{
  const [configPath,mode="inbox",file,flag]=process.argv.slice(2)
  if(!configPath||flag&&flag!=="--apply")throw Error("node gh.js CONFIG MODE [INPUT.json] [--apply]")
  const read=p=>JSON.parse(fs.readFileSync(p,"utf8"))
  const config=read(configPath),o=file?read(file):{}
  const configure=vm.runInThisContext(fs.readFileSync(path.join(__dirname,"swarm.js"),"utf8"))
  if(o.dir||o.policy)throw Error("use a separate local policy in the configuration")
  const result=await configure(config).run({...o,mode,policy:config.policy,apply:flag==="--apply"},transport(config.repository))
  console.log(JSON.stringify(result,null,2))
})().catch(e=>{console.error(e.message);process.exitCode=1})
