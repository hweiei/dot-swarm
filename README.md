<h1 align="center">Dot Swarm</h1>

<p align="center">
  <strong>你只说一次目标，多个 ChatGPT Dot 分头工作。</strong><br>
  主 Dot 负责分工、复核和汇报。你不用在多个聊天窗口之间来回传话。
</p>

<p align="center">
  <a href="#start"><strong>复制部署提示词</strong></a>　·　
  <a href="#ultra-luna"><strong>Ultra 主研 · Luna 陪跑</strong></a>　·　
  <a href="#check">确认接通</a>　·　
  <a href="#help">常见问题</a>
</p>

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="docs/assets/dot-swarm-mobile.svg">
    <img src="docs/assets/dot-swarm.svg" width="800" alt="你向主 Dot 提出目标，主 Dot 分配任务。助手 A 已发回结果，助手 B 继续工作。主 Dot 可以先复核 A 的成果，向你汇报结论和依据。">
  </picture>
</p>

## 它能帮你做什么？

- **同时推进多个方向。** 每个助手保留自己的会话、文件和工具，可以独立研究，也可以复查另一个助手的发现。
- **先有发现，先做判断。** 谁先交回成果，主 Dot 就能先核对那一份，决定下一步，不用等所有助手做完。
- **中断后接着做。** 任务分给了谁、交回了哪些证据、哪些结果还没复核，都有记录。主 Dot 可以从上次停下的地方继续。

<a id="start"></a>

## 快速开始

准备好 **一个主 Dot 和至少一个助手 Dot**。它们需要能独立运行工具、使用 GitHub，并能读写同一个私有仓库。还没有仓库也可以先开始。

**把下面整段复制给你选的主 Dot，无需修改。**

```text
请做我的主 Dot，帮我部署 Dot Swarm，先接通一个我指定的助手。
请实际读取这份指南，按步骤完成配置和测试：
https://github.com/hweiei/dot-swarm/blob/main/DEPLOY.md

先检查已有配置、GitHub 权限和自动唤醒能力。
只用专门的私有仓库，保留已有项目和监听，避免重复部署。
需要我选助手、建仓或授权时，只列出必须由我完成的步骤。
如果需要我转发邀请，请写好完整内容，让我直接复制发送。

按指南发一个小测试，让助手独立完成并回传。请亲自核对结果。
给我任务和结果链接，说明双方是否都能自动唤醒。
没跑通就告诉我卡在哪一步。不要让我跑命令或粘贴密钥。
```

<a id="ultra-luna"></a>

## 日常续接 · Ultra 主研，Luna 陪跑

在支持指定模型和续接会话的 Dot 里，**把这段发给正在负责研究的 Dot**。它会先查已有分工，避免同一件事做两遍。

```text
继续当前已授权的任务。请让本 Dot 已有的 GPT-6.2 Astra Ultra 主研，
GPT-6 Luna Low 轻量陪跑，整理证据和待核实的问题。

先查原任务和两个会话的状态。运行中的不要重派，暂停的从原断点续接，
已完成的直接取回成果。外层 Dot 负责协调和回传，不替 Ultra 做研究。
Ultra 根据已有证据决定下一步。重要发现按原授权及时回传，留下研究断点。

请告诉我实际续接了谁、谁仍在运行、谁已完成。
找不到原会话或无法确认模型时，说明卡点，不要另开或换模型。
```

[首次派发新任务](docs/ultra-luna.md#new) · [只做推导，不跑实验](docs/ultra-luna.md#readonly)

<a id="check"></a>

## 怎么知道接通了？

| 主 Dot 能给你看什么 | 说明 |
| --- | --- |
| 只有发出的任务链接 | 任务已发出，还不知道助手有没有收到 |
| 助手交回的结果链接和主 Dot 的核对过程 | 已经完成一次协作 |
| 双方各自的自动唤醒记录和上述协作结果 | 双向自动唤醒已验证 |

<a id="help"></a>

## 常见问题

<details>
<summary><strong>只有一个 Dot，可以用吗？</strong></summary>

Dot Swarm 连接你已有的独立 Dot。它不会创建新助手，至少需要两个 Dot 才能分工。

</details>

<details>
<summary><strong>为什么有时还得手动叫醒 Dot？</strong></summary>

主 Dot 和助手通过私有仓库里的 GitHub 拉取请求（Pull Request，简称 PR）互相通知，不需要合并。哪一端无法监听新 PR，就需要你手动提醒那一端查看任务或结果。

</details>

<details>
<summary><strong>谁能看到我的任务和成果？</strong></summary>

这个公开仓库只提供工具和指南。任务和证据放在你们共用的私有仓库里，有读取权限的成员都能看到。只放允许共享的资料，别放密码或密钥。

</details>

---

[主 Dot 部署指南](DEPLOY.md) · [助手接入指南](docs/join.md) · [协作细节](docs/dots.md) · [English](docs/english.md)
