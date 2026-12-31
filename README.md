# Dot Swarm

**用 GitHub Pull Request 协调多个独立的 AI 研究助手。**

一个主力提出问题，多个 Dot 在各自的环境里并行研究。谁先找到有价值的证据，谁先发结果 PR。主力可以立即复验、采纳或继续追问，无需等待所有节点结束。

[接入 Dot](docs/dots.md) · [任务与回执示例](examples/) · [English guide](docs/english.md)

```mermaid
flowchart TD
  M["主力选择问题与验收标准"] --> C["中枢核对授权和节点占用"]
  C --> T["任务 PR"]
  T -->|SWARM:amber| A["Amber 测性能"]
  T -->|SWARM:blue| B["Blue 找反例"]
  A --> E["提交可复现证据"]
  B --> E
  E --> R["结果 PR"]
  R -->|RESULT| M
  E -.->|同一任务追加补证| L["Git 账本"]
  M -->|记录判断与结束条件| L
  L -->|换机恢复| C
```

## 两分钟看懂一次协作

需要 Python 3.10+。离线示例只用标准库，不联网，不创建 PR。

```bash
git clone https://github.com/hweiei/dot-swarm.git
cd dot-swarm
python3 dot_swarm.py demo
python3 -m unittest -v
# 可选，使用 Node.js 18+ 测试连接器
node test_connector.js
```

示例中 Amber 测试索引加速，Blue 发现重复键会让结果发生变化。下面两行是模拟的 PR 标题。

```text
SWARM:amber SWARM:blue | cache-01 cache-02
RESULT:blue | cache-02
```

第一次派发只创建一个通知。Blue 交回反例后仍处于占用状态。主力记录处理意见，再明确结束该任务，Blue 才能接新任务。Amber 可以一直继续实验。

## 怎么唤醒

GitHub 保存任务和证据。**唤醒由接收方所在平台的 PR 创建事件监听提供。** 克隆此仓库不会自动注册监听、启动模型或让不同账号获得访问权。有原生监听的环境可以按标题路由到已有会话。没有监听时可手动使用 `inspect` 和 `task` 读取，仍然能恢复工作。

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

有 GitHub CLI 的环境完成 `gh auth login` 后，执行下面的步骤。只有 GitHub 连接器的 Dot 见[接入说明](docs/dots.md)。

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

3. 节点先把获准共享的证据提交到私有工作仓库默认分支，更新 `local/result.json` 的 commit、path 和 summary。首次发布会创建结果 PR，后续补证使用 `append`，换用新的提交或路径。补证不会单独唤醒主力。

```bash
python3 dot_swarm.py result local/result.json --repo "$repo" --apply
python3 dot_swarm.py status --repo "$repo"
```

4. 主力用实际 PR 号执行 `inspect`。逐项检查证据，在 `local/review.json` 填入 status 输出的真实 unreviewed 摘要值和决定。示例中的摘要只用于离线演示。

```bash
python3 dot_swarm.py inspect 2 --repo "$repo"
python3 dot_swarm.py review local/review.json --repo "$repo" --apply
python3 dot_swarm.py finish local/finish.json --repo "$repo" --apply
```

判断可选 `verify`、`retain`、`reject`、`integrate`，仅记录意见。没有自动合并、部署或执行证据的功能。每一份补证都需要对应判断。任务无结果时也可明确写明取消原因再结束。

## 断线、竞争与边界

- 写入先把任务和通知意图一起提交到 `.swarm/ledger.json`，再从这个提交创建只含一个新增指针文件的 PR。**不要合并通知 PR**。发现远端已前进时，非强制更新会失败，重新读取状态。
- 看到 `uncertain` 时在 GitHub 按 `dot-swarm/<通知键>` 查找已有 PR，确认后用 `python3 dot_swarm.py reconcile 真实PR号 --repo "$repo" --apply` 补记。若仅分支存在，检查指针后用账本原始标题手动开一次 PR。若连分支都没有，先由中枢核实失败，以明确取消或离线复核处理。无自动重发或恰好一次送达保证。
- 适合小型互信团队。角色名用于路由，不能证明身份。参与者共享账本可见性。凭据、敏感记录与未授权数据不得进入任务、摘要或 PR。GitHub 的文件身份检查无法替代实验复现。
- 单账本设计便于审查与迁移，适合短任务描述。大型日志和源码独立归档。账本接近上限时，先收尾并归档，再用新的私有工作仓库继续。

## 验证范围

测试使用合成输入与模拟 GitHub，覆盖分批回传、重复事件、过期写入、错误来源、回执丢失和独立复核。真实唤醒取决于接收端的事件能力、授权、配额和会话状态。建议先在私有测试仓库跑一条无副作用的任务。
