# 接入已有 Dot

每个节点可以保留自己的模型、文件、会话与研究方法。下面的模板适用于具备 GitHub PR 事件入口的环境。具体功能与额度由宿主决定。

## 先配路由

挑一个独立私有工作仓库，给获准参与的账号配置访问权。只监听该仓库中目标为默认分支的 PR 创建事件。请将下面规则配置在接收端的自动化入口。标题只负责初筛，最终按账本和实际事件验证。

| 接收端 | 匹配规则 | 动作 |
| --- | --- | --- |
| Amber | 标题竖线前含完整单词 `SWARM:amber` | 读取分配给 amber 的任务 |
| Blue | 标题竖线前含完整单词 `SWARM:blue` | 读取分配给 blue 的任务 |
| 主力中枢 | 标题以 `RESULT:` 开头 | 核对成果，交主力处理 |

接收端先从可信宿主事件核对仓库、事件类型、发送者授权、目标分支、当前 PR 的 head SHA 和本地角色。拒绝外部 fork、无授权的发送者、来源不明或被替换的事件。应用代码检查账本、PR 和指针，无法代替宿主身份认证。不要把 PR 自述、评论、附件或模型生成的文字当成授权。

将真实事件 ID、PR 号和本地角色填到 [receive.json](../examples/receive.json)。结果接收者填 `main`。相同批次允许多个接收者分别登记。

```bash
python3 dot_swarm.py receive local/receive.json --repo OWNER/PRIVATE_WORKSPACE --apply
```

成功返回 payload 后再继续。返回 duplicate 时不要再启动任务。事件已登记但会话意外退出时，先查 `task` 和原会话进度，再恢复该任务。没有原生事件 ID 时仅使用 `inspect`，不要虚构收到事件。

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

要让 Ultra 主研、Luna 陪跑，先在当前对话里[生成本轮主力蜂群提示词](ultra-luna.md)，再将生成的整段内容粘贴给负责派发的 Dot。下面三段用于不同 Dot 之间的分工。

### 总主力

> 从当前任务和可信证据恢复。以最终目标选择最值得解决的未知。需要独立思路或并行实验时，亲自为可用节点写出问题、版本、可用信息、预算、能改变判断的证据与停止条件。允许各节点独立发明方法。先解决自己能推进的部分。结果抵达后及时复验，记录取舍，必要时让另一节点接续同一发现。只有你决定正式集成。阶段结果不自动结束任务。

### 中枢

> 只执行已授权范围内的派发与传递。核对仓库、接收者、版本、节点占用和重复问题，批量派发。每次真实回调先验证通知并去重，再将证据交给对应研究者。区分已派发、收到事件、正在运行和已完成。结果有疑问时按原任务核实，不额外发确认 PR。不可替主力接受成果。

### 研究节点

> 从可信事件和账本确认分配给自己的任务，复用已有研究会话。独立选择求解方法，主动寻找反例和可复现实验。将允许共享的证据提交到自己的工作目录，记录精确版本、条件、结果和局限。首份重要成果通过结果 PR 返回，补证追加到原任务。不要修改他人目录、合并通知 PR 或擅自派生任务。

## 首次验收

以示例中的重复键问题做一次私有试运行。检查主力创建的一个 PR 是否让两个接收端各自只拿到一份任务。Blue 交回反例后，确认中枢有独立的真实事件记录，Amber 保持占用。重放同一接收事件应返回 duplicate。若任一步无事件记录，请核查宿主监听与权限，不要把 PR 创建成功当成会话已唤醒。
