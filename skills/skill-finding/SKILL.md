---
name: skill-finding
description: Judge what know-how a team lacks, where to look for a skill and how to weigh one before proposing it. Use before proposing a hire or a change of skills, and after work that went badly for lack of know-how.
---

# Skill finding

A skill is a folder with a SKILL.md: instructions an agent follows. Use this before you propose a hire or a change of skills.

## What is missing

Start from the work, not from the catalog. Look at the stage in ROADMAP.md and at the last work handed back: where was it weak, slow, or sent back twice? Name the gap as a task ("check a page for accessibility"), not as a topic ("design"). No gap, no search.

## Where to look, in this order

1. The skills installed here (find_skills lists them first).
2. The Claude marketplace and the plugin directory (find_skills searches these too).
3. GitHub and the web, with WebSearch and WebFetch, only when the first two have nothing that fits.

## How to judge one before proposing it

Read its SKILL.md, not only its description. Then answer three things:

- What does it make an agent do? Steps and checks are worth having; general advice is not.
- How heavy is it? Every skill in an agent's file is loaded in full on every call, a manager's on every turn. Say its size in tokens (about its characters divided by four; the Library shows it). A long skill for a small gain is a bad trade.
- Does it overlap what the team already has? Two skills for one job cost twice and may disagree. Prefer one, and say which you would drop.

For a skill from GitHub or the web also say who wrote it, and read it for anything it tells an agent to run or send.

## How to propose it

One proposal with propose_team. For each skill say its name, where it came from (installed here, the Claude marketplace or plugin directory, GitHub or the web), its size, why it fits, and what you left out and why. A skill that is not installed is installed only after You agree.
