<h1 align="center">Dot Swarm</h1>

<p align="center">
  <strong>只和主力对话，让多个 ChatGPT 会话或 Dot 并行研究。</strong><br>
  主力分工，研究员独立求解。通过 GitHub Pull Request（PR）事件双向唤醒已有会话。
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/hweiei/dot-swarm/main/docs/assets/dot-swarm.mp4"><img src="docs/assets/dot-swarm-preview.gif" width="1000" alt="播放 32 秒宣传片《只说一次，分头行动》 · Dot Swarm"></a>
  <br>
  <a href="https://raw.githubusercontent.com/hweiei/dot-swarm/main/docs/assets/dot-swarm.mp4"><strong>▶ 观看宣传片</strong></a>　·　32 秒　·　<a href="docs/assets/dot-swarm.mp4">MP4 原片</a>
</p>

<p align="center">
  <a href="#protocol"><code>让 Dot 自动推进长期目标 · Automate long-term goals with Dot</code></a>
  <a href="DEPLOY.md"><code>多 Dot 协作 · Dots working together</code></a>
  <a href="docs/dots.md"><code>多智能体 · Multi-agent AI</code></a>
</p>

<p align="center">
  <a href="docs/sessions.md"><strong>两个普通会话试跑</strong></a>　·　
  <a href="#ultra-luna">日常使用</a>　·　
  <a href="#start">首次接入</a>　·　
  <a href="#protocol">运行原理</a>　·　
  <a href="#tips">我们的小技巧</a>　·　
  <a href="docs/english.md">English</a>
</p>

**[从两个普通会话开始 →](docs/sessions.md)** 把第一句话发给 A，再转发两次。需要双方能使用 GitHub 私库，并支持把新 PR 事件送进已有会话。具体能力由助手检查。

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="docs/assets/dot-swarm-mobile.svg">
    <img src="docs/assets/dot-swarm.svg" width="1000" alt="总主力设计任务，主 Dot 调度中枢在私有 GitHub 仓库开一条任务 PR，自动唤醒三个科研 Dot。任一节点提交证据并开成果 PR 后，中枢被唤醒，核验并将证据交回总主力。">
  </picture>
</p>

**沿蓝色箭头看派发，沿绿色箭头看回传。** 一条任务 PR 可以同时唤醒三个科研 Dot。谁先有重要发现，谁就先提交证据、开成果 PR。总主力可以立即复核、调整方向，其他节点继续研究。

<a id="ultra-luna"></a>

## 日常使用

接通并授权后，直接告诉主力你想做什么。比如「请两位研究员分别找出这个方案最可能失败的情况，谁先找到反例就先复核。」

<details>
<summary><strong>想先看分工，再决定是否派发？</strong></summary>

**1. 请总主力写下一轮提示词。** 如果还没给过目标，在这句话后面补上你的目标。

```text
主力，结合我们的小技巧，给我下一轮蜂群主力提示词
```

主力会参考已有成果和[十项英文技巧](#tips)，只生成一段可直接粘贴的提示词。此时还没开始派发。

**2. 把生成的整段提示词发回总主力。** 主力决定分工，中枢把任务一次发出去。节点各自开工，成果自动回传。

</details>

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

**普通会话**　[复制第一句话给 A](docs/sessions.md)，让 A 带你接入 B。

**使用 Dot**　准备一个主 Dot 和至少一个研究 Dot。把下面这段发给主 Dot。

```text
请把我指定的 Dot 接成研究蜂群，由本 Dot 担任中枢。按这份指南完成部署和验证。
https://github.com/hweiei/dot-swarm/blob/main/DEPLOY.md

复用已有会话、私有仓库和事件路由，缺少的信息或授权一次问清。
请核实任务能自动送到各节点，成果能自动回到主力。已有记录足够就跳过测试。
最后告诉我哪些节点已接通，哪些还缺什么。
```

<a id="check"></a>

<details>
<summary><strong>怎样确认双向自动唤醒已经接通？</strong></summary>

中枢按同一任务 ID 核对两端的真实事件和证据。新连接可用第一项获授权的工作验证，已验证的连接无需再发测试 PR。

| 找到的记录 | 能确认什么 |
| --- | --- |
| 任务 PR | GitHub 已发布通知 |
| 节点的原生事件 ID 和任务 ID | 对应研究会话接到了任务 |
| 成果 PR 和中枢收到的原生事件 ID | 对应成果触发了回调 |
| 证据版本和总主力的复核意见 | 主力已经处理了这份成果 |

只有 GitHub 写入权限时，工具能管理任务记录。自动唤醒还需要平台把新建 PR 事件送进对应会话。缺少触发记录时，中枢会标明尚未验证的方向。

</details>

<a id="protocol"></a>

## 蜂群怎么运行？

**图中有四个独立的 Dot。** 顶部的总主力和调度中枢都在主 Dot 内。总主力负责研究和决策，中枢负责传递任务、核验证据。下方三个科研 Dot 各有自己的主力、会话和实验环境。节点数量和模型分工可以调整。

**谁来唤醒会话？** 支持事件路由的宿主平台收到 GitHub 新建 PR 事件后，按标题把事件送到对应会话。任务、代码、实验数据和历次决策保存在私有仓库里。PR 只负责通知，无需合并，也无需模型定时查仓库。

| 发生了什么 | 蜂群如何响应 |
| --- | --- |
| 主力分好任务 | 中枢把基线、预算和验收条件写入任务账本。一条任务 PR 按节点代号唤醒多个 Dot，各自只领取自己的任务。 |
| 一个节点先有结果 | 节点提交证据并开成果 PR。中枢自动被唤醒，核对版本，交给总主力复核。 |
| 同一任务又有新证据 | 普通补证进入待复核列表。足以改变主力决策的新发现，可以说明原因，再发一次成果 PR。 |
| 主力复核完阶段成果 | 节点仍可继续研究。全部证据审完、主力明确结束任务后，节点才可重新分配。 |

<details>
<summary><strong>查看技术细节 · 事件路由、幂等接收与证据溯源</strong></summary>

队列、发送记录、证据和复核决定分开保存在工作私库。PR 只新增一个指向固定提交的文件，保持未合并。[查看操作手册](docs/native.md)

| 机制 | 实现 |
| --- | --- |
| 派发与独立复验 | 先检索历史结论并检查占用。每批最多 12 份任务，标题最长 230 个字符。相同问题只有显式引用原任务、使用相同基线的独立复验可以并行。 |
| 接收核验 | [新版接收协议](docs/dots.md#发送前绑定与真实事件)要求独立本地策略和真实宿主事件。事件缺少原始提交时，可事先授权核对发送前绑定。升级须同步更新两端工具和监听提示词。 |
| 幂等接收 | 标题里的 `SWARM:amber` 用于路由。按通知键和接收者去重，同批多个节点可分别接收。 |
| 重大补证 | 同一任务的多份成果可以使用相同的 `RESULT:amber` 标题。按任务 ID 和证据提交区分，分别记录 PR、回调和复核决定。 |
| 证据溯源 | 用 Git 提交 SHA、路径和 blob SHA 定位文件。复核绑定具体证据，之后再追加的材料保留独立记录。 |

[协议与操作手册](docs/cli.md) · [各角色的提示词](docs/dots.md#可直接采用的提示词)

</details>

<a id="tips"></a>

## 我们的小技巧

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

可用[两个普通会话](docs/sessions.md)协作，前提是各自支持所需的原生事件和工具。Ultra 和 Luna 是一个 Dot 内的模型分工，具体可用模型由平台决定。

</details>

<details>
<summary><strong>中途断线，任务会重复派发吗？</strong></summary>

先核对原任务。能确认尚未发送时，继续原流程。发送状态不明时，保留占用并查找原 PR，不自动重发。节点失联且尚无成果时，主力可按授权取消。[中断恢复](docs/cli.md#中断恢复)

</details>

<details>
<summary><strong>谁能看到我的任务和成果？</strong></summary>

这个公开仓库只提供工具和指南。任务和证据放在你们共用的私有仓库里，有读取权限的成员都能看到。只放允许共享的资料，别放密码或密钥。

</details>

---

[主 Dot 部署指南](DEPLOY.md) · [助手接入指南](docs/join.md) · [协作细节](docs/dots.md) · [English](docs/english.md)
