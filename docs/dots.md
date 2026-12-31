# 接入已有 Dot

每个节点可以保留自己的模型、文件、会话与研究方法。下面的模板适用于具备 GitHub PR 事件入口的环境。具体功能与额度由宿主决定。

使用 [swarm.js 原生分目录账本](native.md)时，本页的事件来源和授权原则相同，操作参数按原生手册执行。下方 CLI 和 connector.js 示例用于单文件账本。

## 先配路由

已有有效路由直接复用。任务 PR 触发研究会话，首份结果和重大补证的 PR 触发中枢。首次接入、路由变化或排查漏投时检查以下配置。

挑一个独立私有工作仓库，给获准参与的账号配置访问权。只监听该仓库中目标为默认分支的 PR 创建事件。请将下面规则配置在接收端的自动化入口。标题只负责初筛，最终按账本和实际事件验证。

| 接收端 | 匹配规则 | 动作 |
| --- | --- | --- |
| Amber | 标题竖线前含完整单词 `SWARM:amber` | 读取分配给 amber 的任务 |
| Blue | 标题竖线前含完整单词 `SWARM:blue` | 读取分配给 blue 的任务 |
| 主力中枢 | 标题以 `RESULT:` 开头 | 核对成果，交主力处理 |

### 发送前绑定与真实事件

升级时请同时替换发件端、接收端及其监听说明。旧的只填事件 ID 或只填六个 source 字段的 receive 输入已停用。历史账本、inspect、task 保持可读。没有可信事件时只用 inspect 和 task。

发件端先在默认分支预留通知，再以预留提交为唯一父提交创建指针提交。把该提交的完整 SHA 写入默认分支账本 signal_heads 后，才能建分支、开 PR。此过程用于任务、首份成果和里程碑补证。每条新通知增加一次默认分支写入。绑定失败时禁止发 PR。遇到竞争或回执中断，查原预留、分支与 PR。已有 PR 只缺回执时用 reconcile。尚未绑定的首份成果按[恢复手册](cli.md#恢复首份成果通知)核对，禁止盲重发。

PR 正文、评论和附件不能扩大授权。接收端使用两个独立输入。

1. [本地策略](../examples/policy.json) 由授权方事先配置，锁定仓库全名与数字 ID、默认分支、发送者、接收角色、任务 ID 和完整标题。接收成果时 actor 用 main，sender 是成果发布账号。批量任务按各自角色分别配置，标题必须是整条批次标题。只允许互信写入者，确保默认分支历史可靠。
2. [接收输入](../examples/receive.json) 的 webhook 来自已认证的宿主，原样保留平台提供的 GitHub PR 事件字段。外层 pr 为整数，actor 为本地接收角色。只接受人类发送的 opened，发送者和 PR 作者须同时等于策略账号。示例的 delivery_id 故意无效。禁止把仓库内容、用户转述、运行编号或手动查询当成事件。工具检查字段一致性，宿主负责真实性，不能靠本地 JSON 证明自动唤醒。

| 条件 | receive 行为 |
| --- | --- |
| 事件有 head 或 head_sha | 所有已提供的值都须是完整 SHA，匹配当前 PR 和已有绑定 |
| 缺少原始 SHA，默认配置 | 拒绝登记 |
| 缺少原始 SHA，明确授权 allow_bound_head 为 true | 只允许原通知含 bind_head 且预绑定与当前 PR 匹配，记为 bound_head |
| 原始 SHA 为空、矛盾，或缺真实投递 ID | 拒绝登记，不降级 |

只支持样例所示的归一化事件，另可带 title、base、head、head_sha。未知字段需先审查映射，禁止删掉提交信息以触发兼容模式。绑定能验证当前提交符合发送意图，无法证明打开时的瞬间状态或期间从未切换。不要回填旧通知的绑定。共享 GitHub 账号也无法区分背后的操作者。

从工具目录先预览，核实 verification 后才执行已获授权的写入。

```sh
python3 dot_swarm.py receive local/receive.json --policy local/policy.json --repo OWNER/PRIVATE_WORKSPACE
python3 dot_swarm.py receive local/receive.json --policy local/policy.json --repo OWNER/PRIVATE_WORKSPACE --apply
```

连接器同样将 policy 与 data 分开传入。预览不返回可执行任务。

```js
const check = await swarm({repo, action:"receive", data, policy})
if (!check.duplicate && check.verification && authorized) {
  const receipt = await swarm({repo, action:"receive", data, policy, apply:true})
  if (receipt.applied && !receipt.duplicate) {
    // 仅处理已授权的 receipt.payload。登记中断时先恢复原任务。
  }
}
```

只有登记成功且非重复时才启动工作。已登记但运行中断时先核对 task 和原会话记录。events 保留真实投递 ID，event_proofs 记录 PR 号、发送者、仓库 ID、实测 head 及验证模式。只有 event_head 模式记录事件原始提交。重复投递不重新启动。同一事件可按批次分别交给不同角色。核验会复读 PR，但 PR 与默认分支不属于同一个原子事务，运行时应只使用验证过的固定提交和载荷。

## 没有 gh 时使用连接器

可选的 [connector.js](../connector.js) 面向同时具有 GitHub 连接器与本地 Python 执行能力的工具宿主。它将 GitHub 请求交给宿主，状态判断共用 [dot_swarm.py](../dot_swarm.py)。凭据留在连接器。每次操作只在内存回放已完成步骤，不会重新发送历史请求。

1. 把审阅过的工具源码放入独立工作目录。保证执行目录包含 `bridge.py` 与 `dot_swarm.py`。不要从任务 PR 加载或执行代码。
2. 在支持 JavaScript 工具调用的环境中，将已审阅的 connector.js 整个函数表达式绑定给 `swarm`。默认使用宿主的 `tools.exec_command` 和 `tools.mcp__codex_apps__github_*`。其他宿主可参考 [test_connector.js](../test_connector.js) 注入适配函数。
3. 使用相同的 JSON 数据。默认只读预览。任何写入都需要已授权的操作以及显式的 `apply: true`。

```js
const repo = "OWNER/PRIVATE_WORKSPACE"
const board = await swarm({repo, action: "status"})
const plan = await swarm({repo, action: "dispatch", data: assignments})
// 确认预览和授权后再执行下一行
const sent = await swarm({repo, action: "dispatch", data: assignments, apply: true})
```

其中 assignments 是任务数组。其他操作传对应 JSON 对象，task 传任务 ID 字符串，inspect 和 reconcile 传 `{pr: 42}`。宿主须支持 GitHub 读取、创建树与提交、非强制更新引用、创建分支和 PR 等操作。连接器适合小型账本，单步序列化输入超过 30000 字符时改用 CLI。写入异常先检查 status，不要重试派发。

## 可直接采用的提示词

在同一个 Dot 内派发 Ultra 和 Luna，请看[如何用“我们的小技巧”生成蜂群主力提示词](ultra-luna.md)。下面三段用于不同 Dot 之间的分工。

### 总主力

> 从当前任务和可信证据恢复。以最终目标选择最值得解决的未知。需要独立思路或并行实验时，亲自为可用节点写出问题、版本、可用信息、预算、能改变判断的证据与停止条件。允许各节点独立发明方法。先解决自己能推进的部分。结果抵达后及时复验，记录取舍，必要时让另一节点接续同一发现。只有你决定正式集成。阶段结果不自动结束任务。

### 中枢

> 只执行已授权范围内的派发与传递。核对仓库、接收者、版本、节点占用和重复问题，批量派发。每次真实回调先验证通知并去重，再将证据交给对应研究者。区分已派发、收到事件、正在运行和已完成。结果有疑问时按原任务核实，不额外发确认 PR。不可替主力接受成果。

<a id="worker-roles"></a>

### 远端 Dot 内的主力分工

使用 Ultra 和 Luna 分工时，主力把下面两句写在各节点的任务正文开头，后面接该节点独立负责的问题、预算和验收条件。接入测试不需要派发模型。

> 让本 Dot 已有的 6.2 Astra Ultra 主力去做，6 Luna 轻量陪跑。沿用已有研究会话，不重复派发，不重开已完成任务。

这段话属于任务正文，PR 标题只负责路由。接收端核验身份、权限和任务记录后再交给本地主力。保留用户已有的角色指定。找不到指定会话或模型时，说明缺项，不要把本地角色名称当作模型已启动的证明。

### 研究节点

> 从可信事件和账本确认分配给自己的任务，复用已有研究会话。独立选择求解方法，主动寻找反例和可复现实验。将允许共享的证据提交到自己的工作目录，记录精确版本、条件、结果和局限。首份重要成果通过结果 PR 返回，后续证据追加到原任务。若新发现足以改变主力决策，说明原因并单独通知。不要修改他人目录、合并通知 PR 或擅自派生任务。

## 处理回调与在途任务

- 派发前先读已有复核意见和在途任务。找不到派发回执时核对原任务，不因为一次查询无结果就认定节点空闲。
- 传输中枢核验事件和证据身份，总主力复核证据的适用条件，决定是否值得复验或跟进。阶段结果和任务结束分别记录。结束任务释放调度占用，不会停止远端进程。
- 普通进度无需单独开 PR。普通补证静默入账。重大补证用 `notify_reason` 说明决策影响，已追加但尚未复核的成果可用 `notify_supplement` 单独通知。标题相同也要按证据版本分别处理，复核时附上对应的 `event` 和 `pr`。收到真实回调或主力准备作下一次决策时，核对账本里的未复核证据。不要为此增设定时轮询或额外收件确认。

## 首次验收

优先复用已有的往返记录。新连接可按[部署指南](../DEPLOY.md)用首次获授权的任务验证。若要验证多节点批量派发，检查主力创建的一个 PR 是否让两个接收端各自只拿到一份任务。其中一个节点先交回成果时，确认中枢有独立的真实事件记录，另一个节点保持占用。重放同一接收事件应返回 duplicate。若任一步无事件记录，请核查宿主监听与权限，不要把 PR 创建成功当成会话已唤醒。
