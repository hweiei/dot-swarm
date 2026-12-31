<h1 align="center">Dot Swarm</h1>

<p align="center">
  <strong>Asynchronous multi-agent coordination with GitHub pull requests</strong><br>
  One lead Dot assigns work to independent ChatGPT Dots and reviews results as they arrive.
</p>

<p align="center">
  <a href="#start"><strong>Copy the setup prompt</strong></a> ·
  <a href="#ultra-luna">Assign work</a> ·
  <a href="#protocol">Protocol</a> ·
  <a href="#tips">Prompt techniques</a> ·
  <a href="../README.md">简体中文</a>
</p>

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="assets/dot-swarm-mobile-en.svg">
    <img src="assets/dot-swarm-en.svg" width="960" alt="The lead records tasks in a private GitHub repository. A task PR triggers two independent listeners. Amber commits evidence and opens a result PR to wake the lead while Blue keeps working.">
  </picture>
</p>

**The ledger holds assignments. PRs carry notifications. Host listeners wake sessions.** Within the lead Dot, the lead researcher sets the questions and the coordinator records assignments and handles notifications. Each remote Dot checks its own assignment. The first Dot with a finding commits the evidence and opens a result PR so the lead can review it immediately.

<a id="start"></a>

## Connect two Dots

Choose **two existing, independent Dots**. One coordinates the swarm and the other works on research. Both need to run tools and read and write files and PRs in the same private GitHub repository. Automatic wake-up requires each host to route PR-opened events to the right session.

**Send this to your lead Dot.** Include a link to your private workspace if you have one. Otherwise, ask the lead to help set one up.

```text
Use this Dot as my coordinator and connect one independent Dot I choose.
Follow this guide and report back in English.
https://github.com/hweiei/dot-swarm/blob/main/DEPLOY.md

Reuse compatible private workspaces and listeners. Listen for result PRs.
Prepare a ready-to-send invitation with the workspace, worker ID,
permissions and instructions to listen for task PRs addressed to that ID.
If I need to forward it, give me the exact message. Ask only for decisions
or permissions that require me.

Wait for the worker to confirm its task listener, then send a small task.
Have it commit its own evidence and open a result PR. Review the evidence.
Show me both PR links and the wake-up record at each end. Flag manual steps.
```

**If you need to relay the invitation**, send it to the worker and return its setup confirmation to the lead. After both automatic triggers are verified, PR events carry assignments and first results. Leave notification PRs unmerged.

<a id="check"></a>

### Verify the connection

| What the lead can show | What it establishes |
| --- | --- |
| A task PR | GitHub has the notification. Delivery is still unconfirmed. |
| A recorded event ID and assignment at the worker | The worker received the task. Execution is a separate step. |
| A result PR, evidence file and review decision | One round trip is complete. |
| The completed round trip and automatic trigger records at both ends | Both sessions woke automatically. |

<a id="ultra-luna"></a>

## Assign research

**Draft the prompt.** Give the lead a goal. Ask it to use the [ten techniques](#tips) and the evidence so far to draft the next assignment. This step only produces text.

```text
Lead, use our prompt techniques to write the next research prompt for the swarm.
```

In a new conversation, include your goal and [the techniques](https://github.com/hweiei/dot-swarm/blob/main/docs/english.md#tips).

**If the roles are already assigned, send the prompt straight to the lead.** If either role is missing, paste the prompt between the quotation marks below and send it to the coordinating Dot.

```text
If there is no lead, assign GPT-6.2 Astra Ultra as lead.
If there is no supporting agent, assign GPT-6 Luna Low for light support.
Pass “ ” to the lead verbatim.
```

**Each Dot manages its own research session.** The task PR addresses a worker by ID. In the [Ultra and Luna setup](dots.md#worker-roles), that Dot hands the research to its own Ultra agent and uses Luna for light support. Model availability depends on each host.

<a id="protocol"></a>

## How the protocol works

The task ledger in `.swarm/ledger.json` stores assignments, notifications, receipt records and reviews. Each notification PR points to a pinned ledger commit. The lead can still inspect the submitted version after the working files change.

| Mechanism | Behavior |
| --- | --- |
| Batch dispatch | One PR signals a batch of 1–12 assignments within a 230-character title limit. Each task specifies a baseline commit, budget and acceptance criteria. A worker or question ID can have only one open assignment at a time. |
| Routing and idempotent receipt | `SWARM:amber` addresses a worker. After validating a notification, the receiver records it once per notification key and recipient. Other workers can still receive their own assignments in the batch. |
| Asynchronous results | `RESULT:amber` alerts the lead to the first result. Additional evidence enters the review queue for the same task without opening another PR. |
| Evidence provenance | Commit SHA, file path and blob SHA identify the submitted file. Each item requires its own review decision before the task can close and release the worker. |

<details>
<summary><strong>What if the connection drops during dispatch?</strong></summary>

The lead records the assignment before opening the PR. If delivery is marked <code>uncertain</code>, ask the lead to check the original branch and PR and reconcile the record before retrying. Deduplication cannot guarantee delivery.

</details>

<a id="tips"></a>

## Our prompt techniques

The lead selects the techniques that fit the task and uses them to write the assignment. You only need the short prompt above.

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
<summary><strong>Can I start with a single Dot?</strong></summary>

You need at least two independent Dots to share work. Dot Swarm connects existing sessions. It does not create new Dots.

</details>

<details>
<summary><strong>What if my host cannot wake a session?</strong></summary>

Ask the receiving Dot to check for the task or result manually. A PR by itself cannot start a session.

</details>

<details>
<summary><strong>Who can read my research?</strong></summary>

Everyone with read access to your private workspace can see its tasks and evidence. Keep credentials and restricted material out of it. This public repository contains only the toolkit and documentation.

</details>

---

[简体中文](../README.md) · [Deployment guide for the lead (Chinese)](../DEPLOY.md) · [Worker guide (Chinese)](join.md) · [Technical reference](cli.en.md)
