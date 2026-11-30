# The AI project kit: start here

A small set of files that makes an AI coding agent (Claude Code, or any agent that reads `CLAUDE.md` or `AGENTS.md`) work the same predictable way on every project, from a three-page website to a multi-tenant app. The agent asks for your decisions and scope, records them, and then holds every change to the same bar.

## What's in the kit

| File | Who reads it | What it does |
|---|---|---|
| `START-HERE.md` | You | This page: how to set up the kit and the prompts to paste. |
| `docs/ai/AI-README.md` | The AI, every session | How to work: the files, the work loop, when to ask, the feature checklist, commits, hard rules. |
| `docs/ai/SCAFFOLD.md` | The AI, first session | The interview that decides the kind of project and the stack, then sets everything up. |
| `docs/ai/CONTEXT.md` | Both | What makes this project unique: users, places, business rules, glossary, brand, voice. The AI fills it in from your answers. |
| `docs/ai/STANDARDS.md` | The AI | The engineering bar by tier: data, API, security baseline, reliability, performance, testing, CI, hosting, backups. |
| `docs/ai/DESIGN.md` | The AI | The UI bar: tokens, layout, every state, forms, accessibility, copy, websites and SEO. |
| `docs/ai/SECURITY.md` | The AI | The security checklist (14 areas, by tier) and the four-round audit: audit, fix, document, check. |
| `docs/ai/TEMPLATES.md` | The AI | Skeletons for `CLAUDE.md`, decisions, spec, tasks, system doc, CI and scripts. |
| `.claude/settings.json`, `.claude/hooks/block-secret-files.mjs` | Claude Code | Lock the AI out of `.env` files and your secrets folder. |

## Setting up a new project

1. Create an empty folder for the project and run `git init`.
2. Copy the kit into it: `START-HERE.md` (optional), `docs/ai/` and `.claude/`.
3. In `.claude/settings.json` and `.claude/hooks/block-secret-files.mjs`, change `project-secrets` to the name of the folder outside the repository where this project's secrets will live (for example `myshop-secrets` in your user folder).
4. Open the folder in Claude Code and paste **prompt 1** below.

## Setting up an existing project

The same kit handles it; there's no separate version.

1. Commit or stash your current work first, so every change the AI makes is easy to see and undo.
2. Copy in `docs/ai/` (it won't clash: the kit's files all live in that folder).
3. Copy `.claude/hooks/block-secret-files.mjs`. If the project already has a `.claude/settings.json`, don't replace it: paste prompt 2 and the AI merges the deny rules and the hook into it. If it has none, copy the kit's.
4. Set the secrets folder name, as for a new project.
5. Paste **prompt 2**. The AI maps your existing files (to-do lists, decisions, `CLAUDE.md`, notes) to their roles and keeps them, rather than making duplicates, and shows you the map before moving anything. Then it audits the project against the kit and proposes the order of fixes.

Order of fixes it will propose: critical security and data-loss risks, then the check and CI, then backups and monitoring, then the rest. Nothing changes until you approve.

## Prompt 1: a new project

```text
Read docs/ai/AI-README.md in full, then follow docs/ai/SCAFFOLD.md.

My idea, in my own words:
<a few lines: what it is, who it's for, where, and anything you already know you want or don't want>

Interview me in rounds with multiple-choice questions, your recommended option first. Check that every tool you recommend is current. Don't install, create or buy anything until I approve the summary. Then build phase 1 one task at a time, following the work loop.
```

## Prompt 2: adopting an existing project

```text
Read docs/ai/AI-README.md in full, then follow the "Adopting an existing project" section of docs/ai/SCAFFOLD.md.

Read the code and the history first and fill in docs/ai/CONTEXT.md and docs/decisions.md from what's there, marking anything inferred. Ask me only what the code can't tell you. Then measure the project against STANDARDS.md, DESIGN.md and SECURITY.md, write the findings to docs/audit-<YYYY-MM>.md with severity and evidence, and propose the order to fix them. Change no code until I approve.
```

## Prompt 3: every later session

```text
Read CLAUDE.md and docs/ai/AI-README.md, then start the session as section 3 says, beginning with the handoff in docs/ai-todos.md. Next: <the task ID, or "the next task in the current phase", or a new request in a few lines>.
```

## Prompt 4: a new feature or change

```text
New work: <what you want, who it's for, and why>.
Add it to the task list with "Done when" checks. If it touches anything in AI-README's plan-first list, show me the plan and wait. Answer the feature checklist in the plan.
```

## Prompt 5: work through my list

Write what you want added, changed or fixed at the top of `docs/ai-todos.md`, under "Owner's list", whenever it occurs to you (from the GitHub app on your phone works too). Then:

```text
Work through my list in docs/ai-todos.md, as AI-README section 9 says: urgent lines first, small fixes now, bigger ones into the task list with a plan where needed. Mark each line and tell me what happened to each.
```

## Prompt 6: an audit before launch (and every few months)

```text
Run an audit: follow part 1 of docs/ai/SECURITY.md (round 1 only), then add STANDARDS.md section 15 and the feature checklist across the main features. Write everything to docs/audit-<YYYY-MM>.md. Stop after round 1 and show me the findings, the order of fixes and the decisions you need from me.
```

## Using other AI agents

The kit is plain Markdown, so any agent that can read files can follow it. What differs is which file each agent opens by itself:

- **Claude Code** reads `CLAUDE.md`, and uses `.claude/settings.json` and the hook.
- **Most others** (Codex, Cursor, GitHub Copilot's agent, and more) read `AGENTS.md`; some also have their own rules file. The scaffold creates `AGENTS.md` pointing to `CLAUDE.md`. If an agent reads neither, start its first message with "Read `CLAUDE.md` and `docs/ai/AI-README.md` first", or put that line in its own rules file. Check each tool's current docs: these file names change.
- **The secrets lock** (`.claude/`) works only in Claude Code. In other tools, use their own ignore or permission settings to block `.env` files and your secrets folder, and keep secrets outside the repository, so nothing secret is there to read.
- **Multiple-choice questions** appear as buttons in Claude Code; other agents ask the same questions as a numbered list.
- **Mixing agents on one project** works because everything lives in files: decisions, the to-do list, the handoff and the task lists. Make each agent start with prompt 3.

## Tips

- **Answer in your own words** whenever no option fits; the AI records your words, not its options.
- **Say "go"** to accept every recommendation in a round.
- **Keep one list for everything you want changed:** the top of `docs/ai-todos.md`. The AI reads it every session. Below your list, the AI keeps its own follow-ups; ask "what's on your list?" now and then and decide which become tasks.
- **Correct the AI once, in the right file:** a fact about the business goes in `CONTEXT.md`, a choice in `docs/decisions.md`, a working habit in `CLAUDE.md`. Ask the AI to put it there, so the next session knows.
- **Keep the kit files the same across projects.** Improve them in one master copy and copy the change into each project, so every project works the same way.
