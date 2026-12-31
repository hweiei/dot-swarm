<h1 align="center">Dot Swarm</h1>

<p align="center">
  <strong>基于 GitHub Pull Request 的多智能体异步协作工具</strong><br>
  把已有的 ChatGPT Dot 接成一个研究团队。主 Dot 批量派发任务，助手独立运行，结果随到随审。
</p>

<p align="center">
  <a href="#start"><strong>复制部署提示词</strong></a>　·　
  <a href="#ultra-luna">派发研究任务</a>　·　
  <a href="#protocol">协作协议</a>　·　
  <a href="#tips">我们的小技巧</a>　·　
  <a href="docs/english.md">English</a>
</p>

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="docs/assets/dot-swarm-mobile.svg">
    <img src="docs/assets/dot-swarm.svg" width="820" alt="主 Dot 用一条任务 PR 通知 Amber 和 Blue。Amber 回传结果 PR 后，主 Dot 立即复核，Blue 继续工作。">
  </picture>
</p>

图中的蓝线是**任务派发**，绿线是**结果回传**。一条任务 PR 同时通知两位助手。Amber 交回结果时，主 Dot 可以先核对证据，Blue 继续运行。通知 PR 无需合并。

<a id="start"></a>

## 快速接入

准备 **一个主 Dot 和至少一个助手 Dot**。双方都需要能运行工具，并能读写同一个 GitHub 私有仓库的文件和 PR。要自动唤醒会话，双方的平台还需支持接收新建 PR 事件。

**把下面整段发给主 Dot。** 还没建工作仓库也可以先发。

```text
请做我的主 Dot，部署 Dot Swarm，先接通一个我指定的助手。
请按以下指南完成部署，读取首页的“我们的小技巧”。
https://github.com/hweiei/dot-swarm/blob/main/DEPLOY.md

检查现有配置和权限，使用专用私有仓库，保留已有项目和监听。
需要我选助手、建仓或授权时，只列出必须由我完成的步骤。
需要转发邀请时，请写好完整内容。不要让我跑命令或粘贴密钥。

发一个真实的小任务，让助手独立完成并回传。请亲自复核，
给我任务和结果链接，分别说明两端是否自动唤醒。若未接通，说明卡在哪一步。
```

<a id="check"></a>

### 如何验收

| 可核对的记录 | 能确认的状态 |
| --- | --- |
| 任务 PR 链接 | 通知已发出，助手是否收到仍待确认 |
| 助手端登记的事件 ID 和任务 ID | 助手已接收，执行进度需另查 |
| 结果 PR、证据文件和主 Dot 的复核意见 | 已完成一次端到端协作 |
| 上述协作记录和两端真实的自动触发记录 | 双向自动唤醒已验证 |

<a id="ultra-luna"></a>

## 派发研究任务

**生成提示词。** 有了研究目标，让主力根据[十项技巧](#tips)和已有证据撰写下一轮任务。此时只生成文字。

```text
结合我们的小技巧，让主力给我下一轮蜂群主力提示词
```

新对话里，可以附上[技巧链接](https://github.com/hweiei/dot-swarm/blob/main/README.md#tips)和任务目标，无需补写聊天记录。

**已有主力和陪跑时，直接把生成的提示词发给主力。** 只有缺少角色时，才将提示词填进引号，发给负责派发的 Dot。

```text
若未指定主力，请派发 GPT-6.2 Astra Ultra 做主力。若未指定陪跑，请另派 GPT-6 Luna Low 陪跑。
请向主力传话“”。
```

这里指定的是**同一个 Dot 内的模型分工**。能否选择模型由平台决定。跨 Dot 协作按助手代号路由，远端助手保留自己的模型、会话和运行环境。

<a id="protocol"></a>

## 协作协议

任务账本 `.swarm/ledger.json` 保存任务、通知、接收记录与复核决定。PR 只携带指向特定账本版本的指针。即使之后有人更新文件，主 Dot 仍能找到当时送审的版本。

| 机制 | 协议行为 |
| --- | --- |
| 批量派发与并发控制 | 每批 1–12 份任务，PR 标题限 230 个字符。每份任务绑定基线提交、预算和验收标准。同一助手或同一问题标识只能有一份未结束的任务。 |
| 事件路由与幂等接收 | `SWARM:amber` 指定接收者。接收端核验通知后，按“通知标识 + 接收者”去重。同一批的其他助手仍能分别接收。 |
| 异步回传 | `RESULT:amber` 通知主 Dot 复核首份证据。追加证据进入原任务的待复核列表，不再触发新 PR。 |
| 证据溯源 | Git 提交 SHA、文件路径和 blob SHA 定位具体文件。每条证据的复核意见单独记录，全部审完才能结束任务、释放助手。 |

<details>
<summary><strong>断线后如何避免重复派发？</strong></summary>

账本先保存派发记录，再创建通知 PR。若发送途中断线，状态可能显示为 `uncertain`。让主 Dot 先核对原分支和 PR，补齐通知记录。接收去重无法保证事件一定送达，直接重发可能重复派工。

</details>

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
