# Shared model routing

One user-approved routing table for every repo that uses this framework.

| What | Where |
| --- | --- |
| Live table | `~/.cursor/model-routing/approved.json` |
| Pending proposal | `~/.cursor/model-routing/proposal.json` |
| Previous tables | `~/.cursor/model-routing/history/` |
| Published copy | `routing/published/approved.json` in this repo |
| User hooks | `~/.cursor/hooks/model-routing/` (installed) |

Plans name a **role**. The approved table names exact slugs. A new model never goes live until you type `APPROVE` in an external terminal.

## Install (once per machine)

```powershell
git clone git@github.com:sergio-mercad0/cursor-memory-bank.git
cd cursor-memory-bank
node routing/install.mjs
```

Safe to rerun. `--uninstall` removes the hooks and skill and leaves the approved table in place.

## Authorize a table

1. In Cursor, run the `reassess-models` skill (or an agent will prompt you when the table is missing or stale).
2. Review the comparison it prints.
3. In **Windows Terminal / cmd outside Cursor**:

   ```powershell
   node routing/approve.mjs --publish .
   ```

   Type `APPROVE`. Anything else aborts and leaves `approved.json` unchanged.

Cursor's agent shell is denied `approve.mjs` on purpose. The plan-mode "yes" that built this system is not authorization of a routing table.

## Staleness

The table is stale when the local model catalog's IDs change, an approved slug disappears from that catalog, or 30 days pass. Stale does **not** mean "switch models". Chats keep the last approved table and ask you to reassess.

## Consumers

Repo files (`docs/MODEL_ROUTING.md`) define roles and policy. They do not list slugs. New chats receive the live table from the `sessionStart` hook. Cloud agents and other machines read `routing/published/approved.json` from this repository.
