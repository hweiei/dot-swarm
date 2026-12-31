# 统一蜂群核心

普通会话和 Dot 都用 [swarm.js](../swarm.js)。中枢与节点先按[部署指南](../DEPLOY.md)核实授权、工具版本、私库及路由。终端使用[同一核心的命令行入口](cli.md)。保留原会话，不派发重复任务。以可信触发或下一次自然决策为检查点。

## 基线选择

配置文件由助手在本地生成。核对仓库的真实数字 ID、目标分支和每个节点的身份。

| 工作类型 | 配置和含义 |
| --- | --- |
| 普通会话 | [chat.json](../examples/chat.json) 省略 baseline。每份任务固定派发前的 Git 提交。后续账本写入不会让任务失效 |
| 固定代码版本 | baseline 使用仅含 commit 的对象。填目标分支历史中核实过的完整提交 |
| 固定源码与归档 | [native.json](../examples/native.json) 使用实测的 source_sha256、zip_sha256。示例值不能直接用于工作 |

每端的配置应一致。基线切换前保存旧身份，协调更新各端配置。current_parent 只反映与本端当前配置的比较。旧任务可以保留已有证据供审阅，或以 result_status 和 claim_kind 均为 blocked 说明受阻，不能冒充新基线结果。无回执且不再继续时由主力 cancel。收到结果后按原基线复核，重新采用时另行复验。

## 从现场恢复

~~~js
const swarm = configure(localConfig).run
text(await swarm({mode:"inbox"}))
text(await swarm({mode:"task", id}))
text(await swarm({mode:"prior", query:"index-cost"}))
~~~

inbox 返回在途和待审摘要，status 返回完整快照，summary 返回文字版。需要额外查询近期 PR 线索时传 search 为 true。传 pin 只读指定版本。task 取原始任务、回执与执行者自报，prior 检索已有决定和理由。检查 problems 后再操作，缺少记录时不推断空闲或自动唤醒。

## 派发与接续

主力先看已有任务和历史决定。保留用户原始目标、竞争性解释、能改变决定的证据、输入可见范围、对照、预算与停止条件。提议阶段可选用 [intake.py](../intake.py) 的 request 生成稳定 request_id。纯 JavaScript 环境由中枢分配并持久保存唯一的 rq- 加 20 位小写十六进制标识，同一请求沿用原编号。实际派发前核对原承诺与本轮授权。

~~~js
const id = "cache-01"
const task = {
  task_id:id, node:"amber", goal:"确定重复查询何时值得建立索引",
  prompt:"沿用已有研究者。只用授权样例，比较相同输入下建表和线性扫描的总耗时。发现结果不一致时先返回最小反例。",
  scope:"authorized-inputs-only",
  question_key:"index-cost", request_id:"rq-0123456789abcdefabcd",
  acceptance:["输出逐项一致","报告建表耗时、查询耗时和交叉点"],
  decision_boundary:"计入建表时间后仍更快，才进入独立复测",
  budget:"20 分钟，单核", deadline:checkpointWithTimezone, relation:"independent"
}
const plan = {mode:"dispatch",tasks:[task]}
text(await swarm(plan))
~~~

将 checkpointWithTimezone 换成真实的未来检查时间，包含时区。检查点不自动停止研究。可以一次给多个不同节点各派一项。独立任务用 independent，接续、复验、替换分别用 followup、replication、replacement 并给 related_task。复验沿用同一问题与基线，替换前明确关闭原任务。已在做同一 ID 时从原现场继续。

所有修改先预览。核实授权、历史命中和占用后，在同一参数中加入 apply 为 true、actor 和 confirm。派发时 actor 用 coordinator，confirm 用批次第一项 ID。发布时 actor 用实际节点名。主力复核、取消和结束用 main。confirm 均为对应的完整任务 ID。这些参数只防误操作，身份与权限由宿主保证。一次派发只开一条 PR，不等待所有节点返回。

## 事件到达

按[事件路由](dots.md)配置本地 policy。用本地接收者身份和可信宿主 webhook 构造参数。单任务策略用本地 task_id，长期策略由核心从真实 PR 和已登记的队列或成果中找出唯一任务。

~~~js
const incoming = {mode:"receive",id:policy.task_id,actor:policy.actor,policy,webhook,pr:number}
const check = await swarm(incoming)
if (check.verification && authorized) {
  const got = await swarm({...incoming,apply:true,confirm:check.verification.task_id})
  if (got.applied) text(got.payload)
}
~~~

核对本次用户授权再决定 authorized。预览不交付任务。首次登记后，任务端只拿自己的简报，成果端拿该次通知的核验记录。重复事件不重新开工。事件可以早于发送方保存 PR 号到达。已登记但工作中断时，查原 task 和执行现场。派发回执尚未确认时先由中枢 reconcile。并发写冲突时读新快照再检查原任务。

## 发布与补证

节点主动固化代码、发现、失败条件、证据版本和复现命令。只提交已审核的相对路径文本文件，最多 100 份、总计 150 万字符，每份最多 30 万字符，至少含 README.md。敏感数据、原始转录、凭据、二进制和压缩包留在原授权环境。大文件保留可访问的私有位置与校验值。自动检查不能替代人工脱敏。

~~~js
const report = {mode:"publish",id,files:reviewedFiles,result:{
  result_status:"complete",task_finished:false,claim_kind:"prototype",
  measured_summary:observations,runtime_legal_status:conditions,
  limitations:limits,recommendation:nextExperiment,reproduce:command
}}
text(await swarm(report))
~~~

result_status 可取 complete、negative、blocked。claim_kind 可取 theory、counterexample、fixed_prefix、prototype、online_ipc、negative、blocked。固定前缀 fixed_prefix 与在线交互 online_ipc 必须另交 input_sha256、prefix_sha256、control、first_difference。可附 measurements、related_evidence、executor 和来源 origin（pr、channel、实际时间）。模型身份仅按自报记录。

- 普通补证用 `{mode:"append",id,label,files,finding}`，保留原证据，不发进度 PR。
- 直接推翻旧判断、改变下一步实验或给出重要反例时，加 notify_reason。已追加的未审证据可用 `{mode:"notify_supplement",id,evidence_commit,reason}`。
- 每份重要补证沿用原结果标题，按任务 ID 与证据提交去重。验证时取该次通知绑定的原始回执和证据。后来追加的内容不能替代当时的记录。

## 主力复核与中断恢复

对同一 pin 的 status 与 `{mode:"inspect",id,pr}` 检查原始回执、证据文件、Git 祖先、分配路径与基线。主力独立复现后作决定。可用 intake.py 的 review_gate(row, inspection) 和 record_decision(gate, kind, reason) 辅助。只读审计须显式传 audit=True，不能冒充回调。对没有通知的普通补证，单独按其提交、路径和 blob 复验，记录 callback_received 为 false。

~~~js
const decision = {evidence_key,decision:"review_only",reason,callback_received:true,formal_state_change:false}
text(await swarm({mode:"record",id,decision,task_finished:false,pr:number,event_id:deliveryId}))
~~~

决定可取 keep_negative、reject_candidate、review_only 或 verify_when_authorized，可附 case 与 reference 供检索。每份证据各审一次。补证不能结束任务。全部审完且确定结束后，用 `{mode:"finish",id,evidence_key:primaryKey,reason}` 释放占用。结束不停止进程。采用候选需主力另行核对当前基线、同条件独立结果、实际预算与执行授权。仅本地 record_decision 能评估采用条件，工具不会自动修改正式项目。

没有成果回执时，用 `{mode:"cancel",id,reason}` 预览。主力查清原任务是否仍在执行、是否有尚未入账的材料，再按授权释放。取消保留原证据和任务号，迟到的任务通知不再启动。不能用取消跳过已有回执。若一个未发送批次有节点被取消，先取消该批其余待发任务，再用新编号派发。已发批次的其他节点继续运行。

中断时查[恢复表](cli.md#中断恢复)。同一证据即使后来收到补充投递，复核也只做一次。

## 离线验收

见[测试和测量](validation.md)。模拟测试不创建真实 PR。真实验收以双方宿主事件、任务、证据和主力复核为准。
