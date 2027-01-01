<h1 align="center">Dot Swarm</h1>

<p align="center">
  <strong>Let Dot or ChatGPT on the web keep working toward your long-term goals on its own.</strong><br>
  Stay in your usual ChatGPT conversation and let Dot put your ideas into practice.<br>
  Or let one Dot lead a team of Dots working in parallel.
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/hweiei/dot-swarm/main/docs/assets/dot-swarm.mp4"><img src="assets/dot-swarm-preview.gif" width="1000" alt="Watch the 32-second Dot Swarm demo in Chinese"></a>
  <br>
  <a href="https://raw.githubusercontent.com/hweiei/dot-swarm/main/docs/assets/dot-swarm.mp4"><strong>▶ Watch the demo</strong></a> · 32 seconds · <a href="assets/dot-swarm.mp4">MP4</a>
</p>

<p align="center">
  <a href="#start"><strong>First setup</strong></a> ·
  <a href="#goal">Long-term goals</a> ·
  <a href="#gpt-dot">ChatGPT + Dot</a> ·
  <a href="#swarm">Multiple Dots</a> ·
  <a href="#ultra-luna">Everyday use</a> ·
  <a href="#protocol">Protocol</a> ·
  <a href="#tips">Prompt techniques</a> ·
  <a href="../README.md">简体中文</a>
</p>

## How do you want to work?

| Choose a setup | How it works | Get started |
| --- | --- | --- |
| Stay in one conversation | Dot or ChatGPT saves progress, chooses the next step based on results and checks back when you need to make a decision. | [Set a long-term goal](#goal) |
| Talk to ChatGPT and work with Dot | You and ChatGPT plan together. Dot implements and tests the idea, then sends results back to your chat. | [Connect your chat to Dot](#gpt-dot) |
| Put one Dot in charge | The lead Dot divides the work among research Dots and reviews findings as they arrive. | [Connect a swarm](#swarm) |

Only have two ordinary ChatGPT chats? [Try the two-chat setup](#chats).

Automatic handoffs require both sessions to share a private GitHub repository and receive events when a pull request (PR) opens. Whether a single session can keep working after you leave depends on the platform’s background execution capabilities and the permissions you grant.

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="assets/dot-swarm-mobile-en.svg">
    <img src="assets/dot-swarm-en.svg" width="1000" alt="The lead designs assignments. Its coordinator opens one task PR in a private GitHub repository. Native events wake three research Dots. Any of them can open a result PR to wake the coordinator, who verifies evidence and passes it to the lead.">
  </picture>
</p>

**Follow blue arrows down for assignments and green arrows up for results.** One task PR can wake three research Dots. As soon as one has a finding, it commits evidence and opens a result PR. The lead can review it and change course while the other Dots keep working.

<a id="start"></a>

## First setup

<a id="goal"></a>

### How can Dot or ChatGPT on the web work autonomously toward a long-term goal?

Send this to the Dot or ChatGPT conversation where you’ve been discussing your goal.

```text
Please set up Dot Swarm so you can work autonomously toward my long-term goals.
https://github.com/hweiei/dot-swarm

Enable this conversation to wake itself up through GitHub PRs and keep
working toward the goals I give you without me having to say “continue.”

Complete the setup and verify it with a real test.
```

<a id="gpt-dot"></a>

### How can I delegate tasks to Dot from ChatGPT?

Send this to **your current ChatGPT conversation**. If the two sessions can’t communicate directly, forward the invitation to Dot and bring its reply back.

```text
I want to keep planning with you here and have my chosen Dot implement
and test our ideas. You’re session A and my existing Dot is session B.
Follow this guide to check and connect both sessions.
https://github.com/hweiei/dot-swarm/blob/main/docs/session-setup.md

Verify that Dot receives assignments and that results come back to this chat.
Review the results against our goal and tell me what’s done and what
still needs my decision.
```

<a id="swarm"></a>

### How do I connect multiple Dots into an AI swarm?

Choose a lead Dot and at least one research Dot. Send this to **the lead Dot**.

```text
Connect the independent Dots I choose. Use this Dot as the coordinator.
Follow this guide and reply in English.
https://github.com/hweiei/dot-swarm/blob/main/DEPLOY.md

Reuse existing sessions, private workspaces and event routes.
Ask for missing details or permissions together. Verify that a task PR
wakes the worker and a result PR wakes the coordinator for review.
Use existing records where possible. Report what is verified and any gaps.
```

<a id="chats"></a>

### Start with two ordinary ChatGPT chats

Use your usual chat as A and another as B. Send this to A.

```text
Connect my second ChatGPT chat B for one trial. Follow this guide and reply in English.
https://github.com/hweiei/dot-swarm/blob/main/docs/session-setup.md
```

Forward the block from A to B and send B’s reply back to A unchanged. Both need private GitHub access and a host that routes authenticated PR-opened events to existing chats. Once ongoing collaboration is authorized and verified, send your goals to A.

<a id="check"></a>

<details>
<summary><strong>How do I know the connection works?</strong></summary>

The coordinator checks both ends of the same assignment. Existing verified connections need no extra test PR.

| Available record | What it confirms |
| --- | --- |
| Task PR | GitHub has the notification. Delivery is still unknown. |
| Event and task IDs at the worker | The worker received the assignment. Execution is a separate step. |
| Result PR and native event ID at the coordinator | This result triggered a callback. |
| Evidence revision and review | The lead has reviewed this finding. |

If either event record is missing, report that part of the route as unverified. Leave notification PRs unmerged.

</details>

<a id="ultra-luna"></a>

## Everyday use

**Ask the lead to draft the next prompt.** Add your goal if the lead doesn’t have it yet.

```text
Lead, use our prompt techniques to write the next research prompt for the swarm.
```

The lead uses prior findings and the [ten prompt techniques](#tips) to draft a prompt you can copy. Once you’ve reviewed it, **send the full prompt back to the lead**. Only then does the lead divide the work. The coordinator sends all assignments at once, and each Dot works independently and returns its results automatically.

<details>
<summary><strong>Still need to assign Ultra or Luna?</strong></summary>

Paste the prompt between the quotation marks below and send it to the coordinating Dot. Fill only missing roles.

```text
If there is no lead, assign GPT-6.2 Astra Ultra as lead.
If there is no supporting agent, assign GPT-6 Luna Low for light support.
Pass “ ” to the lead verbatim.
```

**Each Dot manages its own research session.** The task PR addresses a worker by ID. In the [Ultra and Luna setup](dots.md#worker-roles), that Dot hands the research to its own Ultra agent and uses Luna for light support. Model availability depends on each host.

</details>

<a id="protocol"></a>

## How do Dots automatically share tasks and results?

**The diagram shows four independent Dots.** The lead researcher and coordinator both belong to the lead Dot. The researcher makes decisions and the coordinator routes tasks and verifies evidence. The other three Dots each have their own lead, session and workspace. Team size and models can vary.

**What wakes a session?** The host routes GitHub PR-opened events by title. The private repository stores tasks, code, experiment data and decisions. Notification PRs stay unmerged. The agents don’t need to poll the repository.

| When | What happens |
| --- | --- |
| The lead assigns work | The coordinator records a baseline, budget and acceptance criteria. One task PR wakes multiple Dots by ID. Each receives only its assignment. |
| A worker reports early | It commits evidence and opens a result PR. The coordinator wakes, checks the revision and passes the finding to the lead. |
| More evidence arrives | Ordinary updates enter the review queue quietly. A worker can explain how a new finding changes a decision and open a separate result PR. |
| The lead reviews a finding | The worker can keep going. It becomes available after all evidence is reviewed and the lead explicitly closes the task. |

<details>
<summary><strong>Event routing, idempotent receipt and evidence tracking</strong></summary>

Chats and Dots share [one JavaScript core](../swarm.js). Keep existing assignments and receipts. [Check the workspace before upgrading](cli.en.md). Each PR adds a pointer to a pinned commit. Leave it unmerged.

| Mechanism | Behavior |
| --- | --- |
| Dispatch and replication | Check prior findings and availability. A batch holds up to 12 assignments within a 230-character title limit. Concurrent replication requires an explicit link to the original task and the same baseline. |
| Idempotent receipt | A title token such as `SWARM:amber` routes the event. Deduplication by notice and recipient lets different workers accept the same batch independently. |
| Milestone notifications | The same task can have several PRs with the same `RESULT:amber` title. A task ID and evidence commit identify each finding, with separate PR, callback and review records. |
| Provenance | Commit SHA, path and blob SHA pin each file. Each review refers to a task and an evidence commit. Later additions retain their own history. |

[Technical reference](cli.en.md)

</details>

<a id="tips"></a>

## Our prompt techniques

<details>
<summary><strong>Ten techniques with links to nine original posts</strong></summary>

Adapted from [Lauren Tan (@poteto)](https://x.com/poteto). Quotation marks identify short excerpts. The other wording is specific to Dot Swarm. Items 5 and 8 draw on the same post.

| Technique and source | Prompt |
| --- | --- |
| [1. Restate the goal](https://x.com/poteto/status/2104744961904394699) | “restate in your own words what you think my goals are and what the problem i'm trying to solve is” |
| [2. Find the vocabulary](https://x.com/poteto/status/2119313621188849806) | “i lack the vocabulary to describe what i want” Offer precise terms and show how they change the question. |
| [3. Test the claim](https://x.com/poteto/status/2127183911050690606) | “prove empirically” Compare against a baseline under the same conditions. Show enough evidence to reproduce the result. |
| [4. Challenge a limit](https://x.com/poteto/status/2126754224843473374) | “make this 100x faster” Which assumption would have to change? Test it before promising a speedup. |
| [5. Resolve uncertainty](https://x.com/poteto/status/2106542593656111276) | Settle technical uncertainties with the smallest useful prototype. Ask me about decisions that depend on my preferences. |
| [6. Define scope](https://x.com/poteto/status/2063299915640676735) | Match the verb to the scope. Investigate to diagnose, sketch to propose, implement only when authorized. |
| [7. Compare approaches](https://x.com/poteto/status/2082560323714998428) | Explore three approaches with different assumptions. Compare them on the same inputs, budget and success criteria. |
| [8. Prevent recurrence](https://x.com/poteto/status/2106542593656111276) | Shift left. Find the earliest point where the mistake was detectable. Put a check there and replay the failure. |
| [9. Audit instructions](https://x.com/poteto/status/2128595523787431957) | Separate redundant instructions from testable rules and judgment calls. Measure what breaks when you shorten the guidance. |
| [10. Catch up](https://x.com/poteto/status/2109024196760305861) | Catch me up on what changed, which evidence matters and what decisions still need my input. |

</details>

<a id="help"></a>

## Common questions

<details>
<summary><strong>How can ChatGPT on the web wake itself up through a GitHub PR?</strong></summary>

Send the [long-term goal setup prompt](#goal) to your current chat. The platform must be able to route PR opening events back to that chat. To verify that it works, check whether the same chat resumes after the current run ends, reads the saved progress and completes the next step without another message from you. Opening a PR alone doesn’t prove the chat resumed.

</details>

<details>
<summary><strong>Can I start with one Dot?</strong></summary>

Yes. [Give Dot a long-term goal](#goal) or [stay in ChatGPT and let Dot handle the work](#gpt-dot). Add more Dots when you want to explore several ideas in parallel.

</details>

<details>
<summary><strong>What happens if a connection drops?</strong></summary>

The coordinator records intent before sending. If delivery is uncertain, it keeps the worker reserved and checks the original branch and PR. On callbacks and at decision points, it checks for outstanding reviews. Without another event, a missed delivery may remain undetected until the next decision.

</details>

<details>
<summary><strong>Who can read my research?</strong></summary>

Everyone with read access to your private workspace can see its tasks and evidence. Keep credentials and restricted material out of it. This public repository contains only the toolkit and documentation.

</details>

---

[简体中文](../README.md) · [Deployment guide for the lead (Chinese)](../DEPLOY.md) · [Worker guide (Chinese)](join.md) · [Technical reference](cli.en.md)
