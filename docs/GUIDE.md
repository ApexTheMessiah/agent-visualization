# Agent Board guide

Agent Board runs a small company of Claude Code agents on your PC, and lets you see everything they say and do. You talk to one **Boss**. The Boss works out a plan with you and hires **leads**, one per department (design, web, testing…). Each lead hires its own **agents** and checks their work before you see it. You decide every hire, every important choice and every piece of work; the board shows who is talking to whom, live.

Everything the team makes is real: real Claude Code agent files in your project, real sessions, real files in a git worktree that is merged into your branch only when you say so.

The same guide is in the app: **Guide** at the bottom left.

## Contents

- [Start](#start)
- [How it works](#how-it-works)
- [A tour in pictures](#a-tour-in-pictures)
- [Every button](#every-button)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Costs, safety and privacy](#costs-safety-and-privacy)
- [Share it](#share-it)
- [Reference](#reference)

## Start

You need Windows, [Node 24 or newer](https://nodejs.org), and [Claude Code](https://code.claude.com/docs) installed and logged in (the board looks for `%USERPROFILE%\.local\bin\claude.exe`).

1. **Try the demo first.** Double-click `start-demo.cmd`. A simulated team runs a "Kiwi shop" project: nothing is billed and no Claude session starts. Every flow in this guide can be clicked through there.
2. **Run the real board.** Double-click `start.cmd`. It opens in its own window; closing the window stops it. Or run `node server/board.js` and open http://127.0.0.1:8790/next.
3. **Make a project.** **New project** at the top left: a name and what you want. The board makes the folder, writes a starter Boss and sends your goal as your first message. **Add a folder…** uses a folder you already have.

## How it works

**The chain of command.** Lines on the board say who reports to whom: You → the Boss → leads → agents. Every card has one parent. You can also draw a lead's line straight to You: that lead then talks to you directly (Direct mode), and the Boss is still told what it shows you.

**1. The Boss grills you first.** Before any work, the Boss asks you questions, one card at a time, each with its recommended answer and a short why, plus ideas you did not ask for. When you change a goal later, it grills you again, shorter, on the change only.

**2. A roadmap.** The Boss writes `ROADMAP.md` in your project: the stages, the scope, and the leads each stage needs. It keeps a short "How You decide" section there, so it learns how you like to decide.

**3. Proposals, never surprises.** The Boss proposes leads; each lead proposes its agents and their skills, and says where each skill comes from. A proposal card has **Accept**, **Change** and **Reject**. Nothing is written until you have seen the agent file in a review.

**4. The team works on its own copy.** Sessions work in a git worktree inside your project, so your own files are never touched while they work. A lead hands work to its agents, checks it, and sends it back until it would sign it off.

**5. You see the work, not a summary.** A lead shows finished work with its own pick and why. It lands in the **Work** pane: real pages at desktop, tablet and phone width, **Compare** side by side, notes pinned on a spot. **Approve** or **Send feedback** goes back to the lead as a message.

**6. You decide what matters.** A **permission card** says in plain words what a command touches before it runs ("Deletes build", "Sends data to …"). The Boss decides small things alone and logs each one, so you can overrule it; how much it decides alone is your setting.

**7. Merge when you say so.** The Boss merges the checked work into your branch and the board writes a run report: files, turns, tokens and cost per manager, what was shown and decided.

You can talk to anyone at any time. Click a card in the list on the left to open its chat. Ask the Boss "how many departments do we need?" and it answers with its recommendation; ask the design lead about hosting and it tells you that is the Boss's call. Every reply ends with suggested next steps you can click.

## A tour in pictures

**The Boss asks, with its recommended answer first.** Pick one, or write your own under Other.

![A question card from the Boss](guide/01-question.jpg)

**A proposal to hire.** Each member with its model, tools and skills, and where each skill comes from.

![A proposal card](guide/02-proposal.jpg)

**Review before anything is written.** The agent file as it will be written.

![The review of an agent file](guide/03-review.jpg)

**The team's talk, as it happens.** Messages between managers are one quiet line each; **More** opens the whole text. On the board, the line between two cards pulses while they talk.

![The team talking in the Boss's chat](guide/04-team-talk.jpg)

**Work, shown for real.** Every file the lead showed, with its round and your answer.

![The Work pane](guide/05-work.jpg)

**Compare two alternatives.** Desktop, tablet and phone widths; as shown or as the file is now.

![Two mockups side by side](guide/06-compare.jpg)

**A permission card.** What the command touches, in plain words, and marks for what matters.

![A permission card](guide/07-permission.jpg)

**The merge and its run report.**

![The merged run and its report](guide/08-merged.jpg)

**Who worked when.** Activity → Timeline: a lane per card, marks for questions, asks, work shown, decisions and merges. Decisions the Boss took alone are listed above it, each with **Overrule…**.

![The timeline](guide/09-timeline.jpg)

**Dark mode**, at the bottom left.

![Dark mode](guide/10-dark.jpg)

## Every button

**Left sidebar**

| Button | What it does |
|---|---|
| New project | Makes a project folder with a starter Boss and sends your goal as the first message |
| Add a folder… | Uses a folder you already have (it must be the top of its own git repository, or you tick to make one) |
| Search (Ctrl+K) | Every card, pane and action, and all the talk of every project |
| Needs you | Everything waiting for you across projects: permission asks, questions, proposals, work to look at |
| A project's switch | On: its team can run. Off: every session of that project stops |
| A project's **…** | **Rename…** gives it a name in the list (the folder keeps its own); **Archive** switches it off and puts it under **Archived** at the end, with **Restore** |
| A card in the list | Opens that card's chat. An agent's chat is its lead's: agents run inside their lead's session |
| Rules | Which tool calls ask You, your Always allow rules per card (broad ones flagged), and Backups of the board |
| Scheduled | Messages from You to the Boss or a lead at a time you pick: once, every day, weekdays or one weekday. Each is a turn, so it uses Claude like any message; the board must be running |
| Library | Every skill a session in this project can load, who holds it, and **Find more skills** |
| Notifications | Browser notifications when something waits for you (sound off by default) |
| Keyboard shortcuts | Every key the page answers to |
| Guide | This guide |
| Dark mode | Light or dark |

**Top bar**

| Item | What it does |
|---|---|
| Project / card | Where you are, and whether that card's session runs |
| Context N% | How full the session's context was after its last turn. Near full, Claude Code sums up the older talk on its own |
| Usage | Tokens and cost at list price, today and the last 14 days. It only shows: there is no budget or limit |
| Start project | Starts the team once a Boss is connected to You |
| Board, Work, Setup, Team, Skills, History, Changes, Activity, Library | The panes on the right (below). **Full width** widens one, **×** closes it |

**Panes**

| Pane | What it shows |
|---|---|
| Board | The team as cards and lines. **+ Lead**, **+ Agent**, **Undo**, **Redo**, zoom, **Legend**. Click a card's **+** and then another card to draw a line. The strip below is the selected card's profile: **Talk with…**, **Stop session**, **Edit file…** (its skills there are chips, and **+ Add skill** searches the Library), **Remove line**, its skills, **Load my setup** |
| Work | Everything shown to you, newest first: **Approve**, **Send feedback**, **Compare**, **Comment on a spot**, widths, **As shown** or **Current file** |
| Setup | The selected card's About, model, tools, skills and instructions; nothing changes until you write it with **Write file…** |
| Team | Per manager: its agents, skill weight, work shown and approved, turns and cost; **Ask for a team review…**, templates |
| Skills | Who holds which skill, as a grid; **Talk to … about its skills** |
| History | Every change to the team; **Bring back…** for someone you let go |
| Changes | What the team changed in its worktree, **Merge run**, and the run reports. **Open pull request** pushes the team's branch to your GitHub repository and opens a pull request instead (it needs the GitHub CLI, `gh`, logged in); its checks show there. A changed page has **Preview**: the page as it is now, at desktop, tablet or phone width, reloading when the team changes it. Open a file's diff and click a line (or Enter on it) to comment on it; **Put in Boss's message box** gathers your comments into one message |
| Activity | All talk (List) or who worked when (Timeline); Decisions the Boss took alone with **Overrule…**; **Replay** |
| Library | See the sidebar |

**The message box**

| Item | What it does |
|---|---|
| Ctrl+Enter or Send | Sends. While the manager works, **Stop** ends its turn |
| / first in the box | Prompts and the manager's suggested next steps |
| @ then a name | Puts a project file's path in the message |
| Paperclip, drop or paste | Attaches a file (up to 8 MB). It goes to the scratch folder where the team works, and your message names it |
| Effort | How hard this Boss or lead thinks before it answers. Applies from its next turn |
| Language and microphone | Dictation in the browser (Alt+M). The board never receives audio |
| Reply with … | The manager's suggested next steps: a click puts one in the box, nothing is sent until you press Send |
| Split | In the chat header: a second chat beside the first |

## Keyboard shortcuts

| Keys | What they do |
|---|---|
| Ctrl+K | Search and commands |
| Ctrl+/ or ? | All shortcuts |
| Alt+N | New project |
| Alt+↓, Alt+↑ | The next or previous card's chat |
| Ctrl+Enter | Send |
| Esc | Close what is open; stop dictation |
| ↑ in an empty box | Your last message to this card |
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo a board change |
| J, K, A, D | In Needs you: next, previous, allow, deny |

## Costs, safety and privacy

- **Cost.** A team costs several times what one agent costs for the same work: every manager is a session of its own. The usage meter shows tokens and the API list price; on a subscription, it is what counts against your limits. Effort and the model of each card are yours to set.
- **Your files.** The team works in a git worktree; your checkout changes only when work is merged. Attached files go to `.scratch/` in that worktree, which git ignores.
- **Permission cards.** By default the board lets through what stays inside the project and can be undone, and asks you about the rest. **Which tool calls ask You**, under Rules, changes that per project.
- **A limit to know.** The board listens on 127.0.0.1 only, without a login. An agent you allow to run a command such as `curl` or `node` could call the board itself. The permission card for that command is the protection, so do not give such commands an Always rule.
- **Nothing leaves your PC** except what Claude Code itself sends. The board has no account, no telemetry and no server of its own.

## Share it

The project lives at https://github.com/apexthemessiah/agent-visualization, under the MIT license. To show it to someone without spending anything, send them the demo: `start-demo.cmd`.

## Reference

The rest of this guide is the full detail of each feature.

### Step by step

1. Open the project menu at the top left and switch a project on, or make one with **+ New project**. A new project comes with a starter Boss: it interviews you (grilling) about each goal before any work, and proposes its own setup (instructions, model, skills) for you to accept. Every Boss and lead also gets the find-skills skill, and a find_skills board tool that searches installed skills, your marketplace catalogs and the Claude plugin directory (Verified and Community). When a task needs know-how, a manager proposes a skill for itself or an agent; one that is not installed is installed only after you agree, through a permission card. Every Boss and lead may also call Claude Code's built-in read-only Explore helper to search code; other built-in helpers (such as the general-purpose one, which can edit files) stay blocked, so only cards on the board do the work. In a project without a Boss file, Write boss.md starts from the same starter.
2. Add cards with **+ Lead** and **+ Agent**. Draw a line by clicking a card's **+** port, then the card that should report to it. To take a line away, click the lead or agent and then **Remove line** in its profile: an agent goes to the Bench, a lead goes under Not connected with its agents still under it, and neither gets work until you draw a line again.
3. Click a card to open its panel, then **Write file** to review and write its agent file.
4. Wire You to one Boss with leads (and agents, if a lead needs them) under it, then press **Start project**.
5. **Talk…** on a card opens its Talk page: chat with it (or its parent), accept, override or reject what it proposes, and edit its setup in place (model, tools, skills, instructions). **Review and write…** shows the file before it is written; a running session then restarts with a handover, after its current task or at once. Every Boss and lead ends its replies with its questions as cards, one at a time (context, answers with descriptions, the recommended one picked, Other with your own text, Back and Next), plus suggested next steps. They fill the message box; nothing is sent until you press Send. Every Boss also speaks up as you would: a suggestion or objection in every reply, and ideas that grow the project, which it builds only if you accept them.
6. **Library** lists every skill a session in this project can load, with a New badge, who uses each, and the full text. **Add from Library** on the Talk page puts a skill into that card's setup.
7. **Needs you**, bottom left on the board, lists everything waiting for you: permission asks, questions and proposals from every manager (**Answer** and **Review** open its Talk page). Answer permission asks there, or on the Talk page, with **Allow**, **Deny** or **Always allow**. Each ask says first, in plain words, what the call touches ("Deletes build", "Writes OUTSIDE the project: ~/.npmrc", "Sends data to api.example.com"), with marks for what matters (Outside the project, Deletes, Internet, Installs, Settings, Cannot be undone, Cannot tell); the command itself is under **Show command**, open from the start when the board could not read all of it. The board reads it by rules, never a model: it never says "safe", and it says what it could not tell. Basic calls never ask: listing folders (`ls`, `dir`), read-only git (`status`, `log`, `diff`, `show`, `ls-files`…; with `-C`, only inside the project), opening a document from the project (`explorer.exe page.html`), and Read, Glob and Grep inside the project, its worktree or a loaded skill's folder. An Always click also allows that manager's other open cards the new rule covers. Always remembers a shell command by its first two words (`git status`); a chain such as `npm test 2>&1 | tail -5` saves one rule per command, and a chain asks again only for a command with no rule. A setting before a command keeps its name in the rule (`NOTES_FILE=… node notes.js`), except settings that change where programs look (`PATH`, `HOME`, `NODE_OPTIONS`…); `bash -c "<one command>"` is read as that command; a `cd` into the project needs no rule. A command whose words give no rule (a flag second, a delete) offers **Always allow this exact command**, which allows that command again and nothing longer. Always for a call that deletes, writes outside the project, installs, sends data out or cannot be undone takes a second click, **Sure?**, that says so. Loops, `xargs`, `ForEach-Object` and commands inside commands never get Always. On a lead with agents, **Always, for all of <lead>'s team** saves the rule for the lead and every agent working in its session (the Rules view and the lead's Setup list it as the team's), so `npm test` is asked once per team, not once per agent. Open asks from the same manager with exactly the same effects (three downloads from one host, two runs of the same check) show as one card with **Allow all**, **Deny all** and Always when they share a rule; **One by one** splits them. A call with code written in the command, or one the board could not read to the end, is never grouped. **Which tool calls ask You** is one setting per project, at the top of the Rules view: **Everything**, **Anything outside the project** (reading and writing files inside go through), or **Only what cannot be undone**, the default (local git and the project's own tests and scripts go through too). A call the setting lets through needs no card. The chat shows no line per ask or answer: when a manager's turn ends, one line sums them up ("Permissions this turn: 9 calls allowed (7 by your setting, 2 by your Always rules), 1 denied by You."), and Activity keeps each one. Anything outside the project, deleting, the internet, installs, settings and any command the board could not read to the end always ask. Each session gets a `.scratch` folder in the folder it works in, ignored by git through the repository's own `.git/info/exclude` (never your `.gitignore`); the managers are told to put temporary files there, not in `/tmp`, which would ask each time. A lead's card left 10 minutes goes to the Boss. Edits inside the working folder (the board worktree) need no card; Claude Code treats a shell redirect (`> file`) and `mkdir`, `touch`, `mv`, `cp` there as edits too. Anything outside the folder asks.
8. The team works in its own git worktree (`<project>/.claude/worktrees/board-<date-time>`, branch `board/<date-time>`), made the first time a session starts, so it never edits your checkout. When a piece is done, the Boss calls `merge_run`: the board commits the worktree, brings in your new commits, merges it into your current branch and moves the board branch up to yours. If your commits clash with the team's work, the conflict stays in the worktree for the team to fix; if a file the team changed is also changed, uncommitted, in your checkout, nothing is merged and the feed names the files. It also waits while a lead is still working, so half-done edits are never committed, and the Boss cannot merge while a file it would take is in shown work You have not answered yet (You can still merge it yourself in Changes). Lost worktrees are pruned and merged `board/*` branches deleted when the board makes a new worktree. A project that is not its own git repo with a commit runs in its folder, and the feed says so.

### Everything on the page

http://127.0.0.1:8790/next is the same board in the Claude Desktop layout, with more control over the team. `start.cmd` opens it, and `/` leads there too: the first page was retired on 2026-12-01. Everything below is in `/next`.

- **Layout.** Projects and the team are sessions in the sidebar, the chat is in the centre, and the panes on the right are Board, Work, Setup, Team, Skills, History, Changes, Activity and Library. **Split** in the chat header opens a second chat beside the first. Ctrl+K searches cards, actions and all talk.
- **Skills on every card.** Cards show their skills as chips. Skills change by talking: **Change skills with…** on a card, **Ask a manager to add it…** in the Library and **Talk to … about its skills** in the Skills pane fill that manager's message box, the manager proposes, and you decide. The **Skills** pane is an agents × skills picture of who holds what. **Edit skills by hand** (a switch in the Skills pane and in a card's profile, off by default, remembered per browser) brings back the manual ways: dragging a skill from the Library onto a card, **Give to…**, toggling a grid cell, **Copy skills from…**, the stage buttons in **Compare with…**, and giving a **kit** (a named bundle of skills). Every such change is *staged*: nothing is written until **Review and write…** shows one diff per file and you confirm. With the switch off nothing on the page stages a skill; what is already staged stays reviewable.
- **What skills cost.** Every skill in an agent file is loaded in full: a manager's on each turn, an agent's on every call. The Skills pane shows that weight per card, how often each agent was called, and skills it picked up on demand that are not in its file. It never calls a skill "unused": a listed skill is always loaded, so there is nothing to measure.
- **Work.** A manager shows You finished work with `show_work`: mockups, images, documents, code. The **Work** pane lists it with live thumbnails; the viewer has desktop, tablet and phone widths and **Compare** for two alternatives. **Approve** or **Send feedback** goes back to the manager as a message. Shown pages run in a sandbox with no network access and cannot reach the board. PDFs open in a new tab.
- **The review loop.** Leads review their agents' work and send it back until they would sign it off, ask for two or three alternatives on design choices, and then show every deliverable. A lead wired straight to You still shows the Boss what it showed You.
- **The Boss decides small things.** It comes to You for what is important (design direction, anything that cannot be undone, anything it is unsure about) and logs each decision it took alone. **Decisions** in the Activity pane lists them; **Overrule…** drafts a message to the Boss.
- **What the Boss decides alone.** One setting per project, in Decisions and on the Boss's profile: the Boss asks You about **Everything**, **Important things** (the default: it decides small things that are cheap to undo and logs them) or **Only what cannot be undone**. At every level hiring, letting go and approving shown work stay Yours; the Boss gives its opinion. It keeps a short "How You decide" section at the end of `ROADMAP.md`, reads it before it decides alone, and adds a line when You overrule it or reject its proposal with a reason; you can edit that file like any other. This is separate from **Which tool calls ask You** (the Rules view), which is about permission cards.
- **Built-in Boss skills.** The board ships six skills in `skills/`: grilling, brainstorming, planning, skill-finding, reviewing-work and deciding-for-you. A new Boss has them; an older Boss file is offered the ones it lacks through the usual review (**Review and write…** on its profile), each one once. Grilling is adapted from Matt Pocock's `grilling` skill ([mattpocock/skills](https://github.com/mattpocock/skills), MIT; its license is in `skills/grilling/LICENSE`): before the roadmap the Boss asks You round after round of question cards, each with its recommended answer, until nothing is left assumed. In every reply the Boss also offers 1 to 3 ideas You did not ask for, a feature or a design change, as next steps. The Library lists them under **Built in** with their weight; a personal or project skill of the same name is used instead, and the Library says so.
- **Ask the Boss what it thinks.** On a lead's waiting proposal and on work a lead showed You, this button drafts a question to the Boss in its chat (never sent for You). The Boss also learns of a lead's waiting proposal with its next message and gives its view; leads show work with their own suggestion beside it.
- **Hiring and letting go.** Each lead owns its agents and their skills, the Boss owns the leads; every report to You ends with a short "Team:" line. A proposal can hire, change skills, or let someone go. Accepting a let-go deletes the agent file after you reviewed it; **History → Let go → Bring back…** restores the card and its file through the normal review.
- **Team templates.** Save a manager's team in the Team pane and apply it in another project. Applying makes a normal proposal, so the usual review comes before any file is written. A template is one level deep: a Boss template holds its leads, a lead template its agents.
- **Run report.** Each merge makes a report: files, turns, tokens and cost per manager (its agents included), work shown, decisions, hires and let-gos. It prints and copies as Markdown. Reports are listed in the Changes pane.
- **Usage, changes and rules.** A usage meter (tokens and API list price) whose popover also shows the last 14 days as a bar per day (hover or focus a day for its tokens, cost and turns; a day before the history started says not recorded), today against your 7-day average, and each card's share for today, 7 or 30 days. It only shows: there is no budget or limit. the team's worktree changes with **Merge run**, Needs you across all projects (J/K/A/D keys), and a Rules view that flags broad Always rules.
- **Comfort.** Board zoom, pan and a minimap; the tab title counts what waits for You; opt-in browser notifications (sound off by default); **Replay** in Activity plays the talk back along the board's lines.
- **Timeline.** Activity's **Timeline** view shows who worked when: a lane per card (the Boss, each lead with its agents), a bar for each stretch of work, small lines for tool calls, and marks for messages to You, questions, tool asks (with how long they waited), proposals, shown work, decisions, merges and run reports. Hover or focus a mark to read it; click or Enter opens it in the chat, the Work viewer or the report; arrow keys move between marks. Last 15 minutes, last hour or everything. Stretches are worked out from the newest 500 lines of talk the page loaded, so they are close, not exact; the List view stays the full record.
- **Chat.** Hover or focus a message for Copy (its Markdown) and Quote (the selected text, or the whole message, into that chat's box). Code blocks have Copy and fold past 40 lines. Messages render tables, links (http and https only, opened in a new tab), italics, quotes and task items; anything else stays as written. While a manager works, Stop sits next to Send. Scrolled up, new talk does not move the chat: Jump to latest counts it. Unsent text is kept per card over a reload. In an empty box the Up arrow brings back your last message to that card. `/` first in the box opens a menu of prompts and the manager's suggested next steps; Enter puts one in the box and never sends. Day lines and a New line show where you left off. All of it works in both chats when Split is on.
- **Dictation.** The microphone beside Send dictates into the message box with the browser's speech recognition (Edge and Chrome; where the browser has none, no microphone shows). Words still being heard are marked; final words go in at the cursor and are never sent by themselves. Alt+M starts and stops it, Esc stops it. The language follows the browser's, or pick English, Türkçe or Deutsch. The browser's speech service turns speech into text; the board never receives audio. Limit: checked only with a stub of the speech service, not yet with real speech.
- **Team building is a conversation.** For a new project or goal the Boss first gives its opinion and works out a short roadmap with You (stages, scope, the leads each stage needs), keeps it in `ROADMAP.md`, and only then proposes the leads. With a roadmap in place a direct ask ("make me a design lead") is proposed at once. Each time it proposes leads, the Boss talks each new lead through with you before you decide: what it should do and which skills it should have, each with its own suggestion. It never asks and then decides for you in the same turn; once you accept, the lead gets your answers, and the Boss learns when you decide a lead's own proposal. A plugin you install is usable at once, with no restart. Each accepted lead gets its aim, looks for skills (installed ones, the plugin catalogs and directory, then GitHub and the web), sends one proposal for its agents saying what it found and where, and talks its team through with you the same way. Each chat offers **starter prompts** above the message box when the last reply suggests nothing; they fill the box and are never sent by themselves. Whether managers follow these rules is up to the model: the board puts them in the prompt, and itself enforces only that work is shown before the Boss merges it.
- **Where a proposed skill comes from.** A proposal shows the manager's note first, and each skill with its source: this project, personal, a plugin, or "not installed". The source is looked up in the skills installed here; a skill a manager found on the web shows as not installed until its folder is in place.
- **Project skills reach the team's worktree.** Skill folders in the project's `.claude/skills` that git does not track are copied into the board worktree at every sync, marked as copies, and kept out of the team's changes, commit and merge. A folder of the same name that the team made itself is left alone.
- **Start a project with one message.** **New project** makes the folder, commits its README as the board, writes the starter Boss, and opens the Boss chat with your goal sent as your first message. The board lists projects it made itself, so there is no detour through Claude Desktop. **Add a folder…** lists a project folder you already have; it must be the top of its own git repository, or you tick to run `git init`, and the board refuses drive roots, your home folder, hidden or system folders, and its own folder. A made or added project whose folder is gone leaves the list with a "Folder gone" line and comes back with the folder. The agent files are not part of that first commit: `.claude/agents` stays out of git.
- **Getting started.** A project with no talk yet shows a card in the chat that ticks its real steps (switched on, a Boss connected to You, its file written, its chat open, your first message) and offers one button for the next open step. Its x hides it for that project in this browser; **Show getting started** in Ctrl+K brings it back. It disappears for good once the project has talk.
- **Keyboard shortcuts and search.** **?** outside a text field, or **Keyboard shortcuts** in the sidebar, lists every key the page answers to. Ctrl+K reaches every pane, waiting work, Undo and Redo, Backups, Find more skills, Replay, Split, zoom, theme, notifications, staged skills, the newest run report, Rules, switching projects on and off and templates, with exact and prefix matches first. It only lists what can be done now, and several groups appear only once you type. Kits and team reviews from there are drafted questions to a manager, never staged or sent.
- **Undo and redo on the board.** **Undo** and **Redo** in the Board's toolbar (Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y while the Board shows) step through moves, lines, added and removed cards and Load my setup, up to 50 steps per project. The steps live in the page's memory: a reload or a project switch clears them. Undo changes the board only, never an agent file, and the steps end where an accepted proposal wrote files or the saved board changed underneath (another tab).
- **Work as it was shown.** `show_work` keeps a copy of each file (up to 5 MB each, the newest 200 items per project, in a `work` folder beside `board.json`). The Work pane shows that copy, flags a file that changed or was removed since, and switches between **As shown** and **Current file**. **Compare with round n** puts an earlier round beside this one. **Comment on a spot** pins numbered notes on a mockup or image (at most 30, one line each); they go to the manager with your answer as lines that name the file and the spot. A pin is a point on the page at the width you saw it, so at another width it can be off; while you pin, the page takes no clicks. Work shown before this version has no copy, and a mockup's linked CSS and images are always the current files.
- **Team health and why a card is in its state.** The Team pane lists, per manager, its agents, the skill weight per turn, work shown with approvals, send-backs and rounds until approval, turns, tokens and cost, agents never called, and when it last spoke. **Ask for a team review…** and **Suggest skills for…** fill the manager's message box. Every card says in one line why it is in its state (switched off, no file, not connected, working since when, waiting for You and on what, waiting for a report, held, queued, file out of date, idle since when), in its profile and as its sidebar row's title. Work is counted from the talk the board keeps (its last 500 lines), "working since" and "idle since" are only known since the board started, and what was not measured is left out.
- **Find more skills.** In the Library, **Find more skills** searches the skills installed here, the plugin catalogs on this PC and Claude Desktop's saved copy of the plugin directory, and labels each result Installed, Verified, Community or by its catalog. Results are ranked by how well they match: rare words and words in the name count more. When Claude Code has no official marketplace yet, the app adds it once at start (`claude plugin marketplace add anthropics/claude-plugins-official`, in the background). Nothing installs from the page: you copy the install command, or **Ask a manager to add it…**, which fills that manager's message box so the install runs in its session behind a permission card. It does not search the web, only words of three or more letters are searched, and a directory plugin's second command needs the marketplace name the first one prints.
- **Skills from GitHub, read before they install.** A manager's `find_skills` also searches GitHub when little fits on this PC, or when it asks with `web: true`; results are marked not reviewed. To install one it calls `find_skills` with `propose` and `why`: the board fetches the skill folder's text files (at most 40 files, 400 KB) and puts a card in the manager's chat and in Needs you with the link, stars, licence and why. **Read and install…** shows every file (and the difference, when the project already has a skill of that name), then writes it to the project's `.claude/skills/<name>`; **Reject…** sends your reason. Nothing is run, there is no other install path for a GitHub skill, and the Library says where it came from. GitHub without a login allows few requests an hour: when it refuses, the manager is told so. It finds repositories, not single skill folders (GitHub's code search needs a login), so a manager may need to name the folder inside one.
- **board.json is never given up silently.** If the file is there but unreadable, it is kept aside as `board.json.corrupt-<time>`, the last good copy takes its place (what this run last read, else the newest backup) and a notice under the top bar says so. A copy is kept each day the board starts or saves, the newest 14, in `backups/` beside the file. **Backups** under **Rules** lists them with **Restore…**: the current board is kept first, every session stops, the page reloads. A restore replaces the state of every project (boards, session ids, Always rules, kits, templates, reports, the list of projects the board made); agent files and project folders are not touched. A day's copy is the state that day started with, so up to a day of changes can be missing from it.
- **Staged changes are safer.** **Review and write** always starts from the agent files as they are on disk, so a hand edit made after the page loaded is kept, and the dialog says which file changed. Writing clears only the changes that were in the review. Staged changes belong to their project: switching projects keeps them and says how many. A staged bare skill such as `tdd` shows, and can be undone, in the matching plugin column of the Skills grid.
- **Smaller fixes.** One card never shows in two chat columns. A row's More menu in the Skills grid stays open when the grid rebuilds. In a narrow top bar the current card's name stays readable, with the full chain in its title. The clay colour is only on Send, Start project and the spinner, with near-black labels at 5.9:1. A kit chip says how many of its skills are not installed here.
- **What runs with real sessions changed.** Three projects were run through the board with real sessions, and what broke was fixed:
  - A folder with no Boss file starts by talking: your first message writes the starter Boss file and says so.
  - A new lead proposes its team before it builds anything, however small the job, and searches once per kind of job (making, checking, explaining), so its agents get different skills. `find_skills` also names the installed skills its words did not match, and says for each installed skill whether it is in the project or where its folder is.
  - Finished work is shown, not summed up: when a manager's team changed files and its turn ends with nothing shown, the board reminds it once, and the Boss's `merge_run` is refused while nothing of the run was shown. Your own **Merge run** button is not held.
  - The Boss is told, with its next message, what You asked a lead wired straight to You, what that lead showed, and Your approval or feedback on a lead's work. A direct lead's permission cards wait for You, not for the Boss.
  - Replies reach You: what the Boss writes after a lead's message, or a lead after its background agent comes back, shows as a reply to You with its question cards. Managers no longer answer each other only to confirm. A lead under the Boss is told when a message is from You.
  - Usage is not counted again after the board restarts. After a turn that ended with an error (a usage limit, a crash) the chat offers **Carry on where you stopped**. A half-written message survives a reload. **Needs you** and **Rules** open over a pane at Full width.
  - Permission cards: **Always allow** works for a command with a quoted pattern (`grep "a\|b"`), and an agent's Always rule is applied on a busy PC. A project that gets its first commit while its team works stays in its folder until no session runs. The Work pane shows Dart and Gradle files as code.

After updating, existing Boss and lead files show **File out of date**: accept the rewrite once, or those managers cannot see the new `show_work` and `log_decision` tools.

**A limit to know.** The board listens on 127.0.0.1 without a login. An agent you allow to run a command such as `curl` or `node` could call the board itself, for example to approve its own permission cards. The permission card for that command is the protection, so do not give such commands an Always rule.

### What real sessions proved

Three live runs on Linux (a one-page shop site, a small command-line tool, and an existing Flutter app) used real sessions for every step below. One live run on Windows (a one-page tea timer, 2026-12-06) went from New project to a merge and a second round of feedback, too.

Worked with real sessions:

- the conversation: the Boss's opinion and roadmap by question cards, `ROADMAP.md`, leads proposed after it, each lead proposing its own team and saying where each skill came from, a direct "make me a docs lead"
- proposals: accept, override (model, name, skills) and reject with a reason; a let-go, and **Bring back…** from History
- Allow, Deny and Always allow on a permission ask; the Boss deciding cards You left alone; the Rules view
- `show_work` from a real manager, the viewer's widths and **Compare**, approve, feedback and a second round; `log_decision`; the "Team:" line
- drawing a line from You to a lead (Direct mode) and what the Boss then learns; stop, queued messages, restart with handover; the Boss restarting itself after a change to its own file
- **Merge run** by You and `merge_run` by the Boss, with the run report; New project from the page with the goal as the first message
- a usage limit in the middle of work: said plainly in each chat, and picked up again with one click

Fixed since, not yet tried with real sessions: a board killed hard stops the sessions it left running when it starts again (only Claude processes from since the computer booted); an agent's own worktree (Claude Code's isolated agents) is named in Changes and in the merge's answer, which leave it out, and leads are told not to use one; when the Boss's merge is refused because a lead works, the board tells the Boss once that lead is done; after a change on the board, the message bar offers the review of the file it put out of date, and writing it restarts that card's session with a handover (three clicks from drawing a line, not five); an empty Boss chat shows Get started without the starter prompts beside it.

Still weak, seen in those runs and not fixed:

- Permission cards are the main cost in clicks (30 to 150 per run). The Boss's own cards wait for You. (Wrapped commands, `env X=…`, `bash -c`, `cd … &&`, and ones whose second word is a flag now get an Always rule or an exact one.; the default setting, Only what cannot be undone, lets through about half of the asks a live run had.)
- A card said only the command, not what it touches: one allowed command wrote into the real `~/.npmrc`. Cards now say it in plain words, by rules, which can miss what a program does inside.
- Two teams share one work folder. A lead given a task while another lead works is told to change only its own files and to ask the Boss before touching a shared one; that is a rule, not a lock.
- The run report's "sent back" and decision counts can be too low.
- A team costs several times what one agent costs for the same work (about $38 at list price for one night's run with four managers).

### Not yet tried with real sessions

- a template applied; dragging cards; a real diff in Changes
- skills picked up on demand: the board assumes how the CLI reports a Skill call; if the shape differs, that line stays empty
- real browser notifications and the sound; printing a report; a PDF in a new tab
- anything on Windows: the path checks for shown files, Add a folder (8.3 names, junctions, the system-folder list); a GitHub push of the first commit
- a restore while real sessions run; pinned notes and round compare on a real manager's mockups; undo on a board with live sessions
- the board's reminder to show work was seen live; the refused `merge_run` only in a test

