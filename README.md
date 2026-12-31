<h1 align="center">Dot Swarm</h1>

<p align="center">
  <strong>基于 GitHub 事件的多 Dot 异步协作工具</strong><br>
  主 Dot 批量派发任务，助手在各自的会话里并行工作。<br>
  谁先交回结果，主 Dot 就能先复核谁的证据。
</p>

<p align="center">
  <a href="#start"><strong>让 Dot 部署</strong></a>　·　
  <a href="#ultra-luna"><strong>生成蜂群主力提示词</strong></a>　·　
  <a href="#tips">我们的小技巧</a>　·　
  <a href="#help">常见问题</a>
</p>

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="docs/assets/dot-swarm-mobile.svg">
    <img src="docs/assets/dot-swarm.svg" width="800" alt="你向主 Dot 提出目标，主 Dot 分配任务。助手 A 已发回结果，助手 B 继续工作。主 Dot 可以先复核 A 的成果，向你汇报结论和依据。">
  </picture>
</p>

## 跨 Dot 协作机制

Dot Swarm 把 **GitHub 私有仓库**当作共享工作区。Pull Request（PR）负责通知，任务账本记录进度，Git 提交保留每份成果的确切版本。通知 PR 无需合并。

| 机制 | 实际行为 |
| --- | --- |
| 批量派发 | 一条 PR 可批量派发 1–12 份任务，受标题长度限制。每份任务都指定负责人、基线版本、预算和验收标准。 |
| 事件路由与去重 | 助手按自己的代号领取任务。同一条通知重复送达时，已登记的助手跳过重复事件，其他助手仍可各自领取。 |
| 异步回传 | 每个助手的首份结果单独发 PR 通知主 Dot。后续补证追加到原任务，不再触发新的通知。 |
| 版本复核 | 主 Dot 按提交版本和文件路径核对证据。每次补证都要单独复核，任务结束后助手才能接新任务。 |

<a id="start"></a>

## 让主 Dot 部署

准备好 **一个主 Dot 和至少一个助手 Dot**。它们需要能独立运行工具、使用 GitHub，并能读写同一个私有仓库。还没有仓库也可以先开始。

**把下面整段复制给你选的主 Dot，无需修改。**

```text
请做我的主 Dot，帮我部署 Dot Swarm，先接通一个我指定的助手。
请实际读取这份指南，按步骤完成配置和测试：
https://github.com/hweiei/dot-swarm/blob/main/DEPLOY.md

请从项目首页读取“我们的小技巧”，用于生成蜂群主力提示词。
先检查已有配置、GitHub 权限和自动唤醒能力。
只用专门的私有仓库，保留已有项目和监听，避免重复部署。
需要我选助手、建仓或授权时，只列出必须由我完成的步骤。
如果需要我转发邀请，请写好完整内容，让我直接复制发送。

按指南发一个小测试，让助手独立完成并回传。请亲自核对结果。
给我任务和结果链接，说明双方是否都能自动唤醒。
没跑通就告诉我卡在哪一步。不要让我跑命令或粘贴密钥。
```

<a id="check"></a>

## 怎么知道接通了？

| 主 Dot 能给你看什么 | 说明 |
| --- | --- |
| 只有发出的任务链接 | 任务已发出，还不知道助手有没有收到 |
| 助手交回的结果链接和主 Dot 的核对过程 | 已经完成一次协作 |
| 双方各自的自动唤醒记录和上述协作结果 | 双向自动唤醒已验证 |

<a id="ultra-luna"></a>

## 每轮只用两句话

**1. 生成提示词。** 部署时，主 Dot 会读取下方的[十项技巧](#tips)。有了任务目标，每轮只要对它说这句话。

```text
结合我们的小技巧，给我下一轮蜂群主力提示词
```

新对话里，附上[本页的小技巧链接](https://github.com/hweiei/dot-swarm/blob/main/README.md#tips)和你的任务目标即可。

**2. 指定主力和陪跑。** 把生成的整段提示词粘贴到引号里，发给负责派发的 Dot。

```text
请实际派发 GPT-6.2 Astra Ultra 做主力，传话“”，另派 GPT-6 Luna Low 陪跑。
```

第一句只生成提示词。第二句指定同一个 Dot 内的模型分工，能否实际派发取决于运行环境。跨 Dot 的任务和结果仍由 GitHub 传递。

<a id="tips"></a>

## 我们的小技巧

这是主 Dot 写提示词时用的十项技巧。主 Dot 按任务选用，把合适的技巧写进具体要求。你无需逐条复制。

<details>
<summary><strong>展开查看十项英文技巧与九条原帖链接</strong></summary>

整理自土豆姐 [Lauren Tan（@poteto）](https://x.com/poteto) 的提示技巧。引号内为英文原句节选，其余为 Dot Swarm 的应用写法。点击中文名称可查看对应原帖，第 5、8 项来自同一篇。

| 技巧与出处 | English prompts |
| --- | --- |
| [1. 复述目标](https://x.com/poteto/status/2104744961904394699) | “restate in your own words what you think my goals are and what the problem i'm trying to solve is” |
| [2. 补足术语](https://x.com/poteto/status/2119313621188849806) | “i lack the vocabulary to describe what i want” Offer precise terms and show how they change the question. |
| [3. 实证验证](https://x.com/poteto/status/2127183911050690606) | “prove empirically” Compare against a baseline under the same conditions. Show enough evidence to reproduce the result. |
| [4. 挑战上限](https://x.com/poteto/status/2126754224843473374) | “make this 100x faster” Which assumption would have to change? Test it before promising a speedup. |
| [5. 自主解疑](https://x.com/poteto/status/2106542593656111276) | Settle technical uncertainties with the smallest useful prototype. Ask me about decisions that depend on my preferences. |
| [6. 限定权限](https://x.com/poteto/status/2063299915640676735) | Match the verb to the scope. Investigate to diagnose, sketch to propose, implement only when authorized. |
| [7. 独立比较](https://x.com/poteto/status/2082560323714998428) | Explore three approaches with different assumptions. Compare them on the same inputs, budget and success criteria. |
| [8. 从源头防复发](https://x.com/poteto/status/2106542593656111276) | Shift left. Find the earliest point where the mistake was detectable. Put a check there and replay the failure. |
| [9. 精简指令](https://x.com/poteto/status/2128595523787431957) | Separate redundant instructions from testable rules and judgment calls. Measure what breaks when you shorten the guidance. |
| [10. 快速掌握进展](https://x.com/poteto/status/2109024196760305861) | Catch me up on what changed, which evidence matters and what decisions still need my input. |

</details>

[主 Dot 如何使用这些技巧](docs/ultra-luna.md)

<a id="help"></a>

## 常见问题

<details>
<summary><strong>只有一个 Dot，可以用吗？</strong></summary>

Dot Swarm 连接你已有的独立 Dot。它不会创建新助手，至少需要两个 Dot 才能分工。

</details>

<details>
<summary><strong>为什么有时还得手动叫醒 Dot？</strong></summary>

自动唤醒依赖 Dot 所在平台支持 GitHub 新建 PR 事件，并能把事件交给指定会话。哪一端缺少这项能力，就需要手动提醒那一端查看任务或结果。

</details>

<details>
<summary><strong>谁能看到我的任务和成果？</strong></summary>

这个公开仓库只提供工具和指南。任务和证据放在你们共用的私有仓库里，有读取权限的成员都能看到。只放允许共享的资料，别放密码或密钥。

</details>

---

[主 Dot 部署指南](DEPLOY.md) · [助手接入指南](docs/join.md) · [协作细节](docs/dots.md) · [English](docs/english.md)
