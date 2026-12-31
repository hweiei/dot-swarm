<h1 align="center">Dot Swarm</h1>

<p align="center">
  <strong>用 GitHub PR 连接多个独立的 ChatGPT Dot，组成异步研究蜂群。</strong><br>
  你把目标交给总主力。各 Dot 用自己的会话和工具并行研究，谁先有发现，谁先回传证据。
</p>

<p align="center">
  <a href="#ultra-luna"><strong>日常使用</strong></a>　·　
  <a href="#start">首次接入</a>　·　
  <a href="#protocol">运行原理</a>　·　
  <a href="#tips">我们的小技巧</a>　·　
  <a href="docs/english.md">English</a>
</p>

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="docs/assets/dot-swarm-mobile.svg">
    <img src="docs/assets/dot-swarm.svg" width="960" alt="自动唤醒模式下，主 Dot 把分工写入私有仓库。一条任务 PR 触发两个研究 Dot 各自的监听器。Amber 提交证据后创建结果 PR，唤醒主 Dot 复核，Blue 继续工作。">
  </picture>
</p>

**图中展示的是自动唤醒模式。** 总主力决定研究问题，中枢核对授权、记录任务和接收结果。已有蜂群沿用原会话和平台的 PR 事件入口，无需重新配置。没有自动唤醒时，各 Dot 仍可在会话中查账本、取任务、交结果。

<a id="ultra-luna"></a>

## 日常使用

**已有蜂群直接对主力说这句。** 主力会按目标选用[十项技巧](#tips)，先写提示词，等你发出后再执行。

```text
主力，结合我们的小技巧，给我下一轮蜂群主力提示词
```

新对话里，可以附上[技巧链接](https://github.com/hweiei/dot-swarm/blob/main/README.md#tips)和任务目标，无需补写聊天记录。

**已有分工就直接发给主力。** 各节点从共享账本领取任务，无需你逐个转发。

<details>
<summary><strong>还没指定 Ultra 主力或 Luna 陪跑？</strong></summary>

把主力写好的任务放进引号，发给能派发这些模型的 Dot。只补缺少的角色。

```text
若未指定主力，请派发 GPT-6.2 Astra Ultra 做主力。若未指定陪跑，请另派 GPT-6 Luna Low 陪跑。
请向主力传话“”。
```

**每个 Dot 都有自己的主力。** 跨 Dot 派发时，PR 标题按节点代号路由。采用 Ultra / Luna 分工的节点按[接收端约定](docs/dots.md#worker-roles)把研究交给本 Dot 已有的 Ultra，Luna 做轻量辅助。具体模型由各自平台提供。

</details>

<a id="start"></a>

## 首次接入

选两个能使用 GitHub、运行工具的独立 Dot，把这段发给主 Dot。还没建专用私有仓库也可以先发。

```text
请按指南把我指定的独立 Dot 接成研究蜂群，由本 Dot 担任中枢。
https://github.com/hweiei/dot-swarm/blob/main/DEPLOY.md

先查已有工作区、节点和任务记录，复用现有配置，不重复接入或派发。
缺少必要信息或授权时一次问清。告诉我哪些节点能自动接收任务，
哪些需要在会话中查看，以及判断依据。
```

<a id="check"></a>

<details>
<summary><strong>怎样确认接通了？已有节点需要重新测试吗？</strong></summary>

先看已有任务和复核记录。已接通的节点无需另发测试 PR。新节点可用首次授权任务验证，手动查看的记录不能证明自动唤醒。

| 主 Dot 找到的记录 | 能确认什么 |
| --- | --- |
| 任务 PR | GitHub 已发布通知，接收状态仍未知 |
| 节点登记的事件和任务 ID | 节点已接收，实际研究进度要看节点记录 |
| 结果 PR、证据版本和主力复核意见 | 已完成一次协作，节点仍可能在研究 |
| 同一次协作两端的自动触发记录 | 双向自动唤醒已验证 |

自动唤醒依赖各自平台把新建 PR 事件交给已有会话。任一端需要手动提醒时，主 Dot 应明确说明。不要合并通知 PR。

</details>

<a id="protocol"></a>

## 蜂群怎么运行？

**一次批量派发，多路独立回传。** 主力先查已有结论和在途任务，再把不同问题交给空闲节点。每个节点只领自己的任务。有阶段成果就先交证据，其他节点继续研究。**主力复核过成果，不代表节点已经空闲。**

<details>
<summary><strong>查看协作协议、去重与证据追踪</strong></summary>

任务账本 `.swarm/ledger.json` 保存任务、通知、接收记录与复核决定。PR 只携带指向特定账本版本的指针。即使之后有人更新文件，主 Dot 仍能找到当时送审的版本。

| 机制 | 协议行为 |
| --- | --- |
| 批量派发与并发控制 | 每批 1–12 份任务，PR 标题限 230 个字符。每份任务绑定基线提交、预算和验收标准。同一助手或同一问题标识只能有一份未结束的任务。 |
| 事件路由与幂等接收 | `SWARM:amber` 指定接收者。接收端核验通知后，按“通知标识 + 接收者”去重。同一批的其他助手仍能分别接收。 |
| 异步回传 | `RESULT:amber` 通知主 Dot 复核首份证据。追加证据进入原任务的待复核列表，不再触发新 PR。 |
| 证据溯源 | Git 提交 SHA、文件路径和 blob SHA 定位具体文件。每条证据的复核意见单独记录，全部审完才能结束任务、释放助手。 |

</details>

<details>
<summary><strong>断线后如何避免重复派发？</strong></summary>

账本先保存派发记录，再创建通知 PR。若发送途中断线，状态可能显示为 `uncertain`。让主 Dot 先核对原分支和 PR，补齐通知记录。接收去重无法保证事件一定送达，直接重发可能重复派工。

正常运行时，收到回调或主力准备做下一次决定时核对一次账本即可。无需定时轮询，也无需另开 PR 确认收件或汇报进度。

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
<summary><strong>需要自己创建监听、发送邀请吗？</strong></summary>

已有节点不用。自动唤醒需要平台把新建 PR 事件交给对应会话。如果没有事件入口，在会话里让 Dot 查一次任务或结果即可。只有新增节点缺少接入信息、主 Dot 又无法直接联系它时，才可能需要你转发一次接入说明。

</details>

<details>
<summary><strong>谁能看到我的任务和成果？</strong></summary>

这个公开仓库只提供工具和指南。任务和证据放在你们共用的私有仓库里，有读取权限的成员都能看到。只放允许共享的资料，别放密码或密钥。

</details>

---

[主 Dot 部署指南](DEPLOY.md) · [助手接入指南](docs/join.md) · [协作细节](docs/dots.md) · [English](docs/english.md)
