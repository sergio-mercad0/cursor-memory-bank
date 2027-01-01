# Model Routing Guide

**Status:** Role definitions and selection policy for this repo. Concrete slugs live in the
**shared, user-approved table** — not in this file.
**Audience:** Whoever is driving the next Epic — human or orchestrator.

The live table is injected into every new Cursor chat by a user-level hook from
`~/.cursor/model-routing/approved.json`. Cloud agents and other machines read the published copy at
https://github.com/sergio-mercad0/cursor-memory-bank/blob/main/routing/published/approved.json.
Install and authorize once per machine: `guides/ORCHESTRATION.md` and `routing/README.md` in
cursor-memory-bank.

Never copy a slug table into this repo. Never resolve by family prefix — that is what hid Grok 4.7
behind a `cursor-grok-*` rule.

---

## 1. Why this file names roles, not models

Model lineups turn over every few weeks. Pinned slugs in plans and skills keep being dispatched after
they retire. Roles do not retire.

The Task tool still accepts **only exact slugs**. Those slugs come from the shared approved table,
which you authorize. A new model is never adopted because it appeared in the catalog.

---

## 2. The six roles

| Role | Use for |
| --- | --- |
| `BUILDER` | Stores, hooks, queries, components, tests, wiring — **the default author** |
| `ARCHITECT` | Epic planning, architecture, ADR drafting, code review |
| `SCRIBE` | Docs, roadmap prose, PR bodies, memory-bank updates |
| `DEEP` | Subtle correctness: timing, persistence/rehydration, transactions, schema cascade. **Writes the edit. Does not compile or flash.** |
| `OPERATOR` | Terminal, native builds, flash, serial capture, devices/emulators, CI |
| `BULK` | High-volume mechanical passes (renames, token sweeps, scaffolds) |

`BUILDER` is the default. When a workstream omits `model_role`, infer it from the "Use for" column.

---

## 3. Resolution procedure

The orchestrator runs this once per dispatch:

1. Read the shared table from session context (or `~/.cursor/model-routing/approved.json`, else the
   published copy in cursor-memory-bank). That table is authoritative — not a ladder in this file.
2. Take the workstream's `model_role` (default `BUILDER`). Use the first slug that appears on the
   live Task-tool list. If none of the approved slugs for that role are listed, **stop and ask**.
   Never `inherit`. Never invent a slug.
3. If the shared table marks the requested slug as superseded, dispatch the replacement. The only
   exception is a Task prompt containing `[model-override: <reason>]` after the user explicitly
   asked for that model.
4. Record the resolved slug in `.cursor/active_sprint/TASK_LOG.md`:
   `[WS <id>] <role> → <resolved slug> — <outcome>`.

### Author and gate are two dispatches

The workstream's `model_role` names who **writes or decides**. It does not name who **runs the
toolchain**. Before every Task call, classify the sub-step:

| Sub-step | Role |
| --- | --- |
| Edit source, tests, wiring | workstream `model_role`, else `BUILDER` |
| Host unit test that finishes in seconds | same author |
| Native build, flash, serial, emulator, long CI log | a **second** subagent, `OPERATOR` |
| Unplanned bug the log already explains | fresh `BUILDER` |
| Unplanned bug that would ship silently | fresh `DEEP`, then a separate `OPERATOR` rebuilds |

Flagship / `DEEP` slugs are illegal for `OPERATOR`, `BULK`, `SCRIBE`, and a first-try `BUILDER`.

### Legacy pins never fail

Plan files written before this convention may carry `model: <slug>`. If that slug is not in the live
list or is superseded, map it to a role and resolve from the shared table rather than erroring.

| Retired slug family | Role |
| --- | --- |
| Flagship / mid-tier third-party (Opus, Fable, Sonnet, …) | `DEEP` |
| Cheap third-party / terra / luna | `SCRIBE` |
| Anything else unrecognized | `BUILDER` |

A pinned `model:` that is still approved is honoured — it is a deliberate override, not a mistake.
Still log the slug that actually ran.

---

## 4. The selection rule

> **Pick on cost-of-being-wrong, not on task difficulty.**
> If a failing gate catches the mistake in under a minute → cheap and fast.
> If the mistake ships silently, corrupts data, or forces a migration → expensive and careful.

Two modifiers:

- **Prefer the included-usage pool** when quality is comparable.
- **Escalate only after a failure.** `BUILDER` → `ARCHITECT` → `DEEP`. Do not pre-emptively skip to the top.

### Never do this

- Never route planning or architecture to `BUILDER`.
- Never leave a `DEEP`-tier model on boilerplate, doc edits, roadmap ticks, or a native build / flash.
- Never pass `inherit` from an orchestrator.
- Never use Auto for orchestration. A failed workstream needs reproducible model identity.
- Never select a "fast"/priority **billing** mode by default for background subagents.
- Never write a family-prefix ladder or a slug table into this repo. Reassess via the
  `reassess-models` skill; only the user authorizes a new table.

---

## 5. Role selection in one screen

| Signal in the request | Role |
| --- | --- |
| "add a component / hook / query, with tests" | `BUILDER` |
| "plan Epic N" / "should we use X or Y?" | `ARCHITECT` |
| "review this diff before I merge" | `ARCHITECT` |
| "update the roadmap / write the PR body" | `SCRIBE` |
| "why does state drift after backgrounding / restart?" | `DEEP` |
| "add a column / change the schema" | `DEEP` |
| "the build fails with…" (read the log, edit the code) | `BUILDER`, then a separate `OPERATOR` rebuilds |
| "build / flash / check serial / emulator" | `OPERATOR` |
| a `DEEP` workstream whose exit gate is a native build | `DEEP` writes; `OPERATOR` builds |
| "rename this across 40 files" | `BULK` |

### For the human at the chat model picker

| Session type | Pick |
| --- | --- |
| Plan mode for an Epic | an `ARCHITECT`-tier model from the shared table |
| Orchestrator chat | a cheap approved model — the parent only routes gates |
| One-off deep bug hunt | a `DEEP`-tier model, in a fresh chat |
| Doc / roadmap edits | a `SCRIBE`-tier model |

If session context says this chat's model is superseded, switch the picker yourself. A hook cannot.

---

## 6. Maintenance

Roles in §2 should need no upkeep. Concrete slugs are **not** maintained in this file.

- **Missing or stale table** — session context will say so. Run the `reassess-models` skill. Keep
  using the last approved table until the user authorizes a replacement in an external terminal
  (`node routing/approve.mjs`).
- **New repo** — initializing the memory bank checks that the installer has been run on this
  machine; it does not copy a slug table into the repo.

Do not reintroduce a slug table anywhere. The previous one lived in four files per repo and drifted
in all of them, and each repo then lived in its own snapshot of the lineup.

---

**END OF MODEL ROUTING GUIDE**
