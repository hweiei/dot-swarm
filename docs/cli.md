# 终端操作与恢复

双会话和 Dot 均使用 [swarm.js](../swarm.js)。工具宿主可以[直接调用](native.md)。以下命令面向维护者，无需让普通用户执行。

## 先在本地试跑

Node.js 18+ 可运行 `node test_workflow.js` 和 `node bench.js 30`，不使用凭据或联网。完整回归另需本地 Git 和 Python 3.10+，见[验证记录](validation.md)。

## 通过 GitHub CLI 操作

[gh.js](../gh.js) 把同一核心的操作映射到已登录的 gh。它不安装监听器。先用本地配置确认身份和授权。配置与输入都应位于私有环境。receive 另从配置顶层 policy 读取独立策略，禁止从事件推断权限。

~~~sh
node gh.js local/config.json probe
node gh.js local/config.json inbox
node gh.js local/config.json prior local/query.json
node gh.js local/config.json dispatch local/batch.json
node gh.js local/config.json dispatch local/batch.json --apply
node gh.js local/config.json receive local/delivery.json
node gh.js local/config.json publish local/report.json
node gh.js local/config.json inspect local/inspection.json
node gh.js local/config.json record local/review.json
node gh.js local/config.json finish local/finish.json
~~~

输入均为 [run 参数](native.md) 去掉 mode、policy 和 apply 后的 JSON 对象。例如 prior 传 query，inspect 传 id 和 pr。只有末尾 `--apply` 才会远端写入。预览后在授权范围内追加 actor 与 confirm，核实目标再执行。

| 操作 | 输入参考 | 写入身份和确认值 |
| --- | --- | --- |
| dispatch | [任务](../examples/dispatch.json) | coordinator 与首项任务号 |
| receive | [事件](../examples/receive.json) | 本地角色与预览核实的任务号 |
| publish、append、notify_supplement | [首份成果](../examples/result.json) | 节点规范名与任务号 |
| record | [复核](../examples/review.json) | main 与任务号 |
| finish、cancel | [结束](../examples/finish.json) 或任务号和取消原因 | main 与任务号 |

在已检出的私库根目录，用 `node /path/to/native_cli.js /path/to/config.json status --json` 看当前提交，也可用 task 加编号或 prior 加检索词。有本地命令和 Python 时，宿主可向 status 传 dir（已存在的工作目录名），原子保存 .swarm-cache/swarm.json。终端加 `--cached` 显式读旧快照。缓存需在工作私库中排除提交。所有本地视图都不能证明刚刚发生了自动唤醒。

## 中断恢复

先查 inbox、task、原发布者和已有 PR。GitHub 搜索可能滞后或遗漏。已知 PR 号就直接传 pr。切勿通过强推、重复派发或伪造事件恢复。

| 观察 | 核对及恢复 |
| --- | --- |
| send_pending、send_uncertain | 中枢预览 `{mode:"reconcile",kind:"dispatch",id}`。id 用批次第一项，可从 reconcile_id 找到 |
| 已有文件，尚无回执 | 原节点按同 ID、原文件和原结论恢复 publish。内容冲突时停止 |
| 首份成果有回执，未确认通知 | 原节点预览 `{mode:"reconcile",kind:"result",id}`，必要时附 pr |
| 重大补证中断 | 原节点再次传原 notify_supplement 的 id、evidence_commit、reason，可附 pr |
| 预览返回 ready、resume_prepared | 未取得开 PR 的发送权。核实原进程，按原授权执行。已准备的通知会核对分支、历史 PR 和原提交，再竞争唯一发送权 |
| inspect_existing 或 send_uncertain | 可能已提交开 PR 请求。只核对原 PR。无法确认时保留占用。即使查询无结果也不再次发送 |
| PR 已有而事件缺失 | 查原会话和监听。inspect、reconcile 都不能生成原生投递证明 |
| 并发更新、迟到或重复事件 | 重新读取原任务。已登记的投递按现场接续。未登记且仍授权的原事件可以重新核验。分支并发写入不强推 |
| 节点无回执且失联 | 主力核实失联和在途材料后按授权 cancel。另派时用新 ID 和 replacement。取消不会终止远端进程 |
| 已有回执但尚未结束 | 逐份复核。即使没有自动通知，也可在授权内按原提交人工复核，标记 callback_received 为 false。全部审完再 finish |

原生旧版本没有 prepared 标记的发送意图一律视为可能已发。取得发送权到实际调用之间若崩溃，无法单靠 Git 断定发没发。保留原记录，等待权威确认。没有事件时不承诺即时发现漏投。

## 旧工作区

先固定现有工具版本。升级前的公开快照是 [4d49bd4](https://github.com/hweiei/dot-swarm/tree/4d49bd444e1b9737a5771677a4e996cf98f5f061)。备份原私库和本地策略。所有发送者、接收者协调切换，不能混用工具写入。

1. probe 返回 native 时沿用原配置、队列、发件箱和证据。原生已有任务无需转换。若旧发送方还在运行，先用原版完成在途通知，再统一切换。
2. 发现 .swarm/ledger.json 且未迁移时，先用 `{mode:"legacy"}` 查看状态，附 id 可查看原任务、回执、事件和绑定。用 `{mode:"migrate"}` 只读预览。保留原有监听和授权，使用[原版 CLI](https://github.com/hweiei/dot-swarm/blob/4d49bd444e1b9737a5771677a4e996cf98f5f061/docs/cli.md)完成或明确取消在途任务，核实所有不确定通知。不要用旧连接器反复提交大账本。
3. 只有旧发布者已全部停止、历史已复核、预览 ready 且用户授权迁移时，才由主力执行 `{mode:"migrate",apply:true,actor:"main",confirm:preview.blob,expected_pin:preview.pin,writers_stopped:true}`。只新增一个固定旧账本身份的索引。原文件、历史证据和旧回调均保留，旧编号不能复用。索引只检查格式、完成状态、复核数量和通知绑定，不重算旧版证据摘要。先用原版逐条核对证据与决定。旧文件发生变化时停止新写入，核对两个历史。
4. 通过 legacy、task、prior 检查旧任务，新任务从原生队列派发。旧事件不会当作新授权。mixed、未知或无法安全结束旧任务时，原库和原工具继续保留。若需独立开工，另选已授权的新私库，不复制在途任务。

工具版本回退只恢复旧代码，不能让旧工具理解新增记录。已有新任务时保留其原读写版本和分支。禁止回滚或覆盖工作私库。
