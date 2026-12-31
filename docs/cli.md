# Dot Swarm 操作手册

[项目首页](../README.md) · [自动部署](../DEPLOY.md) · [配置 Dot 监听](dots.md) · [示例数据](../examples/)

## 先在本地试跑

从项目根目录执行，使用 Python 3.10+。不需要登录。演示只结束其中一个任务，另一个节点保持占用。

```sh
python3 dot_swarm.py demo
python3 -m unittest -v
node test_connector.js  # 可选，需要 Node 18+
```

本地测试使用模拟 GitHub。真实接入需分别验证接收端和中枢的事件记录。使用 CLI 访问真实仓库需要已登录的 GitHub CLI。

## 升级现有工作区

更新两端程序和监听提示词。receive 需要[独立策略和原生事件](dots.md#发送前绑定与真实事件)，旧版仅传 event 或 source 的调用会被拒绝。历史账本仍可读取。status 的 receive_mode 和 callback_mode 分别显示任务和成果的核验模式。无记录或旧记录可能为空。

## 读懂任务状态

| 环节 | 持久记录 | 能确认的事实 |
| --- | --- | --- |
| 派发 | 任务、基线版本、预算、验收条件 | 节点已被预留 |
| 通知 | 指针分支、PR 号及标题 | GitHub 已有该通知 |
| 接收 | 由可信事件入口提供的事件 ID 与接收者 | 接收端登记了事件 |
| 成果 | 提交、文件路径、blob SHA、摘要 | 指向可定位的文件 |
| 复核 | 证据摘要值、判断及原因 | 主力处理过该版本 |
| 结束 | 明确的结束原因 | 节点可以再分配 |

## 在真实仓库里运行

把这个公开项目作为工具。**请另建一个已初始化、只允许可信参与者写入的私有 GitHub 工作仓库**，使用简单的默认分支名，例如 `main`。CLI 拒绝公开工作仓库。运行账户需要读写该工作仓库的内容和 PR。默认分支须允许更新账本。不要为此削弱已有生产项目的保护规则。

有 GitHub CLI 的环境完成 `gh auth login` 后，执行下面的步骤。只有 GitHub 连接器的 Dot 见[接入说明](dots.md)。

```bash
mkdir -p local
cp examples/*.json local/
repo=OWNER/PRIVATE_WORKSPACE
python3 dot_swarm.py status --repo "$repo"
```

1. 编辑 `local/dispatch.json`。两个示例的 baseline 都要换成实际参考源码的完整提交 SHA。主力负责确认版本和范围。节点名、任务 ID、问题标识使用小写字母、数字、连字符。可用 `follows` 引用已有任务 ID。
2. 先预览，确认后才加 `--apply`。下列写命令会真实修改私有工作仓库。

```bash
python3 dot_swarm.py dispatch local/dispatch.json --repo "$repo"
python3 dot_swarm.py dispatch local/dispatch.json --repo "$repo" --apply
python3 dot_swarm.py task cache-02 --repo "$repo"
```

3. 节点收到宿主事件后，按[事件核验说明](dots.md#发送前绑定与真实事件)分别准备本地策略和真实事件输入。预览通过后再登记，只有成功登记且未重复时才开工。中枢收到成果事件时也用同样流程，换成对应的策略和事件。

```sh
python3 dot_swarm.py receive local/receive.json --policy local/policy.json --repo "$repo"
python3 dot_swarm.py receive local/receive.json --policy local/policy.json --repo "$repo" --apply
```

4. 节点把获准共享的证据提交到私有工作仓库默认分支，更新 `local/result.json` 的 commit、path 和 summary。首次发布会创建结果 PR，后续补证使用 `append`，每份证据使用新提交。新增文件须在 `results/<节点代号>/` 内。重大补证可单独通知，见下节。

```bash
python3 dot_swarm.py result local/result.json --repo "$repo" --apply
python3 dot_swarm.py status --repo "$repo"
```

5. 下面的 2 仅为示例，主力用实际 PR 号执行 `inspect`。逐项检查证据，在 `local/review.json` 填入 status 输出的真实 unreviewed 摘要值和决定。示例中的摘要只用于离线演示。

```bash
python3 dot_swarm.py inspect 2 --repo "$repo"
python3 dot_swarm.py review local/review.json --repo "$repo" --apply
python3 dot_swarm.py finish local/finish.json --repo "$repo" --apply
```

判断可选 `verify`、`retain`、`reject`、`integrate`，仅记录意见。没有自动合并、部署或执行证据的功能。每一份补证都需要对应判断。任务无结果时也可明确写明取消原因再结束。

## 发布与补证

同一组操作适用于 CLI 和连接器。只对已授权的工作使用写入选项。升级前统一所有参与者的工具版本。旧账本可继续读取，新登记的证据按节点目录隔离并按提交去重。

| 操作 | 输入和行为 |
| --- | --- |
| `prior` | 传查询字符串，匹配已复核的问题、摘要、任务号和理由，最多返回八项。派发预览也按问题标识列出历史命中。 |
| `dispatch` | 可传唯一 `request_id`。用 `relation` 表明 independent、followup、replication 或 replacement。后三者用 `follows` 指定原任务。复验须同问题、同基线并使用空闲节点。替换须先结束原任务。 |
| `publish` | 传 `id`、`node`、`summary` 和 `files`（文件名到 UTF-8 正文的映射，含 README.md）。主文件记录输入、基线、复验步骤、结果与局限。保存到 `results/<node>/<id>/first/`，登记并通知。补证另给新 `label`。目录已存在时仅允许完全相同的内容恢复未登记的发布。 |
| `result` / `append` | 自行提交材料时使用。填真实的 `commit`、`path`，其余见[样例](../examples/result.json)。可传 `baseline` 与任务核对。与 publish 二选一。 |
| `notify_supplement` | 对已入账、尚未复核的补证，传 `id`、`node`、`commit`、`reason`。首次结果须已绑定 PR。若已有发送意图，只返回原通知状态。 |
| `review` / `finish` | 每份证据按 status 中的摘要值独立复核。真实回调可同时传 `pr`、`event` 绑定对应的接收记录。全部审完后另行结束任务。 |

普通补证只登记。重大补证可在 append 或带新 label 的 publish 中附 `notify_reason`，说明会改变哪项决定。它会使用相同标题、新的指针分支和独立通知键。用实际 PR 号核对，不能只看标题。status 的 `received` 表示任务接收记录，`evidence` 中分别列出每份证据的 PR、回调与复核状态。事件的真实性仍取决于[可信宿主](dots.md#先配路由)。

publish 只收平铺文本文件，支持 md、txt、json、csv、py、cpp、cc、hpp、h，最多 100 个文件、合计 150 万字符。连接器还受单次调用大小限制。发送中断先查状态，已登记的成果只核对原通知。

## 断线、竞争与边界

- 写入先把任务和通知意图一起提交到 `.swarm/ledger.json`，再从这个提交创建只含一个新增指针文件的 PR。**不要合并通知 PR**。发现远端已前进时，非强制更新会失败，重新读取状态。
- 看到 `uncertain` 时在 GitHub 按 `dot-swarm/<通知键>` 查找已有 PR，确认后用 `python3 dot_swarm.py reconcile 真实PR号 --repo "$repo" --apply` 补记。若仅分支存在或查不到 PR，保留占用，核对发送意图和实际 PR 号，不能仅凭搜索无结果再开一条。无自动重发或恰好一次送达保证。
- 适合小型互信团队。角色名用于路由，不能证明身份。参与者共享账本可见性。凭据、敏感记录与未授权数据不得进入任务、摘要或 PR。GitHub 的文件身份检查无法替代实验复现。
- 单账本设计便于审查与迁移，适合短任务描述。大型日志和源码独立归档。账本接近上限时，先收尾并归档，再用新的私有工作仓库继续。

## 恢复首份成果通知

先在原研究会话查看 `status`、原任务和分支 `dot-swarm/result-<任务ID>` 的全部 PR（含已关闭）。核实原发布进程已经停止。不要重新解题、再次 publish 或创建第二份成果。

| 现状 | 处理 |
| --- | --- |
| 已有 PR | 用真实编号 inspect。仅缺 PR 回执时按上节 reconcile。此操作不会登记投递。 |
| 已有绑定或分支，找不到 PR | 保留占用，核对 GitHub 与原会话的发送结果。恢复命令会拒绝发送。 |
| 只有首份成果的发送意图，尚未绑定 | 在原发布授权内预览 resume_result。下列检查通过才可继续。 |

从 status 取当前主分支 `pin` 和该成果的 `evidence` 摘要，连同原任务 id 和 node 填到 [resume_result.json](../examples/resume_result.json)。程序会从父版本重建预留，要求当前提交恰好是原始预留、只有一份未审成果、证据匹配、没有绑定、回调、同名分支或历史 PR。任何不确定均应停止。该命令不适用于任务派发、补证或旧通知。

```sh
python3 dot_swarm.py resume_result local/resume_result.json --repo "$repo"
# 仅当内容和授权都确认后执行
python3 dot_swarm.py resume_result local/resume_result.json --repo "$repo" --apply
```

连接器使用相同的 action 和 data。先用默认预览，核对后才传 apply: true。若触及连接器大小限制，切换至相同版本的 CLI 重新核查。此命令已通过模拟中断测试。恢复仍可能因竞争或网络中断失败，请从头核对现状，勿自动重试。

## 验证范围

测试使用合成输入与模拟 GitHub，覆盖分批回传、重复事件、过期写入、错误来源、回执丢失和独立复核。真实唤醒取决于接收端的事件能力、授权、配额和会话状态。建议先在私有测试仓库跑一条无副作用的任务。
