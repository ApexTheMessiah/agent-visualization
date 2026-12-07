<div align="center">

<img src="docs/logo.svg" width="88" alt="">

# Agent Board

**Run a team of Claude Code agents like a small company, and see everything they say and do.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 24+](https://img.shields.io/badge/node-24%2B-339933.svg)
![Windows](https://img.shields.io/badge/platform-Windows-0078D4.svg)
[![Tests](https://github.com/apexthemessiah/agent-visualization/actions/workflows/test.yml/badge.svg)](https://github.com/apexthemessiah/agent-visualization/actions/workflows/test.yml)

[Guide](docs/GUIDE.md) · [Try the demo](#try-it-without-spending-anything) · [How it works](#how-it-works)

<img src="docs/guide/04-team-talk.jpg" width="900" alt="The Boss's chat with the team's talk, and the board of cards and lines">

</div>

You talk to one **Boss**. It asks you the questions that matter, writes a roadmap with you, and hires **leads**, one per department. Each lead hires its own **agents**, checks their work and shows you the result. You decide every hire and every important choice; the board shows who talks to whom, live. Everything is real: Claude Code agent files in your project, real sessions, and a git worktree that reaches your branch only when you say merge.

## Features

- **A conversation, not a form.** The Boss grills you first, one question card at a time, each with its recommended answer, then writes `ROADMAP.md` and proposes the leads it needs.
- **Every hire is a proposal.** Leads propose their agents with model, tools and skills, and say where each skill comes from. You accept, change or reject, after reading the file.
- **Work you can see.** Leads show real pages, images and code in the Work pane: desktop, tablet and phone widths, side by side, with notes pinned on a spot. Approve or send feedback.
- **Talk to anyone.** Every Boss, lead and agent has a chat. Ask the design lead about design; it sends you to the Boss for the rest. Move a lead's line to report to you directly.
- **Permission cards in plain words.** "Deletes build", "Sends data to api.example.com": what a command touches, before it runs. You choose how much asks you.
- **The Boss decides small things and tells you.** Each decision is logged with Overrule. How much it decides alone is your setting.
- **Everything on record.** A timeline of who worked when, a run report for each merge, usage per card and per day, undo on the board.
- **Feels like Claude Desktop.** Sidebar of projects and cards, chat in the middle, panes on the right; attachments, @ for files, effort per card, a context meter, live preview, comments on diff lines, pull requests with their checks, scheduled messages, dictation, Ctrl+K search, dark mode.

| | |
|---|---|
| ![A question card](docs/guide/01-question.jpg) | ![A proposal](docs/guide/02-proposal.jpg) |
| ![Two mockups compared](docs/guide/06-compare.jpg) | ![The timeline](docs/guide/09-timeline.jpg) |

## Quick start

You need Windows, [Node 24 or newer](https://nodejs.org) and [Claude Code](https://code.claude.com/docs), installed and logged in.

```
git clone https://github.com/apexthemessiah/agent-visualization.git
cd agent-visualization
```

Double-click **`start.cmd`**. The board opens in its own window, and closing the window stops it. Then **New project**: a name and what you want. Or run `node server/board.js` and open http://127.0.0.1:8790/next.

No install step: the board uses Node's built-ins only.

### Try it without spending anything

Double-click **`start-demo.cmd`** (or `node server/board.js --demo`). A simulated team runs a "Kiwi shop" project: a Boss, a Design lead with three agents and a Web lead with two. You answer its question, accept a hire, compare three landing pages, send feedback, allow a permission and merge. No Claude session starts and nothing is billed.

## How it works

```
You ── Boss ──┬── Design lead ──┬── design-brand
              │                 ├── design-layout
              │                 └── design-illus
              └── Web lead ─────┬── web-html
                                └── web-a11y
```

1. You tell the Boss what you want. It asks first, then writes the roadmap.
2. The Boss proposes leads; each lead proposes its agents. You review each file before it is written.
3. The team works in a git worktree inside your project. Leads review their agents' work until they would sign it off.
4. Leads show you the work. You approve, or send feedback for another round.
5. The Boss merges into your branch when you say so, and the board writes a run report.

Each Boss and lead is a real Claude Code session (`claude -p`, stream-json) started by the board. Agents are Claude Code subagents inside their lead's session. The board gives the managers a small set of tools (find skills, propose a team, message another manager, show work, log a decision, merge) and asks you before any tool call that matters.

The [Guide](docs/GUIDE.md) explains every button, with pictures. It is also in the app: **Guide** at the bottom left.

## Good to know

- A team costs several times what one agent costs: every manager is a session of its own. The usage meter shows tokens and list price; there is no spending limit.
- The board listens on 127.0.0.1 only, without a login. Do not give an agent an Always rule for commands like `curl` or `node`: they could reach the board itself.
- Tested end to end with real sessions on Linux; the Windows parts are tested in CI and in one real run on Windows.

## Tests

```
node --test server/*.test.js web/*.test.js
```

Browser checks for the page are in `e2e/` and need Playwright (`sh e2e/all.sh`); the app itself does not. `node e2e/eval.js` is a behaviour scorecard that runs real manager sessions through scripted scenarios and scores what they do (it uses real usage; `--dry` tries it for free).

## License

[MIT](LICENSE). The built-in grilling skill is adapted from [mattpocock/skills](https://github.com/mattpocock/skills) (MIT; its license is in `skills/grilling/LICENSE`).

Agent Board is an independent project. It is not made by or affiliated with Anthropic.
