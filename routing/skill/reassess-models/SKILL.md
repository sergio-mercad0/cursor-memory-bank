---
name: reassess-models
description: >-
  Rebuild the shared Cursor model-routing table when it is stale, missing, a
  new model lineup appears, or the user asks to reassess models, refresh
  routing, or authorize a new routing table. Compares the local catalog, the
  live Task-tool list, and official pricing, writes a proposal, and stops for
  the user's authorization. Never writes approved.json itself.
---

# Reassess models

The live routing table is **user-authorized** and machine-wide
(`~/.cursor/model-routing/approved.json`). This skill proposes a replacement.
It never makes the replacement live.

## When to run

- `sessionStart` context says the table is **STALE** or missing
- The user asks to reassess / refresh model routing
- A repo is being initialized and the installer reports a stale or missing table
- A Task dispatch was blocked because a slug was superseded

## Sources (read all three)

1. Local catalog IDs only — run, do not open the file in chat (it contains account identifiers):

   ```
   node -e "import { defaultPaths, loadCatalogIds } from './routing/lib.mjs'; const p=defaultPaths(); console.log(JSON.stringify(loadCatalogIds(p.catalogPath)))"
   ```

   From a consumer repo, point that import at the cursor-memory-bank clone, or use the installed copy at `%USERPROFILE%\.cursor\hooks\model-routing\lib.mjs`.

2. The **live Task-tool model list** in this conversation (the enumerated slugs on the Task tool). That list is authoritative for what can actually dispatch.

3. Official pricing: https://docs.grok.com/build/agents-window/models-and-pricing.md

Do not scrape secrets. Do not paste the raw catalog into the transcript.

## Policy the proposal must follow

Keep the six roles. Change slugs, not role names.

| Role | Use for | Policy |
| --- | --- | --- |
| `BUILDER` | Default author: stores, hooks, tests, wiring | Included-pool reasoning, medium effort. Fallback: Composer. |
| `ARCHITECT` | Epic planning, ADRs, code review | Included-pool high effort. Fallback: flagship third-party. |
| `DEEP` | Subtle correctness the tests cannot catch | Flagship third-party. Fallback: included-pool xhigh. |
| `SCRIBE` | Docs, roadmap, PR bodies, memory bank | Composer. Fallback: included-pool low. |
| `OPERATOR` | Builds, flash, devices, CI | Composer. Fallback: included-pool low. Never a flagship. |
| `BULK` | Mechanical sweeps | Composer. Fallback: included-pool low. |

- Prefer the included-usage pool (Composer, Grok) when quality is comparable.
- Escalate only after failure. Do not park builds on a flagship.
- Pick exact Task-tool slugs, not catalog IDs (`grok-4.7-medium`, not `grok-4.7`).
- Every slug in `roles.*.slugs` must appear on the live Task-tool list.
- `superseded` is a prefix map from retired slugs to the replacement that should run instead.
- `claudeCode` stays family names (Fable / Opus / Sonnet / Haiku) for Claude Code consumers. Preserve Living-Space's current families unless the user asks to change them:

  | Role | Claude Code families |
  | --- | --- |
  | ARCHITECT | Fable → Opus |
  | DEEP | Opus → Fable |
  | BUILDER | Opus → Sonnet |
  | OPERATOR | Sonnet → Opus |
  | SCRIBE | Sonnet → Haiku |
  | BULK | Sonnet → Haiku |

## Procedure

1. Read the current approved table if it exists (`%USERPROFILE%\.cursor\model-routing\approved.json`).
2. Build a JSON object matching the schema in `routing/lib.mjs` (`validateTable`): `version`, `roles`, `claudeCode`, `superseded`, `catalogIdsAtApproval` (leave empty — `propose.mjs` fills it), optional `notes`.
3. Write it to a temp file and run `node routing/propose.mjs <file>` from the cursor-memory-bank clone (or pass `--stdin`).
4. Show the user the comparison `propose.mjs` printed. **Stop.** Do not run `approve.mjs`. Do not write `approved.json`.
5. Tell them the exact command to run in an **external** terminal (not Cursor's agent shell):

   ```
   node "<cursor-memory-bank>/routing/approve.mjs" --publish "<cursor-memory-bank>"
   ```

   They must type `APPROVE`. Declining leaves `approved.json` byte-identical.
6. After they confirm it is live, commit the published copy at `routing/published/approved.json` and open a PR on cursor-memory-bank so other machines and cloud agents can read it. Consumer repos do not need a refresh — they read the shared table.

## Never

- Never write `~/.cursor/model-routing/approved.json` with the Write tool.
- Never run `approve.mjs` from this session.
- Never put a concrete slug into a plan file, skill, or `.cursorrules`.
- Never adopt a new model just because it appeared. The current table stays in force until the user authorizes a replacement.
