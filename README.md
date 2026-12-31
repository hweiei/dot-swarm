![Dot Swarm — 主力用一个任务 PR 通知 Amber 和 Blue，Blue 先用结果 PR 回传](docs/assets/dot-swarm.svg)

<p align="center">
  <strong>让各自独立的 ChatGPT Dot 通过 GitHub PR 接力研究。</strong><br>
  一次派发，并行探索。谁先有发现，谁先通知主力。
</p>

<p align="center">
  <a href="docs/dots.md">接入 Dot</a> ·
  <a href="docs/dots.md#可直接采用的提示词">角色提示词</a> ·
  <a href="docs/cli.md">CLI 手册</a> ·
  <a href="docs/english.md">English</a>
</p>

你有几个独立的 Dot，各自保存着不同的上下文、代码和实验环境。一个刚找到反例，另一个还在测性能。**怎样让主力立刻拿到反例，又不打断正在跑的实验？**

Dot Swarm 用两种 PR 传递消息。任务 PR 告诉各节点去研究什么，结果 PR 告诉主力去哪里看证据。完整任务和成果留在私有仓库，通知 PR 只带一个指针文件，无需合并，也不用你在聊天窗口之间复制消息。

> **谁负责唤醒？** 接收方平台监听 GitHub 的 PR 创建事件。Dot Swarm 负责路由、核验、去重和恢复。自动唤醒需要在各接收端[配置监听](docs/dots.md#先配路由)。没有监听也可以手动读取任务。

## 一个反例，怎样改变另一条研究路线？

假设主力想用索引替代线性扫描，让查询更快。两个 Dot 拿到同一版代码，各自回答一个问题。

**① 主力把[两份任务](examples/dispatch.json)放进一个 PR，同时通知两个 Dot。**

```text
SWARM:amber SWARM:blue | cache-01 cache-02
```

| 接收者 | 独立任务 | 主力想看到的证据 |
| --- | --- | --- |
| 🟠 Amber | 建索引到底划不划算？ | 同一批输入，分开测建表和查询耗时 |
| 🔵 Blue | 两种写法总会返回同一个位置吗？ | 最小反例，或已经检验过的范围 |

**② Blue 先用 PR 发回[反例](examples/result.json)。Amber 的实验继续。**

```text
RESULT:blue | cache-02
```

只要两个数就能暴露问题。对数组 `[3, 3]` 查找 `3`，从左到右扫描返回位置 **0**，逐次覆盖的索引返回位置 **1**。

**③ 主力现在就能[记下复核决定](examples/review.json)。** 先把这个反例留作回归测试，要求索引保留第一次出现的位置。等 Amber 的数据回来，再判断修正后的版本是否值得采用。即使原来的索引快十倍，也不能直接替换。

这是一组可在本地回放的示例。Blue 的成果被复核后，任务仍然占用节点，直到主力明确结束它。换一个会话也能分清谁还在做、哪份证据还没看。

## 先跑一遍

只需要 Python 3.10+。下面的演示使用本地样例，无需 GitHub 登录或模型额度，也不会创建真实 PR。

```bash
git clone https://github.com/hweiei/dot-swarm.git
cd dot-swarm
python3 dot_swarm.py demo
```

输出中，每个任务后面的两项分别表示**是否占用节点**和**待复核证据数**。留意最后两行的 `cache-02`。

```text
review [('cache-01', True, 0), ('cache-02', True, 0)]
finish [('cache-01', True, 0), ('cache-02', False, 0)]
```

## 接入自己的蜂群

公开仓库存放工具。实际协作需要另一个**私有 GitHub 工作仓库**，所有写入者应彼此信任。节点名只用于路由，接收端还要核对事件来源和授权。

| 你现在有…… | 从这里开始 |
| --- | --- |
| 多个 Dot，支持 GitHub PR 事件 | [配置双向唤醒](docs/dots.md#先配路由) → [给主力、中枢和节点的提示词](docs/dots.md#可直接采用的提示词) |
| GitHub 连接器和 Python 环境，没有 `gh` | [接入连接器](docs/dots.md#没有-gh-时使用连接器) |
| 终端和 GitHub CLI | [预览任务、派发、交回证据](docs/cli.md#在真实仓库里运行) |
| 已有任务，换了环境或发送超时 | [查看状态](docs/cli.md#读懂任务状态) · [找回原通知，避免重复派发](docs/cli.md#断线竞争与边界) |

<details>
<summary>如何验证这套机制？</summary>

```bash
python3 -m unittest -v
node test_connector.js  # 可选，Node.js 18+
```

测试用模拟 GitHub 覆盖批量路由、重复事件、并发写入冲突、回执丢失与复核。要确认真实 Dot 收到了消息，请按[首次验收](docs/dots.md#首次验收)检查接收端事件。PR 创建成功只能证明通知已发出。

</details>
